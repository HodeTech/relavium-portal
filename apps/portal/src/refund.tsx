import {
  type Billing,
  charge,
  immediate,
  type ReturnView,
  type Subscription,
  transfer,
} from "@portal/contracts/checkout";
import { useLayoutEffect, useRef, useState } from "react";
import { type Actions, localize, Price, refundStatus, usd } from "./checkout-ui.tsx";
import { itemName, Sheet, when } from "./payments.tsx";

function Estimates({ v, tr, data }: Readonly<{ v: ReturnView; tr: boolean; data: Billing }>) {
  if (!v.basis || v.item.kind !== "subscription") return null;
  const prior = v.item,
    basis = v.basis;
  const options = (Object.keys(data.catalog) as Subscription["plan"][])
    .flatMap((plan) =>
      ([1, 12] as const).map((months) => ({ kind: "subscription" as const, plan, months })),
    )
    .filter((x) => immediate(prior, x))
    .map((item) => ({
      item,
      due: transfer(
        basis,
        charge(item, 0, undefined, data.catalog[item.plan]).principal,
        data.taxBps,
      ),
    }))
    .filter(({ due }) => due.total > 0 && due.principal > 0);
  return (
    <>
      <p>
        {tr
          ? `Geri çekerseniz ${prior.plan} planınız ve kalan haklarınız geri gelir. Yeni bir ödeme için güncel fiyatı ayrıca onaylamanız gerekir. Ödeme başarısız olursa ${prior.plan} devam eder.`
          : `Withdrawal restores ${prior.plan} and your remaining allowances. Any new payment requires a fresh price and separate confirmation. If payment fails you keep ${prior.plan}.`}
      </p>
      {options.length > 0 && (
        <details className="upgrade-estimates">
          <summary>
            {tr
              ? "Geri çekme sonrası tahmini yükseltme fiyatları"
              : "Estimated upgrades after withdrawal"}
          </summary>
          {options.map(({ item, due }) => (
            <div className="row between" key={`${item.plan}-${item.months}`}>
              {itemName(item, tr)} <Price data={data} tr={tr} value={due.total} />
            </div>
          ))}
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

function refundOptions(v: ReturnView, data: Billing) {
  const plan = v.item.kind === "subscription";
  const { amount, state } = v;
  const request = state === "available" || state === "filed";
  const pending = state === "pending" || state === "filed" || state === "consumed";
  const wait = request && plan && (v.waiting || !!data.inFlight || data.dispute);
  const canFile = request && !(wait && pending) && (amount > 0 || wait);
  return { plan, request, pending, wait, canFile };
}

function RefundConditions({
  v,
  tr,
  options,
}: Readonly<{ v: ReturnView; tr: boolean; options: ReturnType<typeof refundOptions> }>) {
  const { amount, state } = v;
  const { plan, request, pending, wait } = options;
  return (
    <>
      {wait && (
        <p>
          {localize(
            tr,
            "Any remaining plan allowances stay available during usage and payment checks. Return here to confirm the final amount.",
            "Kullanım ve ödeme kontrolleri sonuçlanana kadar kalan plan haklarınız kullanılabilir. Tutarı daha sonra onaylayın.",
          )}
        </p>
      )}
      {!plan && v.waiting && (pending || request) && (
        <p>
          {localize(
            tr,
            "Payment waits for the hold to clear. Any confirmed use rules out a refund.",
            "Ayrılan tutar serbest bırakılana kadar ödeme yapılmaz. Kısmi kullanım iadeyi engeller.",
          )}
        </p>
      )}
      {state === "filed" && !wait && !amount && (
        <p>
          {localize(
            tr,
            "No refundable amount remains. Withdraw or wait for review.",
            "Kalan iade tutarı bulunmuyor. Talebinizi geri çekebilir veya incelemeyi bekleyebilirsiniz.",
          )}
        </p>
      )}
      {plan && !wait && (request || state === "pending") && amount > 0 && (
        <p>
          {localize(
            tr,
            "Free limits apply during review. Remaining time, allowances, plan changes, renewal and auto-recharge are paused. Approval ends this subscription.",
            "İnceleme sırasında Free sınırları geçerlidir. Kalan süre, kullanım hakları, plan değişiklikleri, yenileme ve otomatik yükleme duraklatılır. İade onaylanırsa bu abonelik sona erer.",
          )}
        </p>
      )}
      {!plan && (request || state === "pending") && (
        <p>
          {localize(
            tr,
            "This top-up is unavailable during review.",
            "Bu yükleme inceleme boyunca kullanılamaz.",
          )}
        </p>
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
  owner,
  planName,
  changed,
  error,
}: Props) {
  const { amount, order, sequence, state } = v;
  const stamp = [data.revision, state, amount, v.waiting, sequence, v.filed, v.deadline].join("/");
  const [confirmation, setConfirmation] = useState<string>();
  const confirm = stamp === confirmation;
  const consequence = useRef<HTMLParagraphElement>(null);
  const summary = useRef<HTMLParagraphElement>(null);
  const prior = useRef(stamp);
  useLayoutEffect(() => {
    if (confirm) consequence.current?.focus();
    else if (prior.current !== stamp) summary.current?.focus();
    prior.current = stamp;
  }, [confirm, stamp]);
  const blocked = restricted || busy;
  const options = refundOptions(v, data);
  const { plan, pending, wait, canFile } = options;
  const title = refundStatus(state, tr);
  const label = {
    available: localize(tr, "Estimated refund", "Tahmini iade"),
    filed: localize(tr, "Awaiting your confirmation", "Onayınızı bekleyen tutar"),
    pending: localize(tr, "Amount under review", "İncelenen tutar"),
    approved: localize(tr, "Approved amount", "Onaylanan tutar"),
    submitted: localize(tr, "Submitted amount", "İletilen tutar"),
    failed: localize(tr, "Amount still due", "Ödenmesi gereken tutar"),
    posted: localize(tr, "Amount refunded", "İade edilen tutar"),
    withdrawn: localize(tr, "Withdrawn amount", "Geri çekilen tutar"),
    denied: localize(tr, "Denied amount", "Reddedilen tutar"),
    consumed: localize(tr, "Amount requested", "Talep edilen tutar"),
  }[state];
  return (
    <Sheet title={title} close={close} busy={busy} tr={tr} returnId="billing-history">
      <p>
        {owner} · {localize(tr, "Current plan", "Mevcut plan")} · {planName}
      </p>
      <b>
        {itemName(v.item, tr)} · {localize(tr, "Order", "Sipariş")} ·{" "}
        {order.slice(-6).toUpperCase()}
      </b>
      {amount > 0 && (
        <div className="row between">
          <span>{label}</span>
          <Price data={data} value={amount} tr={tr} refund />
        </div>
      )}
      <div id="refund-dates">
        {v.filed && (
          <small>
            {localize(tr, "Filed", "Başvuru tarihi")} · {when(v.filed, tr)}
          </small>
        )}
        <small>
          {v.filed
            ? localize(tr, "Original filing deadline", "İlk başvuru için son tarih")
            : localize(tr, "File before", "Son başvuru")}{" "}
          · {when(v.deadline, tr)}
        </small>
      </div>
      <p
        ref={summary}
        tabIndex={-1}
        role={changed || error || state === "filed" ? "alert" : "status"}
      >
        {error || (changed && title)} {resultText(state, tr, plan)}
      </p>
      <RefundConditions v={v} tr={tr} options={options} />
      {plan && state === "pending" && !confirm && <Estimates v={v} tr={tr} data={data} />}
      {(canFile || pending) && (
        <strong id="refund-decision">
          {itemName(v.item, tr)}
          {amount > 0 && ` · ${label} · ${usd(amount, tr)}`}
        </strong>
      )}
      {canFile && !confirm && (
        <button
          type="button"
          disabled={blocked}
          aria-describedby="refund-decision refund-dates"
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
            {localize(tr, "Keep refund request", "İade talebimi koru")}
          </button>
          {confirm ? (
            <>
              <p
                ref={consequence}
                tabIndex={-1}
                id="withdraw-consequence"
                aria-describedby="refund-decision refund-dates"
              >
                {plan &&
                  state === "pending" &&
                  localize(
                    tr,
                    "Your remaining paid time and allowances resume. No new payment will be made.",
                    "Kalan ücretli süreniz ve haklarınız geri gelir. Yeni bir ödeme yapılmaz.",
                  )}{" "}
                {!plan &&
                  localize(
                    tr,
                    "The refund hold on unused funds will be lifted.",
                    "Kullanılmamış bakiye üzerindeki iade kısıtı kalkar.",
                  )}{" "}
                {localize(
                  tr,
                  "This closes your request. You cannot reopen it here. The original deadline does not change.",
                  "Talep kapanır. Bu ekrandan yeniden açamazsınız. İlk başvuru süresi uzamaz.",
                )}
              </p>
              <button
                type="button"
                disabled={blocked}
                aria-describedby="withdraw-consequence refund-decision refund-dates"
                onClick={() =>
                  void run(
                    { kind: "withdraw", order, amount, consent: "close-request" },
                    localize(tr, "Refund request withdrawn.", "İade talebi geri çekildi."),
                  )
                }
              >
                {localize(tr, "Confirm withdrawal", "Geri çekmeyi onayla")}
              </button>
            </>
          ) : (
            <button type="button" disabled={blocked} onClick={() => setConfirmation(stamp)}>
              {localize(tr, "Withdraw refund request", "İade talebimi geri çek")}
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}
