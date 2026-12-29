import {
  type AccountView,
  type Activity,
  type ActivityRequest,
  activityPage,
  activityView,
} from "@portal/contracts/access";
import { type Billing, billing } from "@portal/contracts/checkout";
import { localize } from "@portal/ui/localize";
import { readBilling, viewTimer } from "@portal/ui/private";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { money } from "./limits.tsx";
import { rechargeStatus, renewalText, Sheet, when } from "./payments.tsx";
import type { Workspace } from "./portal.tsx";
import "./activity.css";

type Props = Readonly<{
  user: AccountView;
  data: NonNullable<AccountView["usage"]>;
  refresh: Workspace["refresh"];
  busy: boolean;
}>;
type Row = Activity["rows"][number];
type Summary = Activity["totals"];

function BillingSnapshot({ user, data, refresh }: Props) {
  const [peer, setPeer] = useState(0);
  const [readback, setReadback] = useState<{
    owner: AccountView;
    peer: number;
    value: Billing | null;
  }>();
  const checkedExpiry = useRef<number | undefined>(undefined);
  const checkingSession = useRef<number | undefined>(undefined);
  const catalogElapsed = useRef<() => number>(() => 0);
  const catchingUp = useRef(false);
  const tr = user.language === "tr";
  useEffect(() => {
    const update = () => setPeer((n) => n + 1);
    window.addEventListener("private-checkout", update);
    return () => window.removeEventListener("private-checkout", update);
  }, []);
  // A method or renewal change can leave both the member revision and
  // ledger sequence untouched. Never render an earlier view's snapshot.
  const snapshot = readback?.owner === user && readback.peer === peer ? readback.value : undefined;
  useEffect(() => {
    let live = true;
    let retry: number | undefined;
    async function sync() {
      const ok = await refresh(undefined, "", true, true);
      if (live && ok === false)
        retry = window.setTimeout(() => void refresh(undefined, "", true, true), 1000);
    }
    const read = async () => {
      try {
        const elapsed = viewTimer();
        const result = billing.parse(await readBilling(user.scope, user.revision));
        if (!live) return;
        catalogElapsed.current = elapsed;
        checkingSession.current = undefined;
        if (result.sequence === data.sequence) catchingUp.current = false;
        if (result.scope === user.scope && result.sequence > data.sequence && !catchingUp.current) {
          catchingUp.current = true;
          void sync();
        }
        const value =
          result.scope === user.scope && result.sequence === data.sequence ? result : null;
        setReadback({ owner: user, peer, value });
      } catch (e) {
        if (!live) return;
        setReadback({ owner: user, peer, value: null });
        // Only reconcile a session failure, once. A new account view
        // itself requests a new billing snapshot.
        if (e instanceof Error && e.message === "session" && checkingSession.current !== peer) {
          checkingSession.current = peer;
          void refresh(undefined, "", true, true);
        }
      }
    };
    void read();
    return () => {
      live = false;
      window.clearTimeout(retry);
    };
  }, [refresh, user, peer, data.sequence]);
  useEffect(() => {
    if (!snapshot?.catalogUntil) return;
    const ms = snapshot.catalogUntil - snapshot.catalogAsOf - catalogElapsed.current();
    const timer = window.setTimeout(
      () => setPeer((n) => n + 1),
      Math.max(100, Math.min(2147483647, ms + 50)),
    );
    return () => window.clearTimeout(timer);
  }, [snapshot]);
  const cutoff = snapshot?.retryUntil;
  useEffect(() => {
    if (!cutoff) return;
    const remaining = cutoff - Date.now();
    const delay =
      remaining <= 0 && checkedExpiry.current === cutoff ? 15000 : Math.max(0, remaining);
    const timer = window.setTimeout(
      () => {
        if (Date.now() >= cutoff) checkedExpiry.current = cutoff;
        setPeer((n) => n + 1);
      },
      Math.min(delay, 2147483647),
    );
    return () => window.clearTimeout(timer);
  }, [cutoff]);
  if (
    snapshot === undefined ||
    (snapshot?.catalogUntil &&
      catalogElapsed.current() >= snapshot.catalogUntil - snapshot.catalogAsOf)
  )
    return <small>{localize(tr, "Checking billing…", "Ödeme bilgileri kontrol ediliyor…")}</small>;
  if (!snapshot || (cutoff && cutoff <= Date.now()))
    return (
      <small>
        {localize(tr, "Could not verify billing settings.", "Ödeme ayarları doğrulanamadı.")}{" "}
        <button
          type="button"
          className="text-button"
          onClick={() => {
            catchingUp.current = false;
            setPeer((n) => n + 1);
          }}
        >
          {localize(tr, "Retry billing check", "Ödeme kontrolünü tekrarla")}
        </button>
      </small>
    );
  return (
    <small>
      {renewalText(snapshot, tr, false, user.sharing === "verify")} ·{" "}
      {localize(tr, "Auto-recharge", "Otomatik yükleme")} {rechargeStatus(snapshot, tr)}
    </small>
  );
}

export function PlanOverview(props: Props & Readonly<{ usageStale: boolean }>) {
  const { user, usageStale } = props;
  const tr = user.language === "tr";
  return (
    <div className="row between plan-overview">
      <div>
        <strong>
          {usageStale && `${localize(tr, "Last known plan", "Son bilinen plan")} · `}
          {user.plan}
        </strong>
        {usageStale && (
          <small>
            {localize(
              tr,
              "Plan and billing unverified. Last checked",
              "Plan ve faturalandırma doğrulanamadı. Son kontrol",
            )}{" "}
            · {when(props.data.asOf, tr)}
          </small>
        )}
        {user.period && !usageStale && (
          <small>
            {localize(tr, "Plan period", "Plan dönemi")} · {when(user.period.anchor, tr)}
            {user.period.end && <> – {when(user.period.end, tr)}</>}
          </small>
        )}
        {user.checkoutEnabled && !usageStale && <BillingSnapshot {...props} />}
      </div>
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
    goodwill: localize(tr, "Goodwill", "Hediye"),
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

function correction(tr: boolean) {
  return localize(tr, "Debit reduced by correction", "Kesintiden düşülen düzeltme");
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
        {localize(tr, "Attempts", "Denemeler")}
        <b>{total.attempts}</b>
      </div>
      <div>
        {localize(tr, "Included attempts", "Plana dâhil denemeler")}
        <b>{total.included}</b>
      </div>
      {total.corrected > 0 && (
        <div>
          {correction(tr)}
          <b>{money(total.corrected, tr)}</b>
        </div>
      )}
      {sources.map((key) => (
        <div key={key}>
          {labels[key]}
          <b>{money(total[key], tr)}</b>
        </div>
      ))}
    </div>
  );
}
function Breakdown({ item, label, tr }: Readonly<{ item: Summary; label: string; tr: boolean }>) {
  const labels = names(tr);
  const debited = item.goodwill + item.promotion + item.purchased;
  return (
    <div className="activity-breakdown">
      <div className="row between">
        <strong>{label}</strong>
        <span>
          {localize(tr, "Net debit", "Net kesinti")} · {money(debited, tr)}
        </span>
      </div>
      <small>
        {localize(tr, "Requests", "İstekler")} · {item.requests}
        {" / "}
        {localize(tr, "Attempts", "Denemeler")} · {item.attempts}
      </small>
      {item.attempts > 0 && (
        <small>
          {localize(tr, "Included attempts", "Plana dâhil denemeler")} · {item.included}
          {item.corrected > 0 && (
            <span>
              {correction(tr)} · {money(item.corrected, tr)}
            </span>
          )}
          {sources.map((k) => (
            <span key={k}>
              {labels[k]} · {money(item[k], tr)}
            </span>
          ))}
        </small>
      )}
    </div>
  );
}

function Trends({
  view,
  tr,
  loading,
  selectedAt,
  setSelectedAt,
}: Readonly<{
  view: Activity;
  tr: boolean;
  loading: boolean;
  selectedAt: number | undefined;
  setSelectedAt: (at: number | undefined) => void;
}>) {
  const fmt = new Intl.DateTimeFormat(tr ? "tr" : "en", { day: "numeric", month: "short" });
  const max = Math.max(1, ...view.days.map((d) => d.requests));
  const peak = view.days.find((d) => d.requests === max);
  const day = view.days.find((d) => d.at === selectedAt) ?? peak ?? view.days[0];
  const first = view.days[0],
    last = view.days.at(-1);
  function jump(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.parentElement instanceof HTMLDetailsElement) el.parentElement.open = true;
    el.focus();
    el.scrollIntoView({ block: "start" });
  }
  return (
    <>
      <div className="row report-links">
        <button type="button" onClick={() => jump("request-history")}>
          {localize(tr, "History", "Geçmiş")}
        </button>
        <button type="button" onClick={() => jump("daily-breakdown")}>
          {localize(tr, "Daily data", "Günlük veriler")}
        </button>
        <button type="button" onClick={() => jump("model-breakdown")}>
          {localize(tr, "Models in this period", "Dönemdeki modeller")}
        </button>
      </div>
      <div className="columns">
        <div>
          <h3>{localize(tr, "Daily requests", "Günlük istekler")}</h3>
          <small>
            {localize(
              tr,
              "Local time · day length may vary",
              "Yerel saat · gün uzunluğu değişebilir",
            )}
          </small>
          <div className="activity-bars" aria-hidden="true">
            {view.days.map((d) => (
              <div
                key={d.at}
                data-selected={day === d}
                title={`${fmt.format(d.at)} · ${d.requests}`}
                style={{ height: `${(100 * d.requests) / max}%` }}
              />
            ))}
          </div>
          <div className="row between activity-scale">
            <small>{first && fmt.format(first.at)}</small>
            {peak && (
              <strong>
                {localize(tr, "Peak", "En yüksek")} · {fmt.format(peak.at)} · {peak.requests}
              </strong>
            )}
            <small>{last && fmt.format(last.at)}</small>
          </div>
          {day && view.days.length > 1 && (
            <label className="day-picker">
              <span className="row between">
                {localize(tr, "Inspect day", "Günü incele")}
                <strong>
                  {fmt.format(day.at)} · {localize(tr, "Requests", "İstekler")}{" "}
                  {day.requests.toLocaleString(tr ? "tr" : "en")}
                </strong>
              </span>
              <input
                type="range"
                disabled={loading}
                min={0}
                max={view.days.length - 1}
                value={view.days.indexOf(day)}
                aria-label={localize(tr, "Inspect day", "Günü incele")}
                aria-valuetext={`${fmt.format(day.at)} · ${localize(tr, "Requests", "İstekler")} ${day.requests.toLocaleString(tr ? "tr" : "en")}`}
                onChange={(e) => setSelectedAt(view.days[e.target.valueAsNumber]?.at)}
              />
            </label>
          )}
          <details>
            <summary id="daily-breakdown">
              {localize(tr, "Daily breakdown", "Günlük döküm")}
            </summary>
            {view.days.map((d) => (
              <Breakdown key={d.at} item={d} label={fmt.format(d.at)} tr={tr} />
            ))}
          </details>
        </div>
        <div>
          <h3 id="model-breakdown" tabIndex={-1}>
            {localize(tr, "Requests by model", "Modele göre istekler")}
          </h3>
          <small>
            {localize(tr, "A request can use two models.", "Bir istekte iki model kullanılabilir.")}
          </small>
          {view.models.map((m) => (
            <Breakdown
              key={m.model ?? ""}
              item={m}
              label={m.model ?? localize(tr, "Other models", "Diğer modeller")}
              tr={tr}
            />
          ))}
        </div>
      </div>
    </>
  );
}

function Detail({
  selected,
  detail,
  tr,
  close,
}: Readonly<{
  selected: number;
  detail: NonNullable<Activity["detail"]>;
  tr: boolean;
  close: () => void;
}>) {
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
        <div key={r.index} aria-current={r.index === selected}>
          <strong>
            {localize(tr, "Attempt", "Deneme")} {r.index}
            {r.index === selected && localize(tr, " · Selected", " · Seçili")}
          </strong>
          <br />
          <b>
            {r.model} · {r.plan}
          </b>
          <p>
            {when(r.at, tr)} · {title(r, tr)}
          </p>
          <p>{charges(r, tr)}</p>
          {r.corrected > 0 && (
            <p>
              {correction(tr)} · {money(r.corrected, tr)}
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
          {!r.tokens && (
            <p>{localize(tr, "Token counts unavailable", "Belirteç sayıları mevcut değil")}</p>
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

type Period = { anchor?: number; days: number; skip: number; offset: number };
type Selection = Pick<Row, "operation" | "index">;
type Browse = (query: Period, detail?: Selection) => void;
function rowId(r: Selection) {
  return `history-${r.operation}-${r.index}`;
}
function reference(r: Row, rows: Row[]) {
  const short = r.operation.slice(0, 12);
  return rows.some((other) => other.operation !== r.operation && other.operation.startsWith(short))
    ? r.operation
    : short;
}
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
            disabled={
              busy ||
              (localDays(period.anchor ?? view.edges.at(-1) ?? 0, days, skip + days)[0] ?? -1) < 0
            }
            onClick={() => browse({ ...period, skip: skip + days, offset: 0 })}
          >
            {localize(tr, "Earlier", "Önceki dönem")}
          </button>
          <button
            type="button"
            disabled={busy || !skip}
            onClick={() => browse({ ...period, skip: skip - days, offset: 0 })}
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
  return (
    <>
      <div>
        <h3 id="request-history" tabIndex={-1}>
          {localize(tr, "Request history", "İstek geçmişi")}
        </h3>
        {rows.length ? (
          <small role="status">
            {localize(tr, "Attempts", "Denemeler")} · {offset + 1}–{offset + rows.length} /{" "}
            {totals.attempts}
          </small>
        ) : (
          <p role="status">
            {localize(tr, "No requests in this period.", "Bu dönemde istek yok.")}
          </p>
        )}
        {rows.map((r) => (
          <button
            type="button"
            className="activity-line"
            aria-haspopup="dialog"
            disabled={busy}
            key={`${r.operation}-${r.index}`}
            id={rowId(r)}
            onClick={() => browse(period, { operation: r.operation, index: r.index })}
          >
            <span>
              <strong>{r.model}</strong> · {r.plan}
              <br />
              <small>
                {localize(tr, "Request", "İstek")} · {reference(r, rows)} ·{" "}
                {localize(tr, "Attempt", "Deneme")} {r.index}
              </small>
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
        <div data-return-id="request-history" className="row between">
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

type Report = {
  period: Period;
  selected: Selection | undefined;
  revision: number;
  sequence: number;
  view: Activity | undefined;
  message?: "adjusted" | "removed";
};
function hasAttempt(attempts: Row[], selection: Selection) {
  return attempts.some((a) => a.operation === selection.operation && a.index === selection.index);
}

export function ActivityPanel({
  user,
  data,
  refresh,
  busy,
  visible,
}: Props & Readonly<{ visible: boolean }>) {
  const [report, setReport] = useState<Report>();
  const [selectedAt, setSelectedAt] = useState<number>();
  const [loading, setLoading] = useState(false);
  const focus = useRef<string | undefined>(undefined);
  const tr = user.language === "tr";
  const stale =
    !!report && (report.sequence !== data.sequence || report.revision !== user.revision);
  const view = stale ? undefined : report?.view;
  const failed = !!report && !view && !loading && !stale;

  async function read(period: Period, selected?: Selection) {
    const request: ActivityRequest = {
      action: "activity",
      scope: user.scope,
      revision: user.revision,
      sequence: data.sequence,
      edges: localDays(period.anchor ?? data.asOf, period.days, period.skip),
      offset: period.offset,
      ...(selected ? { detail: selected.operation } : {}),
    };
    const value = activityView.safeParse(await refresh(request, "", false)).data;
    if (!value || !matches(request, value)) return;
    if (
      selected &&
      (!hasAttempt(value.rows, selected) || !hasAttempt(value.detail?.attempts ?? [], selected))
    )
      return;
    return value;
  }

  async function browse(
    query: Period,
    selected?: Selection,
    mode: "browse" | "retry" | "renew" = "browse",
  ) {
    if (busy || loading) return;
    focus.current = undefined;
    const recover = mode !== "browse";
    setLoading(true);
    const period = { ...query, anchor: query.anchor ?? data.asOf };
    const next: Report = {
      period,
      selected,
      revision: user.revision,
      sequence: data.sequence,
      view: undefined,
    };
    if (recover || !selected) {
      next.view = await read(period);
      if (next.view && !next.view.rows.length && period.offset > 0) {
        period.offset = Math.max(
          0,
          Math.floor((next.view.totals.attempts - 1) / activityPage) * activityPage,
        );
        next.view = await read(period);
        next.message = "adjusted";
      }
      if (selected && next.view && !hasAttempt(next.view.rows, selected)) {
        next.selected = undefined;
        next.message = "removed";
      }
    }
    if (mode !== "renew" && next.selected && (!recover || next.view))
      next.view = await read(period, next.selected);
    if (mode !== "renew") {
      if (!next.view) focus.current = "report-retry";
      else if (!next.selected && (recover || (report && query.offset !== report.period.offset)))
        focus.current = next.view.rows.length ? "request-history" : "report-title";
    }
    setReport(next);
    setLoading(false);
  }
  const renew = useEffectEvent(() => {
    if (report) void browse(report.period, report.selected, "renew");
  });
  useEffect(() => {
    // A hidden report must not start a foreground read and clear a spending receipt.
    if (visible && stale && !busy && !loading) renew();
  }, [visible, stale, busy, loading]);
  useLayoutEffect(() => {
    if (visible) return;
    focus.current = undefined;
    // Back can leave an open detail while the report period remains mounted.
    if (report?.selected && report.view?.detail) setReport({ ...report, selected: undefined });
  }, [visible, report]);
  useLayoutEffect(() => {
    if (!visible || busy || loading || stale || !focus.current) return;
    document.getElementById(focus.current)?.focus();
    focus.current = undefined;
  }, [busy, loading, stale, visible]);
  function close() {
    if (!report?.selected) return;
    const id = rowId(report.selected);
    setReport({ ...report, selected: undefined });
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  }
  return (
    <section className="surface-card stack activity" aria-busy={loading}>
      <div className="row between">
        <h2 tabIndex={-1} id="report-title">
          {localize(tr, "Usage report", "Kullanım raporu")}
        </h2>
        <div className="row">
          {[7, 30].map((days) => (
            <button
              key={days}
              type="button"
              disabled={busy || loading}
              aria-pressed={report?.period.days === days && !report.period.skip}
              onClick={() => void browse({ days, skip: 0, offset: 0 })}
            >
              {localize(tr, `Last ${days} days`, `Son ${days} gün`)}
            </button>
          ))}
        </div>
      </div>
      {!report && !loading && (
        <p className="section-lead">
          {localize(
            tr,
            "Choose a period to see requests, model usage and charges by balance.",
            "İstekleri, model kullanımını ve her bakiyeden düşülen tutarı görmek için bir dönem seçin.",
          )}
        </p>
      )}
      {loading && (
        <small role="status">{localize(tr, "Loading report…", "Rapor yükleniyor…")}</small>
      )}
      {failed && report && (
        <div className="row between">
          <p role="alert" id="report-failure">
            {localize(tr, "Could not verify this report.", "Rapor doğrulanamadı.")}{" "}
            {dateRange(
              localDays(report.period.anchor ?? data.asOf, report.period.days, report.period.skip),
              tr,
            )}{" "}
            · {localize(tr, "Page", "Sayfa")} {Math.floor(report.period.offset / activityPage) + 1}
          </p>
          <button
            type="button"
            id="report-retry"
            aria-describedby="report-failure"
            disabled={busy}
            onClick={() => void browse(report.period, report.selected, "retry")}
          >
            {report.selected
              ? localize(tr, "Retry details", "Ayrıntıları yeniden yükle")
              : localize(tr, "Retry report", "Raporu yeniden yükle")}
          </button>
        </div>
      )}
      {view && report && (
        <>
          {report.message && (
            <p role="status">
              {report.message === "removed"
                ? localize(
                    tr,
                    "The selected attempt is no longer on this page. Review the updated history.",
                    "Seçili deneme artık bu sayfada değil. Güncel geçmişi inceleyin.",
                  )
                : localize(
                    tr,
                    "The report changed. Showing the last available page.",
                    "Rapor değişti. Son geçerli sayfa gösteriliyor.",
                  )}
            </p>
          )}
          <PeriodControls
            period={report.period}
            view={view}
            busy={busy || loading}
            tr={tr}
            browse={browse}
          />
          <Trends
            loading={loading}
            view={view}
            tr={tr}
            selectedAt={selectedAt}
            setSelectedAt={setSelectedAt}
          />
          <List period={report.period} view={view} busy={busy || loading} tr={tr} browse={browse} />
          {!view.detail && report.selected && (
            <button
              type="button"
              disabled={busy || loading}
              onClick={() => void browse(report.period, report.selected, "retry")}
            >
              {localize(tr, "Reopen details", "Ayrıntıları yeniden aç")} ·{" "}
              {report.selected.operation}
            </button>
          )}
          {visible && view.detail && report.selected && (
            <Detail detail={view.detail} selected={report.selected.index} tr={tr} close={close} />
          )}
        </>
      )}
    </section>
  );
}
