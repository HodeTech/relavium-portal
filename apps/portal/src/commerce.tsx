import { type AccountView, type Language, workspaceError } from "@portal/contracts/access";
import {
  type Billing,
  billing,
  countries,
  currency,
  prices,
  shortcuts,
  windowShares,
} from "@portal/contracts/checkout";
import { notice, viewTimer } from "@portal/ui/private";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./art.tsx";
import {
  type Actions,
  type Command,
  cents,
  country,
  localize,
  Price,
  planTerms,
  refundStatus,
  usd,
} from "./checkout-ui.tsx";
import { money, VerifyUsage } from "./limits.tsx";
import { BillingControls, Document, History, itemName, Review } from "./payments.tsx";
import type { Area, Workspace } from "./portal.tsx";
import {
  type CodeDraft,
  Consent,
  clearCredit,
  Promotions,
  readCredit,
  reserveCredit,
  useCodes,
} from "./promotions.tsx";
import { Refund } from "./refund.tsx";
import { Choices, Schedule, useSchedule } from "./subscription.tsx";
import "./commerce.css";

type Props = Readonly<{
  user: AccountView;
  usageStale: boolean;
  state: Workspace;
  area: "plans" | "billing";
  clearLocator: () => { kind: "return" | "document"; order: string } | null | undefined;
  navigate: (id: Area) => void;
  preferences: (lang: Language, code: string) => void;
}>;
function resolvedRequest(current: Billing | undefined, next: Billing) {
  const pending = current?.pendingCase;
  if (!pending || pending.order === next.pendingCase?.order) return;
  if (next.request?.order === pending.order) return next.request;
  return next.history.find((r) => r.order === pending.order)?.claim;
}
function offerChanged(current: Billing, next: Billing) {
  // A staff edit or another buyer's hold does not advance our billing revision.
  const benefits = current.preview?.benefits ?? current.checkedOffers;
  return benefits?.some(
    (benefit) =>
      !next.checkedOffers?.some(
        (offer) =>
          offer.id === benefit.id &&
          offer.plan === benefit.plan &&
          offer.revision === benefit.revision &&
          offer.kind === benefit.kind &&
          offer.cents === benefit.cents &&
          offer.days === benefit.days,
      ),
  );
}
function checkedDiscounts(current: Billing | undefined, codes?: string[]) {
  const discounts = current?.checkedOffers?.filter(
    (offer) => offer.kind === "discount" && (!codes || codes.includes(offer.code)),
  );
  return discounts?.length ? discounts : undefined;
}
function changeKey(current: Billing) {
  // Stamp the terms shown to the payer, excluding transient notice and cursor fields.
  return JSON.stringify([
    current.revision,
    current.subscription,
    current.renewal,
    current.retryUntil,
    current.profile,
    current.taxBps,
    current.primary,
    current.backup,
    current.methods,
    current.recharge,
    current.armed,
    current.pendingCase?.order,
    current.pendingCase?.state,
    current.profileEligible,
    current.termPaused,
    current.reason === "tax" || current.reason === "reapprove" ? current.reason : "",
    current.committed,
    current.pending,
    current.period,
  ]);
}
function refreshedReview(
  data: Billing | undefined,
  next: Billing,
  recheck: boolean,
  current: boolean,
) {
  if (!data) return { same: false, changed: false, changedOffer: false };
  const changedOffer = recheck && offerChanged(data, next);
  const termsChanged = changeKey(data) !== changeKey(next);
  const sequenceChanged = data.preview?.cycle?.kind === "change" && data.sequence !== next.sequence;
  const same = current && !termsChanged && !changedOffer && !sequenceChanged && !next.dispute;
  return { same, changed: termsChanged || (!same && !changedOffer), changedOffer };
}
function mergeBilling(prior: Billing | undefined, next: Billing, checkingCredit: boolean): Billing {
  if (!prior || (checkingCredit && !prior.document && !prior.request))
    return { ...next, checkedOffers: undefined };
  return {
    ...next,
    preview: prior.preview,
    checkedOffers: prior.preview ? checkedDiscounts(next) : next.checkedOffers,
    document: prior.document,
    request: checkingCredit ? prior.request : next.request,
  };
}
function paymentNote(result: Billing["history"][number], tr: boolean) {
  const status = result.status;
  if (status === "review") return tr ? "Ödeme incelemede." : "Payment under review.";
  if (result.refunded) return tr ? "Ödeme iade edildi." : "Payment refunded.";
  const notes = {
    paid: localize(tr, "Payment confirmed.", "Ödeme onaylandı."),
    declined: localize(
      tr,
      "Payment declined. No charge. Check your payment method.",
      "Ödeme reddedildi. Tutar alınmadı. Ödeme yönteminizi kontrol edin.",
    ),
    cancelled: localize(tr, "Payment cancelled. No charge.", "Ödeme iptal edildi. Tutar alınmadı."),
    pending: "",
  };
  const note = notes[status];
  return note ? `${note} · ${usd(result.total, tr)}` : "";
}
function focusSection(id: string) {
  const title = document.getElementById(id);
  title?.focus({ preventScroll: true });
  title?.scrollIntoView({ block: "start" });
}
function Shortcuts({ tr }: Readonly<{ tr: boolean }>) {
  const labels = {
    fund: ["download", tr ? "Bakiye yükle" : "Add funds"],
    profile: ["account", tr ? "Fatura profili" : "Billing profile"],
    methods: ["billing", tr ? "Ödeme yöntemleri" : "Payment methods"],
    auto: ["refresh", tr ? "Otomatik yükleme" : "Auto-recharge"],
    history: ["receipt", tr ? "Ödeme geçmişi" : "Payment history"],
  } as const;
  return (
    <nav className="shortcuts" aria-label={tr ? "Faturalandırma bölümleri" : "Billing sections"}>
      {Object.entries(labels).map(([id, [icon, label]]) => (
        <button
          key={id}
          aria-controls={`billing-${id}`}
          type="button"
          onClick={() => focusSection(`billing-${id}`)}
        >
          <Icon name={icon} />
          {label}
        </button>
      ))}
    </nav>
  );
}
type PlanActions = Actions & {
  blocked: boolean;
  revealOffers: boolean;
  pending: string | undefined;
  closeReview: (codes?: string[]) => void;
};
type PlanDraft = CodeDraft & {
  annual: boolean;
  setAnnual: (annual: boolean) => void;
  filter: string;
  setFilter: (filter: string) => void;
};
const paidPlans = Object.keys(prices) as (keyof typeof prices)[];
function Plans(
  props: PlanActions & {
    owner: string;
    plan: string;
    values: ReturnType<typeof useCodes>;
    period: PlanDraft;
  },
) {
  const { data, tr, blocked } = props;
  const options = useSchedule(changeKey(data));
  const { values } = props;
  const codesBlocked =
    values.invalid ||
    values.duplicate ||
    values.incompatible ||
    (values.codes.length > 0 && (!!props.pending || !!data.subscription));
  const { annual, setAnnual, filter, setFilter } = props.period;
  const plans = paidPlans.filter((plan) => {
    const [weekly, five] = windowShares[plan];
    if (filter === "five") return five === null;
    if (filter === "week") return weekly === null;
    return true;
  });
  return (
    <>
      <Schedule {...props} restricted={blocked} {...options} />
      <section className="panel stack comparison surface-card">
        <div className="row between">
          <h2 tabIndex={-1} id="compare-plans">
            {localize(tr, "Individual plans", "Bireysel planlar")}
          </h2>
          <fieldset className="period-switch" aria-label={tr ? "Ödeme dönemi" : "Billing period"}>
            {[false, true].map((y) => (
              <button
                type="button"
                key={String(y)}
                disabled={props.busy}
                aria-pressed={y === annual}
                onClick={() => setAnnual(y)}
              >
                {y ? localize(tr, "Annual", "Yıllık") : localize(tr, "Monthly", "Aylık")}
              </button>
            ))}
          </fieldset>
        </div>
        <p>
          {localize(
            tr,
            "All paid plans include the same models. Usage limits apply across your devices. Burst capacity depends on availability. Prices exclude tax.",
            "Tüm ücretli planlarda aynı modelleri kullanabilirsiniz. Limitler tüm cihazlarınızda ortaktır. Yoğun kullanım kapasiteye bağlıdır. Fiyatlara vergi dahil değildir.",
          )}
        </p>
        {annual && (
          <small className="annual-note">
            {localize(
              tr,
              "Pay for 10 months upfront. Allowances refresh each month for 12 months.",
              "10 aylık tutarı peşin ödeyin. Kullanım hakkı 12 ay boyunca her ay yenilenir.",
            )}
          </small>
        )}
        {data.campaigns && <Promotions {...props} campaigns={data.campaigns} />}
        {annual && values.plans.length > 0 && (
          <small>
            {tr
              ? "İlk ay indirimi için Aylık seçeneğine geçin veya kodları temizleyin."
              : "Choose Monthly for a first-month discount or clear the codes."}
          </small>
        )}
        <div className="row between plan-filter">
          <label>
            {tr ? "Kullanım sınırları" : "Usage limits"}
            <select
              id="plan-window-filter"
              value={filter}
              disabled={props.busy}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">{tr ? "Tüm planlar" : "All plans"}</option>
              <option value="five">{tr ? "5 saatlik sınır yok" : "No 5-hour cap"}</option>
              <option value="week">{tr ? "Haftalık sınır yok" : "No weekly cap"}</option>
            </select>
          </label>
          <output htmlFor="plan-window-filter">
            {tr
              ? `${plans.length} / ${paidPlans.length} plan`
              : `${plans.length} of ${paidPlans.length} plans`}
          </output>
        </div>
        {values.plans.length > 0 && !plans.some((plan) => values.plans.includes(plan)) && (
          <p role="status">
            {tr
              ? "Kodun geçerli olduğu planları görmek için Tüm planlar seçeneğine dönün."
              : "Choose All plans to see the plans this code applies to."}
          </p>
        )}
        <div className="plan-list">
          {plans.map((plan) => {
            const value = prices[plan] * (annual ? 10 : 1);
            const applicable =
              !codesBlocked &&
              !data.subscription &&
              (!values.plans.length || (!annual && values.plans.includes(plan)));
            const offers = applicable ? values.known : [];
            const discount = offers.find((o) => o.kind === "discount" && o.plan === plan);
            const credit = offers.find((o) => o.kind === "grant");
            return (
              <article className="checkout-row" key={plan} aria-labelledby={`option-${plan}`}>
                <div>
                  <h3 id={`option-${plan}`}>{plan}</h3>
                  <small className="plan-terms" id={`terms-${plan}`}>
                    {planTerms(plan, tr)}
                  </small>
                </div>
                <div className="plan-price">
                  {discount && (
                    <div className="plan-saving">
                      <small>{localize(tr, "First month", "İlk ay")}</small>
                      <Price data={data} tr={tr} value={value - discount.cents} />
                      <small>
                        {localize(tr, "Discount", "İndirim")} · {usd(discount.cents, tr)}
                      </small>
                      <small>{localize(tr, "Then each month", "Sonraki aylar")}</small>
                    </div>
                  )}
                  <Price data={data} tr={tr} value={value} />
                  <small>
                    {annual
                      ? localize(tr, "Per year", "Yıllık")
                      : localize(tr, "Per month", "Aylık")}
                  </small>
                  {credit && (
                    <small className="plan-credit">
                      {localize(tr, "Credit after payment", "Ödeme sonrası kredi")} ·{" "}
                      {usd(credit.cents, tr)} · {credit.days}{" "}
                      {tr ? "gün" : credit.days === 1 ? "day" : "days"}
                    </small>
                  )}
                </div>
                <Choices
                  {...props}
                  codes={values.codes}
                  blocked={blocked || codesBlocked || (values.plans.length > 0 && !applicable)}
                  item={{ kind: "subscription", plan, months: annual ? 12 : 1 }}
                  select={options.select}
                />
              </article>
            );
          })}
        </div>
      </section>
      {data.campaigns && <Consent {...props} optedIn={data.campaigns.optedIn} />}
    </>
  );
}
function Funding({ data, tr, busy, run, blocked }: Actions & { blocked: boolean }) {
  const [amount, setAmount] = useState("10");
  const value = cents(amount, tr);
  const valid = value >= 500 && value <= 20000;
  return (
    <section className="panel stack surface-card funding">
      <h2 className="section-heading" id="billing-fund" tabIndex={-1}>
        <Icon name="download" />
        {tr ? "Bakiye yükle" : "Add funds"}
      </h2>
      <p>
        {tr
          ? "Tutarlara vergi dahil değildir. Bakiyeniz Free planında da korunur. Bakiye yüklemek Ek Kullanım veya otomatik yükleme ayarlarınızı değiştirmez."
          : "Amounts exclude tax. Funds stay available on Free. Adding funds leaves Extra Usage and auto-recharge unchanged."}
      </p>
      <fieldset className="options" aria-labelledby="billing-fund">
        {shortcuts.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === value}
            onClick={() => setAmount(String(n / 100))}
          >
            <span>{usd(n, tr)}</span>
            {n === 1000 && <small>{tr ? "Önerilen" : "Suggested"}</small>}
          </button>
        ))}
      </fieldset>
      <div className="row between">
        <label>
          {tr ? "Yükleme tutarı" : "Top-up amount"} (5–200 USD)
          <input
            inputMode="decimal"
            maxLength={6}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={!valid}
            aria-describedby={!valid ? "amount-error" : undefined}
          />
        </label>
        {valid ? (
          <Price data={data} tr={tr} value={value} />
        ) : (
          <span role="alert" id="amount-error">
            {tr
              ? "5 ile 200 USD arasında bir tutar girin. Ondalık ayırıcı virgüldür."
              : "Enter 5 to 200 USD. Use a decimal point."}
          </span>
        )}
        <button
          type="button"
          className="primary"
          disabled={blocked || busy || !valid}
          onClick={() => void run({ kind: "preview", item: { kind: "manual", cents: value } })}
        >
          {tr ? "Yüklemeyi incele" : "Review top-up"}
        </button>
      </div>
    </section>
  );
}
type Failure =
  | "quote"
  | "changedOffer"
  | "document"
  | "return"
  | "refresh"
  | "command"
  | "offer"
  | "credit"
  | { reason: string };
function commandFailure(command: Command, result: unknown, confirmingOffer: boolean): Failure {
  if (command.kind === "document" || command.kind === "return") return command.kind;
  if (command.kind === "read") return "refresh";
  if (command.kind === "creditStatus") return "credit";
  const reason = workspaceError.safeParse(result).data?.error;
  if (!reason || reason === "unavailable") return "command";
  const offer =
    confirmingOffer ||
    command.kind === "checkGrant" ||
    command.kind === "redeem" ||
    (command.kind === "preview" && command.codes);
  if (reason === "stale" && (command.kind === "confirm" || offer)) return "quote";
  if (offer && ["ineligible", "conflict", "cap"].includes(reason)) return "offer";
  return { reason };
}
function reviewFailure(failure: Failure) {
  if (failure === "command") return "refresh";
  return failure === "offer" ? "changedOffer" : failure;
}
function billingReply(result: unknown, command: Command, scope: string, expected: number) {
  const reply = billing.safeParse(result).data;
  if (reply?.scope !== scope) return;
  if (command.kind === "checkGrant" && command.all) {
    const codes = new Set(reply.checkedOffers?.map((offer) => offer.code));
    if (!codes.has(command.code) || (command.additional && !codes.has(command.additional))) return;
  }
  if (command.kind === "redeem" && reply.receipt !== expected + 1) return;
  if (command.kind === "creditStatus" && reply.creditStatus?.operation !== command.operation)
    return;
  return reply;
}
function creditOperation(command: Command, operation: string) {
  if (command.kind === "redeem") return operation;
  if (command.kind === "creditStatus") return command.operation;
}
function failureText(reason: Failure, tr: boolean) {
  if (typeof reason !== "string") return notice(reason.reason, tr ? "tr" : "en");
  if (reason === "credit")
    return localize(tr, "Credit not confirmed.", "Kredinin eklendiği doğrulanamadı.");
  if (reason === "quote")
    return localize(
      tr,
      "The quote expired or the terms changed. Review the details again before confirming.",
      "Teklifin süresi doldu veya koşullar değişti. Onaylamadan önce bilgileri tekrar inceleyin.",
    );
  if (reason === "changedOffer")
    return localize(
      tr,
      "Offer terms or availability changed. Check your codes and review again.",
      "Kampanya koşulları veya kullanılabilirliği değişti. Kodlarınızı kontrol edip tekrar inceleyin.",
    );
  if (reason === "offer")
    return localize(
      tr,
      "These codes are unavailable for this choice. No payment was taken. Check the terms or clear the codes to review the regular price.",
      "Bu seçimde kodlar kullanılamıyor. Ücret alınmadı. Kampanya koşullarını kontrol edin veya normal fiyatı incelemek için kodları temizleyin.",
    );
  if (reason === "return")
    return localize(
      tr,
      "Could not open this refund request. Check your account, filing deadline and payment history.",
      "Bu iade talebi açılamadı. Hesabınızı, başvuru süresini ve ödeme geçmişinizi kontrol edin.",
    );
  if (reason === "document")
    return localize(
      tr,
      "Could not open the document. Check the link and account access.",
      "Belge açılamadı. Bağlantıyı ve hesap erişiminizi kontrol edin.",
    );
  if (reason === "refresh")
    return localize(
      tr,
      "Showing the last details. The latest status is unavailable.",
      "Son bilgiler gösteriliyor. Güncel durum alınamadı.",
    );
  return localize(
    tr,
    "The result was not confirmed. Check the status before trying again.",
    "İşlem sonucu doğrulanamadı. Tekrar denemeden önce durumu kontrol edin.",
  );
}

function PendingPayment({
  data,
  tr,
  checked,
  busy,
  restricted,
  run,
}: Actions & Readonly<{ checked: boolean }>) {
  return (
    <>
      <output aria-atomic="true">
        {data.inFlight && (
          <span>
            {checked
              ? localize(tr, "Payment still pending.", "Ödeme hâlâ beklemede.")
              : paymentNote(data.inFlight, tr) ||
                localize(tr, "Awaiting confirmation.", "Ödeme bekleniyor.")}{" "}
            {usd(data.inFlight.total, tr)} ·{" "}
            {localize(
              tr,
              "Wait for confirmation before making another payment.",
              "Sonuç kesinleşene kadar tekrar ödeme yapmayın.",
            )}
          </span>
        )}
      </output>
      {data.inFlight && (
        <section className="panel stack surface-card">
          <h2>
            {data.inFlight.status === "review"
              ? localize(tr, "Payment under review", "Ödeme incelemede")
              : localize(tr, "Payment pending", "Ödeme beklemede")}
          </h2>
          <small>
            {itemName(data.inFlight.item, tr)} ·{" "}
            <time dateTime={new Date(data.inFlight.created).toISOString()}>
              {new Date(data.inFlight.created).toLocaleString(tr ? "tr-TR" : "en-US", {
                dateStyle: "medium",
                timeStyle: "long",
              })}
            </time>
          </small>
          {data.continuation && !restricted && !busy && !data.dispute && (
            <a
              className="payment-link"
              href={data.continuation}
              rel="noreferrer noopener"
              referrerPolicy="no-referrer"
            >
              {localize(tr, "Continue to test checkout", "Deneme ödemesine devam et")}
            </a>
          )}
          <button type="button" disabled={busy} onClick={() => void run({ kind: "status" })}>
            {localize(tr, "Check payment status", "Ödeme durumunu kontrol et")}
          </button>
        </section>
      )}
    </>
  );
}
type Lookup = Extract<Command, { kind: "return" | "document" }>;
function retryLabel(lookup: Lookup, tr: boolean) {
  return lookup.kind === "document"
    ? localize(tr, "Try opening the document again", "Belgeyi yeniden açmayı dene")
    : localize(tr, "Try opening the refund again", "İadeyi yeniden açmayı dene");
}
type Section = "billing-profile" | "billing-methods" | "billing-history" | "compare-plans";
function BillingMessages({
  data,
  tr,
  busy,
  run,
  failure,
  verify,
  mismatch,
  changed,
  stale,
  submitted,
  lookup,
  jump,
  refresh,
}: Actions &
  Readonly<{
    failure: Failure | undefined;
    verify: boolean;
    mismatch: boolean;
    changed: boolean;
    stale: boolean;
    submitted: string | undefined;
    lookup: Lookup | undefined;
    jump: (section: Section) => void;
    refresh: Workspace["refresh"];
  }>) {
  const result = data.history.find((r) => r.order === submitted);
  const outcome = result && paymentNote(result, tr);
  // A background billing read cannot resolve a failed order-specific lookup.
  const problem = lookup?.kind ?? failure;
  const lookupFailure = problem === "document" || problem === "return";
  return (
    <>
      {problem && (
        <div role="alert">
          {failureText(problem, tr)}
          {failure && failure !== problem && <p>{failureText(failure, tr)}</p>}
          {lookupFailure && lookup && (
            <button type="button" disabled={busy} onClick={() => void run(lookup)}>
              {retryLabel(lookup, tr)}
            </button>
          )}
          {lookupFailure && (
            <button type="button" disabled={busy} onClick={() => jump("billing-history")}>
              {localize(tr, "Go to payment history", "Ödeme geçmişine git")}
            </button>
          )}
          {!lookupFailure && failure !== "credit" && !data.inFlight && (
            <button type="button" disabled={busy} onClick={() => void run({ kind: "status" })}>
              {localize(tr, "Refresh status", "Durumu yenile")}
            </button>
          )}
        </div>
      )}
      {verify && (
        <output>
          {localize(
            tr,
            "Verify your account before changing billing settings. You can still revoke existing permissions.",
            "Ödeme ayarlarını değiştirmek için önce hesabınızı doğrulayın. Mevcut izinleri kaldırabilirsiniz.",
          )}
        </output>
      )}
      {mismatch && (
        <p role="alert">
          {localize(
            tr,
            "Recipient details differ from the payment provider. Restore your verified billing profile.",
            "Alıcı bilgileri ödeme hizmetiyle eşleşmiyor. Doğrulanmış fatura profilini geri yükleyin.",
          )}
          <button type="button" disabled={busy} onClick={() => jump("billing-profile")}>
            {localize(tr, "Check profile", "Profili kontrol et")}
          </button>
        </p>
      )}
      {changed && (
        <div role="alert">
          {localize(
            tr,
            "Billing details changed. Review them again before continuing.",
            "Ödeme bilgileri değişti. Devam etmeden önce tekrar inceleyin.",
          )}
        </div>
      )}
      {stale && (
        <div className="row">
          <output>
            {localize(tr, "Refreshing plan and balance.", "Plan ve bakiye güncelleniyor.")}
          </output>
          <button type="button" disabled={busy} onClick={() => void refresh()}>
            {localize(tr, "Refresh account", "Hesabı yenile")}
          </button>
        </div>
      )}
      {outcome &&
        (result.status === "declined" || result.status === "cancelled" ? (
          <p role="alert">{outcome}</p>
        ) : (
          <output>{outcome}</output>
        ))}
      {data.dispute && (
        <div role="alert">
          {localize(
            tr,
            "Conflicting payment records are under review. New charges are paused.",
            "Çelişen ödeme bilgileri inceleniyor. Yeni tahsilatlar durduruldu.",
          )}
        </div>
      )}
    </>
  );
}
function CurrencySelector({
  user,
  data,
  lang,
  disabled,
  preferences,
}: Pick<Props, "user" | "preferences"> &
  Readonly<{ data: Billing; lang: Language; disabled: boolean }>) {
  const tr = lang === "tr";
  return (
    <div className="row between checkout-currency">
      <div>
        <span className="simulation">
          <Icon name="lock" size={16} />
          {tr ? "Deneme ödemesi · Gerçek tahsilat yapılmaz" : "Test checkout · No real charge"}
        </span>
        <small id="currency-hint">
          {data.profile && (
            <>
              {localize(tr, "Billing country", "Fatura ülkesi")} ·{" "}
              {country(data.profile.country, tr)}.{" "}
            </>
          )}
          {localize(
            tr,
            "Local estimates only. Payments are in USD.",
            "Yerel tutarlar yaklaşık değerdir. Ödemeler USD olarak alınır.",
          )}
        </small>
      </div>
      <label>
        {tr ? "Gösterim para birimi" : "Display currency"}{" "}
        <select
          aria-describedby="currency-hint"
          disabled={disabled}
          value={user.followCountry ? "" : user.currency}
          onChange={(e) => preferences(lang, e.target.value)}
        >
          <option value="">
            {data.profile ? countries[data.profile.country] : user.currency} ·{" "}
            {tr ? "Fatura ülkesine göre" : "By billing country"}
          </option>
          {currency.options.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
function PlanOptions({
  draft,
  user,
  navigate,
  blocked,
  ...props
}: PlanActions & Pick<Props, "user" | "navigate"> & { draft: PlanDraft }) {
  const { tr, data } = props;
  // Keep typed codes through display preference changes, but expire confirmations.
  const values = useCodes(data, props.closeReview, draft);
  const unavailable = user.plan !== "Free" && !data.subscription;
  const { revision } = user;
  const verify = user.sharing === "verify";
  return (
    <>
      <div className="row between commerce-overview surface-card">
        <div>
          <small>{localize(tr, "Current plan", "Mevcut plan")}</small>
          <h2>{user.plan}</h2>
        </div>
        <button type="button" disabled={props.busy} onClick={() => navigate("billing")}>
          {localize(tr, "Manage billing", "Ödemeleri yönet")}
          <Icon name="arrow" size={16} />
        </button>
      </div>
      {unavailable && (
        <p>
          {localize(
            tr,
            "You have a subscription. Plan changes are unavailable in this rehearsal.",
            "Etkin aboneliğiniz var. Bu denemede plan değişikliği kapalı.",
          )}
        </p>
      )}
      {!props.unverified && data.retryUntil && (
        <p>
          {localize(
            tr,
            "Plan purchases are paused during a renewal retry.",
            "Yenilemeniz beklerken yeni plan seçilemez.",
          )}
        </p>
      )}
      <Plans
        key={`${revision}/${verify}/${!!data.subscription}`}
        {...props}
        period={draft}
        values={values}
        owner={user.email}
        plan={user.plan}
        blocked={
          blocked ||
          unavailable ||
          data.pendingCase?.item.kind === "subscription" ||
          data.termPaused ||
          !!data.retryUntil
        }
      />
    </>
  );
}

function PendingCase({ data, tr, busy, run, restricted }: Actions) {
  const pending = data.pendingCase;
  if (!pending) return null;
  return (
    <div className="panel row between">
      <b>
        {itemName(pending.item, tr)} · {refundStatus(pending.state, tr)}{" "}
        {pending.amount > 0 && usd(pending.amount, tr)}
      </b>
      <button
        type="button"
        disabled={busy || restricted}
        onClick={() => void run({ kind: "return", order: pending.order })}
      >
        {tr ? "Talebi yönet" : "Manage request"}
      </button>
    </div>
  );
}
function BillingRetry({
  loaded,
  busy,
  tr,
  failure,
  pending,
  lookup,
  retry,
  loadHistory,
}: Readonly<{
  loaded: boolean;
  busy: boolean;
  tr: boolean;
  failure: Failure | undefined;
  pending: boolean;
  lookup: Lookup | undefined;
  retry: (lookup?: Lookup) => void;
  loadHistory: () => void;
}>) {
  return loaded && !busy ? (
    <>
      <p role="alert">
        {lookup
          ? failureText(lookup.kind, tr)
          : failure && failure !== "refresh"
            ? failureText(failure, tr)
            : localize(tr, "Billing details could not be loaded.", "Ödeme bilgileri yüklenemedi.")}
      </p>
      {lookup && (
        <button type="button" onClick={() => retry(lookup)}>
          {retryLabel(lookup, tr)}
        </button>
      )}
      {pending && (
        <button type="button" onClick={() => retry()}>
          {localize(tr, "Check credit status", "Kredi durumunu kontrol et")}
        </button>
      )}
      <button type="button" onClick={loadHistory}>
        {lookup || failure === "document" || failure === "return"
          ? localize(tr, "Load payment history", "Ödeme geçmişini yükle")
          : localize(tr, "Retry loading billing details", "Ödeme bilgilerini yeniden yükle")}
      </button>
    </>
  ) : null;
}

// Retain typed text only within this owner and plan while the customer sets up
// billing. Each navigation discards the previous review and reads fresh terms.
export function Commerce({ pageKey, ...props }: Props & { pageKey: string }) {
  // Only comparison inputs survive a preference readback. Reviews stay revision-bound.
  const [entries, setEntries] = useState(["", ""]);
  const [annual, setAnnual] = useState(false);
  const [filter, setFilter] = useState("all");
  const destination = useRef<Section | undefined>(undefined);
  const key = `${props.user.sharing}/${props.user.plan}`;
  const previous = useRef(key);
  useLayoutEffect(() => {
    if (previous.current !== key) {
      setEntries(["", ""]);
      setAnnual(false);
      setFilter("all");
    }
    previous.current = key;
  }, [key]);
  return (
    <Checkout
      key={pageKey}
      {...props}
      destination={destination}
      draft={{ entries, setEntries, annual, setAnnual, filter, setFilter }}
    />
  );
}
function CreditFeedback({
  tr,
  credit,
  entries,
  problem,
}: Readonly<{
  tr: boolean;
  credit: Billing["creditStatus"];
  entries: string[];
  problem: ReturnType<typeof readCredit>["problem"];
}>) {
  return (
    <>
      {" "}
      {problem && (problem === "invalid" || entries.some(Boolean)) && (
        <output>
          {problem === "invalid"
            ? localize(
                tr,
                "The saved credit reference was damaged. Check your balance before requesting credit again.",
                "Kaydedilen kredi işlem bilgisi bozuk. Yeniden kredi istemeden önce bakiyenizi kontrol edin.",
              )
            : localize(
                tr,
                "To add credit safely, allow this tab to save the request. You can still check offer codes.",
                "Krediyi güvenle eklemek için bu sekmenin işlem bilgisini kaydetmesine izin verin. Kampanya kodlarını kontrol edebilirsiniz.",
              )}
        </output>
      )}
      {credit?.state === "added" && (
        <output>{localize(tr, "Usage credit added.", "Kullanım kredisi eklendi.")}</output>
      )}
      {credit?.state === "refused" && (
        <p role="alert">
          {localize(
            tr,
            "The credit request did not complete. No credit was added. Check the offer terms before requesting it again.",
            "Kredi işlemi tamamlanmadı. Hesabınıza kredi eklenmedi. Yeniden istemeden önce kampanya koşullarını kontrol edin.",
          )}
        </p>
      )}
    </>
  );
}
function Checkout({
  user,
  usageStale,
  state,
  area,
  navigate,
  preferences,
  clearLocator,
  destination,
  draft,
}: Props & { draft: PlanDraft; destination: { current: Section | undefined } }) {
  const { refresh, busy, lang } = state,
    tr = lang === "tr";
  const { scope, revision } = user;
  const [data, setData] = useState<Billing>();
  const [lookup, setLookup] = useState<Lookup>();
  const historyBefore = useRef<number | undefined>(undefined);
  function jump(section: Section) {
    if (section === "billing-history") {
      setLookup(undefined);
      if (failure === "document" || failure === "return") setFailure(undefined);
    }
    const target = section === "compare-plans" ? "plans" : "billing";
    if (area === target) focusSection(section);
    else {
      destination.current = section;
      navigate(target);
    }
  }
  useLayoutEffect(() => {
    const target = destination.current;
    if (!data || busy || !target) return;
    destination.current = undefined;
    if (!data.document && !data.request && !data.preview) focusSection(target);
  }, [data, busy, destination]);
  const [{ operation: pending, problem }, setStorage] = useState(() => readCredit(scope));
  const reviewCheck = useRef<Extract<Command, { kind: "checkGrant" }> | undefined>(undefined);
  useEffect(() => {
    if (problem === "invalid") clearCredit(scope);
  }, [scope, problem]);
  const { setEntries } = draft;
  const [credit, setCredit] = useState<Billing["creditStatus"]>();
  const [loaded, setLoaded] = useState(false);
  // Keep previous terms marked until a new billing projection arrives, even
  // after the invalidation event has been consumed or the read has failed.
  const [awaitingBilling, setAwaitingBilling] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [failure, setFailure] = useState<Failure>();
  const [decision, setDecision] = useState<Billing["request"]>();
  const timerStart = useRef<() => number>(() => 0);
  const reviewRevision = useRef(revision);
  const poll = useRef(false);
  const request = useCallback(
    async (
      command: Command,
      expected: number,
      message = "",
      confirmingOffer = false,
      recheck = false,
    ) => {
      const base = {
        action: "checkout",
        scope,
        revision,
        expected,
        version: "checkout-1",
        operation: crypto.randomUUID(),
      } as const;
      if (command.kind === "redeem") {
        const { saved, reference } = reserveCredit(scope, base.operation);
        setStorage(reference);
        if (!saved) return;
      }
      const result = await refresh(
        { ...base, command },
        command.kind === "redeem" ? "" : message,
        false,
      );
      const reply = billingReply(result, command, scope, expected);
      if (!reply) {
        const failure = commandFailure(command, result, confirmingOffer);
        if (command.kind === "document" || command.kind === "return")
          setLookup(
            workspaceError.safeParse(result).data?.error === "unavailable" ? command : undefined,
          );
        if (recheck && failure !== "command") reviewCheck.current = undefined;
        setFailure(recheck ? reviewFailure(failure) : failure);
        return;
      }
      setAwaitingBilling(false);
      const confirmed = creditOperation(command, base.operation);
      if (confirmed) {
        clearCredit(scope, confirmed);
        setStorage((prior) => (prior.operation === confirmed ? {} : prior));
        setEntries(["", ""]);
        if (command.kind === "creditStatus") setCredit(reply.creditStatus);
      }
      // Detail and status replies always carry the first page. Keep the cursor
      // and its rows together for foreground and background reads alike.
      if (command.kind === "read") historyBefore.current = command.before;
      else if (
        historyBefore.current &&
        data &&
        (command.kind === "document" || command.kind === "return" || command.kind === "status") &&
        data.revision === reply.revision &&
        data.sequence === reply.sequence
      )
        return { ...reply, history: data.history, next: data.next };
      else historyBefore.current = undefined;
      return reply;
    },
    [scope, revision, refresh, setEntries, data],
  );
  const sequence = user.usage?.sequence;
  const [invalidated, setInvalidated] = useState(false);
  const [submitted, setSubmitted] = useState<string>();
  const [checked, setChecked] = useState(false);
  const pendingOrder = data?.inFlight?.order;
  useEffect(() => {
    if (pendingOrder) setSubmitted(pendingOrder);
  }, [pendingOrder]);
  const stale = !!data && sequence !== data.sequence;
  const retryAt = useRef(0);
  const expiredAt = useRef(0);
  useEffect(() => {
    if (!stale) retryAt.current = 0;
    if (!stale || busy || state.checking || invalidated || document.hidden) return;
    let timer: number | undefined;
    let cancelled = false;
    async function update() {
      if (document.hidden) return;
      retryAt.current = performance.now() + 15000;
      const ok = await refresh(undefined, "", true, true);
      if (!cancelled && ok === false) {
        setFailure("refresh");
        timer = window.setTimeout(update, 15000);
      } else if (!cancelled && ok === true) setInvalidated(true);
    }
    timer = window.setTimeout(update, Math.max(0, retryAt.current - performance.now()));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [stale, busy, state.checking, invalidated, refresh]);
  useEffect(() => {
    const update = () => setInvalidated(!document.hidden);
    window.addEventListener("private-checkout", update);
    document.addEventListener("visibilitychange", update);
    const now = Date.now();
    const bounds = [data?.reset, data?.retryUntil, data?.renewal].filter(
      (at): at is number => !!at && at > now,
    );
    let firstExpiry = data?.retryUntil ?? Infinity;
    for (const offer of data?.campaigns?.offers ?? [])
      firstExpiry = Math.min(firstExpiry, offer.ends);
    for (const offer of data?.checkedOffers ?? []) firstExpiry = Math.min(firstExpiry, offer.ends);
    if (data?.campaigns?.nextExpiry) firstExpiry = Math.min(firstExpiry, data.campaigns.nextExpiry);
    const tracking =
      reviewCheck.current ||
      data?.pendingCase ||
      data?.inFlight ||
      data?.history.some((r) => r.claim && ["submitted", "approved"].includes(r.claim.state));
    const interval = tracking ? 15000 : 300000;
    // A response can cross the offer deadline in transit. Check it immediately
    // once, then avoid polling in a tight loop if the browser clock runs fast.
    const deadline =
      firstExpiry <= now && expiredAt.current === firstExpiry ? now + 15000 : firstExpiry;
    const delay = Math.min(Math.min(deadline, ...bounds) - now + 100, interval);
    function check() {
      if (firstExpiry <= Date.now()) expiredAt.current = firstExpiry;
      poll.current = !!data?.inFlight;
      update();
      timer = window.setTimeout(check, interval);
    }
    let timer = window.setTimeout(check, delay);
    return () => {
      window.removeEventListener("private-checkout", update);
      document.removeEventListener("visibilitychange", update);
      clearTimeout(timer);
    };
  }, [data]);
  useLayoutEffect(() => {
    if (sequence && revision && !document.hidden) setInvalidated(true);
  }, [sequence, revision]);
  const [changed, setChanged] = useState(false);
  const verify = user.sharing === "verify";

  useEffect(() => {
    if (!invalidated || busy || state.checking || document.hidden) return;
    setInvalidated(false);
    const id = clearLocator();
    if (id === undefined) return; // The new billing mount owns the request.
    setAwaitingBilling(true);
    let command: Command = historyBefore.current
      ? { kind: "read", before: historyBefore.current }
      : { kind: "read" };
    if (id !== null) command = id;
    else if (pending) command = { kind: "creditStatus", operation: pending };
    else if (reviewCheck.current) command = reviewCheck.current;
    else if (!dismissed && data?.request && !failure)
      command = { kind: "return", order: data.request.order };
    else if (poll.current && data?.inFlight) command = { kind: "status" };
    poll.current = false;
    const recheck = command.kind === "checkGrant";
    async function failedRead() {
      // A status outage must not hide invoices and withdrawal controls on remount.
      if (command.kind === "creditStatus" && !data) {
        const snapshot = await request({ kind: "read" }, 1);
        if (snapshot) setData(snapshot);
      }
      if (recheck) {
        if (reviewCheck.current) return; // Temporary outage. Keep the review disabled.
        setData((prior) => (prior ? { ...prior, checkedOffers: undefined } : prior));
      }
      if (command.kind !== "creditStatus" || !(data?.document || data?.request)) setDismissed(true);
      if (data || command.kind === "read" || command.kind === "creditStatus") setLoaded(true);
      if (command.kind !== "read" && command.kind !== "creditStatus") setInvalidated(true);
    }
    void request(command, data?.revision ?? 1, "", false, recheck).then((next) => {
      if (!next) return failedRead();
      const checkingCredit = command.kind === "creditStatus";
      const review = refreshedReview(data, next, recheck, reviewRevision.current === revision);
      if (!review.same || checkingCredit) reviewCheck.current = undefined;
      if (review.changed && !checkingCredit) setChanged(true);
      const resolved = resolvedRequest(data, next);
      if (resolved) setDecision(resolved);
      reviewRevision.current = revision;
      if (review.changedOffer) setFailure("changedOffer");
      else if (failure === "refresh" || failure === "command" || failure === "credit")
        setFailure(undefined);
      setData(mergeBilling(review.same && id === null ? data : undefined, next, checkingCredit));
      if (id && pending) setInvalidated(true);
      setLoaded(true);
    });
  }, [
    invalidated,
    busy,
    state.checking,
    request,
    pending,
    data,
    revision,
    clearLocator,
    failure,
    dismissed,
  ]);
  const origin = useRef<HTMLElement | null>(null);

  function closeReview(codes?: string[]) {
    reviewCheck.current = undefined;
    setCredit(undefined);
    if (failure === "offer" || failure === "quote" || failure === "changedOffer") {
      setFailure(undefined);
      setChanged(false);
    }
    setData((current) =>
      current?.checkedOffers
        ? {
            ...current,
            checkedOffers: checkedDiscounts(current, codes),
          }
        : current,
    );
  }

  function close() {
    reviewCheck.current = undefined;
    const opener = origin.current;
    origin.current = null;
    const order = data?.document?.quote.id ?? data?.request?.order;
    setDismissed(true);
    const prefix = data?.document ? "receipt" : "return";
    requestAnimationFrame(() => {
      const target = opener?.isConnected
        ? opener
        : order && document.getElementById(`${prefix}-${order}`);
      (
        target ||
        (order && document.getElementById("billing-history")) ||
        document.querySelector<HTMLElement>("main h1")
      )?.focus();
    });
  }
  function beginCommand(command: Command) {
    reviewCheck.current = undefined;
    setLookup(undefined);
    setCredit(undefined);
    setChanged(false);
    setDecision(undefined);
    setChecked(false);
    setFailure(undefined);
    if (command.kind === "preview" || command.kind === "change" || command.kind === "checkGrant") {
      timerStart.current = viewTimer();
      reviewRevision.current = revision;
    }
    if (command.kind === "confirm") setSubmitted(command.order);
    if (command.kind !== "status" && command.kind !== "read" && command.kind !== "confirm")
      setSubmitted(undefined);
    if (
      (command.kind === "preview" ||
        command.kind === "change" ||
        command.kind === "document" ||
        command.kind === "return") &&
      document.activeElement instanceof HTMLElement &&
      !document.activeElement.closest("dialog")
    )
      origin.current = document.activeElement;
  }
  async function recoverCommand(command: Command) {
    if (command.kind === "withdraw" || command.kind === "file") {
      const current = await request({ kind: "return", order: command.order }, data?.revision ?? 1);
      if (current?.request) {
        setData(current);
        setChanged(true);
        setDismissed(false);
        return current;
      }
    }
    setDismissed(true);
    setLoaded(true);
    setInvalidated(true);
  }
  async function run(command: Command, message = "") {
    if (
      command.kind === "confirm" &&
      (usageStale || (user.usage && state.elapsed() >= user.usage.refreshAt - user.usage.asOf))
    )
      return;
    if (command.kind === "status" || command.kind === "read") setAwaitingBilling(true);
    beginCommand(command);
    const confirmingOffer =
      command.kind === "confirm" && data?.preview?.id === command.order && !!data.preview.benefits;
    const next = await request(command, data?.revision ?? 1, message, confirmingOffer);
    if (!next) {
      if (command.kind === "redeem") closeReview();
      return recoverCommand(command);
    }
    if (command.kind === "checkGrant") reviewCheck.current = command;
    if (command.kind === "preview" && command.codes?.[0]) {
      reviewCheck.current = {
        kind: "checkGrant",
        all: true,
        code: command.codes[0],
        additional: command.codes[1],
      };
      next.checkedOffers = checkedDiscounts(data, command.codes);
    }
    setData(next);
    setChecked(command.kind === "status" && next.inFlight?.status === "pending");
    setDismissed(false);
    if (command.kind === "redeem") state.setDone(message);
    if (command.kind === "file" && next.request?.state === "pending") {
      state.setDone(tr ? "İade talebiniz alındı." : "Refund requested.");
      close();
    }
    if (command.kind === "withdraw") close();
    if (
      command.kind === "status" ||
      command.kind === "confirm" ||
      command.kind === "redeem" ||
      command.kind === "file" ||
      command.kind === "withdraw"
    ) {
      await refresh(undefined, "", true, true);
    }
    return next;
  }
  if (!data)
    return (
      <BillingRetry
        loaded={loaded}
        busy={busy}
        tr={tr}
        failure={failure}
        pending={!!pending}
        lookup={lookup}
        retry={(detail) => (detail ? void run(detail) : setInvalidated(true))}
        loadHistory={() => {
          if (lookup || failure === "document" || failure === "return")
            destination.current = "billing-history";
          void run({ kind: "read" });
        }}
      />
    );
  const checking =
    (!!data.retryUntil && data.retryUntil <= Date.now()) ||
    stale ||
    failure === "refresh" ||
    failure === "credit" ||
    invalidated ||
    awaitingBilling;
  const restricted = verify || checking;
  const unverified = usageStale || checking;
  const props = {
    data,
    tr,
    busy,
    run,
    restricted,
    verificationHold: verify,
    unverified,
    feedback: failure && failureText(failure, tr),
  };
  const mismatch = !!data.profile && !data.profileEligible;
  const missing = !data.primary || !data.profile;
  // A stale balance cannot initiate funding. An existing payment still needs its server-controlled continuation.
  const blocked =
    usageStale || restricted || mismatch || missing || !!data.inFlight || data.dispute;
  const plans = area === "plans";
  return (
    <div className="commerce stack">
      <CurrencySelector
        user={user}
        data={data}
        lang={lang}
        disabled={busy || invalidated}
        preferences={preferences}
      />
      {usageStale && <VerifyUsage user={user} busy={busy} refresh={refresh} />}
      <BillingMessages
        {...props}
        failure={failure}
        verify={verify}
        mismatch={mismatch && !failure}
        changed={changed && !decision && (!data.request || dismissed)}
        stale={stale && !usageStale}
        submitted={submitted}
        lookup={lookup}
        jump={jump}
        refresh={refresh}
      />
      <PendingPayment {...props} checked={checked} />
      {data.termPaused && (
        <output>
          {localize(
            tr,
            "Plan purchases and auto-recharge are paused during your subscription review.",
            "Aboneliğiniz incelenirken yeni planlar ve otomatik yükleme bekletilir.",
          )}
          {!blocked &&
            localize(tr, " Manual top-ups remain available.", " Manuel yükleme yapabilirsiniz.")}
        </output>
      )}
      {pending && !busy && !invalidated && (
        <div className="row">
          {failure !== "credit" && <p role="alert">{failureText("credit", tr)}</p>}
          <button type="button" onClick={() => setInvalidated(true)}>
            {tr ? "Kredi durumunu kontrol et" : "Check credit status"}
          </button>
        </div>
      )}
      <CreditFeedback
        tr={tr}
        credit={credit}
        entries={draft.entries}
        problem={plans && data.campaigns ? problem : undefined}
      />
      {decision && (dismissed || !data.request) && (
        <div role="alert">
          {itemName(decision.item, tr)} · {refundStatus(decision.state, tr)}
        </div>
      )}
      {missing && (
        <div className="setup-billing">
          <strong>{localize(tr, "Before paying", "Ödemeden önce")}</strong>
          <div className="row">
            {!data.profile && (
              <button type="button" disabled={busy} onClick={() => jump("billing-profile")}>
                <Icon name="account" size={16} />
                {localize(tr, "Complete billing profile", "Fatura profilini tamamla")}
              </button>
            )}
            {!data.primary && (
              <button type="button" disabled={busy} onClick={() => jump("billing-methods")}>
                <Icon name="billing" size={16} />
                {localize(tr, "Choose a payment method", "Ödeme yöntemi seç")}
              </button>
            )}
          </div>
          {plans && data.campaigns && (
            <small>
              {localize(
                tr,
                "You can redeem usage credit without either a profile or a payment method.",
                "Kullanım kredisi için ikisi de gerekmez.",
              )}
            </small>
          )}
        </div>
      )}
      <PendingCase {...props} />
      {plans ? (
        <PlanOptions
          {...props}
          key={`${verify}/${!!data.subscription}`}
          user={user}
          navigate={navigate}
          blocked={blocked}
          revealOffers={failure === "offer" || failure === "changedOffer"}
          pending={pending}
          draft={draft}
          closeReview={closeReview}
        />
      ) : (
        <>
          <div className="row between commerce-overview surface-card">
            <div>
              <small>
                {localize(tr, "Available purchased funds", "Yüklediğiniz bakiyeden kalan tutar")}
              </small>
              <h2>
                {usageStale
                  ? localize(tr, "Unverified", "Doğrulanamadı")
                  : stale || !user.usage
                    ? localize(tr, "Refreshing…", "Güncelleniyor…")
                    : money(user.usage.balances.purchased, tr)}
              </h2>
            </div>
            <button type="button" disabled={busy} onClick={() => jump("compare-plans")}>
              {localize(tr, "Explore plans", "Planları incele")}
              <Icon name="arrow" size={16} />
            </button>
          </div>
          <Shortcuts tr={tr} />
          {!missing && <Funding key="funding" {...props} blocked={blocked} />}
          <BillingControls
            {...props}
            restricted={restricted || usageStale}
            key={`${changeKey(data)}/${revision}/${verify}/${failure === "refresh"}`}
            owner={user.email}
            plan={user.plan}
          />

          {missing && <Funding key="funding" {...props} blocked={blocked} />}
          <History {...props} />
        </>
      )}
      {!dismissed &&
        !verify &&
        !data.dispute &&
        data.preview &&
        reviewRevision.current === revision && (
          <Review
            key={data.preview.id}
            {...props}
            restricted={blocked}
            close={close}
            owner={user.email}
            planName={user.plan}
            quote={data.preview}
            elapsed={timerStart.current}
          />
        )}
      {!dismissed && !verify && data.request && (
        <Refund
          key={data.request.order}
          {...props}
          owner={user.email}
          planName={user.plan}
          changed={changed}
          error={failure && failureText(failure, tr)}
          request={data.request}
          close={close}
        />
      )}
      {!dismissed && data.document && (
        <Document
          {...props}
          recheck={() => {
            close();
            setFailure("document");
            void refresh().then(() => setInvalidated(true));
          }}
          revision={revision}
          close={close}
          doc={data.document}
        />
      )}
    </div>
  );
}
