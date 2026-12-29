import { planName } from "@portal/contracts/access";
import {
  estimates,
  lastCampaignInstant,
  type MonthlyPrices,
  promotionCode,
  type Terms,
  terms,
} from "@portal/contracts/campaigns";
import { prices } from "@portal/contracts/checkout";
import type { CampaignEntry } from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { useLayoutEffect, useRef, useState } from "react";

const audiences = {
  all: ["All eligible accounts", "Uygun tüm hesaplar"],
  never: ["Never subscribed", "Hiç abone olmayanlar"],
  former: ["Former subscribers", "Eski aboneler"],
  new: ["New registrations", "Yeni kayıtlar"],
  plans: ["Current plans", "Mevcut planlar"],
  named: ["Selected accounts", "Seçili hesaplar"],
};
const channels = {
  portal: ["Portal only", "Yalnızca portal"],
  email: ["Portal + opted-in email (simulation)", "Portal ve izinli e-posta (simülasyon)"],
  unlisted: ["Unlisted", "Listelenmeyen"],
};
function dateInput(at: number) {
  return new Date(at).toISOString().slice(0, -1);
}
const utcField = { type: "datetime-local", step: "0.001", max: dateInput(lastCampaignInstant) };
export function utc(at: number, tr: boolean) {
  return `${new Date(at).toLocaleString(tr ? "tr-TR" : "en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(at % 60000 && { second: "2-digit" as const }),
    ...(at % 1000 && { fractionalSecondDigits: 3 as const }),
  })} UTC`;
}
export function usd(value: number, tr: boolean, unit = 100) {
  return new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: unit === 100 ? 3 : 8,
  }).format(value / unit);
}
function quantity(n: number | null, tr: boolean) {
  if (n === null) return localize(tr, "Unlimited", "Sınırsız");
  return n.toLocaleString(tr ? "tr-TR" : "en-US");
}
function validityText(days: number, tr: boolean) {
  return `${quantity(days, tr)} ${localize(tr, days === 1 ? "day" : "days", "gün")}`;
}
export function cents(value: string) {
  const parts = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  return parts ? Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0")) : 0;
}
function inputAmount(amount: number, tr: boolean) {
  return (amount / 100).toFixed(2).replace(".", tr ? "," : ".");
}
function errorFor(bad: readonly string[], name: string) {
  return bad.includes(name)
    ? { "aria-invalid": true, "aria-describedby": `draft-error-${name}` }
    : {};
}
export function formText(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}
function read(
  data: FormData,
  old: Terms | undefined,
  monthly: MonthlyPrices | undefined,
): { value?: Terms; invalid: string[] } {
  const text = (key: string) => formText(data, key);
  const at = (key: string) => Date.parse(`${text(key)}Z`);
  function audience() {
    const kind = text("audience");
    if (kind === "new") return { kind, since: at("since") };
    if (kind === "plans") return { kind, plans: data.getAll("plans") };
    if (kind === "named")
      return {
        kind,
        accounts: text("accounts")
          .trim()
          .split(/[\s,]+/),
      };
    return { kind };
  }
  const kind = old?.benefit.kind ?? text("kind");
  const [main, ...alternatives] = Object.keys(prices)
    .filter((plan) => text(plan).trim())
    .map((plan) => ({ plan, cents: cents(text(plan)) }));
  const draft = {
    code: old?.code ?? promotionCode.safeParse(text("code")).data,
    format: old?.format ?? text("format"),
    distribution: text("distribution"),
    audience: audience(),
    starts: at("starts"),
    ends: at("ends"),
    count: Number(text("count")),
    budget: cents(text("budget")),
    perAccount: text("per") === "unlimited" ? null : Number(text("per")),
    combine: data.has("combine"),
    benefit:
      kind === "grant"
        ? { kind, cents: cents(text("amount")), days: Number(text("days")) }
        : { kind, ...main, ...(alternatives.length ? { alternatives } : {}) },
  };
  function benefitField(detail?: PropertyKey, index?: PropertyKey) {
    if (kind === "grant") return detail === "days" ? "days" : "amount";
    const row = typeof index === "number" ? alternatives[index] : main;
    return row?.plan ?? "One";
  }
  const parsed = terms.safeParse(draft);
  if (parsed.success) {
    const invalid = monthly
      ? estimates(parsed.data, monthly)
          .filter((e) => e.net <= 0)
          .map((e) => e.plan)
      : [];
    return invalid.length ? { invalid } : { value: parsed.data, invalid: [] };
  }
  const invalid = new Set<string>();
  for (const {
    path: [field, detail, index],
  } of parsed.error.issues) {
    if (field === "benefit") invalid.add(benefitField(detail, index));
    else if (field === "audience") invalid.add(String(detail ?? "audience"));
    else if (field) invalid.add(field === "perAccount" ? "per" : String(field));
  }
  // The terms contract reports combinations at the root. Associate each
  // with its actual control even when another field failed parsing first.
  if (draft.ends <= draft.starts) invalid.add("ends");
  if (draft.audience.kind === "new" && at("since") >= draft.ends) invalid.add("since");
  if (draft.format !== "shared" && draft.distribution === "unlisted") invalid.add("distribution");
  if (
    kind === "discount" &&
    draft.audience.kind === "plans" &&
    !data.getAll("plans").includes("Free")
  )
    invalid.add("plans");
  return { invalid: [...invalid] };
}
function Audience({
  tr,
  a,
  invalid,
}: {
  readonly tr: boolean;
  readonly a: Terms["audience"] | undefined;
  readonly invalid: readonly string[];
}) {
  const [kind, setKind] = useState<string>(a?.kind ?? "all");
  const [since, setSince] = useState(a?.kind === "new" ? dateInput(a.since) : "");
  const [accounts, setAccounts] = useState(a?.kind === "named" ? a.accounts.join(", ") : "");
  const [plans, setPlans] = useState(a?.kind === "plans" ? a.plans : []);
  return (
    <>
      <label>
        {localize(tr, "Audience", "Hedef kitle")}
        <select name="audience" value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(audiences).map(([value, label]) => (
            <option key={value} value={value}>
              {label[tr ? 1 : 0]}
            </option>
          ))}
        </select>
      </label>
      {kind === "new" && (
        <label>
          {localize(tr, "Registered since (UTC)", "Kayıt başlangıcı (UTC)")}
          <input
            required
            name="since"
            {...utcField}
            value={since}
            onChange={(e) => setSince(e.target.value)}
            {...errorFor(invalid, "since")}
          />
          {since && <small className="utc-value">{since.replace("T", " ")} UTC</small>}
        </label>
      )}
      {kind === "plans" && (
        <fieldset>
          <legend>{localize(tr, "Choose plans", "Planları seçin")}</legend>
          <small>
            {localize(
              tr,
              "First-month discounts require Free in the audience.",
              "İlk ay indirimleri için hedef kitlede Free seçili olmalıdır.",
            )}
          </small>
          {planName.options.map((plan) => (
            <label className="permission" key={plan}>
              <input
                type="checkbox"
                name="plans"
                value={plan}
                checked={plans.includes(plan)}
                onChange={(e) =>
                  setPlans(e.target.checked ? [...plans, plan] : plans.filter((p) => p !== plan))
                }
                {...errorFor(invalid, "plans")}
              />
              {plan}
            </label>
          ))}
        </fieldset>
      )}
      {kind === "named" && (
        <label>
          {localize(tr, "Account IDs, separated by commas", "Hesap kimlikleri, virgülle ayrılmış")}
          <input
            required
            name="accounts"
            value={accounts}
            onChange={(e) => setAccounts(e.target.value)}
            {...errorFor(invalid, "accounts")}
          />
        </label>
      )}
    </>
  );
}
function audienceText(a: Terms["audience"], tr: boolean) {
  const title = audiences[a.kind][tr ? 1 : 0];
  switch (a.kind) {
    case "new":
      return `${title} · ${utc(a.since, tr)}`;
    case "named":
      return `${title} · ${a.accounts.join(", ")}`;
    case "plans":
      return `${title} · ${a.plans.join(", ")}`;
    default:
      return title;
  }
}
function fields(v: Terms, tr: boolean) {
  const t = (en: string, local: string) => localize(tr, en, local);
  const benefit =
    v.benefit.kind === "grant"
      ? `${usd(v.benefit.cents, tr)} · ${validityText(v.benefit.days, tr)}`
      : estimates(v)
          .map((e) => `${e.plan} ${usd(e.price - e.net, tr)}`)
          .join(", ");
  return [
    [t("Distribution", "Dağıtım"), channels[v.distribution][tr ? 1 : 0]],
    [t("Audience", "Hedef kitle"), audienceText(v.audience, tr)],
    [t("Starts", "Başlangıç"), utc(v.starts, tr)],
    [t("Ends", "Bitiş"), utc(v.ends, tr)],
    [t("Budget", "Bütçe"), usd(v.budget, tr)],
    [t("Total limit", "Toplam sınır"), quantity(v.count, tr)],
    [t("Per account", "Hesap başına"), quantity(v.perAccount, tr)],
    [t("Combining allowed", "Birleştirilebilir"), v.combine ? t("Yes", "Evet") : t("No", "Hayır")],
    [t("Benefit", "Avantaj"), benefit],
  ] as const;
}
export function Changes({
  previous,
  value,
  revision,
  tr,
}: Readonly<{ previous: Terms; value: Terms; revision: number; tr: boolean }>) {
  const before = fields(previous, tr);
  const changes = fields(value, tr).flatMap(([label, next], i) => {
    const prior = before[i]?.[1];
    return prior === next
      ? []
      : [
          <li key={label}>
            {label} · {prior} → <strong>{next}</strong>
          </li>,
        ];
  });
  return changes.length ? (
    <>
      <h4>
        {localize(
          tr,
          `Changes from revision ${revision}`,
          `${revision}. sürüme göre değişiklikler`,
        )}
      </h4>
      <ul>{changes}</ul>
    </>
  ) : null;
}
export function Overview({
  value: v,
  monthly,
  tr,
}: {
  readonly value: Terms;
  readonly monthly: MonthlyPrices | undefined;
  readonly tr: boolean;
}) {
  const t = (en: string, local: string) => localize(tr, en, local);
  const b = v.benefit;
  const money = (n: number) => usd(n, tr);
  const rows = estimates(v, monthly);
  const lowest = rows
    .filter((e) => e.net > 0)
    .toSorted((a, b) => a.contribution - b.contribution)[0];
  return (
    <>
      <p>
        <strong>{v.code}</strong> ·{" "}
        {v.format === "personal" ? t("Personal", "Kişiye özel") : t("Shared", "Ortak")} ·{" "}
        {channels[v.distribution][tr ? 1 : 0]}
        <br />
        {audienceText(v.audience, tr)}
        <br />
        {utc(v.starts, tr)} – {utc(v.ends, tr)}
      </p>
      <p>
        {b.kind === "grant" && (
          <>
            {t("Usage credit", "Kullanım kredisi")} · {money(b.cents)}
            {t(
              ` · valid for ${validityText(b.days, tr)} from issue`,
              ` · verildiği tarihten itibaren ${validityText(b.days, tr)} geçerli`,
            )}
            <br />
          </>
        )}
        {t("Budget", "Bütçe")} {money(v.budget)} · {t("Total limit", "Toplam sınır")}{" "}
        {quantity(v.count, tr)} · {t("Per account", "Hesap başına")} {quantity(v.perAccount, tr)} ·{" "}
        {v.combine
          ? t("Combining allowed", "Birleştirilebilir")
          : t("Single code only", "Yalnız tek kod")}
      </p>
      {b.kind === "discount" && !monthly && (
        <p className="warn">
          {t(
            "This preview uses the original prices. Review the saved draft for current prices before publishing.",
            "Önizleme ilk fiyatlara göre hesaplandı. Yayınlamadan önce kaydedilen taslaktaki güncel fiyatları inceleyin.",
          )}
        </p>
      )}
      {lowest && (
        <p className={lowest.contribution < 0 ? "error" : "campaign-impact"}>
          <strong>
            {t("Lowest first-month contribution", "En düşük ilk ay katkısı")} · {lowest.plan} ·{" "}
            {money(lowest.contribution)}
          </strong>
        </p>
      )}
      {rows.map((e) =>
        e.net <= 0 ? (
          <p key={e.plan} role="alert" className="error">
            <strong>{e.plan}</strong> ·{" "}
            {t(
              "Reduce the discount below the monthly price to publish.",
              "Yayınlamak için indirimi aylık fiyatın altına düşürün.",
            )}{" "}
            {money(e.price)}
          </p>
        ) : (
          <div key={e.plan}>
            <p>
              <strong>
                {e.plan} · {t("First month discount", "İlk ay indirimi")} {money(e.price - e.net)}
              </strong>
              <br />
              {t("First charge before tax", "Vergi öncesi ilk tahsilat")} {money(e.net)} ·{" "}
              {t("Regular renewal", "Normal yenileme")} {money(e.price)}
              <br />
              {t(
                "Full usage provider cost ceiling",
                "Tam kullanımda sağlayıcı maliyeti üst sınırı",
              )}{" "}
              {money(e.ceiling)} · {t("Simulated payment fee", "Örnek ödeme komisyonu")}{" "}
              {money(e.fee)}
            </p>
            <p className={e.contribution < 0 ? "error" : undefined}>
              <strong>
                {t(
                  "Estimated first-month contribution at full usage",
                  "Tam kullanımda tahmini ilk ay katkısı",
                )}{" "}
                · {money(e.contribution)}
              </strong>
              {e.contribution < 0 && t(" · Loss expected.", " · Zarar bekleniyor.")}
            </p>
          </div>
        ),
      )}
    </>
  );
}

function Discounts({
  benefit,
  monthly,
  tr,
  invalid,
}: {
  readonly benefit: Terms["benefit"] | undefined;
  readonly monthly: MonthlyPrices | undefined;
  readonly tr: boolean;
  readonly invalid: readonly string[];
}) {
  const prior = benefit?.kind === "discount" ? [benefit, ...(benefit.alternatives ?? [])] : [];
  return (
    <fieldset>
      <legend>{localize(tr, "First month discounts (USD)", "İlk ay indirimleri (USD)")}</legend>
      <small>
        {localize(
          tr,
          "Leave other plans blank. The first charge must be positive.",
          "Diğer planları boş bırakın. İlk ödeme sıfırdan büyük olmalıdır.",
        )}
      </small>
      <div className="campaign-fields">
        {(Object.keys(prices) as (keyof MonthlyPrices)[]).map((plan) => {
          const value = prior.find((item) => item.plan === plan);
          return (
            <label key={plan}>
              {plan} · {localize(tr, "Discount (USD)", "İndirim (USD)")}
              {monthly && (
                <small>
                  {localize(tr, "Monthly price", "Aylık fiyat")} · {usd(monthly[plan], tr)}
                </small>
              )}
              <input
                name={plan}
                inputMode="decimal"
                defaultValue={value && inputAmount(value.cents, tr)}
                {...errorFor(invalid, plan)}
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const errors: Record<string, [string, string]> = {
  code: [
    "Choose a valid code outside the reserved personal code range.",
    "Kişiye özel kodlara ayrılan aralığın dışında geçerli bir kod seçin.",
  ],
  accounts: [
    "Enter 1 to 100 distinct account UUIDs.",
    "1 ile 100 arasında farklı hesap UUID'si girin.",
  ],
  plans: [
    "Choose plans. First-month discounts require Free.",
    "Planları seçin. İlk ay indirimleri için Free seçili olmalıdır.",
  ],
  distribution: [
    "An unlisted campaign requires a shared code.",
    "Listelenmeyen kampanyalarda ortak kod kullanın.",
  ],
  ends: [
    "End the campaign after it starts.",
    "Kampanyanın bitiş tarihi başlangıcından sonra olmalıdır.",
  ],
  starts: [
    "Enter a valid start date after 1970.",
    "1970 sonrasında geçerli bir başlangıç tarihi girin.",
  ],
  since: [
    "Select a registration date before the end of the campaign.",
    "Kampanyanın bitişinden önce bir kayıt tarihi seçin.",
  ],
  amount: [
    "Enter a credit of $0.01 to $9,999,999.99.",
    "0,01 ile 9.999.999,99 USD arasında bir kredi girin.",
  ],
  days: [
    "Enter a whole number of days from 1 to 3,650.",
    "Gün sayısı için 1 ile 3.650 arasında bir tam sayı girin.",
  ],
  count: [
    "Enter a total redemption limit from 1 to 2,147,483,647 in whole numbers.",
    "Toplam kullanım sınırı için 1 ile 2.147.483.647 arasında bir tam sayı girin.",
  ],
  per: [
    "Enter a whole number from 1 to 2,147,483,647 or choose unlimited.",
    "Hesap başına 1 ile 2.147.483.647 arasında bir tam sayı girin veya sınırsız seçeneğini işaretleyin.",
  ],
  budget: [
    "Enter a budget of $0.01 to $21,474,836.47.",
    "0,01 ile 21.474.836,47 USD arasında bir bütçe girin.",
  ],
};

export function Draft({
  entry,
  monthly = entry?.monthlyPrices,
  tr,
  save,
}: {
  readonly entry: CampaignEntry | undefined;
  readonly monthly?: MonthlyPrices | undefined;
  readonly tr: boolean;
  readonly save: (value: Terms) => void;
}) {
  const old = entry?.terms;
  const [grant, setGrant] = useState(old?.benefit.kind === "grant");
  const [unlimited, setUnlimited] = useState(old?.perAccount === null);
  const [preview, setPreview] = useState<Terms>();
  const [pause, setPause] = useState(false);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [recheck, setRecheck] = useState(false);
  const focusInvalid = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    form.current?.querySelector<HTMLElement>("input:enabled, select:enabled")?.focus();
  }, []);
  useLayoutEffect(() => {
    if (preview) heading.current?.focus();
    if (invalid.length && focusInvalid.current) {
      focusInvalid.current = false;
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [preview, invalid]);
  useLayoutEffect(() => {
    // Read after conditional audience, benefit and limit controls have changed.
    if (recheck && form.current) {
      setInvalid(read(new FormData(form.current), old, monthly).invalid);
      setRecheck(false);
    }
  }, [recheck, old, monthly]);
  const [now] = useState(() => Math.floor(Date.now() / 60000) * 60000);
  const [starts, setStarts] = useState(() => dateInput(old?.starts ?? now));
  const [ends, setEnds] = useState(() => dateInput(old?.ends ?? now + 30 * 86400000));
  const [distribution, setDistribution] = useState(old?.distribution ?? "portal");
  const [dirty, setDirty] = useState(false);
  const t = (en: string, local: string) => localize(tr, en, local);
  function stage(data: FormData) {
    setPause(false);
    const parsed = read(data, old, monthly);
    focusInvalid.current = parsed.invalid.length > 0;
    setInvalid(parsed.invalid);
    setPreview(parsed.value);
  }
  return (
    <form
      id="campaign-draft"
      data-unsaved={dirty || !!preview}
      noValidate
      ref={form}
      onChange={(e) => {
        setDirty(true);
        if (e.target instanceof HTMLInputElement && e.target.name === "pause") return;
        setPause(false);
        if (invalid.length) setRecheck(true);
        setPreview(undefined);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        stage(new FormData(e.currentTarget));
      }}
    >
      <h3>
        {entry ? t("Revise campaign", "Kampanyayı düzenle") : t("New campaign", "Yeni kampanya")}
      </h3>
      {invalid.length > 0 && (
        <div role="alert" className="stack">
          <strong>{t("Check these fields", "Bu alanları kontrol edin")}</strong>
          {invalid.map((name) => (
            <button
              key={name}
              type="button"
              id={`draft-error-${name}`}
              onClick={() =>
                form.current?.querySelector<HTMLElement>(`[name="${name}"]:enabled`)?.focus()
              }
            >
              {errors[name]?.[tr ? 1 : 0] ??
                `${name} · ${t(
                  "Enter a positive discount below the regular price. Use up to two decimals.",
                  "Normal fiyattan düşük, sıfırdan büyük bir indirim girin. En fazla iki ondalık basamak kullanın.",
                )}`}
            </button>
          ))}
        </div>
      )}
      <h4>{t("Audience and delivery", "Kitle ve dağıtım")}</h4>
      <div className="campaign-fields">
        <label>
          {t("Code (4–20 letters A–Z or digits)", "Kod (4–20 karakter, A–Z veya rakam)")}
          <input
            name="code"
            required
            maxLength={20}
            minLength={4}
            disabled={!!old}
            defaultValue={old?.code}
            {...errorFor(invalid, "code")}
          />
        </label>
        <label>
          {t("Code format", "Kod türü")}
          <select name="format" defaultValue={old?.format} disabled={!!old}>
            <option value="shared">{t("Shared", "Ortak")}</option>
            <option value="personal">{t("Personal", "Kişiye özel")}</option>
          </select>
        </label>
        <label>
          {t("Distribution", "Dağıtım")}
          <select
            name="distribution"
            value={distribution}
            onChange={(e) => {
              const choice = Object.keys(channels).find((k) => k === e.target.value);
              if (choice) setDistribution(choice as keyof typeof channels);
            }}
            {...errorFor(invalid, "distribution")}
          >
            {Object.entries(channels).map(([value, label]) => (
              <option value={value} key={value}>
                {label[tr ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <Audience tr={tr} a={old?.audience} invalid={invalid} />
      </div>
      <small>
        {t("Delivery", "Dağıtım yöntemi")} · {channels[distribution][tr ? 1 : 0]}
      </small>
      <h4>{t("Customer benefit", "Müşteri avantajı")}</h4>
      <div className="campaign-fields">
        <label>
          {t("Benefit", "Avantaj")}
          <select
            name="kind"
            defaultValue={old?.benefit.kind}
            disabled={!!old}
            onChange={(e) => setGrant(e.target.value === "grant")}
          >
            <option value="discount">{t("First monthly payment", "İlk aylık ödeme")}</option>
            <option value="grant">{t("Usage credit", "Kullanım kredisi")}</option>
          </select>
        </label>
        {grant && (
          <>
            <label>
              {t("Valid days from issue", "Verildikten sonra geçerli gün sayısı")}
              <input
                name="days"
                type="number"
                min={1}
                max={3650}
                required
                {...errorFor(invalid, "days")}
                defaultValue={old?.benefit.kind === "grant" ? old.benefit.days : 30}
              />
            </label>
            <label>
              {t("Credit (USD)", "Kredi (USD)")}
              <input
                name="amount"
                inputMode="decimal"
                required
                defaultValue={old && inputAmount(old.benefit.cents, tr)}
                {...errorFor(invalid, "amount")}
              />
            </label>
          </>
        )}
      </div>
      {!grant && <Discounts benefit={old?.benefit} monthly={monthly} tr={tr} invalid={invalid} />}
      <h4>{t("Dates and limits", "Tarihler ve sınırlar")}</h4>
      <div className="campaign-fields">
        <label>
          {t("Starts (UTC)", "Başlangıç (UTC)")}
          <input
            name="starts"
            {...errorFor(invalid, "starts")}
            {...utcField}
            required
            defaultValue={starts}
            onChange={(e) => setStarts(e.target.value)}
          />
          {starts && <small className="utc-value">{starts.replace("T", " ")} UTC</small>}
        </label>
        <label>
          {t("Ends (UTC)", "Bitiş (UTC)")}
          <input
            name="ends"
            {...errorFor(invalid, "ends")}
            {...utcField}
            required
            defaultValue={ends}
            onChange={(e) => setEnds(e.target.value)}
          />
          {ends && <small className="utc-value">{ends.replace("T", " ")} UTC</small>}
        </label>
        <label>
          {t("Total redemptions", "Toplam kullanım sayısı")}
          <input
            name="count"
            {...errorFor(invalid, "count")}
            type="number"
            min={1}
            max={2147483647}
            required
            defaultValue={old?.count}
          />
        </label>
        <label>
          {t("Promotion budget (USD)", "Promosyon bütçesi (USD)")}
          <input
            name="budget"
            inputMode="decimal"
            required
            defaultValue={old && inputAmount(old.budget, tr)}
            {...errorFor(invalid, "budget")}
          />
        </label>
        <label>
          {t("Per account", "Hesap başına")}
          <input
            type="number"
            name="per"
            {...errorFor(invalid, "per")}
            defaultValue={old?.perAccount ?? 1}
            min={1}
            max={2147483647}
            disabled={unlimited}
            required
          />
          {unlimited && <input name="per" value="unlimited" type="hidden" />}
        </label>
      </div>

      <label className="permission">
        <input
          type="checkbox"
          checked={unlimited}
          onChange={(e) => setUnlimited(e.target.checked)}
        />
        {t("Unlimited per account", "Hesap başına sınırsız")}
      </label>
      <label className="permission">
        <input type="checkbox" name="combine" defaultChecked={old?.combine} />
        {t(
          "Allow one discount with one credit when both offers permit it",
          "İki kampanya da izin veriyorsa bir indirimle bir krediyi birleştir",
        )}
      </label>
      <h4>{t("Review impact", "Etkileri inceleyin")}</h4>
      {entry?.state === "live" && (
        <p className="warn">
          {t(
            "Saving pauses this offer immediately until it is published again.",
            "Kaydettiğinizde kampanya yeniden yayınlanana kadar durur.",
          )}
        </p>
      )}
      <button
        type="submit"
        aria-expanded={!!preview}
        aria-controls={preview ? "draft-preview" : undefined}
      >
        {t("Preview draft", "Taslağı önizle")}
      </button>
      {preview && (
        <div id="draft-preview">
          <h3 tabIndex={-1} ref={heading}>
            {t("Draft preview", "Taslak önizlemesi")}
          </h3>
          {entry && (
            <Changes previous={entry.terms} value={preview} revision={entry.revision} tr={tr} />
          )}
          <Overview value={preview} monthly={monthly} tr={tr} />
          {entry?.state === "live" && (
            <label className="permission">
              <input
                type="checkbox"
                name="pause"
                checked={pause}
                onChange={(e) => setPause(e.target.checked)}
              />
              {t(
                "I agree to take this offer offline immediately until it is published again. Existing reservations and credits keep their terms.",
                "Yeniden yayınlanana kadar teklifi hemen yayından kaldırmayı onaylıyorum. Mevcut rezervasyonlar ve krediler koşullarını korur.",
              )}
            </label>
          )}
          <button
            type="button"
            className="primary"
            disabled={entry?.state === "live" && !pause}
            onClick={() => save(preview)}
          >
            {entry?.state === "live"
              ? t("Pause offer and save draft", "Yayını durdur ve taslağı kaydet")
              : t("Save campaign draft", "Kampanya taslağını kaydet")}
          </button>
        </div>
      )}
    </form>
  );
}
