import { type Finance, financeReply, type StaffView, staffAction } from "@portal/contracts/staff";
import { useState } from "react";

type Props = Readonly<{
  user: StaffView;
  tr: boolean;
  busy: boolean;
  refresh: (input: Finance, message: string, read: boolean) => Promise<unknown>;
}>;
type Snapshot = {
  order: string;
  amount: number;
  expected: number;
  filed: number;
  blocked: boolean;
  waiting: boolean;
};
type Row = StaffView["resources"][number];

function Desk({ user, tr, busy, refresh, row }: { row: Row } & Props) {
  const [review, setReview] = useState<Snapshot>();
  const [pending, setPending] = useState<Finance>();
  const [invalid, setInvalid] = useState(false);
  const allows = (k: "goodwill" | "refund" | "correction") => row.permissions.includes(k);
  if (!allows("goodwill") && !allows("refund") && !allows("correction")) return null;
  const price = (x: number) =>
    new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 7,
    }).format(x);
  async function invoke(c: Finance) {
    const view = c.task.kind === "inspect";
    const response = financeReply.safeParse(
      await refresh(c, view ? "" : tr ? "Karar kaydedildi." : "Decision recorded.", false),
    );
    setPending(undefined);
    setReview(response.success && "order" in response.data ? response.data : undefined);
  }
  function prepare(task: Finance["task"]) {
    const c: Finance = {
      action: "finance",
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
  }
  const t = pending?.task;
  return (
    <details
      onToggle={(e) => {
        if (!e.currentTarget.open) reset();
      }}
    >
      <summary>{row.label}</summary>
      <fieldset disabled={busy} onChange={reset}>
        {allows("refund") && (
          <form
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
        {review && !pending && (
          <div>
            <p>
              {price(review.amount / 100)} ·{" "}
              {new Date(review.filed).toLocaleString(tr ? "tr-TR" : "en-US")}
            </p>
            {review.blocked && (
              <p>
                {tr
                  ? "Kullanım veya ödeme durumu onaya uygun değil."
                  : "Usage or payment status prevents approval."}
              </p>
            )}
            {(["eligible", "ineligible"] as const).map((reason) => (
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
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  const reference = String(form.get("reference")).trim();
                  const [whole, part = ""] = String(form.get("amount")).split(/[.,]/);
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
                  USD
                  <input
                    name="amount"
                    required
                    pattern={
                      kind === "correction" ? "[0-9]+([.,][0-9]{1,7})?" : "[0-9]+([.,][0-9]{1,6})?"
                    }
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
        {pending && t && t.kind !== "inspect" && (
          <div>
            <p>
              {row.label} ·{" "}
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
                    ? `Telafi · ${t.validDays} gün`
                    : `Goodwill · ${t.validDays} days`
                  : tr
                    ? "Kullanım düzeltmesi"
                    : "Usage correction"}{" "}
              · {price(t.kind === "refund" ? t.amount / 100 : Number(t.amountUSD))}
            </p>
            <code>{t.kind === "refund" ? t.order : t.reference}</code>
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
      {rows.map((row) => (
        <Desk {...props} row={row} key={`${user.actor}-${user.revision}-${row.id}`} />
      ))}
    </section>
  );
}
