import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./art.tsx";
import type { IncludedRequest, Report } from "./report.tsx";

function RequestList({ lang, models, rows }: Report) {
  const [offset, setOffset] = useState(0);
  const [item, select] = useState<IncludedRequest>();
  const dialog = useRef<HTMLDialogElement>(null);
  const tr = lang === "tr";
  const included = tr ? "Plana dâhil" : "Included";
  const title = tr ? "İstek ayrıntıları" : "Request details";
  const duration = tr ? "Süre" : "Duration";
  const source = tr ? "Kaynak" : "Source";
  const date = tr ? "Tarih ve saat" : "Date and time";
  const when = new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const seconds = new Intl.NumberFormat(lang, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const elapsed = (r: IncludedRequest) => `${seconds.format(r.duration / 1000)} ${tr ? "sn" : "s"}`;
  const size = 6;
  return (
    <>
      <div className="history">
        <div aria-hidden="true">
          <span>Model</span>
          <span>{date}</span>
          <span>{source}</span>
          <span>{duration}</span>
        </div>
        {rows.slice(offset, offset + size).map((r) => (
          <button
            type="button"
            aria-haspopup="dialog"
            key={r.id}
            onClick={() => {
              select(r);
              dialog.current?.showModal();
            }}
          >
            <b>
              <span className={`series-${r.model} dot`} />
              {models[r.model]}
            </b>
            <time dateTime={new Date(r.at).toISOString()}>{when.format(r.at)}</time>
            <span>{included}</span>
            <span>{elapsed(r)}</span>
            <Icon name="next" size={16} />
          </button>
        ))}
      </div>
      {rows.length > size && (
        <div className="pagination">
          <small aria-live="polite">
            {offset + 1}–{Math.min(offset + size, rows.length)} / {rows.length.toLocaleString(lang)}
          </small>
          <button
            type="button"
            disabled={!offset}
            aria-label={tr ? "Önceki sayfa" : "Previous page"}
            onClick={() => setOffset(offset - size)}
          >
            <Icon name="next" size={16} />
          </button>
          <button
            type="button"
            disabled={offset + size >= rows.length}
            aria-label={tr ? "Sonraki sayfa" : "Next page"}
            onClick={() => setOffset(offset + size)}
          >
            <Icon name="next" size={16} />
          </button>
        </div>
      )}
      <dialog
        className="report-dialog"
        aria-label={title}
        ref={dialog}
        onClose={() => select(undefined)}
      >
        <div className="row between">
          <h2>{title}</h2>
          <button
            type="button"
            className="icon"
            aria-label={tr ? "Kapat" : "Close"}
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </button>
        </div>
        {item && (
          <dl>
            <div>
              <dt>Model</dt>
              <dd>
                <span className={`series-${item.model} dot`} />
                {models[item.model]}
              </dd>
            </div>
            <div>
              <dt>{date}</dt>
              <dd>
                {new Date(item.at).toLocaleString(lang, {
                  dateStyle: "medium",
                  timeStyle: "medium",
                })}
              </dd>
            </div>
            <div>
              <dt>{duration}</dt>
              <dd>{elapsed(item)}</dd>
            </div>
            <div>
              <dt>{source}</dt>
              <dd>{included} · Free</dd>
            </div>
            {item.tokens ? (
              <>
                <div>
                  <dt>{tr ? "Girdi token sayısı" : "Input tokens"}</dt>
                  <dd>{item.tokens.input.toLocaleString(lang)}</dd>
                </div>
                <div>
                  <dt>{tr ? "Çıktı token sayısı" : "Output tokens"}</dt>
                  <dd>{item.tokens.output.toLocaleString(lang)}</dd>
                </div>
              </>
            ) : (
              <div>
                <dt>{tr ? "Token sayısı" : "Token count"}</dt>
                <dd>{tr ? "Mevcut değil" : "Unavailable"}</dd>
              </div>
            )}
            <div>
              <dt>{tr ? "İstek kimliği" : "Request ID"}</dt>
              <dd>
                <code>{item.id}</code>
              </dd>
            </div>
          </dl>
        )}
      </dialog>
    </>
  );
}

function DailyRows(report: Report) {
  const { lang, days, model, models } = report;
  const tr = lang === "tr";
  const [iso, openDay] = useState<string>();
  const selected = days.find((d) => d.iso === iso);
  const back = useRef<HTMLButtonElement>(null);
  const dayButton = useRef<HTMLButtonElement>(null);
  const [previous, remember] = useState<string>();
  useLayoutEffect(() => {
    if (iso) {
      back.current?.focus();
    } else if (previous) dayButton.current?.focus();
  }, [iso, previous]);
  if (selected)
    return (
      <>
        <button
          className="text-button"
          type="button"
          ref={back}
          onClick={() => {
            remember(iso);
            openDay(undefined);
          }}
        >
          {tr ? "Günlük döküme dön" : "Back to daily breakdown"}
        </button>
        <h3>
          {selected.label} · {selected.requests.length.toLocaleString(lang)}{" "}
          {tr ? "istek" : selected.requests.length === 1 ? "request" : "requests"}
        </h3>
        {selected.requests.length > 0 && (
          <RequestList {...report} rows={selected.requests.toReversed()} />
        )}
      </>
    );
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">{tr ? "Tarih" : "Date"}</th>
          {model < 0 &&
            models.map((name, i) => (
              <th key={name} scope="col">
                <span className={`series-${i} dot`} />
                {name}
              </th>
            ))}
          <th scope="col">{tr ? "İstek" : "Requests"}</th>
        </tr>
      </thead>
      <tbody>
        {days.toReversed().map((d) => (
          <tr key={d.iso}>
            <th scope="row">
              <button
                className="text-button"
                type="button"
                ref={previous === d.iso ? dayButton : undefined}
                onClick={() => openDay(d.iso)}
                aria-label={tr ? `${d.label} isteklerini göster` : `Show requests for ${d.label}`}
              >
                {d.label}
                <Icon name="next" size={14} />
              </button>
            </th>
            {model < 0 && d.amounts.map((count, i) => <td key={models[i]}>{count}</td>)}
            <td>{d.requests.length}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ReportDetails(report: Report) {
  const { lang, days, model, rows } = report;
  const scope = `${days.at(0)?.iso}-${days.at(-1)?.iso}-${model}`;
  const [view, show] = useState("history");
  const tr = lang === "tr";
  const tabs = [
    ["history", tr ? "İstek geçmişi" : "Request history"],
    ["daily", tr ? "Günlük döküm" : "Daily breakdown"],
    ["source", tr ? "Kullanım kaynağı" : "Funding source"],
  ] as const;
  return (
    <div className="report-details">
      <div className="switches">
        {tabs.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => show(id)}>
            {name}
          </button>
        ))}
      </div>
      {view === "history" &&
        (rows.length ? (
          <RequestList key={scope} {...report} />
        ) : (
          <p>{tr ? "Kayıt yok." : "No records."}</p>
        ))}
      {view === "daily" && <DailyRows key={scope} {...report} />}
      {view === "source" && (
        <div className="funding">
          <p>
            {tr
              ? "Seçili dönemdeki plan kullanımı ve bakiyelerden düşülen tutarlar."
              : "Included requests and balance deductions for this period."}
          </p>
          <dl>
            <div>
              <dt>{tr ? "Free planına dâhil" : "Included in Free"}</dt>
              <dd>
                {rows.length.toLocaleString(lang)}{" "}
                {tr ? "istek" : rows.length === 1 ? "request" : "requests"}
              </dd>
            </div>
            {(tr
              ? ["Telafi bakiyesi", "Promosyon bakiyesi", "Satın alınan bakiye"]
              : ["Goodwill balance", "Promotional balance", "Purchased balance"]
            ).map((source) => (
              <div key={source}>
                <dt>{source}</dt>
                <dd>
                  {(0).toLocaleString(lang, {
                    style: "currency",
                    currency: "USD",
                    currencyDisplay: "code",
                  })}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <small className="zone">
        {tr ? "Yerel saat" : "Local time"} · {Intl.DateTimeFormat().resolvedOptions().timeZone}
      </small>
    </div>
  );
}
