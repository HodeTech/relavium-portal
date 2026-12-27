import {
  type Billing,
  charge,
  immediate,
  prices,
  type ReturnView,
  type Subscription,
  transfer,
} from "@portal/contracts/checkout";
import { useLayoutEffect, useRef, useState } from "react";
import { type Actions, localize, Price, refundStatus } from "./checkout-ui.tsx";
import { itemName, Sheet, when } from "./payments.tsx";

function Estimates({ v, tr, data }: Readonly<{ v: ReturnView; tr: boolean; data: Billing }>) {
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
        <details open>
          <summary>
            {tr
              ? "Geri çekme sonrası tahmini yükseltme fiyatları"
              : "Estimated upgrades after withdrawal"}
          </summary>
          {options.map((x) => {
            const due = transfer(basis, charge(x, 0).principal, data.taxBps).total;
            return due > 0 ? (
              <div className="row between" key={`${x.plan}-${x.months}`}>
                {itemName(x, tr)} <Price data={data} tr={tr} value={due} />
              </div>
            ) : null;
          })}
        </details>
      )}
    </>
  );
}

function resultText(state: ReturnView["state"], tr: boolean, plan: boolean) {
  switch (state) {
    case "available":
      return localize(
        tr,
        "Previewing changes nothing. If approved, the refund goes to your original payment method.",
        "Önizleme hesabınızı değiştirmez. Talebiniz onaylanırsa iade ilk ödeme yönteminize yapılır.",
      );
    case "filed":
      return localize(
        tr,
        "You filed on time. The amount is not final. Check and confirm the updated amount.",
        "Başvurunuz zamanında alındı. Tutar henüz sabitlenmedi. Son tutarı kontrol edip tekrar onaylayın.",
      );
    case "pending":
      return localize(
        tr,
        "If approved, this amount will be refunded to your original payment method.",
        "Onaylanırsa tutar ilk ödeme yönteminize iade edilir.",
      );
    case "approved":
      return localize(
        tr,
        "Your refund was approved. Transfer to your original payment method is still unconfirmed.",
        "İade kararı verildi. İlk ödeme yönteminize aktarım henüz doğrulanmadı.",
      );
    case "submitted":
      return localize(
        tr,
        "The refund was sent to the payment provider. Check back here for confirmation. Do not submit another request.",
        "İade ödeme kuruluşuna iletildi. Sonucu buradan takip edin. Yeni talep oluşturmayın.",
      );
    case "failed":
      return localize(
        tr,
        "Payment could not be completed. Your refund remains due. Check back here for an update.",
        "Ödeme tamamlanamadı. İade hakkınız korunuyor. Sonucu buradan takip edin.",
      );
    case "posted":
      return localize(
        tr,
        "The refund was issued to your original payment method. Your bank determines when it appears.",
        "İlk ödeme yönteminize iade yapıldı. Hesabınıza yansıma süresi bankanıza bağlıdır.",
      );
    case "withdrawn":
    case "denied":
      if (plan)
        return localize(
          tr,
          "No refund will be paid for this request. Any remaining plan time and allowances are available.",
          "Bu talep için ödeme yapılmaz. Planınızda kalan süre ve haklar kullanılabilir.",
        );
      return localize(
        tr,
        "No refund will be paid for this request. Unused funds are available again.",
        "Bu talep için ödeme yapılmaz. Kullanılmamış bakiye yeniden kullanılabilir.",
      );
    case "consumed":
      return localize(
        tr,
        "Use of these funds prevents a refund. You can withdraw the request to release the remaining balance.",
        "Bu yüklemenin bir kısmı kullanıldığı için iade yapılamaz. Kalan tutarı kullanmak için talebinizi geri çekebilirsiniz.",
      );
  }
}

type Props = Actions &
  Readonly<{
    request: ReturnView;
    close: () => void;
    owner: string;
    planName: string;
    changed: boolean;
    error: string | undefined;
  }>;

export function Refund({
  tr,
  busy,
  restricted,
  run,
  data,
  request: v,
  close,
  owner,
  planName,
  changed,
  error,
}: Props) {
  const plan = v.item.kind === "subscription";
  const { amount, order, sequence, state } = v;
  const request = state === "available" || state === "filed";
  const pending = state === "pending" || state === "filed" || state === "consumed";
  const stamp = [data.revision, state, amount, v.waiting, sequence].join("/");
  const [confirmation, setConfirmation] = useState<string>();
  const confirm = stamp === confirmation;
  const confirmButton = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const prior = useRef(stamp);
  useLayoutEffect(() => {
    if (confirm) confirmButton.current?.focus();
    else if (prior.current !== stamp) summary.current?.focus();
    prior.current = stamp;
  }, [confirm, stamp]);
  const blocked = restricted || busy;
  const wait = request && plan && (v.waiting || !!data.inFlight || data.dispute);
  const title = refundStatus(state, tr);
  const label = {
    available: tr ? "Tahmini iade" : "Estimated refund",
    filed: tr ? "Onayınızı bekleyen tutar" : "Awaiting your confirmation",
    pending: tr ? "İncelenen tutar" : "Amount under review",
    approved: tr ? "Onaylanan tutar" : "Approved amount",
    submitted: tr ? "İletilen tutar" : "Submitted amount",
    failed: tr ? "Ödenmesi gereken tutar" : "Amount still due",
    posted: tr ? "İade edilen tutar" : "Amount refunded",
    withdrawn: tr ? "Geri çekilen tutar" : "Withdrawn amount",
    denied: tr ? "Reddedilen tutar" : "Denied amount",
    consumed: tr ? "Talep edilen tutar" : "Amount requested",
  }[state];
  return (
    <Sheet title={title} close={close} busy={busy} tr={tr} returnId="billing-history">
      <p>
        {owner} · {tr ? "Mevcut plan" : "Current plan"} · {planName}
      </p>
      <b>
        {itemName(v.item, tr)} · {tr ? "Sipariş" : "Order"} · {order.slice(-6).toUpperCase()}
      </b>
      {amount > 0 && (
        <div className="row between">
          <span>{label}</span>
          <Price data={data} value={amount} tr={tr} />
        </div>
      )}
      <small>
        {v.filed ? localize(tr, "Filed", "Başvuru") : localize(tr, "File before", "Son başvuru")} ·{" "}
        {when(v.filed ?? v.deadline, tr)}
      </small>
      <p
        ref={summary}
        tabIndex={-1}
        role={changed || error || state === "filed" ? "alert" : "status"}
      >
        {error || (changed && title)} {resultText(state, tr, plan)}
      </p>
      {wait && (
        <p>
          {tr
            ? "Kullanım ve ödeme kontrolleri sonuçlanana kadar kalan plan haklarınız kullanılabilir. Tutarı daha sonra onaylayın."
            : "Any remaining plan allowances stay available during usage and payment checks. Return here to confirm the final amount."}
        </p>
      )}
      {!plan && v.waiting && (pending || request) && (
        <p>
          {tr
            ? "Ayrılan tutar serbest bırakılana kadar ödeme yapılmaz. Kısmi kullanım iadeyi engeller."
            : "Payment waits for the hold to clear. Any confirmed use rules out a refund."}
        </p>
      )}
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
            ? "İnceleme sırasında Free sınırları geçerlidir. Kalan süre, kullanım hakları, plan değişiklikleri, yenileme ve otomatik yükleme duraklatılır. İade onaylanırsa bu abonelik sona erer."
            : "Free limits apply during review. Remaining time, allowances, plan changes, renewal and auto-recharge are paused. Approval ends this subscription."}
        </p>
      )}
      {!plan && (request || state === "pending") && (
        <p>
          {tr
            ? "Bu yükleme inceleme boyunca kullanılamaz."
            : "This top-up is unavailable during review."}
        </p>
      )}
      {plan && state === "pending" && !confirm && <Estimates v={v} tr={tr} data={data} />}
      {request && !confirm && !(wait && pending) && (amount > 0 || wait) && (
        <button
          type="button"
          disabled={blocked}
          onClick={() =>
            void run({ kind: "file", order, sequence, amount, consent: "request-return" })
          }
        >
          {wait
            ? localize(tr, "Protect filing date", "Başvuru tarihini koru")
            : localize(tr, "Confirm refund request", "İade talebini onayla")}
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
                <output id="withdraw-consequence">
                  {plan &&
                    state === "pending" &&
                    (tr
                      ? "Kalan ücretli süreniz ve haklarınız geri gelir. Yeni bir ödeme yapılmaz."
                      : "Your remaining paid time and allowances resume. No new payment will be made.")}{" "}
                  {!plan &&
                    (tr
                      ? "Kullanılmamış bakiye üzerindeki iade kısıtı kalkar."
                      : "The refund hold on unused funds will be lifted.")}{" "}
                  {tr
                    ? "Talep kapanır. İlk başvuru süresi uzamaz."
                    : "This closes your request. The original deadline does not change."}
                </output>
              </p>
              <button
                ref={confirmButton}
                type="button"
                disabled={blocked}
                aria-describedby="withdraw-consequence"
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
            <button type="button" disabled={blocked} onClick={() => setConfirmation(stamp)}>
              {tr ? "İade talebimi geri çek" : "Withdraw refund request"}
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}
