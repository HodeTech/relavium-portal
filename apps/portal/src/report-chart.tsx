import { localize } from "@portal/ui/localize";
import { type Ref, useState } from "react";
import { Icon } from "./art.tsx";
import type { Report } from "./report.tsx";

type Bucket = { at: number; label: string; count: number; amounts: number[] };

const summaryLabels = {
  hourly: {
    en: { average: "Hourly average", peak: "Peak hour" },
    tr: { average: "Saatlik ortalama", peak: "En yoğun saat" },
  },
  daily: {
    en: { average: "Daily average", peak: "Peak day" },
    tr: { average: "Günlük ortalama", peak: "En yoğun gün" },
  },
};

// Calendar days can have more or fewer than 24 hours. Stop at the sample
// instant and keep offset changes visible when a local hour repeats.
function buckets(report: Report, asOf: number): Bucket[] {
  const { days, lang, models } = report;
  const day = days[0];
  if (!day || days.length !== 1) return days.map((d) => ({ ...d, count: d.requests.length }));
  const hour = 3600000;
  const next = new Date(day.at);
  next.setDate(next.getDate() + 1);
  next.setHours(0, 0, 0, 0);
  const end = Math.min(asOf + 1, next.getTime());
  const count = Math.ceil((end - day.at) / hour);
  const format = new Intl.DateTimeFormat(lang, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    ...(new Date(day.at).getTimezoneOffset() !== new Date(end - 1).getTimezoneOffset()
      ? { timeZoneName: "shortOffset" }
      : {}),
  });
  const hours = Array.from({ length: count }, (_, i) => {
    const at = day.at + i * hour;
    return { at, label: format.format(at), count: 0, amounts: models.map(() => 0) };
  });
  for (const request of day.requests) {
    const bucket = hours[Math.floor((request.at - day.at) / hour)];
    if (!bucket) throw new Error("Request outside the report snapshot");
    bucket.count++;
    bucket.amounts[request.model] = (bucket.amounts[request.model] ?? 0) + 1;
  }
  return hours;
}

export function ReportChart({
  report,
  asOf,
  line,
  peakButton,
  inspect,
}: Readonly<{
  report: Report;
  asOf: number;
  line: boolean;
  peakButton: Ref<HTMLButtonElement>;
  inspect: (at: number) => void;
}>) {
  const { lang, days, rows, model } = report;
  const tr = lang === "tr";
  const hourly = days.length === 1;
  const series = buckets(report, asOf);
  const first = series[0];
  if (!first) return <p>{localize(tr, "No data for this period.", "Bu dönem için veri yok.")}</p>;
  const labels = summaryLabels[hourly ? "hourly" : "daily"][lang];
  const max = series.reduce((best, item) => (item.count > best.count ? item : best), first);
  const hourlyLabel = tr
    ? `${max.label} için saatlik istekleri göster`
    : `Show hourly requests for ${max.label}`;
  const average = (rows.length / series.length).toLocaleString(lang, { maximumFractionDigits: 1 });
  return (
    <div>
      <div className="totals" aria-live="polite">
        <div>
          <small>{localize(tr, "Total requests", "Toplam istek")}</small>
          <b>{rows.length.toLocaleString(lang)}</b>
        </div>
        <div>
          <small>{labels.average}</small>
          <b>{average}</b>
        </div>
        <div>
          <small>{labels.peak}</small>
          <b>{max.count ? max.count : "—"}</b>
          {max.count > 0 &&
            (hourly ? (
              <span>{max.label}</span>
            ) : (
              <button
                type="button"
                className="text-button peak-day"
                ref={peakButton}
                aria-label={hourlyLabel}
                title={hourlyLabel}
                onClick={() => inspect(max.at)}
              >
                {max.label}
                <Icon name="next" size={14} />
              </button>
            ))}
        </div>
      </div>
      <Plot
        key={`${days[0]?.iso}-${days.at(-1)?.iso}-${model}`}
        {...{ report, series, hourly, line }}
      />
    </div>
  );
}

function Plot({
  series,
  hourly,
  line,
  report,
}: Readonly<{ series: Bucket[]; hourly: boolean; line: boolean; report: Report }>) {
  const { lang, model, models } = report;
  const [cursor, setCursor] = useState<number>();
  const tr = lang === "tr";
  const n = series.length;
  const peak = Math.max(...series.map((day) => day.count));
  const step = peak < 20 ? Math.max(1, Math.ceil(peak / 4)) : Math.ceil(peak / 20) * 5;
  const selected = series[cursor ?? n - 1];
  const title = hourly
    ? localize(tr, "Hourly requests", "Saatlik istekler")
    : localize(tr, "Daily requests", "Günlük istekler");
  const count = selected?.count ?? 0;
  const readout = `${selected?.label} · ${count} ${localize(tr, count === 1 ? "request" : "requests", "istek")}`;
  const barWidth = Math.min(0.68, n / 16);
  const center = (i: number) => (100 * (i + 0.5)) / n;
  const ticks = n < 3 ? [0, n - 1] : [0, Math.floor(n / 2), n - 1];
  const height = (amount: number) => (amount * 25) / step;
  const points = line
    ? series.map((bucket, i) => `${center(i)},${100 - height(bucket.count)}`).join(" ")
    : "";
  return (
    <div className="chart">
      <div className="plot">
        <div aria-hidden="true" className="axis">
          {[4, 3, 2, 1, 0].map((y) => (
            <span key={y}>{y * step}</span>
          ))}
        </div>
        <svg width="100%" height="100%" aria-hidden="true">
          {[0, 25, 50, 75, 100].map((y) => (
            <line
              key={y}
              x2="100%"
              y1={`${y}%`}
              y2={`${y}%`}
              stroke="var(--border)"
              strokeDasharray={y === 100 ? "none" : "3 4"}
            />
          ))}
          {line && n > 1 && (
            <svg
              width="100%"
              height="100%"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="trace"
              aria-hidden="true"
            >
              <polygon
                points={`${center(0)},100 ${points} ${center(n - 1)},100`}
                fill="currentColor"
                opacity="0.07"
              />
              <polyline
                points={points}
                stroke="currentColor"
                strokeWidth="2.25"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
          )}
          {series.map((day, i) => {
            let y = 100;
            return (
              <g key={day.at} data-selected={i === cursor}>
                {line ? (
                  <circle
                    className="trace"
                    cx={`${center(i)}%`}
                    cy={`${100 - height(day.count)}%`}
                    r={i === cursor ? 4 : 2.5}
                    fill="currentColor"
                  />
                ) : (
                  day.amounts.map((value, j) => {
                    y -= height(value);
                    return (
                      value > 0 && (
                        <rect
                          key={models[j]}
                          className={`series-${j}`}
                          x={`${center(i) - (barWidth * 50) / n}%`}
                          y={`${y}%`}
                          width={`${(barWidth * 100) / n}%`}
                          height={`${height(value)}%`}
                          rx="2"
                        />
                      )
                    );
                  })
                )}
              </g>
            );
          })}
        </svg>
        <input
          type="range"
          min="0"
          max={n - 1}
          data-buckets={n}
          aria-label={title}
          aria-valuetext={
            model < 0 && selected
              ? [readout, ...models.map((name, i) => `${name} ${selected.amounts[i]}`)].join(", ")
              : readout
          }
          value={cursor ?? n - 1}
          onChange={(e) => setCursor(Number(e.target.value))}
          onFocus={() => setCursor((c) => c ?? n - 1)}
          onBlur={() => setCursor(undefined)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setCursor(undefined);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse" && !e.currentTarget.matches(":focus-visible"))
              setCursor(undefined);
          }}
          onPointerMove={(e) => {
            if (e.pointerType !== "mouse") return;
            const { left, width } = e.currentTarget.getBoundingClientRect();
            setCursor(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - left) / width) * n))));
          }}
        />
        {cursor !== undefined && selected && (
          <div className={cursor < n / 2 ? "chart-tip end" : "chart-tip"} aria-hidden="true">
            <b>{readout}</b>
            {model < 0 &&
              models.map((name, i) => (
                <div key={name}>
                  <span className={`series-${i} dot`} />
                  {name}
                  <strong>{selected.amounts[i]}</strong>
                </div>
              ))}
          </div>
        )}
      </div>
      <div className="dates" aria-hidden="true">
        {Array.from(new Set(ticks)).map((i) => (
          <span key={i}>{series[i]?.label}</span>
        ))}
      </div>
    </div>
  );
}
