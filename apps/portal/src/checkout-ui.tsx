import type { Billing, CheckoutAction } from "@portal/contracts/checkout";
import { useId, useState } from "react";
export type Command = CheckoutAction["command"];
export type Actions = Readonly<{
  data: Billing;
  tr: boolean;
  busy: boolean;
  run: (command: Command, message?: string) => Promise<Billing | undefined>;
}>;
export function usd(cents: number, tr: boolean) {
  return new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "currency",
    currency: "USD",
    currencyDisplay: "code",
  }).format(cents / 100);
}
export function cents(text: string) {
  if (!/^\d{1,5}(?:[.,]\d{1,2})?$/.test(text)) return -1;
  const [whole, fraction = ""] = text.split(/[.,]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
export function Price({
  data,
  tr,
  value,
}: Readonly<{ data: Billing; tr: boolean; value: number }>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const note = tr
    ? "Ödeme USD olarak alınır. Yerel tutar tahminidir ve bankanızın döviz kuruna göre değişebilir."
    : "You’ll be charged in USD. The estimate may vary with your bank’s exchange rate.";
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
          <button
            type="button"
            className="info"
            aria-label={tr ? "Kur bilgisi" : "Exchange rate information"}
            aria-describedby={id}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onClick={() => setOpen(true)}
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={(e) => {
              if (!e.currentTarget.matches(":focus")) setOpen(false);
            }}
            onKeyDown={(e) => {
              if (open && e.key === "Escape") {
                e.preventDefault();
                setOpen(false);
                e.stopPropagation();
              }
            }}
          >
            i
          </button>
          <small hidden={!open} id={id} role="tooltip">
            {note}
          </small>
        </div>
      )}
    </div>
  );
}
