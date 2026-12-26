import {
  type AccountView,
  type CustomerAction,
  type Limits,
  limits,
  preference,
} from "@portal/contracts/access";
import { viewTimer } from "@portal/ui/private";
import { useEffect, useRef, useState } from "react";
import type { Workspace } from "./portal.tsx";
import "./limits.css";

type Change = Extract<CustomerAction, { action: "spending" }>["change"];
type Props = { user: AccountView; data: Limits; busy: boolean; refresh: Workspace["refresh"] };
export function money(amount: number, tr: boolean) {
  return new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 7,
  }).format(amount / 10000000);
}
function date(ms: number, tr: boolean) {
  return new Date(ms).toLocaleString(tr ? "tr-TR" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: ms % 1000 ? 3 : undefined,
    timeZoneName: "short",
  });
}
function resetTime(ms: number, asOf: number, tr: boolean) {
  const minutes = Math.ceil((ms - asOf) / 60000);
  const hours = Math.floor(minutes / 60);
  const duration =
    hours >= 24
      ? `${Math.floor(hours / 24)} ${tr ? "g" : "d"} ${hours % 24} ${tr ? "sa" : "h"}`
      : `${hours} ${tr ? "sa" : "h"} ${minutes % 60} ${tr ? "dk" : "min"}`;
  return (
    <>
      <time dateTime={new Date(ms).toISOString()}>{date(ms, tr)}</time> ·{" "}
      {tr ? "Son kontrolde kalan" : "Left at last check"} ≈ {duration}
    </>
  );
}
const nextLabel = {
  included: ["Included usage", "Paket kullanımı"],
  mixed: ["Credits and purchased balance", "Kredi ve satın alınan bakiye"],
  purchased: ["Purchased balance", "Satın alınan bakiye"],
  promotion: ["Promotional credit", "Promosyon kredisi"],
  goodwill: ["Goodwill credit", "Hediye kredisi"],
  review: ["Funding order needs review", "Bakiye sırası incelenmeli"],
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
  extra: ["Extra Usage is currently unavailable.", "Ek Kullanım şu anda kullanılamıyor."],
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
            ? "İlk istek tamamlandı"
            : "First request completed"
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
            {w.usedBps !== null && (
              <meter
                aria-label={labels[key]}
                aria-valuetext={percent ?? undefined}
                max={10000}
                value={w.usedBps}
              />
            )}
            <small>
              {w.reset ? (
                <>
                  {tr ? "Sıfırlama · " : "Resets · "}
                  {resetTime(w.reset, data.asOf, tr)}
                </>
              ) : w.state === "uncertain" ? (
                tr ? (
                  "Gönderim doğrulanıyor"
                ) : (
                  "Checking dispatch"
                )
              ) : w.state === "first" ? (
                tr ? (
                  "İlk paket içi kullanımınızda başlayacak"
                ) : (
                  "Starts with your first included request"
                )
              ) : tr ? (
                "Sonraki paket içi kullanımınızda başlayacak"
              ) : (
                "Starts with your next included request"
              )}
            </small>
            {w.pending && w.state !== "uncertain" && (
              <small>{tr ? " · Bekleyen kullanım var" : " · Pending usage"}</small>
            )}
            {w.notice && (
              <p role="status">
                {w.notice === 80
                  ? tr
                    ? `${labels[key]} kullanımınız %80 uyarı eşiğine ulaştı.`
                    : `${labels[key]} usage reached the 80% warning threshold.`
                  : tr
                    ? `${labels[key]} kullanım hakkınız tükendi. Yenilenmeyi bekleyin veya aşağıdaki harcama ayarlarını kontrol edin.`
                    : `${labels[key]} allowance exhausted. Wait for a reset or check spending settings below.`}
              </p>
            )}
          </div>
        );
      })}
      <div className="row">
        <span>
          {tr ? "En küçük uygun istek" : "Minimum eligible request"} ·{" "}
          <strong>
            {data.safety === "review"
              ? tr
                ? "İncelemede"
                : "Under review"
              : !data.active
                ? tr
                  ? "Plan süresi doldu"
                  : "Plan expired"
                : nextLabel[data.next][tr ? 1 : 0]}
          </strong>
        </span>
        <button type="button" disabled={busy} onClick={() => void refresh()}>
          {tr ? "Yenile" : "Refresh"}
        </button>
      </div>
      {data.lookup && (
        <p role="status">
          {tr
            ? "Tekrar göndermeyin. Durumu Yenile ile kontrol edin."
            : "Do not resend. Use Refresh to check status."}{" "}
          <code>
            {data.lookup.operation} / {data.lookup.attempt}
          </code>
        </p>
      )}
      {data.actions.includes("review-spending") && (
        <a href="#spending">{tr ? "Harcama ayarlarını incele" : "Review spending settings"}</a>
      )}
      {data.next === "included" && (
        <small>
          {tr
            ? "Paket hakkınız yetersizse bu istek için bakiyeniz kullanılmaz. İsteği küçültebilir veya yenilenmeyi bekleyebilirsiniz."
            : "If your remaining allowance is too small, this request stops before any charge. Try a smaller request or wait for a reset."}
        </small>
      )}
      {data.extraState === "allowed" &&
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
            ? "Tekrarlanan istekler nedeniyle Access geçici olarak duraklatıldı. İnceleme sonucunu Yenile ile kontrol edebilir veya CLI’da kendi anahtarınızı kullanabilirsiniz."
            : "Access is paused for a review of repeated requests. Refresh to check the review or use your own key in the CLI."}
        </p>
      )}
    </div>
  );
}
function decimal(value: string, tr: boolean) {
  const compact = value.replace(/0+$/, "").replace(/\.$/, "");
  return tr ? compact.replace(".", ",") : compact;
}
function amount(input: string, tr: boolean) {
  if (input.includes(tr ? "." : ",")) return "";
  if (!/^(0|[1-9]\d{0,6})([.,]\d{1,6})?$/.test(input)) return "";
  const [integer, fraction = ""] = input.split(/[.,]/);
  return `${integer}.${fraction.padEnd(6, "0")}`;
}
function summary(d: Limits["daily"], tr: boolean, asOf: number) {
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
      {tr ? "Sıfırlama" : "Resets"} · {resetTime(d.reset, asOf, tr)}
    </p>
  );
}
export function Spending({ user, data, busy, refresh }: Readonly<Props>) {
  const tr = user.language === "tr";
  const [daily, setDaily] = useState(decimal(data.daily.limitUSD ?? "", tr));
  const [monthly, setMonthly] = useState(decimal(data.monthly.limitUSD ?? "", tr));
  const [intent, setIntent] = useState<{
    change: Change;
    operation: string;
    preview: Limits;
    remaining: () => number;
  }>();
  const [expired, setExpired] = useState(false);
  const stale =
    !!intent &&
    (expired ||
      intent.preview.sequence !== data.sequence + 1 ||
      data.asOf >= intent.preview.refreshAt);
  const [error, setError] = useState<"daily" | "fallback">();
  const cashInput = useRef<HTMLInputElement>(null),
    backupInput = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!intent) return;
    confirm.current?.focus();
    const timer = window.setTimeout(
      () => setExpired(true),
      Math.max(0, Math.ceil(intent.remaining())),
    );
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIntent(undefined);
        requestAnimationFrame(() => previous.current?.focus());
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onEscape);
    };
  }, [intent]);
  async function review(change: Change, trigger: HTMLButtonElement) {
    const parsed = preference.safeParse(change);
    setError(undefined);
    if (!parsed.success) {
      const daily = change.control === "daily";
      setError(daily ? "daily" : "fallback");
      (daily ? cashInput : backupInput).current?.focus();
      return;
    }
    previous.current = trigger;
    const operation = crypto.randomUUID();
    const elapsed = viewTimer();
    const raw = await refresh(
      {
        action: "preview-spending",
        version: "usage-1",
        scope: user.scope,
        term: data.term,
        revision: user.revision,
        expected: data.revision,
        sequence: data.sequence,
        operation,
        change: parsed.data,
      },
      "",
      false,
    );
    const preview = limits.safeParse(raw);
    if (
      preview.success &&
      preview.data.scope === user.scope &&
      preview.data.term === data.term &&
      preview.data.revision === data.revision + 1
    ) {
      const remaining = () => preview.data.refreshAt - preview.data.asOf - elapsed();
      setExpired(remaining() <= 0);
      setIntent({ change: parsed.data, operation, preview: preview.data, remaining });
    }
  }
  function cancel() {
    setIntent(undefined);
    requestAnimationFrame(() => previous.current?.focus());
  }
  async function save() {
    if (!intent || stale || busy) return;
    if (intent.remaining() <= 0) {
      setExpired(true);
      return;
    }
    const { change, operation } = intent;
    setIntent(undefined);
    await refresh(
      {
        action: "spending",
        version: "usage-1",
        consent: "change-control",
        scope: user.scope,
        revision: user.revision,
        term: data.term,
        operation,
        expected: data.revision,
        change,
      },
      tr ? "Harcama ayarı kaydedildi." : "Spending preference saved.",
    );
    // A subsequent keyboard action may already have moved outside this section.
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active === document.body || active?.matches("main h1") || active?.closest("#spending"))
        document.getElementById("spending")?.focus();
    });
  }
  const on = tr ? "Açık" : "On",
    off = tr ? "Kapalı" : "Off";
  const fallback = tr ? "Ücretli modele otomatik geçiş" : "Paid model fallback";
  const extra = tr ? "Ek Kullanım" : "Extra Usage";
  const label = tr ? "Günlük limit" : "Daily limit";
  const cap = (v: string | null) => (v ? `${decimal(v, tr)} USD` : tr ? "Limit yok" : "No limit");
  function describe(view: Limits) {
    switch (intent?.change.control) {
      case "extra":
        return `${extra} · ${view.extra ? on : off}`;
      case "daily":
        return `${label} · ${cap(view.daily.limitUSD)}`;
      default:
        return `${fallback} · ${view.fallback ? on : off} · ${cap(view.monthly.limitUSD)}`;
    }
  }
  function input(isDaily: boolean) {
    const id = isDaily ? "daily" : "fallback",
      invalid = error === id;
    const value = isDaily ? daily : monthly;
    const format = tr
      ? "Ondalık ayırıcı olarak virgül kullanın. Binlik ayırıcı kullanmayın."
      : "Use a decimal point without thousands separators.";
    const issue = /^0([.,]0+)?$/.test(value)
      ? tr
        ? "Sıfırdan büyük bir tutar girin."
        : "Enter an amount greater than zero."
      : value.includes(tr ? "." : ",") || !/^\d+([,.]\d+)?$/.test(value)
        ? format
        : tr
          ? "En fazla 7 tam ve 6 ondalık basamak girin."
          : "Use up to 7 whole and 6 fractional digits.";
    return (
      <div>
        <label htmlFor={id}>
          {isDaily ? label : tr ? "Aylık otomatik geçiş limiti" : "Monthly fallback limit"} (USD)
        </label>
        <input
          id={id}
          ref={isDaily ? cashInput : backupInput}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : "amount-format"}
          inputMode="decimal"
          value={value}
          onChange={(e) => {
            setError(undefined);
            (isDaily ? setDaily : setMonthly)(e.target.value);
          }}
        />
        {invalid && (
          <span role="alert" id={`${id}-error`}>
            {issue}
          </span>
        )}
        {isDaily && <small id="amount-format">{format}</small>}
      </div>
    );
  }
  return (
    <section className="panel spending" id="spending" tabIndex={-1}>
      <h2>{tr ? "Harcama ayarları" : "Spending preferences"}</h2>
      <p>
        {tr ? "Kullanılabilir bakiye · Satın alınan" : "Available balances · Purchased"}{" "}
        {money(data.balances.purchased, tr)} · {tr ? "Hediye" : "Goodwill"}{" "}
        {money(data.balances.goodwill, tr)} · {tr ? "Promosyon" : "Promotional"}{" "}
        {money(data.balances.promotion, tr)}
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
        <button
          type="button"
          onClick={(e) => void review({ control: "extra", enabled: !data.extra }, e.currentTarget)}
        >
          {data.extra
            ? tr
              ? "Ek Kullanımı kapat"
              : "Disable Extra Usage"
            : tr
              ? "Ek Kullanımı aç"
              : "Enable Extra Usage"}
        </button>
      </fieldset>
      <fieldset disabled={busy || !!intent}>
        <legend>{tr ? "Satın alınan bakiyeden günlük harcama" : "Daily purchased spending"}</legend>
        {summary(data.daily, tr, data.asOf)}
        <div className="row">
          {input(true)}
          <button
            type="button"
            onClick={(e) =>
              void review({ control: "daily", capUSD: amount(daily, tr) }, e.currentTarget)
            }
          >
            {tr ? "Limiti düzenle" : "Set daily limit"}
          </button>
          {data.daily.limitUSD && (
            <button
              type="button"
              onClick={(e) => void review({ control: "daily", capUSD: null }, e.currentTarget)}
            >
              {tr ? "Günlük limiti kaldır" : "Remove daily limit"}
            </button>
          )}
        </div>
      </fieldset>
      {(data.plan === "Free" || data.fallback || data.monthly.limitUSD) && (
        <fieldset disabled={busy || !!intent}>
          <legend>
            {fallback} · {data.fallback ? on : off}
          </legend>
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
          {summary(data.monthly, tr, data.asOf)}
          <div className="row">
            {data.plan === "Free" && (
              <>
                {input(false)}
                <button
                  type="button"
                  onClick={(e) =>
                    void review(
                      { control: "fallback", enabled: true, monthlyUSD: amount(monthly, tr) },
                      e.currentTarget,
                    )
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
              </>
            )}
            {(data.fallback || data.monthly.limitUSD) && (
              <button
                type="button"
                onClick={(e) =>
                  void review(
                    { control: "fallback", enabled: false, monthlyUSD: null },
                    e.currentTarget,
                  )
                }
              >
                {tr ? "Geçişi kapat ve limiti kaldır" : "Disable fallback and remove limit"}
              </button>
            )}
          </div>
        </fieldset>
      )}
      {intent && (
        <div className="spend-review">
          <h3>{tr ? "Değişikliği inceleyin" : "Review change"}</h3>
          <p id="review-amount">
            {user.email} · {describe(data)} → {describe(intent.preview)}
          </p>
          <div id="review-effect">
            {stale && (
              <p role="alert">
                {tr
                  ? "Önizleme artık geçerli değil. Vazgeçip yeniden inceleyin."
                  : "This preview is no longer valid. Cancel and review again."}
              </p>
            )}
            <p>
              {tr
                ? "Onayladığınızda hemen uygulanır. Harcanan ve bekleyen tutarlar korunur."
                : "Applies on confirmation. Spent and pending amounts stay recorded."}
            </p>
            {intent.change.control === "extra" && intent.change.enabled && (
              <p>
                {tr
                  ? "Satın alınmış bakiyeden harcamaya izin verir. Otomatik yüklemeyi açmaz."
                  : "Allows spending from the purchased balance. Auto-recharge remains separate."}
              </p>
            )}
            {intent.change.control !== "extra" &&
              summary(
                intent.change.control === "daily" ? intent.preview.daily : intent.preview.monthly,
                tr,
                intent.preview.asOf,
              )}
            {intent.change.control !== "extra" &&
              (intent.change.control === "daily" ? intent.preview.daily : intent.preview.monthly)
                .remaining === 0 && (
                <p>
                  {tr
                    ? "Kalan limit sıfır. Bu limite bağlı yeni harcamalar durur."
                    : "No limit remains. New spending under this cap will stop."}
                </p>
              )}
            <p>
              {extra} ·{" "}
              {intent.preview.extraReason
                ? blocks[intent.preview.extraReason][tr ? 1 : 0]
                : intent.preview.extra
                  ? on
                  : off}
            </p>
            {(data.plan === "Free" || data.fallback) && (
              <p>
                {fallback} ·{" "}
                {intent.preview.fallbackReason
                  ? blocks[intent.preview.fallbackReason][tr ? 1 : 0]
                  : intent.preview.fallback
                    ? on
                    : off}
              </p>
            )}
          </div>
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
              disabled={busy || stale}
              aria-describedby="review-amount review-effect"
              onClick={() => void save()}
            >
              {tr ? "Değişikliği onayla" : "Confirm change"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
