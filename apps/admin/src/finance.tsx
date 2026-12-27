import { type Finance, financeReply, type StaffView, staffAction } from "@portal/contracts/staff";
import { useState } from "react";

type Props = Readonly<{
  user: StaffView;
  tr: boolean;
  busy: boolean;
  why: Finance["why"] | undefined;
  refresh: (input: Finance, message: string, read: boolean) => Promise<unknown>;
}>;
type Snapshot = {
  plan: string;
  restoredPlan: string;
  subscription: boolean;
  order: string;
  amount: number;
  expected: number;
  filed: number;
  blocked: boolean;
  waiting: boolean;
};
type Row = StaffView["resources"][number];

function Desk({ user, tr, busy, refresh, row, why }: Readonly<{ row: Row }> & Props) {
  const [review, setReview] = useState<Snapshot>();
  const [pending, setPending] = useState<Finance>();
  const [invalid, setInvalid] = useState(false);
  const [failed, setFailed] = useState(false);
  const allows = (k: "goodwill" | "refund" | "correction") => row.permissions.includes(k);
  if (!allows("goodwill") && !allows("refund") && !allows("correction")) return null;
  const price = (x: number) =>
    new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
      style: "currency",
      currency: "USD",
      currencyDisplay: "code",
      maximumFractionDigits: 7,
    }).format(x);
  async function invoke(c: Finance) {
    setFailed(false);
    const view = c.task.kind === "inspect";
    const response = financeReply.safeParse(
      await refresh(c, view ? "" : tr ? "Karar kaydedildi." : "Decision recorded.", false),
    );
    if (!response.success) {
      setFailed(true);
      return;
    }
    setPending(undefined);
    setReview("order" in response.data ? response.data : undefined);
  }
  function prepare(task: Finance["task"]) {
    if (!why || busy) return;
    setFailed(false);
    const c: Finance = {
      action: "finance",
      why,
      actor: user.actor,
      resource: row.id,
      decisionId: crypto.randomUUID(),
      revision: user.revision,
      task,
    };
    const ok = staffAction.safeParse(c).success;
    setInvalid(!ok);
    if (!ok) return;
    if (task.kind === "inspect") void invoke(c);
    else setPending(c);
  }
  function reset() {
    setReview(undefined);
    setPending(undefined);
    setInvalid(false);
    setFailed(false);
  }
  const t = pending?.task;
  const refundPlan = review?.subscription ? "Free" : review?.plan;
  return (
    <details
      onToggle={(e) => {
        if (!e.currentTarget.open) reset();
      }}
    >
      <summary>{row.label}</summary>
      <fieldset disabled={busy || !why}>
        {allows("refund") && (
          <form
            onChange={reset}
            onSubmit={(e) => {
              e.preventDefault();
              const order = String(new FormData(e.currentTarget).get("order")).trim();
              prepare({ kind: "inspect", order });
            }}
          >
            <label>
              {tr ? "Ödeme kaydı kimliği" : "Order ID"}
              <input name="order" required autoComplete="off" />
            </label>
            <button type="submit">{tr ? "Talebi incele" : "Inspect request"}</button>
          </form>
        )}
        {review && (!t || t.kind === "refund") && (
          <div role="status" aria-atomic="true">
            <p>
              {tr ? "Hesap" : "Account"} · {row.label} · <code>{row.id}</code>
            </p>
            <p>
              {tr ? "Sipariş" : "Order"} · <code>{review.order}</code> · {tr ? "Sürüm" : "Revision"}{" "}
              {review.expected}
            </p>
            <p>
              {tr ? "Mevcut plan" : "Current plan"} · {review.plan}
            </p>
            <p>
              {tr ? "Talep tutarı" : "Requested amount"} · {price(review.amount / 100)} ·{" "}
              {tr ? "Başvuru" : "Filed"} ·{" "}
              {new Date(review.filed).toLocaleString(tr ? "tr-TR" : "en-US", {
                dateStyle: "medium",
                timeStyle: "long",
              })}
            </p>
            {review.waiting && (
              <p>
                {tr
                  ? "Kullanım veya ödeme sonucu bekleniyor. Karar vermeden önce talebi tekrar inceleyin."
                  : "Usage or payment is pending. Inspect the request again when the hold clears before making a decision."}
              </p>
            )}
            {review.blocked && (
              <p>
                {tr
                  ? "Kullanım veya ödeme durumu onaya uygun değil."
                  : "Usage or payment status prevents approval."}
              </p>
            )}
            <p>
              {review.subscription
                ? tr
                  ? `Onaylanan iadede ilgili abonelik sona erer ve plan ${refundPlan} olur. Reddedilirse kalan haklar ${review.restoredPlan} planında kullanılabilir.`
                  : `Approval ends this subscription and leaves ${refundPlan}. Denial leaves any remaining allowances on ${review.restoredPlan}.`
                : tr
                  ? "Onay bu yüklemeyi bakiyeden düşer. Ret, kalan bakiye üzerindeki iade kısıtını kaldırır."
                  : "Approval removes this top-up. Denial releases the refund hold on remaining funds."}
            </p>
            {!pending &&
              (["eligible", "ineligible"] as const).map((reason) => (
                <button
                  key={reason}
                  type="button"
                  disabled={review.waiting || (review.blocked && reason === "eligible")}
                  onClick={() =>
                    prepare({
                      kind: "refund",
                      reason,
                      order: review.order,
                      amount: review.amount,
                      expected: review.expected,
                    })
                  }
                >
                  {reason === "eligible"
                    ? tr
                      ? "Uygun, onayla"
                      : "Approve eligible request"
                    : tr
                      ? "Uygun değil, reddet"
                      : "Deny ineligible request"}
                </button>
              ))}
          </div>
        )}
        {(["correction", "goodwill"] as const).map(
          (kind) =>
            allows(kind) && (
              <form
                key={kind}
                onChange={() => {
                  if (t?.kind === kind) reset();
                  else setInvalid(false);
                }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  const reference = String(form.get("reference")).trim();
                  const [whole, part = ""] = String(form.get("amount")).split(tr ? "," : ".");
                  const amountUSD = `${whole}.${part.padEnd(6, "0")}`;
                  prepare(
                    kind === "correction"
                      ? { kind, amountUSD, reason: "meter-error", reference }
                      : {
                          kind,
                          amountUSD,
                          reason: "service-recovery",
                          reference,
                          validDays: Number(form.get("days")),
                        },
                  );
                }}
              >
                <label>
                  {kind === "correction"
                    ? tr
                      ? "Doğrulanmış hata kimliği"
                      : "Verified error ID"
                    : tr
                      ? "Telafi kaydı kimliği"
                      : "Service recovery ID"}
                  <input name="reference" required autoComplete="off" />
                </label>
                <label>
                  {tr ? "USD (ondalık virgül)" : "USD (decimal point)"}
                  <input
                    name="amount"
                    required
                    pattern={`[0-9]+([${tr ? "," : "."}][0-9]{1,${kind === "correction" ? 7 : 6}})?`}
                    inputMode="decimal"
                  />
                </label>
                {kind === "goodwill" && (
                  <label>
                    {tr ? "Geçerlilik (gün)" : "Valid days"}
                    <input
                      name="days"
                      required
                      type="number"
                      defaultValue="30"
                      min="1"
                      max="3650"
                    />
                  </label>
                )}
                <button type="submit">
                  {kind === "correction"
                    ? tr
                      ? "Düzeltmeyi incele"
                      : "Review correction"
                    : tr
                      ? "Telafi kredisini incele"
                      : "Review goodwill"}
                </button>
              </form>
            ),
        )}
        {invalid && (
          <p role="alert">{tr ? "Kimliği ve tutarı kontrol edin." : "Check the ID and amount."}</p>
        )}
        {failed && (
          <p role="alert">
            {tr
              ? "Sonuç doğrulanamadı. Talebi yeniden inceleyin veya aynı kararı kontrol edin."
              : "The result is unconfirmed. Inspect the request again or check the same decision."}
          </p>
        )}
        {pending && t && t.kind !== "inspect" && t.kind !== "dismiss" && (
          <div>
            <p>
              {tr ? "Hesap" : "Account"} · {row.label} · <code>{row.id}</code>
            </p>
            <p>
              {t.kind === "refund"
                ? t.reason === "eligible"
                  ? tr
                    ? "İadeyi onayla"
                    : "Approve refund"
                  : tr
                    ? "İadeyi reddet"
                    : "Deny refund"
                : t.kind === "goodwill"
                  ? tr
                    ? `Telafi · ${t.validDays ?? 0} gün`
                    : `Goodwill · ${t.validDays ?? 0} ${t.validDays === 1 ? "day" : "days"}`
                  : tr
                    ? "Kullanım düzeltmesi"
                    : "Usage correction"}{" "}
              · {price(t.kind === "refund" ? t.amount / 100 : Number(t.amountUSD))}
            </p>
            {t.kind === "refund" && t.reason === "eligible" && (
              <p>
                {tr
                  ? "İade ilk ödeme yöntemine yapılacak."
                  : "The refund will go to the original payment method."}
              </p>
            )}
            {t.kind !== "refund" && (
              <p>
                {t.kind === "goodwill"
                  ? tr
                    ? "Kullanım kredisi eklenir. Plan değişmez."
                    : "Adds usage credit. The plan stays unchanged."
                  : tr
                    ? "Hatalı kesinti ilk bakiyeye geri yüklenir. Plan değişmez."
                    : "Restores the overcharge to the original balance. The plan stays unchanged."}
              </p>
            )}
            <p>
              {tr ? "Referans" : "Reference"} ·{" "}
              <code>{t.kind === "refund" ? t.order : t.reference}</code>
            </p>
            <button type="button" onClick={reset}>
              {tr ? "Vazgeç" : "Cancel"}
            </button>
            <button type="button" onClick={() => void invoke(pending)}>
              {tr ? "Kararı kaydet" : "Record decision"}
            </button>
          </div>
        )}
      </fieldset>
    </details>
  );
}
export function FinancialDesk(props: Props) {
  const { user, tr } = props;
  const rows = user.resources.filter(
    (r) =>
      user.finance?.includes(r.id) &&
      r.permissions.some((p) => ["refund", "goodwill", "correction"].includes(p)),
  );
  if (!rows.length) return null;
  return (
    <section>
      <h2>{tr ? "İadeler ve düzeltmeler" : "Refunds and adjustments"}</h2>
      <p>
        {tr
          ? "Kararlar deneme hesabına kaydedilir. Gerçek ödeme yapılmaz."
          : "Decisions affect the test account. No real payments are made."}
      </p>
      {!props.why && (
        <p>{tr ? "Önce işlem gerekçesini seçin." : "Choose a reason for action first."}</p>
      )}
      {rows.map((row) => (
        <Desk {...props} row={row} key={`${user.actor}-${user.revision}-${row.id}-${props.why}`} />
      ))}
    </section>
  );
}
