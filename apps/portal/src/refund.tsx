import type { ReturnView } from "@portal/contracts/checkout";
import { useState } from "react";
import { type Actions, usd } from "./checkout-ui.tsx";
import { itemName, Sheet, when } from "./payments.tsx";

export function Refund({
  tr,
  busy,
  restricted,
  run,
  data,
  request: v,
  close,
}: Actions & Readonly<{ request: ReturnView; close: () => void }>) {
  const [confirm, setConfirm] = useState(false);
  const plan = v.item.kind === "subscription";
  const { amount, order, sequence, state } = v;
  const request = state === "available" || state === "filed";
  const pending = state === "pending" || state === "filed";
  const copy = {
    available: tr ? "İade önizlemesi" : "Refund preview",
    filed: tr ? "Başvuru tarihi korundu" : "Filing date protected",
    pending: tr ? "İade talebi inceleniyor" : "Refund under review",
    approved: tr ? "İade onaylandı" : "Refund approved",
    submitted: tr ? "Ödeme sonucu bekleniyor" : "Awaiting payment confirmation",
    failed: tr ? "İade ödemesi inceleniyor" : "Refund payment under investigation",
    posted: tr ? "İade edildi" : "Refunded",
    withdrawn: tr ? "Talep geri çekildi" : "Request withdrawn",
    denied: tr ? "Talep reddedildi" : "Request denied",
    consumed: tr
      ? "Bu bakiye kullanıldığı için iade edilemez."
      : "This top-up has been used and cannot be refunded.",
  };
  const blocked = restricted || busy;
  const wait = plan && v.waiting;
  return (
    <Sheet title={copy[state]} close={close} busy={busy} tr={tr} returnId="billing-history">
      <b>
        {itemName(v.item, tr)} · {order.slice(-6).toUpperCase()}
      </b>
      {amount > 0 && <strong>{usd(amount, tr)}</strong>}
      {v.filed ? (
        <small>
          {tr ? "Başvuru" : "Filed"} · {when(v.filed, tr)}
        </small>
      ) : (
        <small>
          {tr ? "Son başvuru" : "File before"} · {when(v.deadline, tr)}
        </small>
      )}
      {v.waiting && (pending || request) ? (
        <p>
          {plan
            ? tr
              ? "Kullanım kesinleşene kadar planınız açık kalır. Son tutarı burada tekrar onaylayın."
              : "Your plan stays active while usage settles. Return here to confirm the final amount."
            : tr
              ? "Ayrılan tutar serbest bırakılana kadar ödeme yapılmaz. Kısmi kullanım iadeyi engeller."
              : "Payment waits for the hold to clear. Any confirmed use rules out a refund."}
        </p>
      ) : null}
      {(request || pending) && (
        <p>
          {tr
            ? "Onaylanan iade ilk ödeme yöntemine gönderilir."
            : "Approved refunds go to the original payment method."}
        </p>
      )}
      {plan && !wait && (request || state === "pending") && (
        <p>
          {tr
            ? "İnceleme sırasında Free sınırları geçerlidir. Kalan süre, kullanım hakları, plan değişiklikleri, yenileme ve otomatik yükleme duraklatılır."
            : "Free limits apply during review. Remaining time, allowances, plan changes, renewal and auto-recharge are paused."}
        </p>
      )}
      {!plan && (request || pending) && (
        <p>
          {tr
            ? "Bu yükleme inceleme boyunca kullanılamaz."
            : "This top-up is unavailable during review."}
        </p>
      )}
      {request && !(wait && pending) && (
        <button
          type="button"
          disabled={blocked || !!data.inFlight || data.dispute || (!wait && !amount)}
          onClick={() =>
            void run(
              { kind: "file", order, sequence, amount, consent: "request-return" },
              tr ? "İade talebiniz alındı." : "Refund requested.",
            )
          }
        >
          {wait
            ? tr
              ? "Başvuru tarihini koru"
              : "Protect filing date"
            : tr
              ? "İade talebini onayla"
              : "Confirm refund request"}
        </button>
      )}
      {pending && (
        <>
          <button type="button" onClick={close} disabled={busy}>
            {tr ? "Talebi koru" : "Keep request"}
          </button>
          {confirm ? (
            <>
              <p>
                {plan && state === "pending"
                  ? tr
                    ? "Kalan ücretli süreniz ve haklarınız geri gelir. Yeni bir ödeme yapılmaz."
                    : "Your remaining paid time and allowances resume. No new payment will be made."
                  : null}{" "}
                {tr
                  ? "Talep kapanır. İlk başvuru süresi uzamaz."
                  : "This closes your request. The original deadline does not change."}
              </p>
              <button
                type="button"
                disabled={blocked}
                onClick={() =>
                  void run(
                    { kind: "withdraw", order, amount, consent: "close-request" },
                    tr ? "İade talebi geri çekildi." : "Refund request withdrawn.",
                  )
                }
              >
                {tr ? "Geri çekmeyi onayla" : "Confirm withdrawal"}
              </button>
            </>
          ) : (
            <button type="button" disabled={blocked} onClick={() => setConfirm(true)}>
              {tr ? "Talebi geri çek" : "Withdraw request"}
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}
