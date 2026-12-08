"use client";

import type React from "react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/DateInput";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DollarSign, X, Check, ChevronDown, ChevronsUpDown, Loader2, Info } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { AsyncCombobox } from "../AsyncCombobox";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"; // New import for Tabs
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

type Tenancy = { code: string; name: string; current: boolean; from: string; to: string | null };
type UnitTenancies = { unit: string; house: string; tenancies: Tenancy[] };

// Combobox Component (internal to this file)
interface ComboboxOption {
  value: string;
  label: string;
}

interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
}

function Combobox({
  options,
  value,
  onValueChange,
  placeholder,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between bg-transparent"
        >
          {value
            ? options.find((option) => option.value === value)?.label
            : placeholder || "Select item..."}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0">
        <Command>
          <CommandInput placeholder="Search..." />
          <CommandList>
            <CommandEmpty>No item found.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.label} // Use label for search matching
                  onSelect={() => {
                    onValueChange(option.value === value ? "" : option.value);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4",
                      value === option.value ? "opacity-100" : "opacity-0"
                    )}
                  />
                  {option.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function LogPaymentFloating({
  onClose,
  leaseCode,
}: {
  onClose: () => void;
  leaseCode?: string;
}) {
  const router = useRouter();
  const [formData, setFormData] = useState({
    tenant: "",
    property: "",
    unit: "",
    lease: leaseCode || "", // Initialize with prop or empty string
    amount: "",
    paymentMethod: "",
    date: new Date().toISOString().split("T")[0],
    reference: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [showLeaseSearchTabs, setShowLeaseSearchTabs] = useState(false); // New state to control tab visibility
  const [outside, setOutside] = useState<{
    lease: string;
    date: string;
    message: string;
    tenant: string;
    occupant: { name: string; code: string } | null;
  } | null>(null);
  const [tenancies, setTenancies] = useState<{ query: string; data: UnitTenancies | { error: string } } | null>(null);
  const [showPast, setShowPast] = useState(false);

  const paymentMethods = [
    { value: "mobile-money", label: "Mobile Money" },
    { value: "cheque", label: "Cheque" },
    { value: "bank-transfer", label: "Bank Transfer" },
    { value: "credit-card", label: "Credit Card" },
    { value: "online", label: "Online Payment" },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    save(formData.lease);
  };

  const save = async (lease: string, allowOutsideTenancy = false) => {
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/payment/log", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          lease: {
            connect: { code: lease },
          },
          allowOutsideTenancy,
          amount: Number.parseFloat(formData.amount),
          paymentMethod: formData.paymentMethod,
          reference: formData.reference,
          date: formData.date,
          house: formData.property
            ? { connect: { id: formData.property } }
            : undefined,
          unit: formData.unit ? { connect: { id: formData.unit } } : undefined,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        if (errorData?.outsideTenancy) {
          setOutside({ ...errorData.outsideTenancy, message: errorData.message, lease, date: formData.date });
          return;
        }
        throw new Error(errorData?.message || "Failed to log payment");
      }

      toast.success("The payment was recorded successfully.");

      // Re-runs the server components so the chart, ledger and balances reflect it.
      router.refresh();
      setIsSuccess(true);
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (error: any) {
      console.error("Submit failed:", error);
      toast.error("Error logging payment: " + (error as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Determine if the form is valid for submission
  const isFormValid =
    formData.amount &&
    formData.paymentMethod &&
    formData.lease &&
    formData.date &&
    formData.reference;

  useEffect(() => {
    console.log("✅ LogPaymentFloating mounted");
  }, []);
  // Effect to fetch lease code based on tenant/property/unit selection
  useEffect(() => {
    const fetchLease = async () => {
      // If leaseCode prop is present and no tenant/property/unit search is active,
      // we don't need to fetch. The lease is already set by prop.
      if (
        leaseCode &&
        !formData.tenant &&
        (!formData.property || !formData.unit)
      ) {
        return;
      }

      try {
        let res;
        if (formData.tenant) {
          res = await fetch(`/api/lease/by-tenant?tenantId=${formData.tenant}`);
        } else if (formData.property && formData.unit) {
          res = await fetch(
            `/api/lease/by-unit?propertyId=${formData.property}&unitId=${formData.unit}`
          );
        } else {
          // If no search criteria, clear the lease field unless it came from the prop
          if (formData.lease && formData.lease !== leaseCode) {
            setFormData((prev) => ({ ...prev, lease: "" }));
          }
          return;
        }

        if (!res.ok) {
          throw new Error(`Lease fetch failed: ${res.status}`);
        }

        const data = await res.json();
        if (data?.leaseCode) {
          setFormData((prev) => ({
            ...prev,
            lease: data.leaseCode,
          }));
        } else {
          // If no lease found for selected criteria, clear the lease field
          setFormData((prev) => ({ ...prev, lease: "" }));
        }
      } catch (error) {
        console.error("Failed to auto-fill lease code:", error);
        setFormData((prev) => ({ ...prev, lease: "" })); // Clear on error too
      }
    };

    fetchLease();
  }, [formData.tenant, formData.property, formData.unit, leaseCode]);

  // Who rents the unit behind the code (or the picked unit), so staff see the name and can switch to a past tenant.
  const code = formData.lease.trim();
  const tenanciesQuery = code
    ? `code=${encodeURIComponent(code)}`
    : formData.property && formData.unit
      ? `propertyId=${formData.property}&unitId=${formData.unit}`
      : "";
  useEffect(() => {
    if (!tenanciesQuery) return;
    let live = true;
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/lease/tenancies?${tenanciesQuery}`).catch(() => null);
      const found = res?.ok ? ((await res.json()) as UnitTenancies) : null;
      if (!live) return;
      setTenancies({
        query: tenanciesQuery,
        data:
          found ??
          (res?.status === 403
            ? { error: "You can't record payments for this tenancy." }
            : res?.status === 404 && tenanciesQuery.startsWith("code=")
              ? { error: "No tenancy has this code." }
              : { error: "Could not load the tenants." }),
      });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [tenanciesQuery]);
  const shownTenancies =
    tenanciesQuery && tenancies &&
    (tenancies.query === tenanciesQuery ||
      ("tenancies" in tenancies.data && tenancies.data.tenancies.some((t) => t.code === code)))
      ? tenancies.data
      : null;
  // A moved tenant's payment is filed on the tenancy they had on its date, whichever of their codes is typed.
  const [filedOn, setFiledOn] = useState<{ query: string; note: string | null } | null>(null);
  const filedOnQuery = code && formData.date ? `code=${encodeURIComponent(code)}&date=${formData.date}` : "";
  useEffect(() => {
    if (!filedOnQuery) return;
    let live = true;
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/payment/filed-on?${filedOnQuery}`).catch(() => null);
      const found = res?.ok ? await res.json().catch(() => null) : null;
      if (live) setFiledOn({ query: filedOnQuery, note: found?.note ?? null });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [filedOnQuery]);
  const movedNote = filedOn?.query === filedOnQuery ? filedOn.note : null;
  const unitTenancies = shownTenancies && !("error" in shownTenancies) ? shownTenancies : null;
  const currentTenancy = unitTenancies?.tenancies.find((t) => t.current);
  const pastTenancies = unitTenancies?.tenancies.filter((t) => !t.current) ?? [];
  // A past tenant already chosen (their page, the tenant search, "File on") keeps the list open.
  const pastChosen = pastTenancies.some((t) => t.code === code);
  const pastOpen = pastTenancies.length > 0 && (showPast || pastChosen);
  const chooseLease = (lease: string) => setFormData({ ...formData, lease });
  const tenancyRow = (t: Tenancy) => (
    <Label
      key={t.code}
      className="cursor-pointer items-start gap-2 rounded px-1 py-1 text-xs font-normal leading-snug hover:bg-muted has-[[data-state=checked]]:bg-purple-50"
    >
      <RadioGroupItem value={t.code} className="mt-0.5" />
      <span className="min-w-0">
        <span className="block truncate font-medium">{t.name}</span>
        <span className="block text-[11px] text-muted-foreground">
          {t.current ? `Since ${t.from}` : `${t.from} to ${t.to}`}
        </span>
      </span>
    </Label>
  );

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 sm:inset-x-auto sm:bottom-4 sm:right-4">
      {isSuccess ? (
        <Card className="w-full rounded-b-none border-green-200 bg-green-50 pb-safe sm:w-80 sm:rounded-xl">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-green-700">
              <Check className="h-5 w-5" />
              <span className="font-medium">Payment logged successfully!</span>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="w-full gap-0 rounded-b-none border-2 bg-slate-50 py-2 shadow-[0_-8px_30px_rgba(0,0,0,0.12)] animate-in slide-in-from-bottom-10 duration-300 sm:w-85 sm:rounded-xl sm:py-6 sm:gap-6 sm:shadow-lg sm:slide-in-from-bottom-4">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <DollarSign className="h-4 w-4" />
              Quick Payment Log
            </CardTitle>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-8 w-8 rounded-full sm:h-6 sm:w-6"
            >
              <X className="h-4 w-4 sm:h-3 sm:w-3" />
            </Button>
          </CardHeader>
          <CardContent className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-2 max-h-[78dvh] overflow-y-auto sm:max-h-[85vh] sm:pb-4">
            <form onSubmit={handleSubmit} className="space-y-2 text-sm">
              <div>
                <Label htmlFor="lease" className="text-xs mb-1 block">
                  Lease Code
                </Label>
                <Input
                  id="lease"
                  value={formData.lease}
                  onChange={(e) =>
                    setFormData({ ...formData, lease: e.target.value })
                  }
                  placeholder="e.g., LSE-2023-0021"
                  className="h-10 sm:h-8"
                />
                {tenanciesQuery && !shownTenancies && (
                  <p role="status" className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Loader2 className="size-3 animate-spin" />
                    Looking up the tenant...
                  </p>
                )}
                {shownTenancies && "error" in shownTenancies && (
                  <p className="mt-1 text-xs text-red-600">{shownTenancies.error}</p>
                )}
                {unitTenancies && (
                  <div className="mt-2 rounded-md border bg-white p-2">
                    <p className="text-[11px] text-muted-foreground">
                      Unit {unitTenancies.unit} · {unitTenancies.house}
                    </p>
                    <p className="mt-1.5 text-[11px] font-medium text-muted-foreground">Current tenant</p>
                    <RadioGroup aria-label="Current tenant" value={formData.lease} onValueChange={chooseLease} className="gap-0.5">
                      {currentTenancy ? (
                        tenancyRow(currentTenancy)
                      ) : (
                        <p className="px-1 text-xs text-muted-foreground">Nobody, the unit is empty.</p>
                      )}
                    </RadioGroup>
                    {pastTenancies.length > 0 && (
                      <>
                        <button
                          type="button"
                          aria-expanded={pastOpen}
                          aria-controls="payment-past-tenants"
                          disabled={pastChosen && !currentTenancy}
                          onClick={() => {
                            setShowPast(!pastOpen);
                            if (pastOpen && pastChosen && currentTenancy) chooseLease(currentTenancy.code);
                          }}
                          className="mt-1.5 flex w-full cursor-pointer items-center justify-between rounded px-1 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent"
                        >
                          Past tenants ({pastTenancies.length})
                          <ChevronDown className={cn("size-3.5 transition-transform", pastOpen && "rotate-180")} />
                        </button>
                        {pastOpen && (
                          <RadioGroup
                            id="payment-past-tenants"
                            aria-label="Past tenants"
                            value={formData.lease}
                            onValueChange={chooseLease}
                            className="gap-0.5"
                          >
                            {pastTenancies.map(tenancyRow)}
                          </RadioGroup>
                        )}
                      </>
                    )}
                  </div>
                )}
                {movedNote && (
                  <p role="status" className="mt-2 flex gap-1.5 rounded-md border border-blue-200 bg-blue-50 p-2 text-xs text-blue-900">
                    <Info className="mt-0.5 size-3 shrink-0" />
                    {movedNote}
                  </p>
                )}
              </div>

              {!showLeaseSearchTabs && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full h-10 sm:h-8 text-xs bg-blue-50 hover:bg-blue-100 text-blue-600 border-blue-200"
                  onClick={() => setShowLeaseSearchTabs(true)}
                >
                  Find Lease by Tenant or Property
                </Button>
              )}

              {showLeaseSearchTabs && (
                <div className="space-y-2">
                  <Tabs defaultValue="tenant" className="w-full">
                    <TabsList className="grid w-full grid-cols-2 h-8">
                      <TabsTrigger
                        value="tenant"
                        className="text-xs data-[state=active]:bg-blue-100 data-[state=active]:text-blue-600 data-[state=active]:shadow-sm"
                      >
                        Tenant
                      </TabsTrigger>
                      <TabsTrigger
                        value="property"
                        className="text-xs data-[state=active]:bg-green-100 data-[state=active]:text-green-600 data-[state=active]:shadow-sm"
                      >
                        Property & Unit
                      </TabsTrigger>
                    </TabsList>
                    <TabsContent value="tenant" className="mt-2">
                      <div className="p-1 border border-blue-100 rounded-md bg-blue-50">
                        <Label
                          htmlFor="tenant"
                          className="text-xs text-blue-600"
                        >
                          Tenant
                        </Label>
                        <AsyncCombobox
                          fetchUrl="/api/tenant/search"
                          searchOnly
                          value={formData.tenant}
                          onValueChange={(value) =>
                            setFormData({
                              ...formData,
                              tenant: value,
                              property: "",
                              unit: "",
                            })
                          }
                          placeholder="Select tenant"
                        />
                      </div>
                    </TabsContent>
                    <TabsContent value="property" className="mt-2">
                      <div className="p-x-5 border border-green-100 rounded-md bg-green-50">
                        <div className="flex flex-col sm:flex-row gap-3">
                          <div>
                            <Label
                              htmlFor="property"
                              className="text-xs text-green-600"
                            >
                              Property
                            </Label>
                            <AsyncCombobox
                              fetchUrl="/api/properties/search"
                              value={formData.property}
                              onValueChange={(value) =>
                                setFormData({
                                  ...formData,
                                  property: value,
                                  tenant: "",
                                })
                              }
                              placeholder="Search property"
                            />
                          </div>
                          <div>
                            <Label
                              htmlFor="unit"
                              className="text-xs text-green-600"
                            >
                              Unit
                            </Label>
                            <AsyncCombobox
                              fetchUrl={`/api/units/search?propertyId=${formData.property}`}
                              value={formData.unit}
                              onValueChange={(value) =>
                                setFormData({
                                  ...formData,
                                  unit: value,
                                  tenant: "",
                                })
                              }
                              placeholder="Search unit"
                              key={formData.property}
                            />
                          </div>
                        </div>
                      </div>
                    </TabsContent>
                  </Tabs>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full h-8 text-xs text-muted-foreground"
                    onClick={() => setShowLeaseSearchTabs(false)}
                  >
                    Hide search options
                  </Button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="amount" className="text-xs">
                    Amount (KES)
                  </Label>
                  <Input
                    id="amount"
                    type="number"
                    value={formData.amount}
                    onChange={(e) =>
                      setFormData({ ...formData, amount: e.target.value })
                    }
                    placeholder="1800"
                    className="h-10 sm:h-8"
                  />
                </div>
                <div>
                  <Label htmlFor="date" className="text-xs">
                    Date
                  </Label>
                  <DateInput
                    id="date"
                    value={formData.date}
                    onChange={(value) =>
                      setFormData({ ...formData, date: value })
                    }
                    className="h-10 sm:h-8"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="paymentMethod" className="text-xs">
                  Payment Method
                </Label>
                <Combobox
                  options={paymentMethods}
                  value={formData.paymentMethod}
                  onValueChange={(value) =>
                    setFormData({ ...formData, paymentMethod: value })
                  }
                  placeholder="Select method"
                />
              </div>
              <div>
                <Label htmlFor="reference" className="text-xs">
                  Reference/Check #
                </Label>
                <Input
                  id="reference"
                  value={formData.reference}
                  onChange={(e) =>
                    setFormData({ ...formData, reference: e.target.value })
                  }
                  placeholder="Optional"
                  className="h-10 sm:h-8"
                />
              </div>
              {outside && outside.lease === formData.lease && outside.date === formData.date && (
                <div role="alert" className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                  <p>{outside.message}</p>
                  <div className="flex flex-wrap gap-2">
                    {outside.occupant && (
                      <Button
                        type="button"
                        size="sm"
                        className="h-auto min-h-8 whitespace-normal py-1 text-xs"
                        disabled={isSubmitting}
                        onClick={() => {
                          setFormData({ ...formData, lease: outside.occupant!.code });
                          save(outside.occupant!.code);
                        }}
                      >
                        File on {outside.occupant.name}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-auto min-h-8 whitespace-normal bg-white py-1 text-xs"
                      disabled={isSubmitting}
                      onClick={() => save(outside.lease, true)}
                    >
                      Keep on {outside.tenant}
                    </Button>
                  </div>
                </div>
              )}
              <Button
                type="submit"
                className="w-full h-10 sm:h-8"
                disabled={isSubmitting || !isFormValid}
              >
                {isSubmitting ? "Logging..." : "Log Payment"}
              </Button>
            </form>
            <div className="flex gap-1 flex-wrap">
              <Badge variant="secondary" className="text-xs">
                Quick Entry
              </Badge>
              <Badge variant="outline" className="text-xs">
                Auto-save
              </Badge>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
