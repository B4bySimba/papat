"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Download,
  Loader2,
  Printer,
  Receipt,
  RotateCw,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { buildInvoiceItems, BuiltInvoice } from "@/lib/invoice-items";
import {
  INVOICE_SIZES,
  InvoiceDocument,
  InvoiceKind,
  InvoiceMeta,
  InvoiceSettings,
  InvoiceSize,
  ksh,
  dmy,
  monthLabel,
} from "@/components/invoice/InvoiceDocument";
import "@/app/invoice-print.css";

interface Unit {
  id: string;
  name: string;
  tenant: string | null;
  rent: number | null;
  leaseCode: string | null;
}

interface Property {
  id: string;
  name: string;
  address: string | null;
  units: Unit[];
}

type Loaded = { status: "loading" } | { status: "ok"; data: any } | { status: "error" };

interface Row {
  unit: Unit;
  code: string;
  state: "loading" | "error" | "none" | "ready";
  reason?: string;
  invoice?: BuiltInvoice;
  meta?: InvoiceMeta;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const KINDS: { id: InvoiceKind; name: string }[] = [
  { id: "Comprehensive", name: "Full invoice" },
  { id: "utilities", name: "Water only" },
];

const SETTINGS_KEY = "papat.invoiceSettings";
const DEFAULT_SETTINGS: InvoiceSettings = {
  company: "Papat Properties",
  phone: "",
  email: "",
  howToPay: "",
  footer: "Thank you.",
};

const mmToPx = (mm: number) => (mm * 96) / 25.4;

const Doc = memo(InvoiceDocument);

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function fileName(name: string) {
  return name.replace(/[^\w\- ]+/g, "").replace(/\s+/g, " ").trim() || "invoices";
}

/** Only what someone changed is kept, so a default (like the company name) follows the code. */
function changedFromDefaults(settings: InvoiceSettings) {
  return Object.fromEntries(
    Object.entries(settings).filter(([key, value]) => value !== DEFAULT_SETTINGS[key as keyof InvoiceSettings]),
  );
}

/** Saved in this browser only; nothing is written to the server. */
function useInvoiceSettings() {
  const [settings, setSettings] = useState<InvoiceSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      // An earlier version saved the old default name with every change.
      if (saved.company === "Papat Properties Limited") delete saved.company;
      const next = { ...DEFAULT_SETTINGS, ...saved };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(changedFromDefaults(next)));
      setSettings(next);
    } catch {}
  }, []);
  const update = useCallback((patch: Partial<InvoiceSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(changedFromDefaults(next)));
      } catch {}
      return next;
    });
  }, []);
  return [settings, update] as const;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** The real printed-size invoice, scaled to the space it is shown in. */
function ScaledInvoice({ children, size, max = 1.45 }: { children: React.ReactNode; size: InvoiceSize; max?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const w = mmToPx(INVOICE_SIZES[size].width);
  const h = mmToPx(INVOICE_SIZES[size].height);
  const scale = width ? Math.min(max, width / w) : 1;
  return (
    <div ref={ref} className="w-full">
      <div
        className="mx-auto overflow-hidden rounded-md bg-white shadow-md ring-1 ring-black/10"
        style={{ width: w * scale, height: h * scale }}
      >
        <div style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: "top left" }}>
          {children}
        </div>
      </div>
    </div>
  );
}

async function capture(el: HTMLElement) {
  const { default: html2canvas } = await import("html2canvas");
  return html2canvas(el, {
    scale: 2,
    backgroundColor: "#ffffff",
    useCORS: true,
    logging: false,
    // Copy only this sheet (and the head's styles), not the whole app, for every page.
    ignoreElements: (node) =>
      node !== document.body && document.body.contains(node) && !node.contains(el) && !el.contains(node),
    // html2canvas always reads the page and body backgrounds; the app's are lab/oklch, which it cannot parse.
    onclone: (doc) => {
      doc.documentElement.style.setProperty("background", "#ffffff", "important");
      doc.body.style.setProperty("background", "#ffffff", "important");
    },
  });
}

export function InvoiceGenerator({ onClose }: { onClose: () => void }) {
  const today = useMemo(() => new Date(), []);
  const issued = today.toLocaleDateString("en-GB");

  const [properties, setProperties] = useState<Property[] | null>(null);
  const [propertiesFailed, setPropertiesFailed] = useState(false);
  const [propertyId, setPropertyId] = useState("");
  const [propertyOpen, setPropertyOpen] = useState(false);
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [kind, setKind] = useState<InvoiceKind>("Comprehensive");
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [viewing, setViewing] = useState<string | null>(null);
  const [phonePreview, setPhonePreview] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, updateSettings] = useInvoiceSettings();
  const [note, setNote] = useState("");
  const [pdfProgress, setPdfProgress] = useState<string | null>(null);
  const [printOnly, setPrintOnly] = useState<string | null>(null);

  const [bodyRef, bodyWidth] = useWidth<HTMLDivElement>();
  const wide = bodyWidth >= 880;
  const printRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);

  useEffect(() => {
    fetch("/api/properties/withUnits")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: Property[]) => setProperties(data))
      .catch(() => setPropertiesFailed(true));
  }, []);

  const property = properties?.find((p) => p.id === propertyId);
  const units = useMemo(
    () =>
      (property?.units ?? [])
        .filter((u) => u.leaseCode)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })),
    [property],
  );

  const load = useCallback(async (codes: string[]) => {
    const id = requestId.current;
    setLoaded((prev) => {
      const next = { ...prev };
      for (const code of codes) next[code] = { status: "loading" };
      return next;
    });
    let i = 0;
    const worker = async () => {
      while (i < codes.length) {
        const code = codes[i++];
        let result: Loaded;
        try {
          const res = await fetch(`/api/invoiceItems?leaseCode=${encodeURIComponent(code)}`);
          result = res.ok ? { status: "ok", data: await res.json() } : { status: "error" };
        } catch {
          result = { status: "error" };
        }
        if (requestId.current !== id) return;
        setLoaded((prev) => ({ ...prev, [code]: result }));
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, codes.length) }, worker));
  }, []);

  // Each tenant's summary holds every month, so changing the month or type needs no new requests.
  useEffect(() => {
    requestId.current++;
    setLoaded({});
    setExcluded(new Set());
    setViewing(null);
    setPhonePreview(false);
    setQuery("");
    if (units.length) load(units.map((u) => u.leaseCode!));
  }, [units, load]);

  const rows: Row[] = useMemo(
    () =>
      units.map((unit) => {
        const code = unit.leaseCode!;
        const l = loaded[code];
        if (!l || l.status === "loading") return { unit, code, state: "loading" };
        if (l.status === "error") return { unit, code, state: "error" };
        const invoice = buildInvoiceItems(l.data, year, month, kind, "water");
        if (!invoice) return { unit, code, state: "none", reason: `Moved in after ${monthLabel(year, month)}` };
        if (kind === "utilities" && !invoice.items.length) {
          return { unit, code, state: "none", reason: `No water on the ${MONTHS[month - 1]} bill` };
        }
        const meta: InvoiceMeta = {
          kind,
          number: `${kind === "utilities" ? "WTR" : "INV"}-${year}${String(month).padStart(2, "0")}-${code}`,
          issued,
          year,
          month,
          tenant: unit.tenant ?? "Tenant",
          unit: unit.name,
          property: property?.name ?? "",
          address: property?.address,
          leaseCode: code,
        };
        return { unit, code, state: "ready", invoice, meta };
      }),
    [units, loaded, year, month, kind, issued, property],
  );

  const ready = rows.filter((r) => r.state === "ready");
  const included = ready.filter((r) => !excluded.has(r.code));
  const failed = rows.filter((r) => r.state === "error");
  const loading = rows.some((r) => r.state === "loading");
  const toPay = included.reduce((s, r) => s + Math.max(0, r.invoice!.balance), 0);
  const inCredit = included.filter((r) => r.invoice!.balance < 0).length;

  const q = query.trim().toLowerCase();
  const visible = q
    ? rows.filter((r) => r.unit.name.toLowerCase().includes(q) || (r.unit.tenant ?? "").toLowerCase().includes(q))
    : rows;
  const visibleReady = visible.filter((r) => r.state === "ready");
  const allVisibleIncluded = visibleReady.length > 0 && visibleReady.every((r) => !excluded.has(r.code));

  const current =
    ready.find((r) => r.code === viewing) ?? (wide ? visibleReady[0] ?? ready[0] : undefined);
  const currentIndex = current ? visibleReady.indexOf(current) : -1;

  const size: InvoiceSize = kind === "utilities" ? "sixth" : "quarter";
  const layout = INVOICE_SIZES[size];
  const printRows = printOnly ? ready.filter((r) => r.code === printOnly) : included;
  const sheets = useMemo(() => chunk(printRows, layout.perSheet), [printRows, layout.perSheet]);

  const toggle = (code: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      next.has(code) ? next.delete(code) : next.add(code);
      return next;
    });

  const toggleAllVisible = () =>
    setExcluded((prev) => {
      const next = new Set(prev);
      for (const r of visibleReady) allVisibleIncluded ? next.add(r.code) : next.delete(r.code);
      return next;
    });

  const step = (dir: -1 | 1) => {
    const next = visibleReady[currentIndex + dir];
    if (next) setViewing(next.code);
  };

  const open = (row: Row) => {
    if (row.state !== "ready") return;
    setViewing(row.code);
    if (!wide) setPhonePreview(true);
  };

  const print = (only?: string) => {
    flushSync(() => setPrintOnly(only ?? null));
    window.addEventListener("afterprint", () => setPrintOnly(null), { once: true });
    window.print();
  };

  const pdfName = `${fileName(`${property?.name ?? "Invoices"} ${monthLabel(year, month)} ${kind === "utilities" ? "water bills" : "invoices"}`)}.pdf`;

  /** Every PDF page is an A4 sheet, exactly what Print prints; `only` limits it to one tenant. */
  const savePdf = async (only: string | null, name: string) => {
    flushSync(() => setPrintOnly(only));
    try {
      const pages = Array.from(printRef.current?.querySelectorAll<HTMLElement>(".inv-sheet") ?? []);
      if (!pages.length) return;
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
      for (let i = 0; i < pages.length; i++) {
        setPdfProgress(`${i + 1}/${pages.length}`);
        const canvas = await capture(pages[i]);
        if (i) pdf.addPage();
        pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 210, 297, undefined, "FAST");
      }
      pdf.save(name);
    } catch (e) {
      console.error("Invoice PDF failed", e);
      toast.error("Could not make the PDF. Print, then Save as PDF, works too.");
    } finally {
      setPdfProgress(null);
      setPrintOnly(null);
    }
  };

  const downloadAll = () => savePdf(null, pdfName);
  const downloadOne = () =>
    current?.meta && savePdf(current.code, `${fileName(`${current.meta.number} ${current.unit.tenant ?? ""}`)}.pdf`);

  const years = Array.from({ length: 11 }, (_, i) => today.getFullYear() - i);
  const isFuture = (y: number, m: number) =>
    y > today.getFullYear() || (y === today.getFullYear() && m > today.getMonth() + 1);
  const chooseYear = (y: number) => {
    setYear(y);
    if (isFuture(y, month)) setMonth(today.getMonth() + 1);
  };

  const busy = pdfProgress !== null;
  const noPayDetails = !settings.howToPay.trim();

  // ---------- pieces ----------

  const settingsPanel = (
    <div className="rounded-xl border bg-muted/30 p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Invoice details</h3>
          <p className="text-xs text-muted-foreground">Printed on every invoice. Saved on this device.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setShowSettings(false)}>
          Done
        </Button>
      </div>
      <div className="grid gap-3 @2xl/inv:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-company">Company name</Label>
          <Input id="inv-company" value={settings.company} onChange={(e) => updateSettings({ company: e.target.value })} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-phone">Phone</Label>
          <Input id="inv-phone" inputMode="tel" value={settings.phone} onChange={(e) => updateSettings({ phone: e.target.value })} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-email">Email</Label>
          <Input id="inv-email" type="email" value={settings.email} onChange={(e) => updateSettings({ email: e.target.value })} />
        </div>
        <div className="flex flex-col gap-1.5 @2xl/inv:col-span-2">
          <Label htmlFor="inv-pay">How to pay</Label>
          <Textarea
            id="inv-pay"
            rows={3}
            value={settings.howToPay}
            placeholder={"e.g. M-Pesa Paybill (number)\nAccount: your lease code"}
            onChange={(e) => updateSettings({ howToPay: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-footer">Last line</Label>
          <Input id="inv-footer" value={settings.footer} onChange={(e) => updateSettings({ footer: e.target.value })} />
        </div>
        <div className="flex flex-col gap-1.5 @2xl/inv:col-span-3">
          <Label htmlFor="inv-note">Message on these invoices (optional, not saved)</Label>
          <Textarea
            id="inv-note"
            rows={2}
            value={note}
            placeholder="e.g. Water will be off on Saturday morning for repairs."
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </div>
    </div>
  );

  const rowView = (row: Row) => {
    const isOn = row.state === "ready" && !excluded.has(row.code);
    const active = current?.code === row.code && (wide || phonePreview);
    const inv = row.invoice;
    let status: React.ReactNode = null;
    if (row.state === "ready" && inv) {
      if (kind === "utilities") {
        status = <span className="truncate">{inv.items[0]?.detail}</span>;
      } else {
        const chip =
          inv.balance < 0
            ? { text: "In credit", tone: "bg-emerald-50 text-emerald-700" }
            : inv.balance === 0
              ? { text: inv.paid > 0 ? "Paid" : "Nothing due", tone: "bg-emerald-50 text-emerald-700" }
              : inv.paid > 0
                ? { text: "Part paid", tone: "bg-amber-50 text-amber-700" }
                : null;
        status = (
          <>
            {chip && <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", chip.tone)}>{chip.text}</span>}
            <span className="truncate">
              {inv.paid !== 0 ? `Paid ${ksh(inv.paid)} of ${ksh(inv.total)}` : `Due ${dmy(inv.dueDate).slice(0, 5)}`}
            </span>
          </>
        );
      }
    }

    return (
      <div
        key={row.code}
        role={row.state === "ready" ? "button" : undefined}
        tabIndex={row.state === "ready" ? 0 : -1}
        onClick={() => open(row)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          open(row);
        }}
        className={cn(
          "flex items-center gap-3 border-b px-3 py-2.5 outline-none transition-colors last:border-b-0 focus-visible:bg-muted",
          row.state === "ready" ? "cursor-pointer hover:bg-muted/60" : "opacity-70",
          active && "bg-primary/5 shadow-[inset_3px_0_0_var(--primary)]",
        )}
      >
        <div onClick={(e) => e.stopPropagation()} className="flex">
          <Checkbox
            checked={isOn}
            disabled={row.state !== "ready"}
            onCheckedChange={() => toggle(row.code)}
            aria-label={`Include unit ${row.unit.name}`}
          />
        </div>
        <span className="flex h-8 min-w-10 items-center justify-center rounded-md bg-muted px-1.5 text-xs font-semibold tabular-nums">
          {row.unit.name}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{row.unit.tenant ?? "Tenant"}</div>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {row.state === "loading" && <Skeleton className="h-3 w-28" />}
            {row.state === "none" && <span>{row.reason}</span>}
            {row.state === "error" && <span className="text-destructive">Could not load</span>}
            {status}
          </div>
        </div>
        <div className="shrink-0 text-right">
          {row.state === "loading" && <Skeleton className="ml-auto h-4 w-16" />}
          {row.state === "ready" && inv && (
            <>
              <div className={cn("text-sm font-semibold tabular-nums", inv.balance < 0 && "text-emerald-700")}>
                KSH {ksh(Math.abs(inv.balance))}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {kind === "utilities" ? "water" : inv.balance < 0 ? "credit" : "to pay"}
              </div>
            </>
          )}
        </div>
        {row.state === "ready" && <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground", wide && "hidden")} />}
      </div>
    );
  };

  const previewToolbar = current && (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon" onClick={() => step(-1)} disabled={currentIndex <= 0} aria-label="Previous invoice">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="min-w-16 text-center text-sm tabular-nums text-muted-foreground">
          {currentIndex + 1} of {visibleReady.length}
        </span>
        <Button
          variant="outline"
          size="icon"
          onClick={() => step(1)}
          disabled={currentIndex < 0 || currentIndex >= visibleReady.length - 1}
          aria-label="Next invoice"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={downloadOne} disabled={busy}>
          <Download className="h-4 w-4" />
          PDF
        </Button>
        <Button variant="outline" size="sm" onClick={() => print(current.code)} disabled={busy}>
          <Printer className="h-4 w-4" />
          Print this
        </Button>
      </div>
    </div>
  );

  const preview = current?.invoice && current.meta && (
    <div className="flex flex-col gap-3">
      {previewToolbar}
      <ScaledInvoice size={size} max={wide ? 1.45 : 1.2}>
        <Doc invoice={current.invoice} meta={current.meta} settings={settings} note={note} size={size} />
      </ScaledInvoice>
      <label className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Checkbox checked={!excluded.has(current.code)} onCheckedChange={() => toggle(current.code)} />
        Include in Print all and Download all
      </label>
    </div>
  );

  const list = (
    <div className="flex min-h-0 flex-col gap-3">
      {noPayDetails && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            Tenants will not see how to pay.{" "}
            <button className="font-medium underline underline-offset-2" onClick={() => setShowSettings(true)}>
              Add payment details
            </button>
          </div>
        </div>
      )}
      {failed.length > 0 && !loading && (
        <div className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <span className="flex-1">
            {failed.length} {failed.length === 1 ? "tenant" : "tenants"} could not load.
          </span>
          <Button size="sm" variant="outline" onClick={() => load(failed.map((r) => r.code))}>
            <RotateCw className="h-4 w-4" />
            Retry
          </Button>
        </div>
      )}
      <div className="overflow-hidden rounded-xl border">
        <div className="flex items-center gap-3 border-b bg-muted/40 px-3 py-2">
          <Checkbox
            checked={allVisibleIncluded}
            disabled={!visibleReady.length}
            onCheckedChange={toggleAllVisible}
            aria-label="Select all"
          />
          <span className="text-xs font-medium text-muted-foreground">
            {loading ? "Loading tenants…" : `${ready.length} of ${rows.length} have a bill`}
          </span>
          <div className="relative ml-auto w-40 @md/inv:w-56">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Unit or tenant"
              className="h-8 pl-7 text-sm"
              aria-label="Search units or tenants"
            />
          </div>
        </div>
        <div>
          {visible.map(rowView)}
          {visible.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              {rows.length ? `No unit or tenant matches “${query}”.` : "This property has no current tenants."}
            </p>
          )}
        </div>
      </div>
    </div>
  );

  const empty = (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Receipt className="h-6 w-6" />
      </span>
      <div>
        <p className="font-medium">Choose a property</p>
        <p className="text-sm text-muted-foreground">
          Every tenant&apos;s invoice for {monthLabel(year, month)} appears here to check before printing.
        </p>
      </div>
      {propertiesFailed && <p className="text-sm text-destructive">Properties could not load. Close and open again.</p>}
    </div>
  );

  // ---------- layout ----------

  return (
    <>
      <div ref={printRef} className="inv-print-root" aria-hidden>
        {sheets.map((sheet, s) => (
          <div key={s} className="inv-sheet">
            {sheet.map((row, i) => (
              <div
                key={row.code}
                className="inv-slot"
                style={{ left: `${(i % 2) * layout.width}mm`, top: `${Math.floor(i / 2) * layout.height}mm` }}
              >
                <Doc invoice={row.invoice!} meta={row.meta!} settings={settings} note={note} size={size} />
              </div>
            ))}
            <i className="inv-cut-v" />
            {Array.from({ length: layout.perSheet / 2 - 1 }, (_, r) => (
              <i key={r} className="inv-cut-h" style={{ top: `${(r + 1) * layout.height}mm` }} />
            ))}
          </div>
        ))}
      </div>

      <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/50 animate-in fade-in-0 duration-200 sm:items-center">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Invoices"
          className="@container/inv flex h-[94dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-xl border bg-background shadow-xl animate-in slide-in-from-bottom-10 duration-300 sm:mx-4 sm:h-[90vh] sm:rounded-xl sm:slide-in-from-bottom-0 sm:zoom-in-95"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <Receipt className="h-5 w-5 text-primary" />
                Invoices
              </h2>
              <p className="truncate text-sm text-muted-foreground">
                {property ? `${property.name} · ${monthLabel(year, month)}` : "Check every tenant's invoice, then print or download"}
              </p>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* Choices */}
          <div className="grid grid-cols-2 gap-2 border-b px-4 py-3 sm:px-6 @3xl/inv:flex @3xl/inv:items-center">
            <Popover open={propertyOpen} onOpenChange={setPropertyOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={propertyOpen}
                  aria-label="Property"
                  disabled={!properties}
                  className="col-span-2 justify-between font-normal @3xl/inv:w-72"
                >
                  <span className={cn("truncate", !property && "text-muted-foreground")}>
                    {property ? property.name : properties ? "Select property" : "Loading properties…"}
                  </span>
                  <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search property…" />
                  <CommandList className="max-h-72">
                    <CommandEmpty>No property found.</CommandEmpty>
                    <CommandGroup>
                      {(properties ?? []).map((p) => (
                        <CommandItem
                          key={p.id}
                          value={p.name}
                          onSelect={() => {
                            setPropertyId(p.id);
                            setPropertyOpen(false);
                          }}
                        >
                          <Check className={cn("h-4 w-4", p.id === propertyId ? "opacity-100" : "opacity-0")} />
                          <span className="truncate">{p.name}</span>
                          <span className="ml-auto text-xs text-muted-foreground">{p.units.filter((u) => u.leaseCode).length}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>

            <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
              <SelectTrigger aria-label="Month" className="w-full @3xl/inv:w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((name, i) => (
                  <SelectItem key={name} value={String(i + 1)} disabled={isFuture(year, i + 1)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={String(year)} onValueChange={(v) => chooseYear(Number(v))}>
              <SelectTrigger aria-label="Year" className="w-full @3xl/inv:w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex rounded-md border p-0.5" role="radiogroup" aria-label="Invoice type">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  role="radio"
                  aria-checked={kind === k.id}
                  onClick={() => setKind(k.id)}
                  className={cn(
                    "flex-1 whitespace-nowrap rounded px-3 py-1.5 text-sm transition-colors",
                    kind === k.id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {k.name}
                </button>
              ))}
            </div>

            <Button
              variant={showSettings ? "secondary" : "outline"}
              onClick={() => setShowSettings((v) => !v)}
              className="relative @3xl/inv:ml-auto"
            >
              <Settings2 className="h-4 w-4" />
              Invoice details
              {noPayDetails && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500" />}
            </Button>
          </div>

          {/* Body */}
          <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col">
            {showSettings && <div className="max-h-[55%] shrink-0 overflow-y-auto border-b px-4 py-3 sm:px-6">{settingsPanel}</div>}
            {!property ? (
              empty
            ) : wide ? (
              <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
                <div className="min-h-0 overflow-y-auto px-6 py-4">{list}</div>
                <div className="min-h-0 overflow-y-auto border-l bg-muted/30 px-6 py-4">
                  {preview ?? (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : "No invoice to preview for this month."}
                    </div>
                  )}
                </div>
              </div>
            ) : phonePreview && preview ? (
              <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30 px-4 py-3">
                <Button variant="ghost" size="sm" className="-ml-2 mb-2" onClick={() => setPhonePreview(false)}>
                  <ArrowLeft className="h-4 w-4" />
                  All tenants
                </Button>
                {preview}
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{list}</div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 @2xl/inv:flex-row @2xl/inv:items-center @2xl/inv:justify-between">
            <div className="text-sm text-muted-foreground">
              {property ? (
                <>
                  <span className="font-medium text-foreground">{included.length}</span> selected · KSH{" "}
                  <span className="font-medium text-foreground">{ksh(toPay)}</span>
                  {kind === "utilities" ? " water" : " to pay"}
                  {inCredit > 0 && ` · ${inCredit} in credit`}
                </>
              ) : (
                "Nothing selected yet"
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 @2xl/inv:flex">
              <Button variant="outline" onClick={downloadAll} disabled={!included.length || busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {busy ? `Preparing ${pdfProgress}` : "Download PDF"}
              </Button>
              <Button onClick={() => print()} disabled={!included.length || busy}>
                <Printer className="h-4 w-4" />
                Print {included.length || ""}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
