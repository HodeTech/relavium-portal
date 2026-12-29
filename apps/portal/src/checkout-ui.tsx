export { localize } from "@portal/ui/localize";

import type { Billing, CheckoutAction, ReturnView } from "@portal/contracts/checkout";
import { concurrency, windowShares } from "@portal/contracts/checkout";
import { useId, useLayoutEffect, useRef, useState } from "react";
export type Command = CheckoutAction["command"];
export type Actions = Readonly<{
  data: Billing;
  tr: boolean;
  busy: boolean;
  restricted: boolean;
  unverified: boolean;
  verificationHold: boolean;
  feedback: string | undefined;
  run: (command: Command, message?: string) => Promise<Billing | undefined>;
}>;
export function usd(cents: number, tr: boolean) {
  return new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "currency",
    currency: "USD",
    currencyDisplay: "code",
  }).format(cents / 100);
}
export function cents(text: string, tr: boolean) {
  const valid = tr ? /^\d{1,5}(?:,\d{1,2})?$/ : /^\d{1,5}(?:\.\d{1,2})?$/;
  if (!valid.test(text)) return -1;
  const [whole, fraction = ""] = text.split(/[.,]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
export function country(code: string, tr: boolean) {
  return new Intl.DisplayNames(tr ? "tr" : "en", { type: "region" }).of(code) ?? code;
}
export function planTerms(plan: keyof typeof windowShares, tr: boolean) {
  const [week, five] = windowShares[plan];
  const [normal, peak] = concurrency[plan];
  return [
    tr ? "Aylık kullanım hakkı" : "Monthly allowance",
    week && (tr ? `Haftalık sınır (aylık pay) %${week}` : `Weekly limit: ${week}% of monthly`),
    five && (tr ? `5 saatlik sınır (haftalık pay) %${five}` : `5-hour limit: ${five}% of weekly`),
    tr
      ? `Paralel istek ${normal} / ${peak} (yoğun kullanım)`
      : `Concurrent calls: ${normal} / ${peak} (burst)`,
  ]
    .filter(Boolean)
    .join(" · ");
}
function rateExplanation(tr: boolean, refund: boolean) {
  if (refund)
    return tr
      ? "İade tutarı USD olarak hesaplanır. Yerel para birimindeki tutar yaklaşıktır ve bankanızın uyguladığı döviz kuruna göre değişebilir."
      : "Refund amounts are calculated in USD. The local amount is an estimate and may vary with your bank’s exchange rate.";
  return tr
    ? "Ödeme USD olarak alınır. Yerel para birimindeki tutar yaklaşıktır ve bankanızın uyguladığı döviz kuruna göre değişebilir."
    : "You’ll be charged in USD. The local amount is an estimate and may vary with your bank’s exchange rate.";
}
function RateInfo({ tr, refund }: Readonly<{ tr: boolean; refund: boolean }>) {
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const tapped = useRef(false);
  useLayoutEffect(() => {
    const box = ref.current;
    const tip = box?.querySelector("small");
    if (!box || !open || !tip) return;
    function outside(e: Event) {
      if (!box?.contains(e.target as Node)) setOpen(false);
    }
    function dismissTooltip(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    }
    const position = () => {
      const bounds = box.closest("dialog")?.getBoundingClientRect();
      const x = box.getBoundingClientRect().left;
      const left = (bounds?.left ?? 0) + 12;
      const right = (bounds?.right ?? innerWidth) - 12;
      tip.style.maxWidth = `${Math.max(0, right - left)}px`;
      tip.style.left = `${Math.max(left, Math.min(x, right - tip.offsetWidth)) - x}px`;
    };
    position();
    window.addEventListener("resize", position);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", dismissTooltip);
    return () => {
      window.removeEventListener("resize", position);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", dismissTooltip);
    };
  }, [open]);
  return (
    <span
      className="rate-info"
      ref={ref}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse" && !e.currentTarget.contains(document.activeElement))
          setOpen(false);
      }}
    >
      <button
        type="button"
        className="info"
        aria-label={tr ? "Kur bilgisi" : "Exchange rate information"}
        aria-expanded={open}
        aria-describedby={id}
        aria-controls={id}
        onPointerDown={(e) => {
          tapped.current = e.pointerType === "touch";
        }}
        onFocus={() => {
          if (!tapped.current) setOpen(true);
        }}
        onBlur={() => {
          tapped.current = false;
          setOpen(false);
        }}
        onClick={() => {
          setOpen(!open);
          tapped.current = false;
        }}
      >
        i
      </button>
      <small hidden={!open} id={id} role="tooltip">
        {rateExplanation(tr, refund)}
      </small>
    </span>
  );
}
export function Price({
  data,
  tr,
  value,
  refund = false,
}: Readonly<{ data: Billing; tr: boolean; value: number; refund?: boolean }>) {
  return (
    <div className="money">
      <strong>{usd(value, tr)}</strong>
      {data.currency !== "USD" && (
        <div className="estimate">
          ≈{" "}
          {new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
            style: "currency",
            currency: data.currency,
            currencyDisplay: "code",
          }).format((value * data.rate) / 1000000)}
          <RateInfo tr={tr} refund={refund} />
        </div>
      )}
    </div>
  );
}

export function refundStatus(state: ReturnView["state"], tr: boolean) {
  return {
    available: tr ? "İade önizlemesi" : "Refund preview",
    filed: tr ? "Başvuru tarihi korundu" : "Filing date protected",
    pending: tr ? "İade talebi inceleniyor" : "Refund under review",
    approved: tr ? "İade onaylandı" : "Refund approved",
    submitted: tr ? "İade ödemesinin sonucu bekleniyor" : "Awaiting refund confirmation",
    failed: tr ? "İade ödemesi inceleniyor" : "Refund payment under investigation",
    posted: tr ? "İade edildi" : "Refunded",
    withdrawn: tr ? "İade talebi geri çekildi" : "Refund request withdrawn",
    denied: tr ? "İade talebi reddedildi" : "Refund request denied",
    consumed: tr ? "Kullanılmış bakiye" : "Top-up already used",
  }[state];
}
