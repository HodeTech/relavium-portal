// Presentation for the isolated Free report. Account responses have no usage feed.
import type { Language } from "@portal/contracts/access";
import { type Ref, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./art.tsx";
import { ReportChart } from "./report-chart.tsx";
import { ReportDetails } from "./report-details.tsx";
import "./report.css";

type WindowReading = { used: number; end: number };
function remaining(ms: number, tr: boolean) {
  const minutes = Math.ceil(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const parts = days
    ? [`${days}${tr ? " gün" : "d"}`, hours && `${hours}${tr ? " saat" : "h"}`]
    : [
        hours && `${hours}${tr ? " saat" : "h"}`,
        minutes % 60 && `${minutes % 60}${tr ? " dk" : "m"}`,
      ];
  const text = parts.filter(Boolean).join(" ");
  return tr ? `${text} sonra sıfırlanır` : `Resets in ${text}`;
}
export function Limits({
  lang,
  windows,
  asOf,
}: Readonly<{ lang: Language; windows: WindowReading[]; asOf: number }>) {
  const tr = lang === "tr";
  const time = new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const percent = new Intl.NumberFormat(lang, { style: "percent" });
  const names = tr ? ["5 saatlik", "Haftalık", "Aylık"] : ["5-hour", "Weekly", "Monthly"];
  return (
    <div className="limits">
      {windows.map(({ used, end }, i) => (
        <div key={names[i]}>
          <div className="meter">
            <svg viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="28" />
              <circle
                cx="32"
                cy="32"
                r="28"
                pathLength="100"
                strokeDasharray={`${used} 100`}
                transform="rotate(-90 32 32)"
              />
            </svg>
            <b>{percent.format(used / 100)}</b>
          </div>
          <div>
            <b>
              {names[i]} {tr ? "kullanım" : "usage"}
            </b>
            <small>{remaining(end - asOf, tr)}</small>
            <small>
              <time dateTime={new Date(end).toISOString()}>{time.format(end)}</time>
            </small>
          </div>
        </div>
      ))}
    </div>
  );
}

export type IncludedRequest = {
  id: string;
  at: number;
  model: number;
  duration: number;
  tokens: { input: number; output: number } | null;
};
export type ReportDay = { at: number; requests: IncludedRequest[] };
type Day = ReportDay & { label: string; iso: string; amounts: number[] };
export type Report = Readonly<{
  lang: Language;
  models: string[];
  days: Day[];
  rows: IncludedRequest[];
  model: number;
}>;

function isoDate(at: number) {
  const date = new Date(at);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
}

function Scope({
  picker,
  lang,
  models,
  model,
  filter,
  range,
  apply,
  dates,
}: Readonly<{
  lang: Language;
  models: string[];
  model: number;
  picker: Ref<HTMLSelectElement>;
  filter: (id: number) => void;
  range: number[];
  apply: (v: number[]) => void;
  dates: string[];
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const tr = lang === "tr";
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const calendar = tr ? "Rapor dönemi" : "Report period";
  const start = range[0] ?? 0;
  const end = range[1] ?? dates.length - 1;
  const length = end - start + 1;
  const presets = [
    { label: tr ? "Bugün" : "Today", days: 1, offset: 0 },
    { label: tr ? "Dün" : "Yesterday", days: 1, offset: 1 },
    ...[7, 14, 30].map((days) => ({
      label: tr ? `Son ${days} gün` : `Last ${days} days`,
      days,
      offset: 0,
    })),
  ];
  const preset = presets.find((p) => p.days === length && end === dates.length - 1 - p.offset);
  const shortDate = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short" });
  const format = (n: number) => shortDate.format(new Date(`${dates[n]}T12:00:00`));
  return (
    <>
      <label className="select-filter">
        <Icon name="box" size={16} />
        <select
          ref={picker}
          aria-label={tr ? "Model filtresi" : "Filter by model"}
          value={model}
          onChange={(e) => filter(Number(e.target.value))}
        >
          <option value={-1}>{tr ? "Tüm modeller" : "All models"}</option>
          {models.map((m, i) => (
            <option key={m} value={i}>
              {m}
            </option>
          ))}
        </select>
        <Icon name="down" size={15} />
      </label>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setFrom(dates[start] ?? "");
          setTo(dates[end] ?? "");
          dialog.current?.showModal();
        }}
      >
        <Icon name="calendar" size={16} />
        {preset?.label ?? (start === end ? format(start) : `${format(start)} – ${format(end)}`)}
        <Icon name="down" size={15} />
      </button>
      <dialog className="report-dialog" ref={dialog} aria-label={calendar}>
        <div className="row between">
          <h2>{calendar}</h2>
          <button
            type="button"
            className="icon"
            aria-label={tr ? "Kapat" : "Close"}
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="presets">
          {presets.map((p) => (
            <button
              type="button"
              key={p.label}
              disabled={p.days + p.offset > dates.length}
              aria-pressed={preset === p}
              onClick={() => {
                const last = dates.length - 1 - p.offset;
                apply([last + 1 - p.days, last]);
                dialog.current?.close();
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const a = dates.indexOf(from);
            const b = dates.indexOf(to);
            if (a < 0 || b < a) return;
            apply([a, b]);
            dialog.current?.close();
          }}
        >
          <label>
            {tr ? "Başlangıç tarihi" : "Start date"}
            <input
              type="date"
              required
              min={dates.at(0)}
              max={dates.at(-1)}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            {tr ? "Bitiş tarihi" : "End date"}
            <input
              type="date"
              required
              min={from || dates.at(0)}
              max={dates.at(-1)}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          {from && to && from > to && (
            <small role="alert">
              {tr
                ? "Bitiş tarihi başlangıçtan önce olamaz."
                : "End date cannot precede start date."}
            </small>
          )}
          <button type="submit" className="primary" disabled={!from || !to || to < from}>
            {tr ? "Uygula" : "Apply"}
          </button>
        </form>
      </dialog>
    </>
  );
}

// An offline aggregate only. No account identifiers, tokens or free-text fields.
function download({ days, models, model }: Report) {
  const records = ["local_date,model,included_requests"];
  for (const day of days) {
    day.amounts.forEach((count, i) => {
      if (model < 0 || model === i) records.push(`${day.iso},${models[i]},${count}`);
    });
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([records.join("\r\n")], { type: "text/csv;charset=utf-8" }),
  );
  link.download = `relavium-sample-${days.at(0)?.iso}-${days.at(-1)?.iso}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function Breakdown({ report, filter }: Readonly<{ report: Report; filter: (i: number) => void }>) {
  const { lang, days, models, model, rows } = report;
  const tr = lang === "tr";
  if (model >= 0) {
    const elapsed = (ms: number) =>
      `${(ms / 1000).toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${tr ? "sn" : "s"}`;
    const average = rows.reduce((sum, r) => sum + r.duration, 0) / rows.length;
    const longest = rows.reduce((max, r) => Math.max(max, r.duration), 0);
    return (
      <div className="breakdown">
        <h3>
          <span className={`series-${model} dot`} />
          {models[model]}
        </h3>
        <dl>
          <div>
            <dt>{tr ? "Ortalama süre" : "Average duration"}</dt>
            <dd>{elapsed(average)}</dd>
          </div>
          <div>
            <dt>{tr ? "Etkin gün" : "Active days"}</dt>
            <dd>
              {days.filter((day) => day.requests.length > 0).length} / {days.length}
            </dd>
          </div>
          <div>
            <dt>{tr ? "En uzun süre" : "Longest duration"}</dt>
            <dd>{elapsed(longest)}</dd>
          </div>
        </dl>
        <button type="button" className="text-button" onClick={() => filter(-1)}>
          {tr ? "Tüm modelleri göster" : "Show all models"}
        </button>
      </div>
    );
  }
  const counts = models.map((_, i) => days.reduce((n, d) => n + (d.amounts[i] ?? 0), 0));
  const percent = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 });
  return (
    <div className="breakdown">
      <h3>{tr ? "Model başına istekler" : "Requests by model"}</h3>
      <svg width="100%" height="8" aria-hidden="true">
        {counts.map(
          (count, i) =>
            count > 0 && (
              <rect
                key={models[i]}
                className={`series-${i}`}
                y={0}
                x={`${(100 * counts.slice(0, i).reduce((a, b) => a + b, 0)) / rows.length}%`}
                width={`${(100 * count) / rows.length}%`}
                height="8"
              />
            ),
        )}
      </svg>
      {models.map((name, i) => (
        <button
          key={name}
          type="button"
          onClick={() => filter(i)}
          title={tr ? `Yalnızca ${name} isteklerini göster` : `Show only ${name} requests`}
        >
          <span className={`series-${i} dot`} />
          {name}
          <b>{counts[i]?.toLocaleString(lang)}</b>
          <span>{percent.format((counts[i] ?? 0) / rows.length)}</span>
        </button>
      ))}
    </div>
  );
}

export function Activity({
  lang,
  days,
  models,
  asOf,
}: Readonly<{ lang: Language; days: ReportDay[]; models: string[]; asOf: number }>) {
  const [periodRange, setPeriodRange] = useState([Math.max(days.length - 30, 0), days.length - 1]);
  const [detail, setDetail] = useState<number>();
  const range = detail === undefined ? periodRange : [detail, detail];
  const reportTitle = useRef<HTMLHeadingElement>(null);
  const returnButton = useRef<HTMLButtonElement>(null);
  const peakButton = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    const target = detail === undefined ? peakButton : returnButton;
    (target.current ?? reportTitle.current)?.focus();
  }, [detail]);
  function inspect(day?: number) {
    moveFocus.current = true;
    setDetail(day);
  }
  function apply(next: number[]) {
    setDetail(undefined);
    setPeriodRange(next);
  }
  const [model, setModel] = useState(-1);
  const [line, setLine] = useState(false);
  const picker = useRef<HTMLSelectElement>(null);
  function chooseModel(id: number) {
    setModel(id);
    picker.current?.focus();
  }
  const tr = lang === "tr";
  const options = [
    [false, "usage", tr ? "Sütun grafiği" : "Bar chart"],
    [true, "activity", tr ? "Çizgi grafiği" : "Line chart"],
  ] as const;
  const date = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short" });
  const dates = days.map((d) => isoDate(d.at));
  const period = days.slice(range[0], (range[1] ?? days.length - 1) + 1).map((day) => {
    const requests = model < 0 ? day.requests : day.requests.filter((r) => r.model === model);
    const amounts = models.map(() => 0);
    for (const r of requests) amounts[r.model] = (amounts[r.model] ?? 0) + 1;
    return { at: day.at, iso: isoDate(day.at), label: date.format(day.at), requests, amounts };
  });
  const rows = period.flatMap((d) => d.requests).reverse();
  const report = { lang, days: period, models, rows, model };
  const csv = tr ? "Günlük özeti CSV olarak indir" : "Download daily totals as CSV";
  return (
    <section className="trend">
      <div className="report-top">
        <div className="report-period" aria-live="polite">
          <h2 id="report-title" tabIndex={-1} ref={reportTitle}>
            {tr ? "İstekler" : "Requests"}
          </h2>
          <small>
            {period.at(0)?.label}
            {period.length > 1 && ` – ${period.at(-1)?.label}`}
          </small>
          <small>
            {tr ? "İstek sayısı" : "Total requests"} · {rows.length.toLocaleString(lang)}
          </small>
          {detail !== undefined && (
            <button
              type="button"
              className="text-button back-period"
              ref={returnButton}
              onClick={() => inspect()}
            >
              <Icon name="arrow" size={15} />
              {tr ? "Döneme dön" : "Back to period"}
            </button>
          )}
        </div>
        <div className="plot-options">
          {options.map(([isLine, icon, title]) => (
            <button
              key={icon}
              type="button"
              aria-label={title}
              title={title}
              aria-pressed={isLine === line}
              onClick={() => setLine(isLine)}
            >
              <Icon name={icon} size={17} />
            </button>
          ))}
        </div>
        <div className="filters">
          <Scope {...{ picker, lang, dates, range, apply, models, model, filter: setModel }} />
          <button
            type="button"
            aria-label={csv}
            title={csv}
            disabled={!rows.length}
            onClick={() => download(report)}
          >
            <Icon name="download" size={17} />
          </button>
        </div>
      </div>
      <div className="report-body">
        <ReportChart
          report={report}
          asOf={asOf}
          line={line}
          peakButton={peakButton}
          inspect={(at) => inspect(days.findIndex((d) => d.at === at))}
        />
        {rows.length ? (
          <Breakdown report={report} filter={chooseModel} />
        ) : (
          <div className="empty">
            <b>{tr ? "Bu seçimde istek yok." : "No requests match these filters."}</b>
            {model >= 0 &&
            days
              .slice(range[0], (range[1] ?? days.length - 1) + 1)
              .some((d) => d.requests.length) ? (
              <button className="text-button" type="button" onClick={() => chooseModel(-1)}>
                {tr ? "Tüm modelleri göster" : "Show all models"}
              </button>
            ) : (
              <button
                className="text-button"
                type="button"
                onClick={() =>
                  picker.current
                    ?.closest(".filters")
                    ?.querySelector<HTMLButtonElement>("button[aria-haspopup=dialog]")
                    ?.click()
                }
              >
                {tr ? "Dönemi değiştir" : "Change period"}
              </button>
            )}
          </div>
        )}
      </div>
      <ReportDetails {...report} />
    </section>
  );
}
