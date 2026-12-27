import {
  type AccountView,
  type Activity,
  type ActivityRequest,
  activityPage,
  activityView,
} from "@portal/contracts/access";
import { type Billing, billing } from "@portal/contracts/checkout";
import { localize } from "@portal/ui/localize";
import { useEffect, useRef, useState } from "react";
import { money } from "./limits.tsx";
import { Sheet, when } from "./payments.tsx";
import type { Area, Workspace } from "./portal.tsx";
import "./activity.css";

type Props = Readonly<{
  user: AccountView;
  data: NonNullable<AccountView["usage"]>;
  refresh: Workspace["refresh"];
  busy: boolean;
}>;
type Row = Activity["rows"][number];
type Summary = Activity["totals"];

function renewal(v: Billing, tr: boolean) {
  if (v.termPaused) return localize(tr, "Paid term paused", "Ücretli dönem duraklatıldı");
  if (v.retryUntil)
    return `${localize(tr, "Retry until", "Yenileme için son tarih")} · ${when(v.retryUntil, tr)}`;
  if (v.subscription?.cancelled) return localize(tr, "Renewal cancelled", "Yenileme iptal edildi");
  if (v.subscription && !v.subscription.active)
    return localize(tr, "Renewal on hold", "Yenileme beklemede");
  if (v.renewal)
    return `${localize(tr, "Next renewal", "Sonraki yenileme")} · ${when(v.renewal, tr)}`;
  return localize(tr, "No scheduled renewal", "Planlanmış yenileme yok");
}

function BillingSnapshot({ user, data, refresh }: Props) {
  const [snapshot, setSnapshot] = useState<Billing | null>();
  const tr = user.language === "tr";
  useEffect(() => {
    let live = true;
    const read = async () => {
      const value = await refresh(
        {
          action: "checkout",
          version: "checkout-1",
          scope: user.scope,
          revision: user.revision,
          expected: 1,
          operation: crypto.randomUUID(),
          command: { kind: "read" },
        },
        "",
        false,
      );
      if (!live) return;
      const result = billing.safeParse(value).data;
      setSnapshot(
        result?.scope === user.scope && result.sequence === data.sequence ? result : null,
      );
    };
    void read();
    return () => {
      live = false;
    };
  }, [refresh, user.scope, user.revision, data.sequence]);
  if (snapshot === undefined)
    return <small>{localize(tr, "Checking billing…", "Ödeme bilgileri kontrol ediliyor…")}</small>;
  if (!snapshot)
    return (
      <small>
        {localize(
          tr,
          "Check current settings in Billing.",
          "Güncel ayarları Faturalandırma’da kontrol edin.",
        )}
      </small>
    );
  return (
    <small>
      {renewal(snapshot, tr)} · {localize(tr, "Auto-recharge", "Otomatik yükleme")}{" "}
      {snapshot.recharge ? localize(tr, "configured", "ayarlı") : localize(tr, "off", "kapalı")}
    </small>
  );
}

export function PlanOverview(props: Props & Readonly<{ navigate: (id: Area) => void }>) {
  const { user, busy, navigate } = props;
  const tr = user.language === "tr";
  return (
    <div className="row between plan-overview">
      <div>
        <strong>{user.plan}</strong>
        {user.period && (
          <small>
            {when(user.period.anchor, tr)}
            {user.period.end && <> – {when(user.period.end, tr)}</>}
          </small>
        )}
        {user.checkoutEnabled && <BillingSnapshot {...props} />}
      </div>
      {user.checkoutEnabled && (
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => navigate("billing")}
        >
          {localize(tr, "Manage auto-recharge", "Otomatik yüklemeyi yönet")}
        </button>
      )}
    </div>
  );
}

// Advance calendar dates in local time, including skipped midnights and DST.
export function localDays(now: number, days: number, skip: number) {
  const today = new Date(now);
  return Array.from({ length: days + 1 }, (_, i) => {
    const date = new Date(today);
    date.setDate(date.getDate() + 1 - skip - days + i);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  });
}

function title(x: Row, tr: boolean) {
  const states = {
    pending: localize(tr, "Pending", "Beklemede"),
    success: localize(tr, "Complete", "Tamamlandı"),
    failure: localize(tr, "Failed", "Başarısız"),
    cancelled: localize(tr, "Cancelled", "İptal edildi"),
    timeout: localize(tr, "Timed out", "Zaman aşımı"),
    interrupted: localize(tr, "Interrupted", "Kesildi"),
  };
  return states[x.outcome];
}

const sources = ["goodwill", "promotion", "purchased"] as const;
function names(tr: boolean) {
  return {
    goodwill: localize(tr, "Goodwill", "Telafi"),
    promotion: localize(tr, "Promotional", "Promosyon"),
    purchased: localize(tr, "Purchased", "Satın alınan"),
  };
}
function charges(x: Row, tr: boolean) {
  if (x.outcome === "pending") return localize(tr, "Awaiting settlement", "Sonuç bekleniyor");
  if (x.funding === "included") return localize(tr, "Included", "Plana dâhil");
  const labels = names(tr);
  return (
    sources
      .filter((k) => x[k] > 0)
      .map((k) => `${labels[k]} ${money(x[k], tr)}`)
      .join(" · ") || localize(tr, "No net debit", "Net kesinti yok")
  );
}

function Totals({ total, tr }: { readonly total: Summary; readonly tr: boolean }) {
  const labels = names(tr);
  return (
    <div className="activity-totals">
      <div>
        {localize(tr, "Requests", "İstekler")}
        <b>{total.requests}</b>
      </div>
      <div>
        {localize(tr, "Included attempts", "Paket içi deneme")}
        <b>{total.included}</b>
      </div>
      {sources.map((key) => (
        <div key={key}>
          {labels[key]}
          <b>{money(total[key], tr)}</b>
        </div>
      ))}
    </div>
  );
}
function amounts(day: Summary, tr: boolean) {
  return (
    <>
      {day.attempts} · {money(day.goodwill + day.promotion + day.purchased, tr)}
    </>
  );
}

function Trends({ view, tr }: Readonly<{ view: Activity; tr: boolean }>) {
  const fmt = new Intl.DateTimeFormat(tr ? "tr" : "en", { day: "numeric", month: "short" });
  const max = Math.max(1, ...view.days.map((d) => d.attempts));
  return (
    <div className="columns">
      <div>
        <h3>{localize(tr, "Daily activity", "Günlük etkinlik")}</h3>
        <div className="activity-bars" aria-hidden="true">
          {view.days.map((d) => (
            <div key={d.at} style={{ height: `${(100 * d.attempts) / max}%` }} />
          ))}
        </div>
        <details>
          <summary>
            {localize(tr, "Daily attempts and net debits", "Günlük deneme ve net kesintiler")}
          </summary>
          {view.days.map((d) => (
            <div className="row between" key={d.at}>
              <span>{fmt.format(d.at)}</span>
              <span>{amounts(d, tr)}</span>
            </div>
          ))}
        </details>
      </div>
      <div>
        <h3>{localize(tr, "By model", "Modele göre")}</h3>
        <small>{localize(tr, "Attempts · net debits", "Deneme · net kesinti")}</small>
        {view.models.map((m) => (
          <div className="row between" key={m.model ?? ""}>
            <strong>{m.model ?? localize(tr, "Other models", "Diğer modeller")}</strong>
            <span>{amounts(m, tr)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Detail({
  detail,
  tr,
  close,
}: Readonly<{ detail: NonNullable<Activity["detail"]>; tr: boolean; close: () => void }>) {
  return (
    <Sheet
      title={localize(tr, "Request details", "İstek ayrıntıları")}
      busy={false}
      tr={tr}
      close={close}
    >
      <small>
        {localize(tr, "Support reference", "Destek kodu")} · {detail.operation}
      </small>
      {detail.attempts.map((r) => (
        <div key={r.index}>
          <b>
            {r.model} · {r.plan}
          </b>
          <p>
            {when(r.at, tr)} · {title(r, tr)}
          </p>
          <p>{charges(r, tr)}</p>
          {r.corrected > 0 && (
            <p>
              {localize(tr, "Correction applied", "Uygulanan düzeltme")} · {money(r.corrected, tr)}
            </p>
          )}
          {r.kind === "image" && (
            <p>
              {localize(
                tr,
                "Image generation. Media is not retained.",
                "Görsel üretimi. Medya saklanmaz.",
              )}
            </p>
          )}
          {r.tokens && (
            <p>
              {localize(tr, "Input tokens", "Girdi belirteçleri")} ·{" "}
              {r.tokens.input.toLocaleString(tr ? "tr" : "en")}
              <br />
              {localize(tr, "Output tokens", "Çıktı belirteçleri")} ·{" "}
              {r.tokens.output.toLocaleString(tr ? "tr" : "en")}
            </p>
          )}
        </div>
      ))}
    </Sheet>
  );
}

type Period = { days: number; skip: number; offset: number };
type Browse = (query: Period, detail?: string) => void;
function dateRange(edges: number[], tr: boolean) {
  const start = edges[0],
    end = edges.at(-1);
  if (start === undefined || end === undefined) return "";
  const fmt = new Intl.DateTimeFormat(tr ? "tr" : "en", { dateStyle: "medium" });
  return fmt.formatRange(start, end - 1);
}

function PeriodControls({
  tr,
  busy,
  browse,
  period,
  view,
}: Readonly<{ tr: boolean; busy: boolean; browse: Browse; period: Period; view: Activity }>) {
  const { days, skip } = period;
  return (
    <>
      <div className="row between">
        <strong>{dateRange(view.edges, tr)}</strong>
        <div className="row">
          <button
            type="button"
            disabled={busy}
            onClick={() => browse({ days, skip: skip + days, offset: 0 })}
          >
            {localize(tr, "Earlier", "Önceki dönem")}
          </button>
          <button
            type="button"
            disabled={busy || !skip}
            onClick={() => browse({ days, skip: skip - days, offset: 0 })}
          >
            {localize(tr, "Later", "Sonraki dönem")}
          </button>
        </div>
      </div>
      <Totals tr={tr} total={view.totals} />
      <small>
        {localize(
          tr,
          "A request can have two attempts. Debits include corrections. Pending attempts are not charged here.",
          "Bir istek iki deneme içerebilir. Kesintiler düzeltmeleri içerir. Bekleyen denemeler tutara dâhil değildir.",
        )}
      </small>
      {view.totals.pending > 0 && (
        <small>
          {localize(tr, "Pending", "Beklemede")} · {view.totals.pending}
        </small>
      )}
    </>
  );
}

function List({
  tr,
  busy,
  browse,
  period,
  view,
}: Readonly<{ tr: boolean; busy: boolean; browse: Browse; period: Period; view: Activity }>) {
  const { offset, rows, totals } = view;
  if (!rows.length)
    return <p>{localize(tr, "No requests in this period.", "Bu dönemde istek yok.")}</p>;
  return (
    <>
      <Trends view={view} tr={tr} />
      <div>
        <h3>{localize(tr, "Request history", "İstek geçmişi")}</h3>
        {rows.map((r) => (
          <button
            type="button"
            className="activity-line"
            aria-haspopup="dialog"
            disabled={busy}
            key={`${r.operation}-${r.index}`}
            onClick={() => browse(period, r.operation)}
          >
            <span>
              <strong>{r.model}</strong> · {r.plan}
              <br />
              <small>{when(r.at, tr)}</small>
            </span>
            <span>
              {charges(r, tr)}
              <br />
              <small>{title(r, tr)}</small>
            </span>
          </button>
        ))}
      </div>
      {totals.attempts > activityPage && (
        <div className="row between">
          <small aria-live="polite">
            {offset + 1}–{offset + rows.length} / {totals.attempts}
          </small>
          <div className="row">
            <button
              type="button"
              disabled={busy || !offset}
              onClick={() => browse({ ...period, offset: offset - activityPage })}
            >
              {localize(tr, "Previous page", "Önceki sayfa")}
            </button>
            <button
              type="button"
              disabled={busy || offset + rows.length >= totals.attempts}
              onClick={() => browse({ ...period, offset: offset + activityPage })}
            >
              {localize(tr, "Next page", "Sonraki sayfa")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function matches(request: ActivityRequest, value: Activity) {
  return (
    request.scope === value.scope &&
    request.sequence === value.sequence &&
    request.revision === value.revision &&
    request.offset === value.offset &&
    request.detail === value.detail?.operation &&
    request.edges.length === value.edges.length &&
    request.edges.every((x, i) => x === value.edges[i])
  );
}

export function ActivityPanel({ user, data, refresh, busy }: Props) {
  const [report, setReport] = useState<{ period: Period; view: Activity }>();
  const [detail, setDetail] = useState<Activity["detail"]>();
  const [failed, setFailed] = useState(false);
  const restore = useRef<HTMLElement | null>(null);
  const tr = user.language === "tr";
  async function browse(period: Period, id?: string) {
    if (busy) return;
    if (id && document.activeElement instanceof HTMLElement)
      restore.current = document.activeElement;
    setFailed(false);
    const request: ActivityRequest = {
      action: "activity",
      scope: user.scope,
      revision: user.revision,
      sequence: data.sequence,
      edges: localDays(data.asOf, period.days, period.skip),
      offset: period.offset,
      ...(id ? { detail: id } : {}),
    };
    const view = activityView.safeParse(await refresh(request, "", false)).data;
    if (!view || !matches(request, view)) {
      setReport(undefined);
      setFailed(true);
      return;
    }
    if (view.detail) setDetail(view.detail);
    else setReport({ period, view });
  }
  function close() {
    setDetail(undefined);
    requestAnimationFrame(() => restore.current?.focus());
  }
  return (
    <section className="panel stack activity">
      <div className="row between">
        <h2>{localize(tr, "Usage report", "Kullanım raporu")}</h2>
        <div className="row">
          {[7, 30].map((days) => (
            <button
              key={days}
              type="button"
              disabled={busy}
              aria-pressed={report?.period.days === days && !report.period.skip}
              onClick={() => void browse({ days, skip: 0, offset: 0 })}
            >
              {localize(tr, `Last ${days} days`, `Son ${days} gün`)}
            </button>
          ))}
        </div>
      </div>
      {failed && (
        <p role="alert">
          {localize(tr, "Refresh and open the report again.", "Yenileyin ve raporu tekrar açın.")}
        </p>
      )}
      {report && (
        <>
          <PeriodControls {...report} busy={busy} tr={tr} browse={browse} />
          <List {...report} busy={busy} tr={tr} browse={browse} />
        </>
      )}
      {detail && <Detail tr={tr} detail={detail} close={close} />}
    </section>
  );
}
