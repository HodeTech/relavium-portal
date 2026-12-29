import {
  annualSavings,
  type PlanRelease as Release,
  type PlanTerms as Terms,
} from "@portal/contracts/checkout";
import { Icon } from "./art.tsx";
import { Price, usd } from "./checkout-ui.tsx";
import type { PlanComparisonProps } from "./commerce.tsx";
import { Promotions } from "./promotions.tsx";
import { Choices } from "./subscription.tsx";
import "./plan-comparison.css";

function percent(value: number, tr: boolean) {
  return new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "percent",
    maximumFractionDigits: value < 0.01 ? 6 : 2,
  }).format(value / 100);
}

function AnnualNote({ plans, tr }: Readonly<{ plans: Release[]; tr: boolean }>) {
  const twoMonths = plans.every(({ terms }) => terms.annual === 10 * terms.monthly);
  return (
    <div className="annual-note">
      <Icon name="calendar" size={20} />
      <div>
        <strong>
          {twoMonths
            ? tr
              ? "10 ay fiyatına 12 ay."
              : "Get 12 months for the price of 10."
            : tr
              ? "12 aylık ödeme ile yıllık fiyatı karşılaştırın."
              : "Compare annual prices with 12 monthly payments."}
        </strong>{" "}
        {tr
          ? "Peşin ödeyin. Kullanım hakkınız her ay yenilenir."
          : "Pay once upfront. Your allowance renews each month."}
      </div>
    </div>
  );
}

function AnnualPrice({ terms, tr }: Readonly<{ terms: Terms; tr: boolean }>) {
  const { regular, saved, percent: rate, monthly } = annualSavings(terms);
  const average =
    monthly < 1
      ? new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
          style: "currency",
          currency: "USD",
          currencyDisplay: "code",
          maximumFractionDigits: 4,
        }).format(monthly / 100)
      : usd(monthly, tr);
  return (
    <div className="annual-price">
      {saved > 0 ? (
        <>
          <small>
            {tr ? "12 aylık ödeme" : "12 monthly payments"} <s>{usd(regular, tr)}</s>
          </small>
          <strong className="annual-saving">
            {tr ? `${percent(rate, tr)} indirim` : `${percent(rate, tr)} off`}
          </strong>
          <small className="annual-total">
            {tr ? `${usd(saved, tr)} tasarruf` : `Save ${usd(saved, tr)}`}
          </small>
        </>
      ) : (
        <small>{tr ? "12 aylık ödeme ile aynı fiyat" : "Same price as 12 monthly payments"}</small>
      )}
      <small>
        ≈ {average} / {tr ? "ay" : "month"}
      </small>
    </div>
  );
}

function Capacity({ terms, tr }: Readonly<{ terms: Terms; tr: boolean }>) {
  const { week, short, normal, peak } = terms;
  const noCap = tr ? "Ayrı sınır yok" : "No separate cap";
  return (
    <dl className="plan-capacity">
      <div>
        <dt>{tr ? "Haftalık sınır" : "Weekly cap"}</dt>
        <dd>{week === null ? noCap : tr ? `Aylık haktan %${week}` : `${week}% of monthly`}</dd>
      </div>
      <div>
        <dt>{tr ? "5 saatlik sınır" : "5-hour cap"}</dt>
        <dd>{short === null ? noCap : tr ? `Haftalık haktan %${short}` : `${short}% of weekly`}</dd>
      </div>
      <div>
        <dt>{tr ? "Eşzamanlı istek" : "Concurrent requests"}</dt>
        <dd>{tr ? `${normal} normal · en çok ${peak}` : `${normal} normal · up to ${peak}`}</dd>
      </div>
    </dl>
  );
}

function PlanCard({
  release: { plan, terms, number },
  rank,
  props,
  codesBlocked,
}: Readonly<{
  release: Release;
  rank: number;
  props: PlanComparisonProps;
  codesBlocked: boolean;
}>) {
  const { data, tr, values, period, blocked, select } = props;
  const { annual } = period;
  const applicable =
    !codesBlocked &&
    !data.subscription &&
    (!values.plans.length || (!annual && values.plans.includes(plan)));
  const offers = applicable ? values.known : [];
  const discount = offers.find((o) => o.kind === "discount" && o.plan === plan);
  const credit = offers.find((o) => o.kind === "grant");
  const invalidDiscount = !!discount && discount.cents >= terms.monthly;
  const paid = data.subscription;
  const current =
    paid?.active &&
    paid.item.plan === plan &&
    (paid.item.months === 12) === annual &&
    (paid.release?.number ?? 0) === number &&
    !data.termPaused;
  const layers = Array.from({ length: rank }, (_, i) => 10 + (rank - 1) * 2.5 - 5 * i);
  const item = { kind: "subscription", plan, months: annual ? 12 : 1 } as const;
  return (
    <article
      className="checkout-row tier"
      aria-labelledby={`option-${plan}`}
      data-current={!!current}
    >
      <div className="tier-name">
        <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
          {layers.map((height) => (
            <path
              key={height}
              d="M3 8 18 1 33 8 18 15Z"
              transform={`translate(0 ${height})`}
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
              fill={height === layers.at(-1) ? "currentColor" : "var(--sheet)"}
            />
          ))}
        </svg>
        <h3 id={`option-${plan}`}>{plan}</h3>
      </div>
      <div className="plan-price">
        <small>
          {annual ? (tr ? "Yıllık peşin" : "Annual upfront") : tr ? "Aylık" : "Per month"}
        </small>
        {discount && !invalidDiscount && (
          <div className="plan-saving">
            <small>{tr ? "İlk ay" : "First month"}</small>
            <Price data={data} tr={tr} value={terms.monthly - discount.cents} />
            <small>
              {tr ? "İndirim" : "Discount"} · {usd(discount.cents, tr)}
            </small>
            <small>{tr ? "Sonraki aylar" : "Then each month"}</small>
          </div>
        )}
        <Price data={data} tr={tr} value={annual ? terms.annual : terms.monthly} />
        {invalidDiscount && (
          <small role="status">
            {tr
              ? "Bu kod güncel fiyata uygulanamıyor. Kodu kaldırın."
              : "This code no longer applies at this price. Remove the code."}
          </small>
        )}
        {credit && !invalidDiscount && (
          <small className="plan-credit">
            {tr ? "Ödeme sonrası kredi" : "Credit after payment"} · {usd(credit.cents, tr)} ·{" "}
            {credit.days} {tr ? "gün" : credit.days === 1 ? "day" : "days"}
          </small>
        )}
      </div>
      {annual && <AnnualPrice terms={terms} tr={tr} />}
      <div className="capacity-limits" id={`terms-${plan}`}>
        <Capacity terms={terms} tr={tr} />
      </div>
      <div className="plan-action">
        <Choices
          {...props}
          codes={values.codes}
          blocked={
            blocked || codesBlocked || invalidDiscount || (values.plans.length > 0 && !applicable)
          }
          item={item}
          select={select}
        />
      </div>
    </article>
  );
}

export function PlanComparison(props: PlanComparisonProps) {
  const { data, tr, values, busy } = props;
  const codesBlocked =
    values.invalid ||
    values.duplicate ||
    values.incompatible ||
    (values.codes.length > 0 && (!!props.pending || !!data.subscription));
  const { annual, setAnnual, filter, setFilter } = props.period;
  const catalog = Object.values(data.catalog);
  const plans = catalog.filter(({ terms }) => {
    if (filter === "five") return terms.short === null;
    if (filter === "week") return terms.week === null;
    return true;
  });
  const first = catalog[0]?.terms;
  const sharedRate =
    first &&
    catalog.every(({ terms }) => terms.annual * first.monthly === first.annual * terms.monthly)
      ? annualSavings(first).percent
      : 0;
  return (
    <section
      className="panel stack comparison"
      aria-labelledby="compare-plans"
      aria-describedby="capacity-note"
    >
      <div className="plan-toolbar">
        <div className="row between">
          <h2 id="compare-plans" tabIndex={-1}>
            {tr ? "Bireysel planlar" : "Individual plans"}
          </h2>
          <fieldset className="period-switch" aria-label={tr ? "Ödeme dönemi" : "Billing period"}>
            {[false, true].map((y) => (
              <button
                type="button"
                key={String(y)}
                disabled={busy}
                aria-label={y ? (tr ? "Yıllık" : "Annual") : tr ? "Aylık" : "Monthly"}
                aria-describedby={y && sharedRate > 0 ? "annual-hint" : undefined}
                aria-pressed={y === annual}
                onClick={() => setAnnual(y)}
              >
                {y ? (tr ? "Yıllık" : "Annual") : tr ? "Aylık" : "Monthly"}
                {y && sharedRate > 0 && (
                  <span className="annual-hint" id="annual-hint">
                    {tr ? `${percent(sharedRate, tr)} indirim` : `${percent(sharedRate, tr)} off`}
                  </span>
                )}
              </button>
            ))}
          </fieldset>
        </div>
        <div aria-live="polite">
          {annual && catalog.length > 0 && <AnnualNote tr={tr} plans={catalog} />}
        </div>
        <p>
          {tr
            ? "Tüm ücretli planlar aynı modelleri içerir. Fiyatlara vergi dahil değildir."
            : "All paid plans include the same models. Prices exclude tax."}
        </p>
        <div className="plan-tools">
          <div className="row plan-filter">
            <select
              aria-label={tr ? "Kullanım sınırları" : "Usage limits"}
              id="plan-window-filter"
              value={filter}
              disabled={busy}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">{tr ? "Tüm planlar" : "All plans"}</option>
              <option value="five">{tr ? "5 saatlik sınır yok" : "No 5-hour cap"}</option>
              <option value="week">{tr ? "Haftalık sınır yok" : "No weekly cap"}</option>
            </select>
            <output htmlFor="plan-window-filter">
              {tr
                ? `${plans.length} / ${catalog.length} plan`
                : `${plans.length} of ${catalog.length} plans`}
            </output>
          </div>
          {data.campaigns && <Promotions {...props} campaigns={data.campaigns} />}
        </div>
        {annual && values.plans.length > 0 && (
          <small role="status">
            {tr
              ? "İlk ay indirimi için Aylık seçeneğine geçin veya kodları temizleyin."
              : "Choose Monthly for a first-month discount or clear the codes."}
          </small>
        )}
        {values.plans.length > 0 && !plans.some(({ plan }) => values.plans.includes(plan)) && (
          <p role="status">
            {tr
              ? "Kodun geçerli olduğu planları görmek için Tüm planlar seçeneğine dönün."
              : "Choose All plans to see the plans this code applies to."}
          </p>
        )}
      </div>
      {!plans.length && (
        <div className="surface-card">
          <p role="status">{tr ? "Bu filtreye uygun plan yok." : "No plans match this filter."}</p>
          <button type="button" disabled={busy} onClick={() => setFilter("all")}>
            {tr ? "Tüm planları göster" : "Show all plans"}
          </button>
        </div>
      )}
      <div className="plan-list">
        {plans.map((release) => (
          <PlanCard
            key={release.plan}
            release={release}
            rank={catalog.indexOf(release) + 1}
            props={props}
            codesBlocked={codesBlocked}
          />
        ))}
      </div>
      <small className="capacity-note" id="capacity-note">
        {tr
          ? "Kullanım hakkı tüm cihazlarınızda ortaktır. Eşzamanlı istek sayısı, kapasite uygun olduğunda normal sınırın üzerine çıkabilir."
          : "All your devices share the same allowance. Concurrent requests can exceed the normal limit when capacity allows."}
      </small>
    </section>
  );
}
