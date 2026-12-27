import { type Benefit, type Offer, promotionCode } from "@portal/contracts/campaigns";
import type { Billing, CheckoutAction } from "@portal/contracts/checkout";
import { useState } from "react";
import { type Actions, localize, usd } from "./checkout-ui.tsx";
import { Sheet, when } from "./payments.tsx";

export type Redemption = CheckoutAction & {
  command: Extract<CheckoutAction["command"], { kind: "redeem" }>;
};
type Campaigns = NonNullable<Billing["campaigns"]>;

function description(offer: Benefit, tr: boolean) {
  const amount = usd(offer.cents, tr);
  if (offer.kind === "discount")
    return tr
      ? `${offer.plan} ilk ay indirimi · ${amount}`
      : `${offer.plan} first month · ${amount} off`;
  return tr
    ? `${amount} kullanım kredisi · ${offer.days} gün`
    : `${amount} usage credit · ${offer.days} ${offer.days === 1 ? "day" : "days"}`;
}

export function useCodes(campaigns: Billing["campaigns"]) {
  const [entries, set] = useState(["", ""]);
  const codes = entries.map((text) => text.trim().toUpperCase()).filter(Boolean);
  const invalid = codes.some((code) => !promotionCode.safeParse(code).success);
  const duplicate = codes.length === 2 && codes[0] === codes[1];
  const known = campaigns?.offers.filter((item) => codes.includes(item.code)) ?? [];
  const plans = known.flatMap((item) => (item.plan ? [item.plan] : []));
  const unique = new Map(known.map((item) => [item.code, item.kind]));
  const incompatible =
    codes.length > 1 &&
    (known.some((item) => !item.combine) ||
      (unique.size === 2 && new Set(unique.values()).size === 1));
  function edit(index: number, text: string) {
    set((values) => values.map((value, i) => (i === index ? text : value)));
  }
  return {
    entries,
    codes,
    invalid,
    duplicate,
    incompatible,
    plans,
    edit,
    clear: () => set(["", ""]),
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
        const selected = values.entries.findIndex(
          (entry) => entry.trim().toUpperCase() === offer.code,
        );
        const empty = values.entries.findIndex((entry) => !entry.trim());
        const on = selected >= 0;
        return (
          <li key={offer.id} className="row between">
            <div>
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
      <p role="alert">
        {tr
          ? "4–20 karakter girin. Yalnızca A–Z harfleri ve rakamları kullanın."
          : "Use 4–20 letters A–Z or digits."}
      </p>
    );
  if (values.duplicate)
    return (
      <p role="alert">{tr ? "Aynı kodu yalnızca bir kez girin." : "Enter each code only once."}</p>
    );
  if (paid)
    return (
      <small>
        {tr
          ? "Kullanım kredisini ayrı kullanın. Plan değişikliği için kodları temizleyin."
          : "Redeem usage credit separately. Clear codes before changing plans."}
      </small>
    );
  if (values.incompatible)
    return (
      <p role="alert">
        {tr ? "Bu iki kampanya birlikte kullanılamıyor." : "These two offers cannot be combined."}
      </p>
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

function Receipt({ last, tr }: Readonly<{ last: Campaigns["last"]; tr: boolean }>) {
  if (!last) return null;
  return (
    <div>
      <strong>
        {tr ? "Son eklenen kampanya kredisi" : "Latest promotional credit"} · {usd(last.cents, tr)}
      </strong>
      <small>
        {when(last.issued, tr)} · {tr ? "Bitiş" : "Expires"} {when(last.expires, tr)}
      </small>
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
  retry,
}: Actions &
  Readonly<{
    owner: string;
    campaigns: Campaigns;
    values: Fields;
    retry: Redemption | undefined;
  }>) {
  const [checked, setReview] = useState<{ expected: Benefit; code: string; revision: number }>();
  const review = checked?.expected === data.grantPreview ? checked : undefined;
  const { optedIn, last, offers } = campaigns;
  const locked = busy || restricted || !!data.inFlight || data.dispute;
  const code = values.codes[0];
  async function check() {
    if (!code) return;
    const b = await run({ kind: "checkGrant", code });
    if (b?.grantPreview && b.revision === data.revision)
      setReview({ expected: b.grantPreview, code, revision: b.revision });
  }
  async function redeem(command: Redemption["command"]) {
    setReview(undefined);
    if (await run(command, tr ? "Kampanya kredisi eklendi." : "Promotional credit added."))
      values.clear();
  }
  return (
    <section className="panel stack" aria-labelledby="offers-title">
      <h2 id="offers-title" tabIndex={-1}>
        {tr ? "Kampanyalar" : "Offers"}
      </h2>
      <Receipt last={last} tr={tr} />
      {retry && !busy && (
        <div className="stack">
          <p role="alert">
            {tr
              ? "Kredinin eklendiği doğrulanamadı. Aynı işlemi tekrar deneyebilirsiniz."
              : "Credit not confirmed. You can retry the original request."}
          </p>
          <strong>{description(retry.command.expected, tr)}</strong>
          <button disabled={restricted} type="button" onClick={() => void redeem(retry.command)}>
            {tr ? "Kredi işlemini tekrar dene" : "Retry credit request"}
          </button>
        </div>
      )}
      <Listed values={values} offers={offers} tr={tr} disabled={busy || restricted} />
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
                aria-invalid={
                  values.duplicate ||
                  values.incompatible ||
                  (!!value.trim() && !promotionCode.safeParse(value).success)
                }
                aria-describedby="code-help"
                disabled={busy || restricted}
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="characters"
                onChange={(e) => values.edit(index, e.target.value)}
              />
            </label>
          );
        })}
      </div>
      <div id="code-help">
        <Instructions values={values} tr={tr} paid={!!data.subscription} />
      </div>
      {values.codes.length > 0 && (
        <div className="row">
          {!retry && values.codes.length === 1 && !values.invalid && !values.plans.length && (
            <button type="button" disabled={locked} onClick={() => void check()}>
              {data.subscription
                ? localize(tr, "Review credit separately", "Krediyi ayrı incele")
                : localize(tr, "Review credit without a plan", "Plan almadan krediyi incele")}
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
      {review && !retry && review.revision === data.revision && review.code === code && !locked && (
        <Sheet
          title={tr ? "Krediyi incele" : "Review credit"}
          busy={busy}
          tr={tr}
          close={() => setReview(undefined)}
          returnId="offers-title"
        >
          <p>{owner}</p>
          <strong>{description(review.expected, tr)}</strong>
          <p>
            {tr
              ? "Ücret alınmaz. Süre kredi hesabınıza eklendiğinde başlar. Plan ve harcama izinleriniz değişmez."
              : "No charge. Validity starts when credit is added. Your plan and spending permissions stay the same."}
          </p>
          <button
            type="button"
            className="primary"
            onClick={() =>
              void redeem({ kind: "redeem", code: review.code, expected: review.expected })
            }
          >
            {tr ? "Krediyi kullan" : "Redeem credit"}
          </button>
        </Sheet>
      )}
    </section>
  );
}
