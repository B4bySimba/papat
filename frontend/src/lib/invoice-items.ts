// Pure invoice-item builder over the tenant summary (V2 event-ledger) response.
// Kept free of React/fetch so it can be exercised standalone; the invariant it
// maintains for "Comprehensive" invoices is: total === the month row's
// `expected` (the month's statement). See docs/BILLING_MODEL.md §8.

export type InvoiceSection = "carry" | "charge" | "rounding";

export interface InvoiceLineItem {
  id: number;
  description: string;
  amount: number;
  section?: InvoiceSection;
  /** A second, smaller line under the description (meter readings, units × rate). */
  detail?: string;
  quantity?: number;
  rate?: number;
  serviceCharge?: number;
  utilityType?: string;
  /** Shown for reference only; never adds to the total. */
  isInfoItem?: boolean;
}

export interface BuiltInvoice {
  items: InvoiceLineItem[];
  /** Billing date (YYYY-MM-DD) of the invoiced month: rent's due date. */
  dueDate: string | null;
  total: number;
  /** Payments received in the invoiced month (statements only): total - balance. */
  paid: number;
  /** The ledger's balance at month end: what is still owed; negative is a credit. */
  balance: number;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function getMonthRow(summary: any, year: number, month: number): any | null {
  if (!summary || month < 1 || month > 12) return null;
  return summary?.[year]?.[MONTH_NAMES[month - 1]] ?? null;
}

/** December of the previous year when asked for the row before January. */
export function getPreviousMonthRow(summary: any, year: number, month: number): any | null {
  return month === 1 ? getMonthRow(summary, year - 1, 12) : getMonthRow(summary, year, month - 1);
}

/** Meter readings and units can be decimals; keep at most two places and drop float noise. */
export function formatQuantity(n: number | null | undefined): string {
  return n == null ? "" : String(Number(Number(n).toFixed(2)));
}

const EXTRA_LABELS: Record<string, string> = { garbageFee: "Garbage collection" };

function extraLabel(name: string): string {
  return EXTRA_LABELS[name] ?? name.charAt(0).toUpperCase() + name.slice(1);
}

function waterDetail(row: any, withService: boolean): string {
  const usage = Number(row.usage ?? 0);
  const readingsMatch =
    row.previousReading != null &&
    row.currentReading != null &&
    Math.abs(row.currentReading - row.previousReading - usage) < 0.005;
  const parts = [
    readingsMatch ? `Meter ${formatQuantity(row.previousReading)} → ${formatQuantity(row.currentReading)}` : null,
    `${formatQuantity(usage)} units × ${Number(row.waterRate ?? 0).toLocaleString("en-GB")}`,
  ].filter(Boolean);
  const service = Math.round(row.serviceCharge ?? 0);
  return parts.join(" · ") + (withService && service ? ` + ${service.toLocaleString("en-GB")} service` : "");
}

export function buildInvoiceItems(
  data: { summary?: any } | null | undefined,
  year: number,
  month: number,
  invoiceType: string,
  selectedUtility?: string,
): BuiltInvoice | null {
  const row = getMonthRow(data?.summary, year, month);
  if (!row) return null;

  const dueDate: string | null = row.billingDate ?? null;
  const items: InvoiceLineItem[] = [];
  let id = 0;
  const push = (item: Omit<InvoiceLineItem, "id">) => items.push({ id: ++id, ...item });
  const prevName = MONTH_NAMES[(month + 10) % 12];
  // Water billed this month measures last month, except at move-out where the final reading bills too.
  const finalMonth = (row.depositLines?.length ?? 0) > 0 || (row.transfer ?? 0) < 0;
  const waterLabel = finalMonth ? "Water, final readings" : `Water, ${prevName} usage`;
  const sum = () => items.reduce((s, i) => s + i.amount, 0);

  switch (invoiceType) {
    case "Comprehensive": {
      const carried = Math.round(
        row.carryForward ?? getPreviousMonthRow(data?.summary, year, month)?.balance ?? 0,
      );
      if (carried) {
        push({
          section: "carry",
          description: carried > 0 ? `Balance from ${prevName}` : `Credit from ${prevName}`,
          amount: carried,
        });
      }

      // rentCharged is what the ledger actually posted this month (0 when a
      // tenant left before the due date); older responses fall back to the rate.
      const rent = Math.round(row.rentCharged ?? row.rentRate ?? 0);
      if (rent) push({ section: "charge", description: "Rent", amount: rent });

      for (const [name, amount] of Object.entries(row.extraCharges ?? {})) {
        const value = Math.round(Number(amount));
        if (value) push({ section: "charge", description: extraLabel(name), amount: value });
      }

      const water = Math.round(row.waterCharge ?? 0);
      if (water) {
        push({
          section: "charge",
          description: waterLabel,
          detail: waterDetail(row, true),
          quantity: row.usage,
          rate: row.waterRate,
          amount: water, // already includes the service charge
          serviceCharge: row.serviceCharge || 0,
          utilityType: "water",
        });
      }

      // A move can credit a deposit difference, so a negative deposit is shown too.
      if (row.deposit) {
        push({ section: "charge", description: row.deposit > 0 ? "Security deposit" : "Deposit credit", amount: row.deposit });
      }
      if (row.arrearsbf) {
        push({
          section: "charge",
          description: row.arrearsbf > 0 ? "Arrears brought forward" : "Credit brought forward",
          amount: row.arrearsbf,
        });
      }
      if (row.transfer) {
        push({ section: "charge", description: row.transferNote ?? "Balance transfer", amount: row.transfer });
      }
      for (const line of row.depositLines ?? []) {
        if (line.amount) push({ section: "charge", description: line.label, amount: line.amount });
      }

      // Lines are whole shillings; the ledger rounds once, so absorb any difference to keep total === expected.
      const expected = row.expected ?? sum();
      const diff = Math.round(expected - sum());
      if (diff) {
        push({ section: "rounding", description: Math.abs(diff) <= 2 ? "Rounding" : "Other adjustments", amount: diff });
      }
      // The ledger's own balance; paid is derived from it so the lines always add up.
      const total = sum();
      const balance = Math.round(row.balance ?? total - (row.collected ?? 0));
      return { items, dueDate, total, paid: total - balance, balance };
    }

    case "utilities": {
      const water = Math.round(row.waterCharge ?? 0);
      if (selectedUtility !== "water" || !water) return { items: [], dueDate, total: 0, paid: 0, balance: 0 };
      const service = Math.round(row.serviceCharge ?? 0);
      push({
        section: "charge",
        description: waterLabel,
        detail: waterDetail(row, false),
        quantity: row.usage,
        rate: row.waterRate,
        amount: water - service,
        utilityType: "water",
      });
      if (service) push({ section: "charge", description: "Service charge", amount: service });
      const total = sum();
      return { items, dueDate, total, paid: 0, balance: total };
    }

    default:
      return { items: [], dueDate, total: 0, paid: 0, balance: 0 };
  }
}
