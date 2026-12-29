import { type Benefit, type Offer, promotionCode } from "@portal/contracts/campaigns";
import { type Billing, checkoutAction } from "@portal/contracts/checkout";
import { useEffect, useState } from "react";
import { type Actions, localize, usd } from "./checkout-ui.tsx";
import { PreviewNotice, Sheet, when } from "./payments.tsx";

type Campaigns = NonNullable<Billing["campaigns"]>;

// The tab keeps only a scoped operation reference. Terms, codes and authority
// never come from browser storage. Only the server can settle this reference.
const storageKey = (scope: string) => `portal.credit.${scope}`;
export function readCredit(scope: string) {
  try {
    const value = sessionStorage.getItem(storageKey(scope));
    if (value === null) return {};
    const operation = checkoutAction.shape.operation.safeParse(value).data;
    return operation ? { operation } : { problem: "invalid" as const };
  } catch {
    return { problem: "storage" as const };
  }
}
export function clearCreditCache() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("portal.credit.")) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage is unavailable. A retained reference can only trigger a status check.
  }
}
export function reserveCredit(scope: string, operation: string) {
  if (saveCredit(scope, operation)) return { saved: true, reference: { operation } };
  const stored = readCredit(scope);
  const reference = stored.operation ? stored : { problem: stored.problem ?? ("storage" as const) };
  return { saved: false, reference };
}

function saveCredit(scope: string, operation: string) {
  try {
    const prior = readCredit(scope);
    if (prior.operation || prior.problem) return false;
    sessionStorage.setItem(storageKey(scope), operation);
    return readCredit(scope).operation === operation;
  } catch {
    return false;
  }
}
export function clearCredit(scope: string, operation?: string) {
  try {
    const stored = readCredit(scope);
    if (operation ? stored.operation === operation : stored.problem === "invalid")
      sessionStorage.removeItem(storageKey(scope));
  } catch {
    // Never dispatch a replacement if saving or removing the reference fails.
  }
}

function description(offer: Benefit, tr: boolean) {
  const amount = usd(offer.cents, tr);
  if (offer.kind === "discount")
    return tr
      ? `${offer.plan} ilk ay indirimi · ${amount}`
      : `${offer.plan} first month · ${amount} off`;
  const unit = offer.days === 1 ? "day" : "days";
  return tr
    ? `${amount} kullanım kredisi · ${offer.days} gün`
    : `${amount} usage credit · ${offer.days} ${unit}`;
}

export type CodeDraft = { entries: string[]; setEntries: (values: string[]) => void };
export function useCodes(
  { campaigns, checkedOffers }: Billing,
  onEdit: (codes: string[]) => void,
  { entries, setEntries }: CodeDraft,
) {
  const [touched, setTouched] = useState([false, false]);
  const normalized = entries.map((text) => promotionCode.safeParse(text).data);
  const codes = normalized.filter((code) => code !== undefined);
  const errors = entries.map((value, i) => !!value.trim() && !normalized[i]);
  const invalid = errors.some(Boolean);
  const duplicate = codes.length === 2 && codes[0] === codes[1];
  const listed = campaigns?.offers ?? [];
  const checked =
    checkedOffers?.filter((offer) => !listed.some((item) => item.code === offer.code)) ?? [];
  const known = [...listed, ...checked].filter((item) => codes.includes(item.code));
  const plans = known.flatMap((item) => (item.plan ? [item.plan] : []));
  const unique = new Map(known.map((item) => [item.code, item.kind]));
  const incompatible =
    codes.length > 1 &&
    (known.some((item) => !item.combine) ||
      (unique.size === 2 && new Set(unique.values()).size === 1));
  function edit(index: number, text: string) {
    onEdit(codes.filter((code) => code !== normalized[index]));
    setTouched((prev) => prev.map((value, i) => (i === index ? false : value)));
    setEntries(entries.map((value, i) => (i === index ? text : value)));
  }
  return {
    entries,
    known,
    normalized,
    codes,
    filled: entries.some((entry) => entry.trim()),
    invalid,
    showError: (index: number) => !!touched[index] && !!errors[index],
    blur: (index: number) => setTouched((prev) => prev.map((value, i) => i === index || value)),
    duplicate,
    incompatible,
    plans,
    edit,
    clear: () => {
      onEdit([]);
      setEntries(["", ""]);
      setTouched([false, false]);
    },
  };
}

type Fields = ReturnType<typeof useCodes>;
function Listed({
  values,
  offers,
  tr,
  disabled,
}: Readonly<{ values: Fields; offers: Offer[]; tr: boolean; disabled: boolean }>) {
  if (!offers.length) return null;
  const groups = new Map<string, { offer: Offer; labels: string[] }>();
  for (const offer of offers) {
    const group = groups.get(offer.id) ?? { offer, labels: [] };
    group.labels.push(description(offer, tr));
    groups.set(offer.id, group);
  }
  return (
    <ul className="offer-list">
      {Array.from(groups.values(), ({ offer, labels }) => {
        const selected = values.normalized.indexOf(offer.code);
        const empty = values.entries.findIndex((entry) => !entry.trim());
        const on = selected >= 0;
        return (
          <li key={offer.id} className="row between">
            <div id={`offer-${offer.id}`}>
              {labels.map((label) => (
                <div key={label}>
                  <strong>{label}</strong>
                </div>
              ))}
              <small>
                {tr ? "Son kullanım" : "Redeem by"} · {when(offer.ends, tr)} ·{" "}
                {offer.combine
                  ? localize(tr, "Can combine", "Birleştirilebilir")
                  : localize(tr, "Use alone", "Tek başına")}
              </small>
            </div>
            <button
              type="button"
              disabled={disabled || (!on && empty < 0)}
              aria-pressed={on}
              aria-describedby={`offer-${offer.id}`}
              onClick={() => values.edit(on ? selected : empty, on ? "" : offer.code)}
            >
              {offer.code}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Instructions({
  values,
  tr,
  paid,
}: Readonly<{ values: Fields; tr: boolean; paid: boolean }>) {
  if (values.invalid)
    return (
      <p role={values.entries.some((_, i) => values.showError(i)) ? "alert" : undefined}>
        {localize(
          tr,
          "Use 4–20 letters A–Z or digits.",
          "4–20 karakter girin. Yalnızca A–Z harfleri ve rakamları kullanın.",
        )}
      </p>
    );
  if (values.duplicate)
    return (
      <p role="alert">
        {localize(tr, "Enter each code only once.", "Aynı kodu yalnızca bir kez girin.")}
      </p>
    );
  if (values.incompatible)
    return (
      <p role="alert">
        {localize(
          tr,
          "These two offers cannot be combined.",
          "Bu iki kampanya birlikte kullanılamıyor.",
        )}
      </p>
    );
  if (paid && values.filled)
    return (
      <small>
        {tr
          ? "İndirimler yalnızca yeni aylık aboneliklerde geçerlidir. Kullanım kredisi kodunu ayrı inceleyin. Plan değişikliği için kodları temizleyin."
          : "Discounts require a new monthly subscription. Review a usage credit code separately. Clear codes before changing plans."}
      </small>
    );
  if (values.plans.length)
    return (
      <output>
        {tr
          ? `Aylık plan seçenekleri · ${values.plans.join(" / ")}. İndirim yalnızca ilk ödeme için geçerlidir.`
          : `Monthly options · ${values.plans.join(" / ")}. The discount applies only to the first payment.`}
      </output>
    );
  return (
    <small>
      {tr
        ? "Bir kod seçin veya girin. İzin veriliyorsa bir indirim ve bir kullanım kredisi birleştirilebilir. İndirim yalnızca yeni aylık planın ilk ödemesine uygulanır."
        : "Select or enter a code. You can combine one discount and one credit if both allow it. Discounts apply only to the first payment of a new monthly plan."}
    </small>
  );
}

function Receipt({ campaigns, tr }: Readonly<{ campaigns: Campaigns; tr: boolean }>) {
  const { last, nextExpiry } = campaigns;
  if (!last) return null;
  return (
    <div>
      <strong>
        {tr ? "Son eklenen kullanım kredisi" : "Latest usage credit added"} · {usd(last.cents, tr)}
      </strong>
      <small>
        {when(last.issued, tr)} ·{" "}
        {last.active
          ? localize(tr, "Expires", "Bitiş")
          : localize(tr, "Used or expired", "Tüketildi veya süresi doldu")}{" "}
        {last.active && when(last.expires, tr)}
      </small>
      {nextExpiry && (!last.active || nextExpiry !== last.expires) && (
        <p>
          {tr ? "Kullanım kredilerinin en yakın bitişi" : "Next usage credit expiry"} ·{" "}
          {when(nextExpiry, tr)}
        </p>
      )}
    </div>
  );
}

export function Consent({
  data,
  owner,
  plan,
  tr,
  busy,
  restricted,
  run,
  feedback,
  optedIn,
}: Actions & Readonly<{ owner: string; plan: string; optedIn: boolean }>) {
  const [review, setReview] = useState<number>();
  const locked = busy || (restricted && !optedIn);
  async function save() {
    if (locked) return;
    await run(
      { kind: "optIn", enabled: !optedIn },
      tr ? "E-posta tercihi kaydedildi." : "Email preference saved.",
    );
    setReview(undefined);
  }
  const label = optedIn
    ? localize(tr, "Stop promotional emails", "Kampanya e-postalarını kapat")
    : localize(tr, "Allow promotional emails", "Kampanya e-postalarına izin ver");
  return (
    <div className="row between email-consent">
      <small>
        {optedIn
          ? localize(tr, "Promotional emails are on.", "Kampanya e-postaları açık.")
          : localize(tr, "Promotional emails are off.", "Kampanya e-postaları kapalı.")}{" "}
        {tr
          ? "Kampanya e-postaları isteğe bağlıdır. Bu denemede e-posta gönderilmez."
          : "Promotional emails are optional. This test sends no email."}
      </small>
      <button
        id="offer-email"
        type="button"
        disabled={locked}
        onClick={() => (optedIn ? void save() : setReview(data.revision))}
      >
        {label}
      </button>
      {review === data.revision && !optedIn && (
        <Sheet
          title={tr ? "Kampanya e-postaları" : "Promotional emails"}
          busy={busy}
          tr={tr}
          close={() => setReview(undefined)}
          returnId="offer-email"
        >
          <p>
            {owner} · {plan}
          </p>
          <p>
            {localize(
              tr,
              "Promotional emails are off. Turn them on now? You can stop them at any time on Plans. Your plan and payments stay the same. This test sends no email.",
              "Kampanya e-postaları kapalı. Şimdi açmak istiyor musunuz? İstediğiniz zaman Planlar bölümünden kapatabilirsiniz. Planınız ve ödemeleriniz değişmez. Bu denemede e-posta gönderilmez.",
            )}
          </p>
          {feedback && <p role="alert">{feedback}</p>}
          <button type="button" className="primary" disabled={locked} onClick={() => void save()}>
            {label}
          </button>
        </Sheet>
      )}
    </div>
  );
}

export function Promotions(
  props: Actions &
    Readonly<{
      owner: string;
      plan: string;
      campaigns: Campaigns;
      values: Fields;
      revealOffers: boolean;
      pending: string | undefined;
      closeReview: () => void;
    }>,
) {
  const {
    data,
    owner,
    plan,
    tr,
    busy,
    restricted,
    run,
    campaigns,
    values,
    pending,
    closeReview,
    feedback,
  } = props;
  const { offers } = campaigns;
  const [expanded, setExpanded] = useState(values.filled);
  useEffect(() => {
    if (props.revealOffers) setExpanded(true);
  }, [props.revealOffers]);
  const locked = busy || restricted || !!data.inFlight || data.dispute || !!pending;
  const code = values.codes[0];
  const listed = offers.some((offer) => offer.code === code);
  const checked = data.checkedOffers?.filter((offer) => offer.code === code) ?? [];
  const review = checked.find((item) => item.kind === "grant");
  async function check() {
    if (locked || !code) return;
    await run({ kind: "checkGrant", code, all: true });
  }
  async function redeem() {
    if (locked || !review) return;
    const { id, revision, kind, cents, days, plan } = review;
    const command = {
      kind: "redeem",
      code: review.code,
      expected: { id, revision, kind, cents, days, plan },
    } as const;
    await run(command, tr ? "Kullanım kredisi eklendi." : "Usage credit added.");
  }
  function reviewLabel() {
    if (!listed) return localize(tr, "Check offer code", "Kampanya kodunu kontrol et");
    return data.subscription
      ? localize(tr, "Review credit separately", "Krediyi ayrı incele")
      : localize(tr, "Review credit without a plan", "Plan almadan krediyi incele");
  }
  return (
    <section className="offer-panel" aria-labelledby="offers-title">
      <div className="row between">
        <button
          type="button"
          id="offers-title"
          aria-expanded={expanded}
          aria-controls="offer-picker"
          onClick={() => setExpanded(!expanded)}
        >
          {localize(tr, "Offers and codes", "Kampanyalar ve kodlar")}
          <span aria-hidden="true">{expanded ? "−" : "+"}</span>
        </button>
        {!expanded && campaigns.nextExpiry && (
          <small>
            {localize(tr, "Next credit expiry", "En yakın kredi bitişi")} ·{" "}
            {when(campaigns.nextExpiry, tr)}
          </small>
        )}
      </div>
      {values.filled && (
        <div className="offer-selection" aria-live="polite">
          <strong>
            {localize(tr, "Selected codes", "Seçilen kodlar")} ·{" "}
            {values.entries.filter((value) => value.trim()).join(" + ")}
          </strong>
          {!expanded && <Instructions values={values} tr={tr} paid={!!data.subscription} />}
          {!expanded && <PreviewNotice tr={tr} />}
        </div>
      )}
      <div className="offer-picker stack" id="offer-picker" hidden={!expanded}>
        <Receipt campaigns={campaigns} tr={tr} />
        {values.entries.every((entry) => entry.trim()) && (
          <small>
            {tr
              ? "Başka bir kod seçmek için önce birini kaldırın."
              : "Remove a code before choosing another."}
          </small>
        )}
        <div className="checkout-form">
          {values.entries.map((value, index) => {
            const label =
              index === 0
                ? localize(tr, "Offer code", "Kampanya kodu")
                : localize(tr, "Second code (optional)", "İkinci kod (isteğe bağlı)");
            return (
              <label key={index === 0 ? "first" : "second"}>
                {label}
                <input
                  value={value}
                  aria-invalid={values.duplicate || values.incompatible || values.showError(index)}
                  aria-describedby="code-help"
                  disabled={locked}
                  maxLength={20}
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="characters"
                  onBlur={() => values.blur(index)}
                  onChange={(e) => values.edit(index, e.target.value)}
                />
              </label>
            );
          })}
        </div>
        <div id="code-help">
          <PreviewNotice tr={tr} />
          <Instructions values={values} tr={tr} paid={!!data.subscription} />
        </div>
        {checked.some((offer) => offer.kind === "discount") && !data.subscription && (
          <output>
            {checked.map((offer) => description(offer, tr)).join(" · ")}.{" "}
            {tr
              ? "İndirimi incelemek için aylık planı seçin."
              : "Select the monthly plan to review the discount."}
          </output>
        )}
        {values.filled && (
          <div className="row">
            {values.codes.length === 1 && !values.invalid && !values.plans.length && (
              <button type="button" disabled={locked} onClick={() => void check()}>
                {reviewLabel()}
              </button>
            )}
            <button type="button" disabled={busy} onClick={values.clear}>
              {tr ? "Kodları temizle" : "Clear codes"}
            </button>
          </div>
        )}
        <Listed values={values} offers={offers} tr={tr} disabled={locked} />
        <button
          className="text-button"
          type="button"
          onClick={() => {
            setExpanded(false);
            document.getElementById("offers-title")?.focus();
          }}
        >
          {localize(tr, "Back to plan comparison", "Plan karşılaştırmasına dön")}
        </button>
      </div>
      {review && !data.preview && (
        <Sheet
          title={tr ? "Krediyi incele" : "Review credit"}
          busy={busy}
          tr={tr}
          close={() => closeReview()}
          returnId="offers-title"
        >
          <p>
            {owner} · {plan}
          </p>
          <strong>
            {review.code} · {description(review, tr)}
          </strong>
          <p>
            {tr
              ? "Ücret alınmaz. Süre kredi hesabınıza eklendiğinde başlar. Süre sonunda kullanılmayan kısım silinir. Planınız ve harcama izinleriniz değişmez."
              : "No charge. Validity starts when credit is added. Any unused credit expires at the end of this period. Your plan and spending permissions stay the same."}
          </p>
          <PreviewNotice tr={tr} />
          {feedback && <p role="alert">{feedback}</p>}
          <button type="button" className="primary" disabled={locked} onClick={() => void redeem()}>
            {tr ? "Krediyi hesabıma ekle" : "Redeem credit"}
          </button>
        </Sheet>
      )}
    </section>
  );
}
