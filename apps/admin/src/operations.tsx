import {
  type Inquiry,
  pageSize,
  type StaffAction,
  type StaffView,
  type Timeline,
  timelineReply,
} from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { useLayoutEffect, useRef, useState } from "react";
import "./operations.css";

type Props = Readonly<{
  user: StaffView;
  busy: boolean;
  tr: boolean;
  only?: string;
  target?: string;
  choose?: (resource: string) => boolean;
  inspect?: (item: { resource: string; order: string }) => void;
  why: Inquiry["reason"] | undefined;
  refresh: (body: StaffAction, message: string, read: boolean) => Promise<unknown>;
}>;
type Report = NonNullable<Timeline["report"]>;
const states = {
  interrupted: ["Interrupted", "Kesildi"],
  timeout: ["Timed out", "Zaman aşımı"],
  cancelled: ["Cancelled", "İptal edildi"],
  paid: ["Paid", "Ödendi"],
  pending: ["Pending", "Bekliyor"],
  review: ["Under review", "İnceleniyor"],
  declined: ["Declined", "Reddedildi"],
  filed: ["Filed", "Başvuru alındı"],
  approved: ["Approved", "Onaylandı"],
  submitted: ["Submitted", "İletildi"],
  failed: ["Failed", "Başarısız"],
  posted: ["Refunded", "İade edildi"],
  withdrawn: ["Withdrawn", "Geri çekildi"],
  denied: ["Denied", "Reddedildi"],
  failure: ["Failed", "Başarısız"],
  success: ["Successful", "Başarılı"],
};
function displays(tr: boolean) {
  const locale = tr ? "tr-TR" : "en-US";
  const usd = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "code",
    maximumFractionDigits: 7,
  });
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  return {
    at: (v: number) => `${date.format(v)} UTC`,
    money: (v: number | null, scale = 10_000_000) =>
      v === null ? localize(tr, "Under review", "İnceleniyor") : usd.format(v / scale),
    state: (v: keyof typeof states) => states[v][tr ? 1 : 0],
  };
}
function Results({ report, tr, page }: Readonly<{ report: Report; tr: boolean; page: number }>) {
  const { money, state, at } = displays(tr);
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  return (
    <>
      <div className="ops-overview">
        <div>
          {t("Last recorded plan", "Son kayıtlı plan")}
          <strong>{report.lastPlan ?? "—"}</strong>
        </div>
        <div>
          {t("Unspent prepaid funds", "Harcanmamış bakiye")}
          <strong>{money(report.prepaid)}</strong>
        </div>
        <div>
          {t("Open attempts", "Açık denemeler")}
          <strong>{report.open}</strong>
        </div>
      </div>
      <h3>{t("Contribution by plan and model", "Plan ve model bazında katkı")}</h3>
      {report.open > 0 && (
        <p className="warn" role="status">
          {t(
            "Totals are provisional. Model totals, provider costs and net contribution exclude open attempts.",
            "Toplamlar henüz kesinleşmedi. Açık denemeler model toplamlarına, sağlayıcı maliyetlerine ve net katkıya dahil değildir.",
          )}
        </p>
      )}
      <p>
        {t(
          "Estimate before fees. Plan rows include subscription sales after refunds, excluding tax. Model rows exclude subscription sales. Credits and unused top-ups are not revenue.",
          "Ücretler öncesi tahmin. Plan satırlarında iade ve vergi düşülmüş abonelik satışları dahildir. Model satırları abonelik satışlarını içermez. Krediler ve kullanılmamış yüklemeler gelir sayılmaz.",
        )}
      </p>
      {report.plans.length === 0 && (
        <p>{t("No settled activity yet.", "Henüz kesinleşmiş işlem yok.")}</p>
      )}
      {[report.plans, report.models].map((rows, index) => {
        const label =
          index === 0
            ? t("All activity by plan", "Tüm hareketler · plan")
            : t(`Models on page ${page}`, `${page}. sayfadaki modeller`);
        if (!rows.length)
          return index === 0 ? null : (
            <p key="empty">
              {label} ·{" "}
              {t(
                "No settled model totals on this page.",
                "Bu sayfada kesinleşmiş model toplamı yok.",
              )}
            </p>
          );
        const columns = rows.map((r) => {
          const title = "model" in r ? `${r.plan} · ${r.model}` : r.plan;
          const metrics = [
            ...("salesCents" in r
              ? [[t("Subscriptions", "Abonelikler"), money(r.salesCents, 100)]]
              : []),
            [t("Billed usage", "Ücretli kullanım"), money(r.purchased)],
            [t("Promotions", "Promosyon"), money(r.promotion)],
            [t("Goodwill", "Hediye"), money(r.goodwill)],
            [t("Corrections applied", "Düşülen düzeltme"), money(r.corrected)],
            [t("Provider cost", "Sağlayıcı maliyeti"), money(r.providerMicroUSD, 1_000_000)],
            [t("Net contribution", "Net katkı"), money(r.contribution)],
            [
              t("Settled attempts", "Kesinleşen deneme"),
              r.attempts.toLocaleString(tr ? "tr" : "en"),
            ],
          ];
          return { title, metrics };
        });
        return (
          <div className={index === 0 ? "ops-totals" : "ops-totals current-page"} key={label}>
            <h4>{label}</h4>
            <div className="ops-comparison">
              <table aria-label={label}>
                <thead>
                  <tr>
                    <th scope="col">{t("Measure", "Ölçüt")}</th>
                    {columns.map((c) => (
                      <th key={c.title} scope="col">
                        {c.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {columns[0]?.metrics.map(([key], n) => (
                    <tr key={key}>
                      <th scope="row">{key}</th>
                      {columns.map((c) => (
                        <td key={c.title}>{c.metrics[n]?.[1]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ops-cards">
              {columns.map(({ title, metrics }) => (
                <article className="ops-group" key={title}>
                  <strong>
                    {title} ·{" "}
                    {index === 0
                      ? t("All pages", "Tüm sayfalar")
                      : t(`Page ${page}`, `Sayfa ${page}`)}
                  </strong>
                  <dl>
                    {metrics.map(([key, value]) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))}
            </div>
          </div>
        );
      })}
      <h3>{t("Dispatch history", "İstek geçmişi")}</h3>
      <p>
        {t(
          "One request can have several attempts. Each line shows the request ID for that attempt.",
          "Bir istek için birden çok deneme olabilir. Her satır o denemeye ait istek kimliğini gösterir.",
        )}
      </p>
      {report.calls.length === 0 ? (
        <p>{t("No dispatches on this page.", "Bu sayfada istek yok.")}</p>
      ) : (
        <ul>
          {report.calls.map((row, i) => (
            <li key={JSON.stringify([row.operation, row.at, i])}>
              {at(row.at)} · {row.plan} · {row.model} · {state(row.outcome)} · {row.operation}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
function Payments({
  payments,
  inspect,
  tr,
}: {
  readonly inspect: ((order: string) => void) | undefined;
  readonly payments: NonNullable<Timeline["payments"]>;
  readonly tr: boolean;
}) {
  const { state, at, money } = displays(tr);
  return (
    <>
      <h3>{localize(tr, "Payments and refunds", "Ödemeler ve iadeler")}</h3>
      {payments.length === 0 && (
        <p>{localize(tr, "No payments on this page.", "Bu sayfada ödeme yok.")}</p>
      )}
      {payments.map((r) => (
        <article key={r.order} className="ops-group">
          <b>
            {r.plan ?? localize(tr, "Top-up", "Bakiye yükleme")} · {money(r.total, 100)} ·{" "}
            {state(r.state)}
          </b>
          <div>
            {at(r.at)} · {r.order}
          </div>
          {r.disputed && <p>{localize(tr, "Disputed", "İtiraz edildi")}</p>}
          {r.unmatched && (
            <p>
              {localize(
                tr,
                "Balance reversed · payout not reconciled",
                "Bakiye geri alındı · ödeme mutabakatı bekleniyor",
              )}
            </p>
          )}
          {r.claim && (
            <p>
              {localize(tr, "Refund", "İade")} · {state(r.claim)} · {money(r.amount, 100)}
            </p>
          )}
          {inspect && (r.claim === "filed" || r.claim === "pending") && (
            <button type="button" onClick={() => inspect(r.order)}>
              {localize(tr, "Inspect refund request", "İade talebini incele")}
            </button>
          )}
        </article>
      ))}
    </>
  );
}

export function Operations({ user, busy, why, refresh, tr, only, target, choose, inspect }: Props) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Timeline>();
  const [limit, setLimit] = useState(8);
  const [failed, setFailed] = useState(false);
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const source = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const pageTitle = useRef<HTMLHeadingElement>(null);
  const scope = JSON.stringify([
    user.actor,
    user.revision,
    why,
    only,
    user.accounts,
    user.resources.map((r) => [r.id, r.permissions]),
  ]);
  const context = useRef({ scope });
  useLayoutEffect(() => {
    context.current = { scope };
    setFailed(false);
    setResult(undefined);
  }, [scope]);
  useLayoutEffect(() => {
    if (result) pageTitle.current?.focus();
  }, [result]);
  const accounts = new Set(user.accounts);
  const records = user.resources.filter(
    (row) =>
      (!only || row.id === only) &&
      accounts.has(row.id) &&
      (row.permissions.includes("payment.read") || row.permissions.includes("report")),
  );
  const heading = only ? "ops-thread-title" : "ops-title";
  const normalize = (text: string) => text.trim().toLocaleLowerCase(tr ? "tr-TR" : "en-US");
  const matches = records.filter((row) => normalize(row.label).includes(normalize(query)));
  const selected = records.find(
    (row) => row.id === result?.resource && (only ?? target) === row.id,
  );
  useLayoutEffect(() => {
    if (result && !selected) setResult(undefined);
  }, [selected, result]);
  if (!records.length) return null;
  async function load(
    resource: string,
    offset = 0,
    snapshot?: string,
    trigger?: HTMLButtonElement,
  ) {
    if (!why || busy || choose?.(resource) === false) return;
    if (trigger) source.current = trigger;
    setFailed(false);
    setResult(undefined);
    const active = context.current;
    const parsed = timelineReply.safeParse(
      await refresh(
        {
          action: "timeline",
          actor: user.actor,
          revision: user.revision,
          resource,
          reason: why,
          offset,
          ...(snapshot ? { snapshot } : {}),
        },
        "",
        false,
      ),
    );
    if (active !== context.current) return;
    if (
      parsed.success &&
      parsed.data.resource === resource &&
      parsed.data.revision === user.revision &&
      parsed.data.offset === offset &&
      (!snapshot || parsed.data.snapshot === snapshot)
    )
      setResult(parsed.data);
    else setFailed(true);
  }
  return (
    <section className="operations" aria-labelledby={heading}>
      <h2 id={heading}>
        {only
          ? t("Activity for this support account", "Bu destek hesabının hareketleri")
          : t("Account activity", "Hesap hareketleri")}
      </h2>
      {!only && (
        <label>
          {t("Search by account label", "Hesap adına göre ara")}
          <input
            type="search"
            ref={search}
            value={query}
            disabled={busy}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(8);
              setResult(undefined);
              setFailed(false);
            }}
          />
        </label>
      )}
      {!why && (
        <small>
          {t(
            "Select a reason above to read account history.",
            "Hesap geçmişini görmek için yukarıdan bir gerekçe seçin.",
          )}
        </small>
      )}
      {matches.length === 0 && (
        <>
          <output>{t("No matching accounts.", "Eşleşen hesap yok.")}</output>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                search.current?.focus();
              }}
            >
              {t("Clear search", "Aramayı temizle")}
            </button>
          )}
        </>
      )}
      <div className="actions">
        {matches.slice(0, limit).map((row) => (
          <button
            key={row.id}
            aria-pressed={selected === row}
            type="button"
            disabled={busy || !why}
            onClick={(e) => {
              void load(row.id, 0, undefined, e.currentTarget);
            }}
          >
            {only ? t("View account activity", "Hesap hareketlerini görüntüle") : row.label}
            {!only && records.some((r) => r.label === row.label && r.id !== row.id) && (
              <> · {row.id}</>
            )}
          </button>
        ))}
      </div>
      {matches.length > limit && (
        <button type="button" disabled={busy} onClick={() => setLimit(limit + 8)}>
          {t("Show more accounts", "Daha fazla hesap göster")}
        </button>
      )}
      {failed && (
        <p role="alert">
          {t(
            "Could not load the record. Refresh access and retry.",
            "Kayıt yüklenemedi. Yetkileri yenileyip tekrar deneyin.",
          )}
        </p>
      )}
      {result && selected && (
        <>
          <h3 ref={pageTitle} tabIndex={-1} aria-live="polite">
            {selected.label} · {result.active ? t("Active", "Etkin") : t("Suspended", "Askıda")} ·{" "}
            {t("Page", "Sayfa")} {1 + result.offset / pageSize}
          </h3>
          {result.payments && selected.permissions.includes("payment.read") && (
            <Payments
              payments={result.payments}
              tr={tr}
              inspect={
                inspect &&
                !busy &&
                user.finance?.includes(selected.id) &&
                selected.permissions.includes("refund")
                  ? (order) => inspect({ resource: selected.id, order })
                  : undefined
              }
            />
          )}
          {result.report && selected.permissions.includes("report") && (
            <Results report={result.report} tr={tr} page={1 + result.offset / pageSize} />
          )}
          <div className="actions">
            <button
              disabled={busy || !result.offset}
              type="button"
              onClick={() => void load(selected.id, result.offset - pageSize, result.snapshot)}
            >
              {t("Previous page", "Önceki sayfa")}
            </button>
            <button
              disabled={busy || !result.more}
              type="button"
              onClick={() => void load(selected.id, result.offset + pageSize, result.snapshot)}
            >
              {t("Next page", "Sonraki sayfa")}
            </button>
            <button
              disabled={busy}
              type="button"
              onClick={() => {
                setResult(undefined);
                source.current?.focus();
              }}
            >
              {t("Close account history", "Hesap geçmişini kapat")}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
