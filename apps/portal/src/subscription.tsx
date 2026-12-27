import { charge, immediate, type Subscription } from "@portal/contracts/checkout";
import { useRef, useState } from "react";
import { type Actions, Price } from "./checkout-ui.tsx";
import { itemName, Sheet, when } from "./payments.tsx";

type Decision = "cancel" | "resume" | Subscription | null;
export function Choices({
  data,
  tr,
  busy,
  run,
  blocked,
  item,
  select,
}: Actions & { blocked: boolean; item: Subscription; select: (d: Decision) => void }) {
  const paid = data.subscription;
  if (!paid)
    return (
      <button
        type="button"
        disabled={blocked || busy}
        onClick={() => void run({ kind: "preview", item })}
      >
        {tr ? `${item.plan} planını incele` : `Review ${item.plan}`}
      </button>
    );
  if (
    (data.retryUntil || data.termPaused) &&
    paid.item.plan === item.plan &&
    paid.item.months === item.months
  )
    return null;
  if (paid.item.plan === item.plan && paid.item.months === item.months)
    return <strong>{tr ? "Mevcut plan" : "Current plan"}</strong>;
  return (
    <div className="row">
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
          aria-label={`${tr ? "Şimdi yükselt" : "Upgrade now"} · ${itemName(item, tr)}`}
          aria-describedby={`option-${item.plan}`}
          onClick={() => void run({ kind: "change", item })}
        >
          {tr ? "Şimdi yükselt" : "Upgrade now"}
        </button>
      )}
      <button
        type="button"
        disabled={blocked || busy || paid.cancelled}
        aria-label={`${tr ? "Dönem sonunda" : "At renewal"} · ${itemName(item, tr)}`}
        aria-describedby={`option-${item.plan}`}
        onClick={() => select(item)}
      >
        {tr ? "Dönem sonunda" : "At renewal"}
      </button>
    </div>
  );
}
export function useSchedule(stamp: string) {
  const [draft, set] = useState<{ choice: Decision; stamp: string }>();
  const trigger = useRef<HTMLElement | null>(null);
  return {
    decision: draft?.stamp === stamp ? draft.choice : undefined,
    select: (choice: Decision) => {
      trigger.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      set({ choice, stamp });
    },
    close: () => {
      set(undefined);
      requestAnimationFrame(() => {
        const target = trigger.current;
        (target?.isConnected ? target : document.querySelector<HTMLElement>("main h1"))?.focus();
      });
    },
  };
}
export function Schedule({
  data,
  tr,
  run,
  busy,
  restricted,
  decision,
  select,
  close,
  owner,
  feedback,
}: Actions & ReturnType<typeof useSchedule> & { owner: string }) {
  const sub = data.subscription;
  if (!sub) return null;
  const { item, next, end, cancelled } = sub;
  const target = typeof decision === "object" ? (decision ?? item) : (next ?? item);
  const total = charge(target, data.taxBps).total;
  const cancelling = decision === "cancel";
  const pause = data.termPaused;
  async function confirm() {
    if (decision === undefined) return;
    const consent = "renew-usd" as const;
    const command =
      typeof decision === "object"
        ? { kind: "schedule" as const, item: decision, total, end, consent }
        : decision === "cancel"
          ? { kind: decision, end }
          : { kind: decision, total, end, consent };
    if (await run(command)) close();
  }
  return (
    <section className="panel stack">
      <h2>{itemName(item, tr)}</h2>
      {data.retryUntil && (
        <p>
          {tr
            ? "Free sınırları geçerli. Otomatik yükleme duraklatıldı."
            : "Free limits apply. Auto-recharge is paused."}
          {data.backup &&
            (tr
              ? " Ret sonrası yedek yöntem kullanılabilir."
              : " Your backup may be used after a decline.")}
        </p>
      )}
      <p>
        {data.retryUntil
          ? tr
            ? "Yenileme için son tarih"
            : "Retry until"
          : pause
            ? tr
              ? "İnceleme sırasında dönem duraklatıldı"
              : "Term paused for review"
            : cancelled
              ? tr
                ? "Free planına geçiş"
                : "Moves to Free"
              : tr
                ? "Sonraki yenileme"
                : "Next renewal"}{" "}
        {!pause && when(data.retryUntil ?? end, tr)}
      </p>
      {!cancelled && (
        <div className="row between">
          {itemName(next ?? item, tr)}{" "}
          <Price tr={tr} data={data} value={charge(next ?? item, data.taxBps).total} />
        </div>
      )}
      {!sub.active && !cancelled && (
        <p role="alert">
          {data.retryUntil
            ? tr
              ? "Yenileme izni sona erdi. Yeni bir plan almadan önce yenilemeyi kapatın."
              : "Renewal authorization ended. Cancel recovery before making a new purchase."
            : tr
              ? "Yenileme için ödeme ayarlarını kontrol edip tutarı tekrar onaylayın."
              : "Check billing and confirm the renewal amount again."}
        </p>
      )}
      <div className="row">
        {cancelled ? (
          <button
            type="button"
            disabled={busy || restricted || pause}
            onClick={() => select("resume")}
          >
            {tr ? "İptali geri al" : "Resume renewal"}
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => select("cancel")}>
              {tr ? "Yenilemeyi kapat" : "Cancel renewal"}
            </button>
            {!data.retryUntil && (next || !sub.active) && (
              <button
                type="button"
                disabled={busy || restricted || pause}
                onClick={() => select(null)}
              >
                {tr ? "Mevcut planı yenile" : "Renew current plan"}
              </button>
            )}
          </>
        )}
      </div>
      {decision !== undefined && (
        <Sheet
          close={close}
          title={
            cancelling
              ? tr
                ? "Yenileme iptali"
                : "Cancel renewal"
              : tr
                ? "Yenilemeyi incele"
                : "Review renewal"
          }
          busy={busy}
          tr={tr}
        >
          <p>
            {owner} · {itemName(item, tr)}
          </p>
          {cancelling && data.retryUntil ? (
            <p>
              {tr
                ? "Yeni denemeler durur. Gönderilen ödemeler sonuçlanabilir."
                : "Stops further retries. A submitted charge may still complete."}
            </p>
          ) : cancelling ? (
            <p>
              {tr
                ? "Ücretli dönem bitince Free planına geçersiniz. Hatırlatmalar şimdi, otomatik yükleme dönem sonunda durur. Bakiyeniz korunur."
                : "You move to Free at term end. Reminders stop now and auto-recharge stops at expiry. Funds stay available."}
            </p>
          ) : (
            <>
              <p>
                {tr
                  ? "Şimdi ödeme yok. Dönem sonunda varsayılan yönteminizle yenilenecek plan"
                  : "No immediate charge. At term end your default method will be charged for"}
              </p>
              <strong>{itemName(target, tr)}</strong>
              <Price tr={tr} data={data} value={total} />
              {next && (
                <small>
                  {tr
                    ? "Mevcut yenileme talimatının yerini alır."
                    : "Replaces the existing renewal instruction."}
                </small>
              )}
            </>
          )}
          {!pause && <p>{when(end, tr)}</p>}
          {feedback && <p role="alert">{feedback}</p>}
          <button
            className="primary"
            type="button"
            disabled={busy || (!cancelling && restricted)}
            onClick={() => void confirm()}
          >
            {cancelling
              ? tr
                ? "İptali onayla"
                : "Confirm cancellation"
              : tr
                ? "Yenilemeyi onayla"
                : "Confirm renewal"}
          </button>
        </Sheet>
      )}
    </section>
  );
}
