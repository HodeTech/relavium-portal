import { workspaceError } from "@portal/contracts/access";
import {
  type Finance,
  type FinanceStatus,
  financeReply,
  financeStatusReply,
  role,
  type StaffView,
  staffAction,
} from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { Decision, Instruction, Marker, useFinance } from "./finance-recovery.ts";
import { reasonLabel } from "./management-reason.ts";

export { useFinance } from "./finance-recovery.ts";

import "./finance.css";

type Props = Readonly<{
  user: StaffView;
  target: string;
  recovery: ReturnType<typeof useFinance>;
  inspect?: { resource: string; order: string } | undefined;
  tr: boolean;
  busy: boolean;
  why: Finance["why"] | undefined;
  refresh: (input: Finance | FinanceStatus, message: string, read: boolean) => Promise<unknown>;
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
          timeZone: "UTC",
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
}: Readonly<{
  row: Row;
  tr: boolean;
  t: Decision;
  price: (amount: number) => string;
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
    </div>
  );
}

function Notice({ status, tr }: Readonly<{ status: Status; tr: boolean }>) {
  const text = {
    refused: [
      "Action refused. Review current permissions and details before starting a new review.",
      "İşlem reddedildi. Yeni bir incelemeden önce yetkileri ve güncel bilgileri kontrol edin.",
    ],
    recorded: ["Decision recorded.", "Karar kaydedildi."],
    inspection: [
      "Inspection unavailable. Check this order and your access before inspecting again.",
      "Talep incelenemedi. Tekrar incelemeden önce siparişi ve yetkilerinizi kontrol edin.",
    ],
    storage: [
      "Decision ID could not be secured in this tab. Refresh and reconcile any pending decision before continuing.",
      "Karar kimliği bu sekmede saklanamadı. Devam etmeden önce sayfayı yenileyip bekleyen kararı kayıtlardan doğrulayın.",
    ],
    unavailable: [
      "Receipt unavailable. Check this same decision again before continuing.",
      "Karar kaydına ulaşılamadı. Devam etmeden önce aynı kararı tekrar kontrol edin.",
    ],
    unknown: [
      "No receipt or refusal found. The result is still unconfirmed.",
      "Kayıt veya ret bulunamadı. Sonuç hâlâ doğrulanamadı.",
    ],
  } as const;
  return <p role={status === "recorded" ? "status" : "alert"}>{text[status][tr ? 1 : 0]}</p>;
}
type Status = "recorded" | "refused" | "inspection" | "storage" | "unavailable" | "unknown";
function kindLabel(kind: FinanceStatus["kind"], tr: boolean) {
  if (kind === "refund") return localize(tr, "Refund review", "İade incelemesi");
  if (kind === "correction") return localize(tr, "Usage correction", "Kullanım düzeltmesi");
  return localize(tr, "Goodwill credit", "Telafi kredisi");
}
const refundStates = {
  withdrawn: ["Refund request withdrawn by the customer.", "Müşteri iade talebini geri çekti."],
  denied: ["Refund request denied.", "İade talebi reddedildi."],
  approved: ["Refund approved.", "İade onaylandı."],
  submitted: ["Refund submitted for payment.", "İade ödemeye iletildi."],
  failed: ["Refund payment failed.", "İade ödemesi başarısız oldu."],
  posted: ["Refund payment posted.", "İade ödemesi kaydedildi."],
  pending: [
    "The request is still open. Inspect it again before deciding.",
    "Talep açık. Karar vermeden önce tekrar inceleyin.",
  ],
  unavailable: [
    "Current request status unavailable. Inspect the order again.",
    "Güncel talep durumuna ulaşılamadı. Siparişi tekrar inceleyin.",
  ],
} as const;
type Receipt = {
  marker: Marker;
  task: Decision | undefined;
  refund?: keyof typeof refundStates;
};

function Adjustment({
  kind,
  hidden,
  tr,
  prepare,
}: Readonly<{
  kind: "correction" | "goodwill";
  hidden: boolean;
  tr: boolean;
  prepare: (task: Decision) => void;
}>) {
  const [errors, setErrors] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const credit = kind === "goodwill";
  const precision = credit ? 6 : 7;
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const hints: Record<string, string> = {
    reference: t(
      "Enter the complete UUID including hyphens.",
      "Tireler dahil UUID'nin tamamını girin.",
    ),
    amount: t(
      `Enter a positive USD amount below 10,000,000 with up to ${precision} decimal places.`,
      `10.000.000 USD’den küçük, pozitif ve en çok ${precision} ondalık basamaklı tutar girin.`,
    ),
    days: t("Enter 1 to 3,650 whole days.", "1 ile 3.650 arasında tam gün girin."),
  };
  const props = (key: string) => ({
    name: key,
    required: true,
    "aria-invalid": errors.includes(key),
    "aria-describedby": `${kind}-${key}`,
  });
  const hint = (key: string) => (
    <small className={errors.includes(key) ? "field-error" : undefined} id={`${kind}-${key}`}>
      {hints[key]}
    </small>
  );
  function parse(form: HTMLFormElement) {
    const data = new FormData(form);
    const reference = field(data, "reference");
    const amount = field(data, "amount");
    const [whole, part = ""] = amount.split(t(".", ","));
    const validDays = Number(data.get("days"));
    const problems: string[] = [];
    if (!role.shape.id.safeParse(reference).success) problems.push("reference");
    if (
      !new RegExp(`^(0|[1-9][0-9]{0,6})([${t(".", ",")}][0-9]{1,${precision}})?$`).test(amount) ||
      Number(amount.replace(",", ".")) <= 0
    )
      problems.push("amount");
    if (credit && (!Number.isInteger(validDays) || validDays < 1 || validDays > 3650))
      problems.push("days");
    setErrors(problems);
    return {
      reference,
      validDays,
      amountUSD: `${whole}.${part.padEnd(6, "0")}`,
      first: problems[0],
    };
  }
  return (
    <form
      className="adjustment"
      noValidate
      hidden={hidden}
      data-finance-kind={kind}
      data-unsaved={dirty}
      onChange={(e) => {
        setDirty(true);
        if (errors.length) parse(e.currentTarget);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const { first, reference, amountUSD, validDays } = parse(e.currentTarget);
        if (first) {
          e.currentTarget.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
          return;
        }
        prepare(
          credit
            ? { kind: "goodwill", amountUSD, reference, reason: "service-recovery", validDays }
            : { kind: "correction", amountUSD, reference, reason: "meter-error" },
        );
      }}
    >
      <h3>{kindLabel(kind, tr)}</h3>
      {errors.length > 0 && (
        <p role="alert" className="error">
          {errors.map((key) => hints[key]).join(" ")}
        </p>
      )}
      <label>
        {credit
          ? t("Service recovery ID", "Telafi kaydı kimliği")
          : t("Verified error ID", "Doğrulanmış hata kimliği")}
        <input {...props("reference")} autoComplete="off" />
      </label>
      {hint("reference")}
      <label>
        {t("USD (decimal point)", "USD (ondalık virgül)")}
        <input {...props("amount")} inputMode="decimal" autoComplete="off" />
      </label>
      {hint("amount")}
      {credit && (
        <>
          <label>
            {t("Valid days", "Geçerlilik (gün)")}
            <input {...props("days")} type="number" defaultValue="30" min="1" max="3650" />
          </label>
          {hint("days")}
        </>
      )}
      <button type="submit">
        {credit
          ? t("Review goodwill", "Telafi kredisini incele")
          : t("Review correction", "Düzeltmeyi incele")}
      </button>
    </form>
  );
}

function Desk({
  user,
  tr,
  busy,
  refresh,
  row,
  why,
  recovery,
  inspect,
}: Readonly<{ row: Row }> & Props) {
  const [review, setReview] = useState<Snapshot>();
  const [cleared, setCleared] = useState({ correction: 0, goodwill: 0 });
  const [draft, setDraft] = useState<Instruction>();
  const [invalid, setInvalid] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<Status>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [sending, setSending] = useState(false);
  const pending = recovery.pending.find(({ marker }) => marker.resource === row.id);
  const focused = useRef<string>("");
  const prompt = useRef<HTMLHeadingElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const order = useRef<HTMLInputElement>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const handedOff = useRef<Props["inspect"]>(undefined);
  const origin = useRef<HTMLElement | null>(null);
  const allows = (k: FinanceStatus["kind"]) => row.permissions.includes(k);
  const price = (x: number) =>
    new Intl.NumberFormat(localize(tr, "en-US", "tr-TR"), {
      style: "currency",
      currency: "USD",
      currencyDisplay: "code",
      maximumFractionDigits: 7,
    }).format(x);

  const reset = useCallback(() => {
    setReview(undefined);
    setDraft(undefined);
    setInvalid(false);
    setStatus(undefined);
    setReceipt(undefined);
  }, []);
  useLayoutEffect(() => {
    if (draft) prompt.current?.focus();
  }, [draft]);
  const message = (pending?.marker.decisionId ?? "") + (status ?? "");
  useLayoutEffect(() => {
    if (busy || sending) return;
    if (message && message !== focused.current) outcome.current?.focus();
    focused.current = message;
  }, [busy, sending, message]);
  const pendingId = pending?.marker.decisionId;
  useLayoutEffect(() => {
    if (inspect?.resource !== row.id || handedOff.current === inspect) return;
    if (pendingId) {
      handedOff.current = inspect;
      outcome.current?.focus();
      return;
    }
    // Reset the staged decision first so React can re-enable the order input.
    if (draft || dirty) {
      if (
        !window.confirm(
          localize(
            tr,
            "Discard the current order entry or decision review and inspect the selected order?",
            "Geçerli sipariş girişinden veya karar incelemesinden vazgeçip seçilen sipariş incelensin mi?",
          ),
        )
      ) {
        handedOff.current = inspect;
        (draft ? prompt.current : order.current)?.focus();
        return;
      }
      reset();
      setDirty(false);
      const kind = draft?.task.kind;
      if (kind && kind !== "refund") setCleared((prior) => ({ ...prior, [kind]: prior[kind] + 1 }));
      return;
    }
    if (!order.current || !disclosure.current) return;
    handedOff.current = inspect;
    reset();
    disclosure.current.open = true;
    order.current.value = inspect.order;
    order.current.focus();
  }, [inspect, row.id, reset, draft, dirty, pendingId, tr]);

  async function inspectOrder(c: Finance) {
    const response = financeReply.safeParse(await refresh(c, "", false));
    if (response.success && "expected" in response.data) setReview(response.data);
    else setStatus("inspection");
  }
  async function finish(marker: Marker, result: "recorded" | "refused", original?: Instruction) {
    if (!recovery.settle(marker)) {
      setStatus("storage");
      return;
    }
    const task = original?.task;
    setStatus(result);
    setReceipt({ marker, task });
    if (result !== "refused" || !original || task?.kind !== "refund") return;
    // Recover the latest scoped case separately from the immutable refusal.
    // A failed inspection never removes or reverses that refusal.
    const raw = await refresh(
      {
        action: "finance",
        actor: user.actor,
        revision: user.revision,
        resource: row.id,
        why: original.why,
        decisionId: crypto.randomUUID(),
        task: { kind: "inspect", order: task.order, includeClosed: true },
      },
      "",
      false,
    );
    const latest = financeReply.safeParse(raw).data;
    const refund =
      latest && "order" in latest && latest.order === task.order
        ? "closed" in latest
          ? latest.closed
          : "pending"
        : "unavailable";
    setReceipt({ marker, task, refund });
  }
  async function check(marker: Marker, original?: Instruction) {
    const { kind, resource, decisionId } = marker;
    const { actor, revision } = user;
    setStatus(undefined);
    const raw = await refresh(
      { action: "finance-status", actor, revision, resource, decisionId, kind },
      "",
      false,
    );
    const result = financeStatusReply.safeParse(raw).data;
    if (
      !result ||
      result.actor !== actor ||
      result.resource !== resource ||
      result.kind !== kind ||
      result.decisionId !== decisionId
    )
      setStatus("unavailable");
    else if (result.state === "unknown") setStatus("unknown");
    else await finish(marker, result.state, original);
  }
  async function commit(c: Instruction, existing?: Marker) {
    if (busy || c.why !== why || c.revision !== user.revision || !allows(c.task.kind)) return;
    // Reserving a decision replaces the financial forms and invalidates the
    // account review. Exclude only the form and confirmation being submitted.
    if (
      document.querySelector(`[data-unsaved="true"]:not([data-finance-kind="${c.task.kind}"])`) &&
      !window.confirm(
        localize(
          tr,
          "Discard unsaved changes in the other forms on this account and submit this decision?",
          "Bu hesabın diğer formlarındaki kaydedilmemiş değişiklikler silinip bu karar gönderilsin mi?",
        ),
      )
    )
      return;
    const marker = recovery.reserve(c, existing);
    if (!marker) {
      setStatus("storage");
      return;
    }
    reset();
    setDirty(false);
    setSending(true);
    const raw = await refresh(c, "", false);
    const response = financeReply.safeParse(raw).data;
    if (response && "recorded" in response) await finish(marker, "recorded", c);
    // A rejection on a retry need not describe the first submission.
    else if (workspaceError.safeParse(raw).data?.error === "conflict") await check(marker, c);
    setSending(false);
  }
  function prepare(task: Finance["task"]) {
    if (!why || busy) return;
    setStatus(undefined);
    setReceipt(undefined);
    if (task.kind !== "refund") setReview(undefined);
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
    if (!ok && task.kind === "inspect") order.current?.focus();
    if (!ok) return;
    if (task.kind === "inspect") {
      setDirty(false);
      void inspectOrder(c);
    } else if (task.kind !== "dismiss") {
      origin.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDraft({ ...c, task });
    }
  }
  const t = draft?.task;
  const intent = pending?.intent;
  return (
    <>
      <div ref={outcome} tabIndex={-1} className="finance-outcome">
        {status && <Notice status={status} tr={tr} />}
        {receipt && allows(receipt.marker.kind) && receipt.marker.resource === row.id && (
          <div className="finance-receipt">
            <p>
              {row.label} · <code>{row.id}</code>
            </p>
            <p>
              {receipt.task ? decisionLabel(receipt.task, tr) : kindLabel(receipt.marker.kind, tr)}
              {receipt.task && (
                <>
                  {" "}
                  ·{" "}
                  {price(
                    receipt.task.kind === "refund"
                      ? receipt.task.amount / 100
                      : Number(receipt.task.amountUSD),
                  )}
                </>
              )}
            </p>
            <p>
              {localize(tr, "Decision ID", "Karar kimliği")} ·{" "}
              <code>{receipt.marker.decisionId}</code>
            </p>
            {receipt.refund && <p role="status">{refundStates[receipt.refund][tr ? 1 : 0]}</p>}
          </div>
        )}
        {pending && (
          <>
            <p role={sending ? "status" : "alert"}>
              {sending
                ? localize(tr, "Submitting decision…", "Karar gönderiliyor…")
                : localize(tr, "Decision unconfirmed", "Karar doğrulanamadı")}{" "}
              · {kindLabel(pending.marker.kind, tr)} · {row.label} · <code>{row.id}</code>
            </p>
            <p>
              {localize(tr, "Decision ID", "Karar kimliği")} ·{" "}
              <code>{pending.marker.decisionId}</code>
            </p>
            {intent && (
              <div>
                <h3>{localize(tr, "Original decision", "İlk karar")}</h3>
                <Confirmation row={row} tr={tr} t={intent.task} price={price} />
                <p>
                  {localize(tr, "Original reason", "İlk gerekçe")} · {reasonLabel(intent.why, tr)}
                </p>
              </div>
            )}
            <button
              type="button"
              disabled={busy || sending}
              onClick={() => void check(pending.marker, intent)}
            >
              {localize(tr, "Check decision status", "Karar durumunu kontrol et")}
            </button>
            {(!intent || intent.revision !== user.revision) && (
              <p>
                {localize(
                  tr,
                  "Only a receipt check is available. If unconfirmed, ask an authorized reviewer to reconcile this decision ID with the original records before continuing.",
                  "Yalnızca karar kaydını kontrol edebilirsiniz. Sonuç doğrulanamazsa devam etmeden önce yetkili bir inceleyiciyle bu karar kimliğini asıl kayıtlardan doğrulayın.",
                )}
              </p>
            )}
            {intent && intent.revision === user.revision && status === "unknown" && (
              <>
                <p>
                  {localize(
                    tr,
                    "Retrying may apply this decision now. Select the original reason to retry.",
                    "Yeniden denerseniz bu karar şimdi uygulanabilir. Yeniden denemek için ilk gerekçeyi seçin.",
                  )}
                </p>
                <button
                  type="button"
                  disabled={busy || why !== intent.why}
                  onClick={() => void commit(intent, pending.marker)}
                >
                  {localize(tr, "Retry original decision", "İlk kararı yeniden dene")}
                </button>
              </>
            )}
          </>
        )}
      </div>
      {!pending && (
        <details
          ref={disclosure}
          onToggle={(e) => {
            if (!e.currentTarget.open) reset();
          }}
        >
          <summary>{row.label}</summary>
          <fieldset disabled={busy || !why || status === "storage"}>
            {allows("refund") && (
              <form
                noValidate
                data-finance-kind="refund"
                data-unsaved={dirty}
                onChange={() => {
                  setDirty(true);
                  reset();
                }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const order = field(new FormData(e.currentTarget), "order");
                  prepare({ kind: "inspect", order });
                }}
              >
                <label>
                  {localize(tr, "Order ID", "Ödeme kaydı kimliği")}
                  <input
                    ref={order}
                    name="order"
                    required
                    autoComplete="off"
                    disabled={!!draft}
                    aria-invalid={invalid}
                    aria-describedby="finance-id"
                  />
                </label>
                <small
                  id="finance-id"
                  role={invalid ? "alert" : undefined}
                  className={invalid ? "field-error" : undefined}
                >
                  {localize(
                    tr,
                    "Enter the order UUID including hyphens.",
                    "Tireler dahil sipariş UUID’sini girin.",
                  )}
                </small>
                <button type="submit" disabled={!!draft}>
                  {localize(tr, "Inspect request", "Talebi incele")}
                </button>
              </form>
            )}
            {review && (!t || t.kind === "refund") && (
              <>
                <ReviewSummary
                  row={row}
                  tr={tr}
                  review={review}
                  amount={price(review.amount / 100)}
                />
                {!draft &&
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
            {draft && (
              <div
                className="finance-confirm"
                data-unsaved="true"
                data-finance-kind={draft.task.kind}
              >
                <h3 ref={prompt} tabIndex={-1}>
                  {localize(tr, "Confirm decision", "Kararı onayla")}
                </h3>
                <Confirmation row={row} tr={tr} t={draft.task} price={price} />
                <p>{reasonLabel(draft.why, tr)}</p>
                <div className="actions">
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(undefined);
                      const original = origin.current;
                      requestAnimationFrame(() => {
                        if (original?.isConnected) original.focus();
                        else order.current?.focus();
                      });
                    }}
                  >
                    {localize(tr, "Cancel", "Vazgeç")}
                  </button>
                  <button className="primary" type="button" onClick={() => void commit(draft)}>
                    {localize(tr, "Record decision", "Kararı kaydet")}
                  </button>
                </div>
              </div>
            )}
            {(["correction", "goodwill"] as const).map(
              (kind) =>
                allows(kind) && (
                  <Adjustment
                    key={kind + cleared[kind]}
                    kind={kind}
                    hidden={!!draft}
                    tr={tr}
                    prepare={prepare}
                  />
                ),
            )}
          </fieldset>
        </details>
      )}
    </>
  );
}
export function FinancialDesk(props: Props) {
  const { user, tr, target, recovery } = props;
  const row = user.resources.find(
    (r) =>
      r.id === target &&
      user.finance?.includes(r.id) &&
      r.permissions.some((p) => ["refund", "goodwill", "correction"].includes(p)),
  );
  const others = recovery.pending.filter(({ marker }) => marker.resource !== target);
  if (!row && !others.length) return null;
  return (
    <section className="finance">
      <h2>{localize(tr, "Refunds and adjustments", "İadeler ve düzeltmeler")}</h2>
      <p>
        {localize(
          tr,
          "Decisions affect the test account. No real payments are made.",
          "Kararlar deneme hesabına kaydedilir. Gerçek ödeme yapılmaz.",
        )}
      </p>
      {others.map(({ marker }) => (
        <p role="status" key={marker.decisionId}>
          {localize(
            tr,
            "Decision unconfirmed. Select the original account to check its receipt.",
            "Karar doğrulanamadı. Kaydı kontrol etmek için ilk hesabı seçin.",
          )}{" "}
          {kindLabel(marker.kind, tr)} ·{" "}
          {user.resources.find((r) => r.id === marker.resource)?.label} ·{" "}
          <code>{marker.resource}</code>
        </p>
      ))}
      {recovery.failed && <Notice tr={tr} status="storage" />}
      {row && !props.why && (
        <p>{localize(tr, "Choose a reason for action first.", "Önce işlem gerekçesini seçin.")}</p>
      )}
      {row && !recovery.loading && !recovery.failed && (
        <Desk {...props} row={row} key={`${user.actor}-${user.revision}-${row.id}-${props.why}`} />
      )}
    </section>
  );
}
