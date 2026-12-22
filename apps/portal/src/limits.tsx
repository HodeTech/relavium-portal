import {
  type AccountView,
  type CustomerAction,
  type Limits,
  preference,
} from "@portal/contracts/access";
import { useEffect, useRef, useState } from "react";
import type { Workspace } from "./portal.tsx";
import "./limits.css";

type Change = Extract<CustomerAction, { action: "spending" }>["change"];
type Props = { user: AccountView; data: Limits; busy: boolean; refresh: Workspace["refresh"] };
function money(amount: number, tr: boolean) {
  return new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 7,
  }).format(amount / 10000000);
}
function date(ms: number, tr: boolean) {
  return new Date(ms).toLocaleString(tr ? "tr-TR" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: ms % 1000 ? 3 : undefined,
    timeZoneName: "short",
  });
}
const nextLabel = {
  included: ["Included usage", "Paket kullanımı"],
  mixed: ["Credits and purchased balance", "Kredi ve satın alınan bakiye"],
  purchased: ["Purchased balance", "Satın alınan bakiye"],
  promotion: ["Promotional credit", "Promosyon kredisi"],
  goodwill: ["Goodwill credit", "Hediye kredisi"],
  review: ["Under review · Contact support", "İncelemede · Desteğe ulaşın"],
  stop: [
    "No eligible funds · Wait or review spending",
    "Uygun bakiye yok · Bekleyin veya harcama ayarlarını inceleyin",
  ],
  wait: [
    "Pending · Check again before continuing",
    "Beklemede · Devam etmeden önce tekrar kontrol edin",
  ],
};
const blocks = {
  expired: ["Your plan expired.", "Plan süreniz sona erdi."],
  review: ["Your account is under review.", "Hesabınız incelemede."],
  daily: ["The remaining daily limit is too low.", "Kalan günlük limit yetersiz."],
  order: ["The order of purchased funds needs review.", "Bakiye kullanım sırası incelenmeli."],
  balance: [
    "There is too little available purchased balance.",
    "Kullanılabilir satın alınmış bakiye yetersiz.",
  ],
  plan: [
    "Fallback is only available on Free.",
    "Bu seçenek yalnızca Free planında kullanılabilir.",
  ],
  extra: ["Extra Usage is off or paused.", "Ek Kullanım kapalı veya duraklatıldı."],
  monthly: ["The remaining monthly limit is too low.", "Kalan aylık limit yetersiz."],
  exhausted: ["Your included allowance is exhausted.", "Paket kullanım hakkınız tükendi."],
  pending: [
    "Included usage is pending confirmation.",
    "Paket kullanımınızın doğrulanması bekleniyor.",
  ],
};
export function Allowances({ user, data, busy, refresh }: Readonly<Props>) {
  const tr = user.language === "tr";
  const labels = tr
    ? { five: "5 saat", weekly: "Haftalık", monthly: "Aylık" }
    : { five: "5 hours", weekly: "Weekly", monthly: "Monthly" };
  return (
    <div className="limits">
      <p>
        {user.success
          ? tr
            ? "İlk istek başarılı"
            : "First request succeeded"
          : tr
            ? "Henüz başarılı istek yok"
            : "No successful requests yet"}
      </p>
      {!data.active && (
        <p role="status">
          {tr
            ? "Plan süresi sona erdi. Kullanım için güncel planı doğrulayın."
            : "Plan expired. Verify the current plan before continuing."}
        </p>
      )}
      {(["five", "weekly", "monthly"] as const).map((key) => {
        const w = data.windows[key];
        if (!w) return null;
        const percent =
          w.usedBps === null
            ? null
            : new Intl.NumberFormat(user.language, {
                style: "percent",
                maximumFractionDigits: 2,
              }).format(w.usedBps / 10000);
        return (
          <div key={key} className="limit-reading">
            <div className="row">
              <strong>{labels[key]}</strong>
              {percent && <span>{tr ? `${percent} kullanıldı` : `${percent} used`}</span>}
            </div>
            {w.usedBps !== null && <meter aria-label={labels[key]} max={10000} value={w.usedBps} />}
            <small>
              {w.reset
                ? (tr ? "Sıfırlama · " : "Resets · ") + date(w.reset, tr)
                : w.state === "uncertain"
                  ? tr
                    ? "Gönderim doğrulanıyor"
                    : "Checking dispatch"
                  : w.state === "first"
                    ? tr
                      ? "İlk paket içi kullanımınızda başlayacak"
                      : "Starts with your first included request"
                    : tr
                      ? "Sonraki paket içi kullanımınızda başlayacak"
                      : "Starts with your next included request"}
            </small>
            {w.pending && <small>{tr ? " · Bekleyen kullanım var" : " · Pending usage"}</small>}
            {w.notice && (
              <p role="status">
                {tr
                  ? `${labels[key]} kullanımınız %${w.notice} sınırına ulaştı.`
                  : `${labels[key]} usage reached ${w.notice}%.`}
              </p>
            )}
          </div>
        );
      })}
      <div className="row">
        <span>
          {tr ? "Sıradaki uygun istek" : "Next eligible request"} ·{" "}
          <strong>{nextLabel[data.next][tr ? 1 : 0]}</strong>
        </span>
        <button type="button" disabled={busy} onClick={() => void refresh()}>
          {tr ? "Yenile" : "Refresh"}
        </button>
      </div>
      {data.next === "included" && (
        <small>
          {tr
            ? "Paket hakkınız isteğin tamamına yetmezse bakiyenizden otomatik kesinti yapılmaz. İsteği küçültebilir veya yenilenmeyi bekleyebilirsiniz."
            : "If a request exceeds your remaining allowance, we won’t automatically charge the difference. Try a smaller request or wait for a reset."}
        </small>
      )}
      {data.extra &&
        (data.next === "goodwill" || data.next === "promotion" || data.next === "mixed") && (
          <p>
            {tr
              ? "Kredileri aşan tutar, belirlediğiniz limitler içinde satın alınan bakiyeden düşülebilir."
              : "Costs above your credits may use purchased funds within your spending limits."}
          </p>
        )}
      {data.safety === "review" && (
        <p role="status">
          {tr
            ? "Tekrarlanan istekler nedeniyle Access geçici olarak duraklatıldı. Destek incelemesi gerekiyor. Kendi anahtarınızla devam edebilirsiniz."
            : "Access is paused for a review of repeated requests. Contact support or continue with your own key."}
        </p>
      )}
    </div>
  );
}
function decimal(value: string, tr: boolean) {
  const compact = value.replace(/0+$/, "").replace(/\.$/, "");
  return tr ? compact.replace(".", ",") : compact;
}
function amount(input: string) {
  if (!/^(0|[1-9]\d{0,6})([.,]\d{1,6})?$/.test(input)) return "";
  const [integer, fraction = ""] = input.split(/[.,]/);
  return `${integer}.${fraction.padEnd(6, "0")}`;
}
function summary(d: Limits["daily"], tr: boolean) {
  return (
    <p>
      {d.limitUSD === null
        ? tr
          ? "Limit yok"
          : "No limit"
        : `Limit ${decimal(d.limitUSD, tr)} USD`}{" "}
      · {tr ? "Harcanan" : "Spent"} {money(d.paid, tr)} · {tr ? "Bekleyen" : "Pending"}{" "}
      {money(d.pending, tr)}
      {d.remaining !== null && (
        <>
          {" "}
          · {tr ? "Kalan" : "Remaining"} {money(d.remaining, tr)}
        </>
      )}
      <br />
      {tr ? "Sıfırlama" : "Resets"} · {date(d.reset, tr)}
    </p>
  );
}
export function Spending({ user, data, busy, refresh }: Readonly<Props>) {
  const tr = user.language === "tr";
  const [daily, setDaily] = useState(decimal(data.daily.limitUSD ?? "", tr));
  const [monthly, setMonthly] = useState(decimal(data.monthly.limitUSD ?? "", tr));
  const [intent, setIntent] = useState<Change>();
  const [error, setError] = useState<"daily" | "fallback">();
  const cashInput = useRef<HTMLInputElement>(null),
    backupInput = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (intent) confirm.current?.focus();
  }, [intent]);
  function review(change: Change) {
    const parsed = preference.safeParse(change);
    setError(undefined);
    if (!parsed.success) {
      const daily = change.control === "daily";
      setError(daily ? "daily" : "fallback");
      (daily ? cashInput : backupInput).current?.focus();
      return;
    }
    previous.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIntent(parsed.data);
  }
  function cancel() {
    setIntent(undefined);
    requestAnimationFrame(() => previous.current?.focus());
  }
  async function save(change: Change) {
    setIntent(undefined);
    await refresh(
      {
        action: "spending",
        version: "usage-1",
        consent: "change-control",
        scope: user.scope,
        revision: user.revision,
        term: data.term,
        operation: crypto.randomUUID(),
        expected: data.revision,
        change,
      },
      tr ? "Harcama ayarı kaydedildi." : "Spending preference saved.",
    );
  }
  const on = tr ? "Açık" : "On",
    off = tr ? "Kapalı" : "Off";
  const fallback = tr ? "Ücretli modele otomatik geçiş" : "Paid model fallback";
  const extra = tr ? "Ek Kullanım" : "Extra Usage";
  const label = tr ? "Günlük limit" : "Daily limit";
  const cap = (v: string | null) => (v ? `${decimal(v, tr)} USD` : tr ? "Limit yok" : "No limit");
  const changeText = !intent
    ? ""
    : intent.control === "extra"
      ? `${extra} · ${intent.enabled ? on : off}`
      : intent.control === "daily"
        ? `${label} · ${cap(intent.capUSD)}`
        : `${fallback} · ${intent.enabled ? on : off} · ${cap(intent.monthlyUSD)}`;
  const input = (dailyLimit: boolean) => (
    <label>
      {dailyLimit ? label : tr ? "Aylık otomatik geçiş limiti" : "Monthly fallback limit"} (USD)
      <input
        ref={dailyLimit ? cashInput : backupInput}
        aria-invalid={error === (dailyLimit ? "daily" : "fallback")}
        aria-describedby={error === (dailyLimit ? "daily" : "fallback") ? "limit-error" : undefined}
        inputMode="decimal"
        maxLength={14}
        value={dailyLimit ? daily : monthly}
        onChange={(e) => {
          setError(undefined);
          (dailyLimit ? setDaily : setMonthly)(e.target.value);
        }}
      />
      {error === (dailyLimit ? "daily" : "fallback") && (
        <span role="alert" id="limit-error">
          {tr ? "Sıfırdan büyük bir USD tutarı girin." : "Enter a USD amount greater than zero."}
        </span>
      )}
    </label>
  );
  return (
    <section className="panel spending">
      <h2>{tr ? "Harcama ayarları" : "Spending preferences"}</h2>
      <p>
        {tr ? "Satın alınan" : "Purchased"} {money(data.balances.purchased, tr)} ·{" "}
        {tr ? "Hediye" : "Goodwill"} {money(data.balances.goodwill, tr)} ·{" "}
        {tr ? "Promosyon" : "Promotional"} {money(data.balances.promotion, tr)}
      </p>
      <fieldset disabled={busy || !!intent}>
        <legend>
          {extra} · {data.extra ? on : off}
        </legend>
        {data.extraReason && (
          <p>
            {tr ? "Ek Kullanım duraklatıldı." : "Extra Usage paused."}{" "}
            {blocks[data.extraReason][tr ? 1 : 0]}
          </p>
        )}
        <p>
          {tr
            ? "Önce paket, ardından uygun krediler kullanılır. Bu izin satın aldığınız bakiyeden harcamaya olanak verir. Otomatik yüklemeyi açmaz."
            : "Included usage and eligible credits come first. This allows spending from your purchased balance. Auto-recharge stays separate."}
        </p>
        <button type="button" onClick={() => review({ control: "extra", enabled: !data.extra })}>
          {data.extra
            ? tr
              ? "Ek Kullanımı kapat"
              : "Disable Extra Usage"
            : tr
              ? "Ek Kullanımı aç"
              : "Enable Extra Usage"}
        </button>
        <h3>{tr ? "Satın alınan bakiyeden günlük harcama" : "Daily purchased spending"}</h3>
        {summary(data.daily, tr)}
        <div className="row">
          {input(true)}
          <button type="button" onClick={() => review({ control: "daily", capUSD: amount(daily) })}>
            {tr ? "Limiti düzenle" : "Set daily limit"}
          </button>
          {data.daily.limitUSD && (
            <button type="button" onClick={() => review({ control: "daily", capUSD: null })}>
              {tr ? "Günlük limiti kaldır" : "Remove daily limit"}
            </button>
          )}
        </div>
        {data.plan === "Free" && (
          <>
            <h3>
              {fallback} · {data.fallback ? on : off}
            </h3>
            <p>
              {tr
                ? "Paket hakkı varken uygun ücretsiz modeller yanıt vermezse, Ek Kullanım izniyle ücretli modele geçilebilir. Bu aylık limit yalnızca otomatik geçişleri kapsar."
                : "When included capacity remains but Free options are unavailable, Extra Usage can fund an automatic switch. This monthly limit covers automatic switches only."}
            </p>
            {data.fallbackReason && (
              <p>
                {tr ? "Otomatik geçiş duraklatıldı." : "Fallback paused."}{" "}
                {blocks[data.fallbackReason][tr ? 1 : 0]}
              </p>
            )}
            {summary(data.monthly, tr)}
            <div className="row">
              {input(false)}
              <button
                type="button"
                onClick={() =>
                  review({ control: "fallback", enabled: true, monthlyUSD: amount(monthly) })
                }
              >
                {data.fallback
                  ? tr
                    ? "Aylık limiti değiştir"
                    : "Update monthly limit"
                  : tr
                    ? "Limitle etkinleştir"
                    : "Enable with limit"}
              </button>
              {data.fallback && (
                <button
                  type="button"
                  onClick={() => review({ control: "fallback", enabled: false, monthlyUSD: null })}
                >
                  {tr ? "Geçişi kapat ve limiti kaldır" : "Disable fallback and remove limit"}
                </button>
              )}
            </div>
          </>
        )}
      </fieldset>
      {intent && (
        <div className="spend-review">
          <h3>{tr ? "Değişikliği inceleyin" : "Review change"}</h3>
          <p id="review-amount">
            {user.email} · {changeText}
          </p>
          <p id="review-effect">
            {tr
              ? "Hemen uygulanır. Mevcut harcama ve bekleyen işlemler korunur."
              : "Applies immediately. Existing spending and pending requests stay recorded."}
          </p>
          <div className="row">
            <button
              type="button"
              ref={confirm}
              aria-describedby="review-amount review-effect"
              onClick={cancel}
            >
              {tr ? "Vazgeç" : "Cancel"}
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              aria-describedby="review-amount review-effect"
              onClick={() => void save(intent)}
            >
              {tr ? "Değişikliği onayla" : "Confirm change"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
