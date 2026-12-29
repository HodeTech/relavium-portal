import { charge, immediate, type Subscription } from "@portal/contracts/checkout";
import { useRef, useState } from "react";
import { Icon } from "./art.tsx";
import { type Actions, type Command, localize, Price, planTerms } from "./checkout-ui.tsx";
import { itemName, renewalInfo, retryDates, Sheet, when } from "./payments.tsx";

type Decision = "cancel" | "resume" | Subscription | null;
function reviewCodes(codes: string[]) {
  if (!codes.length) return {};
  return { help: "code-help", selection: { codes } };
}
export function Choices({
  data,
  tr,
  busy,
  run,
  blocked,
  item,
  select,
  codes,
}: Actions & {
  blocked: boolean;
  item: Subscription;
  select: (d: Decision) => void;
  codes: string[];
}) {
  const paid = data.subscription;
  const promotion = reviewCodes(codes);
  if (!paid)
    return (
      <button
        type="button"
        disabled={blocked || busy}
        aria-describedby={[`terms-${item.plan}`, promotion.help].filter(Boolean).join(" ")}
        onClick={() => void run({ kind: "preview", item, ...promotion.selection })}
      >
        {tr ? `${item.plan} planını incele` : `Review ${item.plan}`}
      </button>
    );
  if (paid.item.plan === item.plan && paid.item.months === item.months) {
    if (data.retryUntil || data.termPaused) return null;
    if ((paid.release?.number ?? 0) !== data.catalog[item.plan].number) {
      return !paid.active && !paid.cancelled && !paid.next ? (
        <button
          type="button"
          aria-describedby={`terms-${item.plan}`}
          disabled={blocked || busy}
          onClick={() => select(null)}
        >
          {localize(tr, "Review new terms", "Yeni koşulları incele")}
        </button>
      ) : (
        <strong className="current-choice">
          {localize(tr, "Updated terms", "Güncellenen koşullar")}
        </strong>
      );
    }
    return (
      <strong className="current-choice">
        <Icon name="check" size={16} />
        {localize(tr, "Current plan", "Mevcut plan")}
      </strong>
    );
  }
  return (
    <div className="order-actions">
      {data.pendingCase?.basis && immediate(paid.item, item) && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            data.pendingCase && void run({ kind: "return", order: data.pendingCase.order })
          }
        >
          {tr ? "Yükseltmeleri karşılaştır" : "Compare upgrades"} · {itemName(item, tr)}
        </button>
      )}
      {immediate(paid.item, item) && (
        <button
          type="button"
          disabled={blocked || busy}
          aria-label={`${tr ? "Yükseltmeyi incele" : "Review upgrade"} · ${itemName(item, tr)}`}
          aria-describedby={`terms-${item.plan}`}
          onClick={() => void run({ kind: "change", item })}
        >
          {tr ? "Yükseltmeyi incele" : "Review upgrade"}
        </button>
      )}
      <button
        type="button"
        disabled={blocked || busy || paid.cancelled}
        aria-label={`${tr ? "Dönem sonu değişikliğini incele" : "Review change at renewal"} · ${itemName(item, tr)}`}
        aria-describedby={`terms-${item.plan}`}
        onClick={() => select(item)}
      >
        {tr ? "Dönem sonu değişikliğini incele" : "Review change at renewal"}
      </button>
    </div>
  );
}
export function useSchedule(stamp: string) {
  const [draft, setDraft] = useState<{ choice: Decision; stamp: string }>();
  const trigger = useRef<HTMLElement | null>(null);
  return {
    decision: draft?.stamp === stamp ? draft.choice : undefined,
    select: (choice: Decision) => {
      trigger.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDraft({ choice, stamp });
    },
    close: () => {
      setDraft(undefined);
      requestAnimationFrame(() => {
        const target = trigger.current;
        (target?.isConnected ? target : document.querySelector<HTMLElement>("main h1"))?.focus();
      });
    },
  };
}
type ScheduleProps = Actions & ReturnType<typeof useSchedule> & Readonly<{ owner: string }>;

function cancelLabel(data: Actions["data"], tr: boolean) {
  return data.retryUntil
    ? localize(tr, "Stop renewal retries", "Yenileme denemelerini durdur")
    : localize(tr, "Cancel renewal", "Yenilemeyi kapat");
}

function scheduleCommand(decision: Decision, total: number, end: number): Command {
  const consent = "renew-usd";
  if (typeof decision === "object")
    return { kind: "schedule", item: decision, total, end, consent };
  if (decision === "cancel") return { kind: decision, end };
  return { kind: decision, total, end, consent };
}

function RenewalConfirmation({
  data,
  tr,
  busy,
  restricted,
  unverified,
  run,
  close,
  owner,
  feedback,
  sub,
  decision,
}: ScheduleProps &
  Readonly<{ sub: NonNullable<Actions["data"]["subscription"]>; decision: Decision }>) {
  const { item, next, end } = sub;
  const target = typeof decision === "object" ? (decision ?? item) : (next ?? item);
  const total = charge(target, data.taxBps, undefined, data.catalog[target.plan]).total;
  const cancelling = decision === "cancel";
  async function confirm() {
    if (await run(scheduleCommand(decision, total, end))) close();
  }
  return (
    <Sheet
      close={close}
      title={
        cancelling ? cancelLabel(data, tr) : localize(tr, "Review renewal", "Yenilemeyi incele")
      }
      busy={busy}
      tr={tr}
    >
      <p>
        {owner} · {itemName(item, tr)}
      </p>
      {unverified && (
        <p role="alert">
          {cancelling
            ? localize(
                tr,
                "Last known renewal details. You can still cancel.",
                "Son bilinen yenileme bilgileri. Yine de iptal edebilirsiniz.",
              )
            : localize(
                tr,
                "Last known renewal details. Close and refresh before confirming.",
                "Son bilinen yenileme bilgileri. Onaylamadan önce kapatıp bilgileri yenileyin.",
              )}
        </p>
      )}
      {cancelling ? (
        <p>
          {data.retryUntil
            ? localize(
                tr,
                "Stops further retries. A submitted charge may still complete.",
                "Yeni denemeler durur. Gönderilen ödemeler sonuçlanabilir.",
              )
            : localize(
                tr,
                "You move to Free at term end. Reminders stop now and auto-recharge stops at expiry. Funds stay available.",
                "Ücretli dönem bitince Free planına geçersiniz. Hatırlatmalar şimdi, otomatik yükleme dönem sonunda durur. Bakiyeniz korunur.",
              )}
        </p>
      ) : (
        <>
          <p>
            {localize(
              tr,
              "No immediate charge. At term end your default method will be charged for",
              "Şimdi ödeme yok. Dönem sonunda varsayılan yönteminizle yenilenecek plan",
            )}
          </p>
          <strong>{itemName(target, tr)}</strong>
          <small className="plan-terms">
            {planTerms(target.plan, tr, data.catalog[target.plan].terms)}
          </small>
          <Price tr={tr} data={data} value={total} />
          {next && (
            <small>
              {localize(
                tr,
                "Replaces the existing renewal instruction.",
                "Mevcut yenileme talimatının yerini alır.",
              )}
            </small>
          )}
        </>
      )}
      {!data.termPaused && (
        <p>
          {data.retryUntil
            ? retryDates(end, data.retryUntil, tr)
            : `${cancelling ? localize(tr, "Access ends", "Erişim sonu") : localize(tr, "Renewal date", "Yenileme tarihi")} · ${when(end, tr)}`}
        </p>
      )}
      {feedback && <p role="alert">{feedback}</p>}
      <button
        className="primary"
        type="button"
        disabled={busy || (!cancelling && restricted)}
        onClick={() => void confirm()}
      >
        {cancelling
          ? localize(tr, "Confirm cancellation", "İptali onayla")
          : localize(tr, "Confirm renewal", "Yenilemeyi onayla")}
      </button>
    </Sheet>
  );
}

export function Schedule(props: ScheduleProps) {
  const { data, tr, busy, restricted, unverified, decision, select } = props;
  const sub = data.subscription;
  const renewal = renewalInfo(data, tr, unverified, props.verificationHold);
  if (!sub) return data.renewal ? <p>{renewal.text}</p> : null;
  const { item, next, cancelled, proposal } = sub;
  const pause = data.termPaused;
  return (
    <section className="panel stack surface-card">
      <h2 className="section-heading">
        <Icon name="calendar" />
        {itemName(item, tr)}
      </h2>
      {!unverified && data.retryUntil && (
        <p>
          {localize(
            tr,
            "Free limits apply. Auto-recharge is paused.",
            "Free sınırları geçerli. Otomatik yükleme duraklatıldı.",
          )}
          {renewal.charge &&
            data.backup &&
            localize(
              tr,
              " Your backup may be used after a decline.",
              " Ret sonrası yedek yöntem kullanılabilir.",
            )}
        </p>
      )}
      {(sub.release?.number ?? 0) !== data.catalog[item.plan].number && !data.retryUntil && (
        <div className="stack">
          <p>
            {localize(
              tr,
              "This plan has changed. You keep your purchased limits until the current term ends.",
              "Bu planın koşulları değişti. Mevcut dönem sonuna kadar satın aldığınız limitler geçerli.",
            )}
          </p>
          <small className="plan-terms">{planTerms(item.plan, tr, sub.release?.terms)}</small>
        </div>
      )}
      <p>{renewal.text}</p>
      {renewal.charge && (
        <div className="row between">
          {itemName(renewal.charge.item, tr)}{" "}
          <Price tr={tr} data={data} value={renewal.charge.total} />
        </div>
      )}
      {!unverified && !sub.active && !cancelled && (
        <p role="alert">
          {data.retryUntil
            ? localize(
                tr,
                "Renewal authorization ended. Cancel recovery before making a new purchase.",
                "Yenileme izni sona erdi. Yeni bir plan almadan önce yenilemeyi kapatın.",
              )
            : localize(
                tr,
                "Check billing and confirm the renewal amount again.",
                "Yenileme için ödeme ayarlarını kontrol edip tutarı tekrar onaylayın.",
              )}
        </p>
      )}
      <div className="row">
        {cancelled ? (
          <button
            type="button"
            disabled={busy || restricted || pause}
            onClick={() => select("resume")}
          >
            {localize(tr, "Resume renewal", "İptali geri al")}
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => select("cancel")}>
              {cancelLabel(data, tr)}
            </button>
            {!unverified && !sub.active && !data.retryUntil && next && (
              <button
                type="button"
                disabled={busy || restricted || pause}
                onClick={() => select(next)}
              >
                {localize(tr, "Review scheduled renewal", "Planlanan yenilemeyi incele")} ·{" "}
                {itemName(next, tr)}
              </button>
            )}
            {!data.retryUntil && (next || !sub.active) && (
              <button
                type="button"
                disabled={busy || restricted || pause}
                onClick={() => select(null)}
              >
                {localize(tr, "Renew current plan", "Mevcut planı yenile")}
              </button>
            )}
          </>
        )}
      </div>
      {proposal && !cancelled && (
        <div className="stack">
          <p>
            {localize(
              tr,
              "A staff member suggested this plan for renewal. Nothing changes unless you confirm.",
              "Destek ekibi yenileme için bu planı önerdi. Siz onaylamadıkça hiçbir şey değişmez.",
            )}
          </p>
          <button
            type="button"
            disabled={busy || restricted || pause || !!data.retryUntil}
            onClick={() => select(proposal)}
          >
            {localize(tr, "Review suggestion", "Öneriyi incele")} · {itemName(proposal, tr)}
          </button>
        </div>
      )}
      {decision !== undefined && <RenewalConfirmation {...props} sub={sub} decision={decision} />}
    </section>
  );
}
