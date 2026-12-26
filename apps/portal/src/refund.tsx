import {
  charge,
  immediate,
  prices,
  type ReturnView,
  type Subscription,
  transfer,
} from "@portal/contracts/checkout";
import { useState } from "react";
import { type Actions, usd } from "./checkout-ui.tsx";
import { itemName, Sheet, when } from "./payments.tsx";

function Estimates({ v, tr, tax }: { v: ReturnView; tr: boolean; tax: number }) {
  if (!v.basis || v.item.kind !== "subscription") return null;
  const prior = v.item,
    basis = v.basis;
  const options = (Object.keys(prices) as Subscription["plan"][])
    .flatMap((plan) =>
      ([1, 12] as const).map((months) => ({ kind: "subscription" as const, plan, months })),
    )
    .filter((x) => immediate(prior, x));
  return (
    <>
      <p>
        {tr
          ? `Geri çekerseniz ${prior.plan} planınız ve kalan haklarınız geri gelir. Yeni bir ödeme için güncel fiyatı ayrıca onaylamanız gerekir. Ödeme başarısız olursa ${prior.plan} devam eder.`
          : `Withdrawal restores ${prior.plan} and your remaining allowances. Any new payment requires a fresh price and separate confirmation. If payment fails you keep ${prior.plan}.`}
      </p>
      {options.length > 0 && (
        <details>
          <summary>
            {tr
              ? "Geri çekme sonrası tahmini yükseltme fiyatları"
              : "Estimated upgrades after withdrawal"}
          </summary>
          {options.map((x) => {
            const due = transfer(basis, charge(x, 0).principal, tax).total;
            return due > 0 ? (
              <p key={`${x.plan}-${x.months}`}>
                {itemName(x, tr)} · {usd(due, tr)}
              </p>
            ) : null;
          })}
        </details>
      )}
    </>
  );
}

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
  const wait = request && plan && (v.waiting || !!data.inFlight || data.dispute);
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
      {(wait || v.waiting) && (pending || request) ? (
        <p>
          {plan
            ? tr
              ? "Kullanım ve ödeme kayıtları kesinleşene kadar planınız açık kalır. Son tutarı burada tekrar onaylayın."
              : "Your plan stays active while usage or payment checks are pending. Return here to confirm the final amount."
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
      {plan && state === "pending" && <Estimates v={v} tr={tr} tax={data.taxBps} />}
      {state === "filed" && !wait && !amount && (
        <p>
          {tr
            ? "Kalan iade tutarı bulunmuyor. Talebinizi geri çekebilir veya incelemeyi bekleyebilirsiniz."
            : "No refundable amount remains. Withdraw or wait for review."}
        </p>
      )}
      {plan && !wait && (request || state === "pending") && amount > 0 && (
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
          disabled={blocked || (!wait && !amount)}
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
            {tr ? "İade talebimi koru" : "Keep refund request"}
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
              {tr ? "İade talebimi geri çek" : "Withdraw refund request"}
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}
