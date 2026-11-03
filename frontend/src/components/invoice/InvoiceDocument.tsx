"use client";

import { useLayoutEffect, useRef } from "react";
import type { BuiltInvoice } from "@/lib/invoice-items";

export type InvoiceKind = "Comprehensive" | "utilities";

export interface InvoiceSettings {
  company: string;
  phone: string;
  email: string;
  howToPay: string;
  footer: string;
}

export interface InvoiceMeta {
  kind: InvoiceKind;
  number: string;
  issued: string;
  year: number;
  month: number;
  tenant: string;
  unit: string;
  property: string;
  address?: string | null;
  leaseCode: string;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** Whole shillings with a real minus sign. */
export function ksh(n: number): string {
  const v = Math.round(n);
  return `${v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("en-GB")}`;
}

/** "2026-11-05" -> "05/11/2026" without a timezone round trip. */
export function dmy(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function monthLabel(year: number, month: number): string {
  return `${MONTHS[month - 1]} ${year}`;
}

/** Shrinks the type a little when a long invoice would not fit its quarter page. */
function useFitToPage() {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let fit = 1;
    el.style.setProperty("--inv-fit", "1");
    while (el.scrollHeight > el.clientHeight + 1 && fit > 0.7) {
      fit -= 0.04;
      el.style.setProperty("--inv-fit", fit.toFixed(2));
    }
  });
  return ref;
}

/** Full invoices fill a quarter of A4; water bills are short and fill a sixth. */
export const INVOICE_SIZES = {
  quarter: { width: 105, height: 148.5, perSheet: 4 },
  sixth: { width: 105, height: 99, perSheet: 6 },
} as const;
export type InvoiceSize = keyof typeof INVOICE_SIZES;

export function InvoiceDocument({
  invoice,
  meta,
  settings,
  note,
  size = "quarter",
}: {
  invoice: BuiltInvoice;
  meta: InvoiceMeta;
  settings: InvoiceSettings;
  note?: string;
  size?: InvoiceSize;
}) {
  const ref = useFitToPage();
  const month = MONTHS[meta.month - 1];
  const water = meta.kind === "utilities";
  const carry = invoice.items.filter((i) => i.section === "carry");
  const charges = invoice.items.filter((i) => i.section !== "carry");
  const contact = [settings.phone, settings.email].filter(Boolean).join(" · ");
  const due = dmy(invoice.dueDate);
  const owes = invoice.balance > 0;

  return (
    <article ref={ref} className={size === "sixth" ? "inv-doc inv-sixth" : "inv-doc"}>
      <header className="inv-head">
        <div>
          <div className="inv-company">{settings.company || "Papat Properties"}</div>
          {contact && <div className="inv-contact">{contact}</div>}
        </div>
        <div className="inv-title">
          <div className="inv-kicker">{water ? "Water bill" : "Invoice"}</div>
          <div className="inv-number inv-mono">{meta.number}</div>
        </div>
      </header>

      <section className="inv-parties">
        <div>
          <div className="inv-label">Bill to</div>
          <div className="inv-tenant">{meta.tenant}</div>
          <div>
            {/[a-z]{3,}/i.test(meta.unit) ? meta.unit : `Unit ${meta.unit}`} · {meta.property}
          </div>
          {meta.address && <div className="inv-muted">{meta.address}</div>}
        </div>
        <div className="inv-meta">
          <div className="inv-meta-row">
            <span>For</span>
            <span>{monthLabel(meta.year, meta.month)}</span>
          </div>
          <div className="inv-meta-row">
            <span>Issued</span>
            <span>{meta.issued}</span>
          </div>
          {due && (
            <div className="inv-meta-row">
              <span>Due</span>
              <span>{due}</span>
            </div>
          )}
          <div className="inv-meta-row">
            <span>Lease code</span>
            <span className="inv-mono">{meta.leaseCode}</span>
          </div>
        </div>
      </section>

      <section className="inv-lines">
        <div className="inv-lines-head">
          <span>Description</span>
          <span>KSH</span>
        </div>
        {carry.map((item) => (
          <div key={item.id} className="inv-line">
            <span>{item.description}</span>
            <span className={`inv-line-amount${item.amount < 0 ? " inv-credit" : ""}`}>{ksh(item.amount)}</span>
          </div>
        ))}
        {charges.length > 0 && !water && <div className="inv-group">{month} charges</div>}
        {charges.map((item) => (
          <div key={item.id} className="inv-line">
            <span>
              {item.description}
              {item.detail && <span className="inv-detail">{item.detail}</span>}
            </span>
            <span className={`inv-line-amount${item.amount < 0 ? " inv-credit" : ""}`}>{ksh(item.amount)}</span>
          </div>
        ))}
      </section>

      <section className="inv-sum">
        {invoice.paid !== 0 && (
          <>
            <div className="inv-sum-row inv-strong">
              <span>Total for {month}</span>
              <span>{ksh(invoice.total)}</span>
            </div>
            <div className="inv-sum-row">
              <span>Paid in {month}</span>
              <span className="inv-credit">{ksh(-invoice.paid)}</span>
            </div>
          </>
        )}
        {owes ? (
          <div className="inv-due">
            <div>
              <div className="inv-due-label">{invoice.paid !== 0 ? "Balance to pay" : "Amount to pay"}</div>
              {due && <div className="inv-due-sub">Due by {due}</div>}
            </div>
            <div className="inv-due-amount">KSH {ksh(invoice.balance)}</div>
          </div>
        ) : (
          <div className="inv-due inv-due-clear">
            <div>
              <div className="inv-due-label">Nothing to pay</div>
              <div className="inv-due-sub">
                {invoice.balance < 0
                  ? `Your credit of KSH ${ksh(-invoice.balance)} goes towards your next charges.`
                  : invoice.paid > 0
                    ? "Paid in full. Thank you."
                    : "Your account is up to date."}
              </div>
            </div>
            <div className="inv-due-amount">KSH 0</div>
          </div>
        )}
      </section>

      {settings.howToPay.trim() && (
        <section className="inv-pay">
          <div className="inv-label">How to pay</div>
          <div className="inv-pre">{settings.howToPay.trim()}</div>
        </section>
      )}

      {note?.trim() && <p className="inv-note">{note.trim()}</p>}

      {settings.footer.trim() && <footer className="inv-foot">{settings.footer.trim()}</footer>}
    </article>
  );
}
