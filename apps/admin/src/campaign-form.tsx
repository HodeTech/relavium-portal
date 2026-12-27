import { planName } from "@portal/contracts/access";
import { estimates, lastCampaignInstant, type Terms, terms } from "@portal/contracts/campaigns";
import { prices } from "@portal/contracts/checkout";
import type { CampaignEntry } from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { useState } from "react";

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
function utc(at: number, tr: boolean) {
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
    maximumFractionDigits: unit === 100 ? 2 : 8,
  }).format(value / unit);
}
export function cents(value: string) {
  const parts = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  return parts ? Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0")) : 0;
}
function read(data: FormData, old: Terms | undefined) {
  const text = (key: string) => String(data.get(key) ?? "");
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
  return terms.safeParse({
    code: old?.code ?? text("code").trim().toUpperCase(),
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
  }).data;
}
function Audience({ tr, a }: { readonly tr: boolean; readonly a: Terms["audience"] | undefined }) {
  const [kind, setKind] = useState<string>(a?.kind ?? "all");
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
            defaultValue={a?.kind === "new" ? dateInput(a.since) : undefined}
          />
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
                defaultChecked={a?.kind === "plans" && a.plans.includes(plan)}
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
            defaultValue={a?.kind === "named" ? a.accounts.join(", ") : ""}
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
export function Overview({ value: v, tr }: { readonly value: Terms; readonly tr: boolean }) {
  const t = (en: string, local: string) => localize(tr, en, local);
  const b = v.benefit;
  const money = (n: number) => usd(n, tr);
  const rows = estimates(v);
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
              ` · valid for ${b.days} ${b.days === 1 ? "day" : "days"} from issue`,
              ` · verildiği tarihten itibaren ${b.days} gün geçerli`,
            )}
            <br />
          </>
        )}
        {t("Budget", "Bütçe")} {money(v.budget)} · {t("Total limit", "Toplam sınır")} {v.count} ·{" "}
        {t("Per account", "Hesap başına")} {v.perAccount ?? t("Unlimited", "Sınırsız")} ·{" "}
        {v.combine
          ? t("Combining allowed", "Birleştirilebilir")
          : t("Single code only", "Yalnız tek kod")}
      </p>
      {rows.map((e) => (
        <div key={e.plan}>
          <p>
            <strong>
              {e.plan} · {t("First month discount", "İlk ay indirimi")} {money(e.price - e.net)}
            </strong>
            <br />
            {t("First charge before tax", "Vergi öncesi ilk tahsilat")} {money(e.net)} ·{" "}
            {t("Regular renewal", "Normal yenileme")} {money(e.price)}
            <br />
            {t("Full usage cost", "Tam kullanım maliyeti")} {money(e.ceiling)} ·{" "}
            {t("Simulated payment fee", "Örnek ödeme komisyonu")} {money(e.fee)}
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
      ))}
    </>
  );
}

function Discounts({
  benefit,
  tr,
}: {
  readonly benefit: Terms["benefit"] | undefined;
  readonly tr: boolean;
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
        {Object.keys(prices).map((plan) => {
          const value = prior.find((item) => item.plan === plan);
          return (
            <label key={plan}>
              {plan} · {localize(tr, "Discount (USD)", "İndirim (USD)")}
              <input
                name={plan}
                inputMode="decimal"
                defaultValue={value && String(value.cents / 100)}
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Draft({
  entry,
  tr,
  save,
}: {
  readonly entry: CampaignEntry | undefined;
  readonly tr: boolean;
  readonly save: (value: Terms) => void;
}) {
  const old = entry?.terms;
  const [grant, setGrant] = useState(old?.benefit.kind === "grant");
  const [unlimited, setUnlimited] = useState(old?.perAccount === null);
  const [preview, setPreview] = useState<Terms>();
  const [invalid, setInvalid] = useState(false);
  const [now] = useState(() => Math.floor(Date.now() / 60000) * 60000);
  const t = (en: string, local: string) => localize(tr, en, local);
  function stage(data: FormData) {
    const parsed = read(data, old);
    setInvalid(!parsed);
    setPreview(parsed);
  }
  return (
    <form
      onChange={() => {
        setInvalid(false);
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
          <select name="distribution" defaultValue={old?.distribution}>
            {Object.entries(channels).map(([value, label]) => (
              <option value={value} key={value}>
                {label[tr ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <Audience tr={tr} a={old?.audience} />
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
                defaultValue={old?.benefit.kind === "grant" ? old.benefit.days : 30}
              />
            </label>
            <label>
              {t("Credit (USD)", "Kredi (USD)")}
              <input
                name="amount"
                inputMode="decimal"
                required
                defaultValue={old && String(old.benefit.cents / 100)}
              />
            </label>
          </>
        )}
        <label>
          {t("Starts (UTC)", "Başlangıç (UTC)")}
          <input
            name="starts"
            {...utcField}
            required
            defaultValue={dateInput(old?.starts ?? now)}
          />
        </label>
        <label>
          {t("Ends (UTC)", "Bitiş (UTC)")}
          <input
            name="ends"
            {...utcField}
            required
            defaultValue={dateInput(old?.ends ?? now + 30 * 86400000)}
          />
        </label>
        <label>
          {t("Total redemptions", "Toplam kullanım sayısı")}
          <input name="count" type="number" min={1} required defaultValue={old?.count} />
        </label>
        <label>
          {t("Promotion budget (USD)", "Promosyon bütçesi (USD)")}
          <input
            name="budget"
            inputMode="decimal"
            required
            defaultValue={old && String(old.budget / 100)}
          />
        </label>
        <label>
          {t("Per account", "Hesap başına")}
          <input
            type="number"
            name="per"
            defaultValue={old?.perAccount ?? 1}
            min={1}
            disabled={unlimited}
            required
          />
          {unlimited && <input name="per" value="unlimited" type="hidden" />}
        </label>
      </div>
      {!grant && <Discounts benefit={old?.benefit} tr={tr} />}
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
      {invalid && (
        <p role="alert">
          {t(
            "Check the details. Use a shared code for unlisted offers, select an audience, leave a positive payment and verify dates and USD amounts.",
            "Bilgileri kontrol edin. Listelenmeyen teklifler için ortak kod kullanın, hedef kitle seçin, ödeme tutarı sıfırdan büyük olsun. Tarih ve tutarları doğrulayın.",
          )}
        </p>
      )}
      <button type="submit">{t("Preview draft", "Taslağı önizle")}</button>
      {preview && (
        <>
          <Overview value={preview} tr={tr} />
          {entry?.state === "live" && (
            <p className="error">
              {t(
                "Saving pauses new redemptions until publication.",
                "Kayıt, yeniden yayınlanana kadar yeni kullanımları durdurur.",
              )}
            </p>
          )}
          <button type="button" className="primary" onClick={() => save(preview)}>
            {t("Save campaign draft", "Kampanya taslağını kaydet")}
          </button>
        </>
      )}
    </form>
  );
}
