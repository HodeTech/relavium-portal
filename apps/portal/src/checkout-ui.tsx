export { localize } from "@portal/ui/localize";

import type { Billing, CheckoutAction, PlanTerms, ReturnView } from "@portal/contracts/checkout";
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
export function localizedAmount(draft: { text: string; tr: boolean }, tr: boolean) {
  return draft.tr === tr || cents(draft.text, draft.tr) < 0
    ? draft.text
    : draft.text.replace(/[.,]/, tr ? "," : ".");
}
export function country(code: string, tr: boolean) {
  return new Intl.DisplayNames(tr ? "tr" : "en", { type: "region" }).of(code) ?? code;
}
export function planTerms(plan: keyof typeof windowShares, tr: boolean, terms?: PlanTerms) {
  const [week, five] = terms ? [terms.week, terms.short] : windowShares[plan];
  const [normal, peak] = terms ? [terms.normal, terms.peak] : concurrency[plan];
  return (
    <>
      <span>{tr ? "Aylık kullanım hakkı" : "Monthly allowance"}</span>
      <span>
        {week
          ? tr
            ? `Haftalık · aylık hakka oranı %${week}`
            : `Weekly · ${week}% of monthly`
          : tr
            ? "Ayrı haftalık sınır yok"
            : "No separate weekly cap"}
      </span>
      <span>
        {five
          ? tr
            ? `5 saat · haftalık hakka oranı %${five}`
            : `5 hours · ${five}% of weekly`
          : tr
            ? "Ayrı 5 saatlik sınır yok"
            : "No separate 5-hour cap"}
      </span>
      <span>
        {tr
          ? `Eşzamanlı istek · ${normal} normal, ${peak} yoğun`
          : `Concurrent calls · ${normal} normal, ${peak} burst`}
      </span>
    </>
  );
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
    const body = box.closest(".payment-body");
    const position = () => {
      const bounds = body?.getBoundingClientRect();
      const { left: x, top, bottom } = box.getBoundingClientRect();
      const left = (bounds?.left ?? 0) + 12;
      const right = (bounds?.right ?? innerWidth) - 12;
      tip.style.maxWidth = `${Math.max(0, right - left)}px`;
      tip.style.left = `${Math.max(left, Math.min(x, right - tip.offsetWidth)) - x}px`;
      const above = top - (bounds?.top ?? 0);
      const below = (bounds?.bottom ?? innerHeight) - bottom;
      const flip = below < tip.offsetHeight && above > below;
      tip.style.top = flip ? "auto" : "100%";
      tip.style.bottom = flip ? "100%" : "auto";
    };
    position();
    // Text scaling and a late font load can move or resize the open help
    // without a viewport resize. Only observe while the help is visible.
    const observer = new ResizeObserver(position);
    observer.observe(box);
    observer.observe(tip);
    if (body) observer.observe(body);
    window.addEventListener("resize", position);
    body?.addEventListener("scroll", position);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", dismissTooltip);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      body?.removeEventListener("scroll", position);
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
