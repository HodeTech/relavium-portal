import { workspaceError } from "@portal/contracts/access";
import { type Finance, financeReply, type StaffView, staffAction } from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { useState } from "react";
import "./finance.css";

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

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

type Decision = Exclude<Finance["task"], { kind: "inspect" | "dismiss" }>;
function decisionLabel(task: Decision, tr: boolean) {
  switch (task.kind) {
    case "refund":
      return task.reason === "eligible"
        ? localize(tr, "Approve refund", "İadeyi onayla")
        : localize(tr, "Deny refund", "İadeyi reddet");
    case "goodwill": {
      const days = task.validDays ?? 30;
      const unit = days === 1 ? "day" : "days";
      return localize(tr, `Goodwill · ${days} ${unit}`, `Telafi · ${days} gün`);
    }
    case "correction":
      return localize(tr, "Usage correction", "Kullanım düzeltmesi");
  }
}
function ReviewSummary({
  row,
  review,
  tr,
  amount,
}: Readonly<{ row: Row; review: Snapshot; tr: boolean; amount: string }>) {
  return (
    <output className="finance-review" aria-atomic="true">
      <span>
        {localize(tr, "Account", "Hesap")} · {row.label} · <code>{row.id}</code>
      </span>
      <span>
        {localize(tr, "Order", "Sipariş")} · <code>{review.order}</code> ·{" "}
        {localize(tr, "Revision", "Sürüm")} {review.expected}
      </span>
      <span>
        {localize(tr, "Current plan", "Mevcut plan")} · {review.plan}
      </span>
      <span>
        {localize(tr, "Requested amount", "Talep tutarı")} · {amount} ·{" "}
        {localize(tr, "Filed", "Başvuru")} ·{" "}
        {new Date(review.filed).toLocaleString(localize(tr, "en-US", "tr-TR"), {
          dateStyle: "medium",
          timeStyle: "long",
        })}
      </span>
      {review.waiting && (
        <span>
          {localize(
            tr,
            "Usage or payment is pending. Inspect the request again when the hold clears before making a decision.",
            "Kullanım veya ödeme sonucu bekleniyor. Karar vermeden önce talebi tekrar inceleyin.",
          )}
        </span>
      )}
      {review.blocked && (
        <span>
          {localize(
            tr,
            "Usage or payment status prevents approval.",
            "Kullanım veya ödeme durumu onaya uygun değil.",
          )}
        </span>
      )}
      <span>
        {review.subscription
          ? localize(
              tr,
              `Approval ends this subscription and leaves Free. Denial leaves any remaining allowances on ${review.restoredPlan}.`,
              `Onaylanan iadede ilgili abonelik sona erer ve plan Free olur. Reddedilirse kalan haklar ${review.restoredPlan} planında kullanılabilir.`,
            )
          : localize(
              tr,
              "Approval removes this top-up. Denial releases the refund hold on remaining funds.",
              "Onay bu yüklemeyi bakiyeden düşer. Ret, kalan bakiye üzerindeki iade kısıtını kaldırır.",
            )}
      </span>
    </output>
  );
}

function Confirmation({
  row,
  tr,
  t,
  price,
  reset,
  commit,
}: Readonly<{
  row: Row;
  tr: boolean;
  t: Decision;
  price: (amount: number) => string;
  reset: () => void;
  commit: () => void;
}>) {
  return (
    <div>
      <p>
        {localize(tr, "Account", "Hesap")} · {row.label} · <code>{row.id}</code>
      </p>
      <p>
        {decisionLabel(t, tr)} · {price(t.kind === "refund" ? t.amount / 100 : Number(t.amountUSD))}
      </p>
      {t.kind === "refund" && t.reason === "eligible" && (
        <p>
          {localize(
            tr,
            "The refund will go to the original payment method.",
            "İade ilk ödeme yöntemine yapılacak.",
          )}
        </p>
      )}
      {t.kind !== "refund" && (
        <p>
          {t.kind === "goodwill"
            ? localize(
                tr,
                "Adds usage credit. The plan stays unchanged.",
                "Kullanım kredisi eklenir. Plan değişmez.",
              )
            : localize(
                tr,
                "Restores the overcharge to the original balance. The plan stays unchanged.",
                "Hatalı kesinti ilk bakiyeye geri yüklenir. Plan değişmez.",
              )}
        </p>
      )}
      <p>
        {localize(tr, "Reference", "Referans")} ·{" "}
        <code>{t.kind === "refund" ? t.order : t.reference}</code>
      </p>
      <button type="button" onClick={reset}>
        {localize(tr, "Cancel", "Vazgeç")}
      </button>
      <button type="button" onClick={commit}>
        {localize(tr, "Record decision", "Kararı kaydet")}
      </button>
    </div>
  );
}

function Desk({ user, tr, busy, refresh, row, why }: Readonly<{ row: Row }> & Props) {
  const [review, setReview] = useState<Snapshot>();
  const [pending, setPending] = useState<Finance>();
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<"refused" | "unknown">();
  const allows = (k: "goodwill" | "refund" | "correction") => row.permissions.includes(k);
  if (!allows("goodwill") && !allows("refund") && !allows("correction")) return null;
  const price = (x: number) =>
    new Intl.NumberFormat(localize(tr, "en-US", "tr-TR"), {
      style: "currency",
      currency: "USD",
      currencyDisplay: "code",
      maximumFractionDigits: 7,
    }).format(x);
  async function invoke(c: Finance) {
    setFailure(undefined);
    const view = c.task.kind === "inspect";
    const raw = await refresh(
      c,
      view ? "" : localize(tr, "Decision recorded.", "Karar kaydedildi."),
      false,
    );
    const response = financeReply.safeParse(raw);
    if (!response.success) {
      const reason = workspaceError.safeParse(raw).data?.error;
      if (reason === "denied" || reason === "conflict" || reason === "invalid") {
        reset();
        setFailure("refused");
      } else setFailure("unknown");
      return;
    }
    setPending(undefined);
    setReview("order" in response.data ? response.data : undefined);
  }
  function prepare(task: Finance["task"]) {
    if (!why || busy) return;
    setFailure(undefined);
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
    setFailure(undefined);
  }
  const t = pending?.task;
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
              const order = field(new FormData(e.currentTarget), "order");
              prepare({ kind: "inspect", order });
            }}
          >
            <label>
              {localize(tr, "Order ID", "Ödeme kaydı kimliği")}
              <input name="order" required autoComplete="off" />
            </label>
            <button type="submit">{localize(tr, "Inspect request", "Talebi incele")}</button>
          </form>
        )}
        {review && (!t || t.kind === "refund") && (
          <>
            <ReviewSummary row={row} tr={tr} review={review} amount={price(review.amount / 100)} />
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
                    ? localize(tr, "Approve eligible request", "Uygun, onayla")
                    : localize(tr, "Deny ineligible request", "Uygun değil, reddet")}
                </button>
              ))}
          </>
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
                  const reference = field(form, "reference");
                  const [whole, part = ""] = field(form, "amount").split(localize(tr, ".", ","));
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
                    ? localize(tr, "Verified error ID", "Doğrulanmış hata kimliği")
                    : localize(tr, "Service recovery ID", "Telafi kaydı kimliği")}
                  <input name="reference" required autoComplete="off" />
                </label>
                <label>
                  {localize(tr, "USD (decimal point)", "USD (ondalık virgül)")}
                  <input
                    name="amount"
                    required
                    pattern={`[0-9]+([${localize(tr, ".", ",")}][0-9]{1,${kind === "correction" ? 7 : 6}})?`}
                    inputMode="decimal"
                  />
                </label>
                {kind === "goodwill" && (
                  <label>
                    {localize(tr, "Valid days", "Geçerlilik (gün)")}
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
                    ? localize(tr, "Review correction", "Düzeltmeyi incele")
                    : localize(tr, "Review goodwill", "Telafi kredisini incele")}
                </button>
              </form>
            ),
        )}
        {invalid && (
          <p role="alert">
            {localize(tr, "Check the ID and amount.", "Kimliği ve tutarı kontrol edin.")}
          </p>
        )}
        {failure === "refused" && (
          <p role="alert">
            {localize(
              tr,
              "Action refused. Check your permissions and review the current details before trying again.",
              "İşlem reddedildi. Tekrar denemeden önce yetkilerinizi ve güncel bilgileri kontrol edin.",
            )}
          </p>
        )}
        {failure === "unknown" && (
          <p role="alert">
            {localize(
              tr,
              "The result is unconfirmed. Inspect the request again or check the same decision.",
              "Sonuç doğrulanamadı. Talebi yeniden inceleyin veya aynı kararı kontrol edin.",
            )}
          </p>
        )}
        {pending && t && t.kind !== "inspect" && t.kind !== "dismiss" && (
          <Confirmation
            row={row}
            tr={tr}
            t={t}
            price={price}
            reset={reset}
            commit={() => void invoke(pending)}
          />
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
      <h2>{localize(tr, "Refunds and adjustments", "İadeler ve düzeltmeler")}</h2>
      <p>
        {localize(
          tr,
          "Decisions affect the test account. No real payments are made.",
          "Kararlar deneme hesabına kaydedilir. Gerçek ödeme yapılmaz.",
        )}
      </p>
      {!props.why && (
        <p>{localize(tr, "Choose a reason for action first.", "Önce işlem gerekçesini seçin.")}</p>
      )}
      {rows.map((row) => (
        <Desk {...props} row={row} key={`${user.actor}-${user.revision}-${row.id}-${props.why}`} />
      ))}
    </section>
  );
}
