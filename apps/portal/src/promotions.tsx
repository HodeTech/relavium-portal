import { type Benefit, type Offer, promotionCode } from "@portal/contracts/campaigns";
import { type Billing, checkoutAction } from "@portal/contracts/checkout";
import { useEffect, useState } from "react";
import { type Actions, localize, usd } from "./checkout-ui.tsx";
import { Sheet, when } from "./payments.tsx";

type Campaigns = NonNullable<Billing["campaigns"]>;

// The tab keeps only a scoped operation reference. Terms, codes and authority
// never come from browser storage. Only the server can settle this reference.
const storageKey = (scope: string) => `portal.credit.${scope}`;
export function pendingCredit(scope: string) {
  try {
    const value = sessionStorage.getItem(storageKey(scope));
    return value === null ? undefined : checkoutAction.shape.operation.parse(value);
  } catch {
    return null;
  }
}
export function reserveCredit(scope: string, operation: string) {
  try {
    if (pendingCredit(scope) !== undefined) return false;
    sessionStorage.setItem(storageKey(scope), operation);
    return pendingCredit(scope) === operation;
  } catch {
    return false;
  }
}
export function clearCredit(scope: string, operation: string) {
  try {
    if (pendingCredit(scope) === operation) sessionStorage.removeItem(storageKey(scope));
  } catch {
    // A retained reference can only trigger another status check.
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

export function useCodes({ campaigns, creditStatus }: Billing, onEdit: () => void) {
  const [entries, setEntries] = useState(["", ""]);
  const [touched, setTouched] = useState([false, false]);
  useEffect(() => {
    if (creditStatus?.state === "added") {
      setEntries(["", ""]);
      setTouched([false, false]);
    }
  }, [creditStatus]);
  const normalized = entries.map((text) => promotionCode.safeParse(text).data);
  const codes = normalized.filter((code) => code !== undefined);
  const errors = entries.map((value, i) => !!value.trim() && !normalized[i]);
  const invalid = errors.some(Boolean);
  const duplicate = codes.length === 2 && codes[0] === codes[1];
  const known = campaigns?.offers.filter((item) => codes.includes(item.code)) ?? [];
  const plans = known.flatMap((item) => (item.plan ? [item.plan] : []));
  const unique = new Map(known.map((item) => [item.code, item.kind]));
  const incompatible =
    codes.length > 1 &&
    (known.some((item) => !item.combine) ||
      (unique.size === 2 && new Set(unique.values()).size === 1));
  function edit(index: number, text: string) {
    onEdit();
    setTouched((prev) => prev.map((value, i) => (i === index ? false : value)));
    setEntries((values) => values.map((value, i) => (i === index ? text : value)));
  }
  return {
    entries,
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
      onEdit();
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
          ? "Kullanım kredisini ayrı kullanın. Plan değişikliği için kodları temizleyin."
          : "Redeem usage credit separately. Clear codes before changing plans."}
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
        {tr ? "Son eklenen kampanya kredisi" : "Latest promotional credit"} · {usd(last.cents, tr)}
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
          {tr ? "Aktif kampanya kredilerinin en yakın bitişi" : "Next promotional credit expiry"} ·{" "}
          {when(nextExpiry, tr)}
        </p>
      )}
    </div>
  );
}

export function Promotions({
  data,
  owner,
  tr,
  busy,
  restricted,
  run,
  campaigns,
  values,
  pending,
  closeReview,
}: Actions &
  Readonly<{
    owner: string;
    campaigns: Campaigns;
    values: Fields;
    pending: string | null | undefined;
    closeReview: () => void;
  }>) {
  const [checked, setChecked] = useState<{ expected: Benefit; code: string; revision: number }>();
  const review = checked?.expected === data.grantPreview ? checked : undefined;
  const { optedIn, offers } = campaigns;
  const locked = busy || restricted || !!data.inFlight || data.dispute || !!pending;
  const code = values.codes[0];
  const listed = offers.some((offer) => offer.code === code);
  async function check() {
    if (locked || !code) return;
    const b = await run({ kind: "checkGrant", code });
    if (b?.grantPreview && b.revision === data.revision)
      setChecked({ expected: b.grantPreview, code, revision: b.revision });
  }
  async function redeem() {
    if (locked || review?.expected.kind !== "grant") return;
    setChecked(undefined);
    const command = { kind: "redeem", code: review.code, expected: review.expected } as const;
    if (await run(command, tr ? "Kampanya kredisi eklendi." : "Promotional credit added."))
      values.clear();
  }
  function reviewLabel() {
    if (!listed) return localize(tr, "Check offer code", "Kampanya kodunu kontrol et");
    return data.subscription
      ? localize(tr, "Review credit separately", "Krediyi ayrı incele")
      : localize(tr, "Review credit without a plan", "Plan almadan krediyi incele");
  }
  return (
    <section className="panel stack" aria-labelledby="offers-title">
      <h2 id="offers-title" tabIndex={-1}>
        {tr ? "Kampanyalar" : "Offers"}
      </h2>
      <Receipt campaigns={campaigns} tr={tr} />
      <Listed values={values} offers={offers} tr={tr} disabled={locked} />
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
        <Instructions values={values} tr={tr} paid={!!data.subscription} />
      </div>
      {review?.expected.kind === "discount" && review.code === code && !data.subscription && (
        <output>
          {description(review.expected, tr)}.{" "}
          {tr
            ? "İndirimi incelemek için aylık planı seçin."
            : "Select the monthly plan to review the discount."}
        </output>
      )}
      {values.filled && (
        <div className="row">
          {values.codes.length === 1 && !values.invalid && !values.plans.length && (
            <button
              type="button"
              disabled={locked || pending === null}
              onClick={() => void check()}
            >
              {reviewLabel()}
            </button>
          )}
          <button type="button" disabled={busy} onClick={values.clear}>
            {tr ? "Kodları temizle" : "Clear codes"}
          </button>
        </div>
      )}
      <div className="row between">
        <small>
          {tr
            ? "Kampanya e-postaları isteğe bağlıdır. Bu denemede e-posta gönderilmez."
            : "Promotional emails are optional. This test sends no email."}
        </small>
        <button
          type="button"
          disabled={busy || (restricted && !optedIn)}
          onClick={() =>
            void run(
              { kind: "optIn", enabled: !optedIn },
              tr ? "E-posta tercihi kaydedildi." : "Email preference saved.",
            )
          }
        >
          {optedIn
            ? localize(tr, "Stop promotional emails", "Kampanya e-postalarını kapat")
            : localize(tr, "Allow promotional emails", "Kampanya e-postalarına izin ver")}
        </button>
      </div>
      {review?.expected.kind === "grant" &&
        review.revision === data.revision &&
        review.code === code &&
        !locked && (
          <Sheet
            title={tr ? "Krediyi incele" : "Review credit"}
            busy={busy}
            tr={tr}
            close={closeReview}
            returnId="offers-title"
          >
            <p>{owner}</p>
            <strong>{description(review.expected, tr)}</strong>
            <p>
              {tr
                ? "Ücret alınmaz. Süre kredi hesabınıza eklendiğinde başlar. Plan ve harcama izinleriniz değişmez."
                : "No charge. Validity starts when credit is added. Your plan and spending permissions stay the same."}
            </p>
            <button type="button" className="primary" onClick={() => void redeem()}>
              {tr ? "Krediyi kullan" : "Redeem credit"}
            </button>
          </Sheet>
        )}
    </section>
  );
}
