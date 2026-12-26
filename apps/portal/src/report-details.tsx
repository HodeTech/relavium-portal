import { localize } from "@portal/ui/localize";
import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./art.tsx";
import type { IncludedRequest, Report } from "./report.tsx";

function RequestList({ lang, models, rows }: Report) {
  const [offset, setOffset] = useState(0);
  const [item, setItem] = useState<IncludedRequest>();
  const dialog = useRef<HTMLDialogElement>(null);
  const tr = lang === "tr";
  const included = localize(tr, "Included", "Plana dâhil");
  const title = localize(tr, "Request details", "İstek ayrıntıları");
  const duration = localize(tr, "Duration", "Süre");
  const source = localize(tr, "Source", "Kaynak");
  const date = localize(tr, "Date and time", "Tarih ve saat");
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
  const elapsed = (r: IncludedRequest) =>
    `${seconds.format(r.duration / 1000)} ${localize(tr, "s", "sn")}`;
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
              setItem(r);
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
            aria-label={localize(tr, "Previous page", "Önceki sayfa")}
            onClick={() => setOffset(offset - size)}
          >
            <Icon name="next" size={16} />
          </button>
          <button
            type="button"
            disabled={offset + size >= rows.length}
            aria-label={localize(tr, "Next page", "Sonraki sayfa")}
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
        onClose={() => setItem(undefined)}
      >
        <div className="row between">
          <h2>{title}</h2>
          <button
            type="button"
            className="icon"
            aria-label={localize(tr, "Close", "Kapat")}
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
                  <dt>{localize(tr, "Input tokens", "Girdi token sayısı")}</dt>
                  <dd>{item.tokens.input.toLocaleString(lang)}</dd>
                </div>
                <div>
                  <dt>{localize(tr, "Output tokens", "Çıktı token sayısı")}</dt>
                  <dd>{item.tokens.output.toLocaleString(lang)}</dd>
                </div>
              </>
            ) : (
              <div>
                <dt>{localize(tr, "Token count", "Token sayısı")}</dt>
                <dd>{localize(tr, "Unavailable", "Mevcut değil")}</dd>
              </div>
            )}
            <div>
              <dt>{localize(tr, "Request ID", "İstek kimliği")}</dt>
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
  const [iso, setIso] = useState<string>();
  const selected = days.find((d) => d.iso === iso);
  const back = useRef<HTMLButtonElement>(null);
  const dayButton = useRef<HTMLButtonElement>(null);
  const [previous, setPrevious] = useState<string>();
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
            setPrevious(iso);
            setIso(undefined);
          }}
        >
          {localize(tr, "Back to daily breakdown", "Günlük döküme dön")}
        </button>
        <h3>
          {selected.label} · {selected.requests.length.toLocaleString(lang)}{" "}
          {localize(tr, selected.requests.length === 1 ? "request" : "requests", "istek")}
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
          <th scope="col">{localize(tr, "Date", "Tarih")}</th>
          {model < 0 &&
            models.map((name, i) => (
              <th key={name} scope="col">
                <span className={`series-${i} dot`} />
                {name}
              </th>
            ))}
          <th scope="col">{localize(tr, "Requests", "İstek")}</th>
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
                onClick={() => setIso(d.iso)}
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
  const [view, setView] = useState("history");
  const tr = lang === "tr";
  const tabs = [
    ["history", localize(tr, "Request history", "İstek geçmişi")],
    ["daily", localize(tr, "Daily breakdown", "Günlük döküm")],
    ["source", localize(tr, "Funding source", "Kullanım kaynağı")],
  ] as const;
  return (
    <div className="report-details">
      <div className="switches">
        {tabs.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
            {name}
          </button>
        ))}
      </div>
      {view === "history" &&
        (rows.length ? (
          <RequestList key={scope} {...report} />
        ) : (
          <p>{localize(tr, "No records.", "Kayıt yok.")}</p>
        ))}
      {view === "daily" && <DailyRows key={scope} {...report} />}
      {view === "source" && (
        <div className="funding">
          <p>
            {localize(
              tr,
              "Included requests and balance deductions for this period.",
              "Seçili dönemdeki plan kullanımı ve bakiyelerden düşülen tutarlar.",
            )}
          </p>
          <dl>
            <div>
              <dt>{localize(tr, "Included in Free", "Free planına dâhil")}</dt>
              <dd>
                {rows.length.toLocaleString(lang)}{" "}
                {localize(tr, rows.length === 1 ? "request" : "requests", "istek")}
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
        {localize(tr, "Local time", "Yerel saat")} ·{" "}
        {Intl.DateTimeFormat().resolvedOptions().timeZone}
      </small>
    </div>
  );
}
