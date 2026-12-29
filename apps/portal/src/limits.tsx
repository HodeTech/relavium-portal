import {
  type AccountView,
  type CustomerAction,
  type Limits,
  limits,
  preference,
} from "@portal/contracts/access";
import { localize } from "@portal/ui/localize";
import { viewTimer } from "@portal/ui/private";
import { useEffect, useRef, useState } from "react";
import type { Workspace } from "./portal.tsx";
import "./limits.css";

type Change = Extract<CustomerAction, { action: "spending" }>["change"];
type Props = {
  user: AccountView;
  data: Limits;
  busy: boolean;
  refresh: Workspace["refresh"];
  usageStale: boolean;
};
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
function resetTime(ms: number, asOf: number, tr: boolean, compact = false) {
  const minutes = Math.ceil((ms - asOf) / 60000);
  const hours = Math.floor(minutes / 60);
  const duration =
    hours >= 24
      ? `${Math.floor(hours / 24)} ${localize(tr, "d", "g")} ${hours % 24} ${localize(tr, "h", "sa")}`
      : `${hours} ${localize(tr, "h", "sa")} ${minutes % 60} ${localize(tr, "min", "dk")}`;
  if (compact) {
    const short = new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const remaining = hours >= 24 ? [Math.floor(hours / 24), hours % 24] : [hours, minutes % 60];
    const units =
      hours >= 24 ? (tr ? ["gün", "sa"] : ["d", "h"]) : tr ? ["sa", "dk"] : ["h", "min"];
    const text = remaining
      .map((n, i) => (n ? `${n} ${units[i]}` : ""))
      .filter(Boolean)
      .join(" ");
    return (
      <>
        <span>
          {localize(tr, "Left at last check", "Son kontrolde kalan")} ≈ {text}
        </span>
        <time title={date(ms, tr)} dateTime={new Date(ms).toISOString()}>
          {localize(tr, "Resets", "Sıfırlama")} · {short.format(ms)}
        </time>
      </>
    );
  }
  return (
    <>
      <time dateTime={new Date(ms).toISOString()}>{date(ms, tr)}</time> ·{" "}
      {localize(tr, "Left at last check", "Son kontrolde kalan")} ≈ {duration}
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
export function extraUsageHint(usage: Limits | undefined, tr: boolean) {
  if (!usage)
    return localize(
      tr,
      "Check spending settings before use",
      "Kullanmadan önce harcama ayarlarını kontrol edin",
    );
  if (usage.extraReason) return blocks[usage.extraReason][tr ? 1 : 0];
  return usage.extraState === "allowed"
    ? localize(
        tr,
        "Uses prepaid balance without another prompt if funds and limits allow",
        "Bakiye ve limitler yeterliyse ön ödemeli bakiyeniz ek onay olmadan kullanılır",
      )
    : localize(
        tr,
        "Enable to use your prepaid balance",
        "Ön ödemeli bakiyenizi kullanmak için açın",
      );
}
function idleWindow(state: string, tr: boolean) {
  if (state === "uncertain") return localize(tr, "Checking dispatch", "Gönderim doğrulanıyor");
  if (state === "first")
    return localize(
      tr,
      "Starts with your first included request",
      "İlk paket içi kullanımınızda başlayacak",
    );
  return localize(
    tr,
    "Starts with your next included request",
    "Sonraki paket içi kullanımınızda başlayacak",
  );
}
function nextRequest(data: Limits, tr: boolean) {
  if (data.safety === "review") return localize(tr, "Under review", "İncelemede");
  if (!data.active) return localize(tr, "Plan expired", "Plan süresi doldu");
  return nextLabel[data.next][tr ? 1 : 0];
}
export function VerifyUsage({
  user,
  busy,
  refresh,
}: Readonly<Pick<Props, "user" | "busy" | "refresh">>) {
  const tr = user.language === "tr";
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  async function retry() {
    setChecking(true);
    setFailed(false);
    const ok = await refresh(undefined, "", true, true);
    if (ok === true) window.dispatchEvent(new Event("private-checkout"));
    setChecking(false);
    setFailed(ok === false);
  }
  return (
    <div className="row">
      <div>
        <output>
          {failed
            ? localize(
                tr,
                "Refresh failed. Check spending permission again.",
                "Güncelleme başarısız oldu. Harcama iznini tekrar kontrol edin.",
              )
            : localize(
                tr,
                "Balance and spending permission are unverified.",
                "Bakiye ve harcama izni doğrulanamadı.",
              )}
        </output>
        {user.usage && (
          <small>
            {localize(tr, "Last checked", "Son kontrol")} · {date(user.usage.asOf, tr)}
          </small>
        )}
      </div>
      <button type="button" disabled={busy || checking} onClick={() => void retry()}>
        {checking
          ? localize(tr, "Checking…", "Kontrol ediliyor…")
          : localize(tr, "Refresh spending details", "Harcama bilgilerini yenile")}
      </button>
    </div>
  );
}
export function Balances({ data, tr }: Readonly<{ data: Limits; tr: boolean }>) {
  return (
    <dl className="balance-list">
      {(["purchased", "goodwill", "promotion"] as const).map((key, i) => (
        <div key={key}>
          <dt>
            {
              (tr
                ? ["Satın alınan", "Hediye", "Promosyon"]
                : ["Purchased", "Goodwill", "Promotional"])[i]
            }
          </dt>
          <dd>{money(data.balances[key], tr)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Allowances({ user, data, busy, refresh, usageStale }: Readonly<Props>) {
  const tr = user.language === "tr";
  if (usageStale)
    return (
      <div className="limits">
        <VerifyUsage user={user} busy={busy} refresh={refresh} />
        {data.lookup && (
          <output>
            {localize(
              tr,
              "Do not resend. Check the pending request first.",
              "Tekrar göndermeyin. Önce bekleyen isteği kontrol edin.",
            )}
          </output>
        )}
      </div>
    );
  const labels = tr
    ? { five: "5 saat", weekly: "Haftalık", monthly: "Aylık" }
    : { five: "5 hours", weekly: "Weekly", monthly: "Monthly" };
  return (
    <div className="limits">
      <p className={user.success ? "success-note" : undefined}>
        {user.success
          ? localize(tr, "First request completed", "İlk istek tamamlandı")
          : localize(tr, "No successful requests yet", "Henüz başarılı istek yok")}
      </p>
      {!data.active && (
        <p>
          <output>
            {localize(
              tr,
              "Plan expired. Verify the current plan before continuing.",
              "Plan süresi sona erdi. Kullanım için güncel planı doğrulayın.",
            )}
          </output>
        </p>
      )}
      <div className="windows">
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
            <div key={key} className="limit-reading" data-notice={w.notice ?? undefined}>
              <div className="row between">
                <strong>{labels[key]}</strong>
                {percent && <span>{localize(tr, `${percent} used`, `${percent} kullanıldı`)}</span>}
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
                {w.reset ? resetTime(w.reset, data.asOf, tr, true) : idleWindow(w.state, tr)}
              </small>
              {w.pending && w.state !== "uncertain" && (
                <small>{localize(tr, " · Pending usage", " · Bekleyen kullanım var")}</small>
              )}
              {w.notice && (
                <p>
                  <output>
                    {w.notice === 80
                      ? localize(
                          tr,
                          `${labels[key]} usage reached the 80% warning threshold.`,
                          `${labels[key]} kullanımınız %80 uyarı eşiğine ulaştı.`,
                        )
                      : localize(
                          tr,
                          `${labels[key]} allowance exhausted. Wait for a reset or check spending settings.`,
                          `${labels[key]} kullanım hakkınız tükendi. Yenilenmeyi bekleyin veya harcama ayarını kontrol edin.`,
                        )}
                  </output>
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div className="row between funding-source">
        <span>
          {localize(tr, "Minimum eligible request", "En küçük uygun istek")} ·{" "}
          <strong>{nextRequest(data, tr)}</strong>
        </span>
        <button type="button" disabled={busy} onClick={() => void refresh()}>
          {localize(tr, "Refresh", "Yenile")}
        </button>
      </div>
      {data.lookup && (
        <p>
          <output>
            {localize(
              tr,
              "Do not resend. Use Refresh to check status.",
              "Tekrar göndermeyin. Durumu Yenile ile kontrol edin.",
            )}{" "}
            <code>
              {data.lookup.operation} / {data.lookup.attempt}
            </code>
          </output>
        </p>
      )}
      {data.actions.includes("review-spending") && (
        <a href="#spending">
          {localize(tr, "Review spending settings", "Harcama ayarlarını incele")}
        </a>
      )}
      {data.next === "included" && (
        <small>
          {localize(
            tr,
            "If your remaining allowance is too small, this request stops before any charge. Try a smaller request or wait for a reset.",
            "Paket hakkınız yetersizse bu istek için bakiyeniz kullanılmaz. İsteği küçültebilir veya yenilenmeyi bekleyebilirsiniz.",
          )}
        </small>
      )}
      {data.extraState === "allowed" &&
        (data.next === "goodwill" || data.next === "promotion" || data.next === "mixed") && (
          <p>
            {localize(
              tr,
              "Costs above your credits may use purchased funds within your spending limits.",
              "Kredileri aşan tutar, belirlediğiniz limitler içinde satın alınan bakiyeden düşülebilir.",
            )}
          </p>
        )}
      {data.safety === "review" && (
        <p>
          <output>
            {localize(
              tr,
              "Access is paused for a review of repeated requests. Refresh to check the review or use your own key in the CLI.",
              "Tekrarlanan istekler nedeniyle Access geçici olarak duraklatıldı. İnceleme sonucunu Yenile ile kontrol edebilir veya CLI’da kendi anahtarınızı kullanabilirsiniz.",
            )}
          </output>
        </p>
      )}
    </div>
  );
}
function decimal(value: string, tr: boolean) {
  let end = value.length;
  while (end > 0 && value[end - 1] === "0") end--;
  const compact = value.slice(0, end).replace(/\.$/, "");
  return tr ? compact.replace(".", ",") : compact;
}
function amountIssue(value: string, tr: boolean, format: string) {
  if (!value.trim()) return localize(tr, "Enter a limit in USD.", "USD cinsinden bir limit girin.");
  if (/^0\d/.test(value))
    return localize(
      tr,
      "Remove leading zeros. Use 5 instead of 05.",
      "Baştaki sıfırları kaldırın. 05 yerine 5 yazın.",
    );
  if (/^0([.,]0+)?$/.test(value))
    return localize(tr, "Enter an amount greater than zero.", "Sıfırdan büyük bir tutar girin.");
  if (value.includes(tr ? "." : ",") || !/^\d+([,.]\d+)?$/.test(value)) return format;
  return localize(
    tr,
    "Use up to 7 whole and 6 fractional digits.",
    "En fazla 7 tam ve 6 ondalık basamak girin.",
  );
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
        ? localize(tr, "No limit", "Limit yok")
        : `Limit ${decimal(d.limitUSD, tr)} USD`}{" "}
      · {localize(tr, "Spent", "Harcanan")} {money(d.paid, tr)} ·{" "}
      {localize(tr, "Pending", "Bekleyen")} {money(d.pending, tr)}
      {d.remaining !== null && (
        <>
          {" "}
          · {localize(tr, "Remaining", "Kalan")} {money(d.remaining, tr)}
        </>
      )}
      <br />
      {localize(tr, "Resets", "Sıfırlama")} · {resetTime(d.reset, asOf, tr)}
    </p>
  );
}
function requiresFreshUsage(change: Change) {
  return change.control === "daily" || change.enabled;
}
type SpendingProps = Readonly<Props & { visible: boolean; elapsed: () => number }>;

function useAmountDraft(limit: string | null, tr: boolean) {
  const [draft, setDraft] = useState<{ limit: string | null; tr: boolean; text: string }>();
  useEffect(() => {
    if (draft && draft.limit !== limit) setDraft(undefined);
  }, [draft, limit]);
  const current = draft?.limit === limit ? draft : undefined;
  let text = current?.text ?? decimal(limit ?? "", tr);
  if (current && current.tr !== tr && amount(text, current.tr))
    text = tr ? text.replace(".", ",") : text.replace(",", ".");
  return [text, (value: string) => setDraft({ limit, tr, text: value })] as const;
}

// Keep independent edits, never an approval, across preference and limit revisions.
export function Spending(props: SpendingProps) {
  const { data, user } = props;
  const tr = user.language === "tr";
  const dailyDraft = useAmountDraft(data.daily.limitUSD, tr);
  const monthlyDraft = useAmountDraft(data.monthly.limitUSD, tr);
  return (
    <SpendingForm
      {...props}
      key={`${data.revision}-${user.revision}`}
      dailyDraft={dailyDraft}
      monthlyDraft={monthlyDraft}
    />
  );
}

function SpendingForm({
  dailyDraft,
  monthlyDraft,
  user,
  data,
  busy,
  refresh,
  usageStale,
  elapsed,
  visible,
}: SpendingProps & {
  dailyDraft: ReturnType<typeof useAmountDraft>;
  monthlyDraft: ReturnType<typeof useAmountDraft>;
}) {
  const tr = user.language === "tr";
  const [daily, setDaily] = dailyDraft;
  const [monthly, setMonthly] = monthlyDraft;
  const [intent, setIntent] = useState<{
    change: Change;
    operation: string;
    preview: Limits;
    remaining: () => number;
    unverified: boolean;
  }>();
  const [expired, setExpired] = useState(false);
  const stale =
    !!intent &&
    (expired ||
      intent.unverified !== usageStale ||
      (usageStale && requiresFreshUsage(intent.change)) ||
      intent.preview.sequence !== data.sequence + 1 ||
      data.asOf >= intent.preview.refreshAt);
  const [errors, setErrors] = useState({ daily: false, fallback: false });
  const cashInput = useRef<HTMLInputElement>(null),
    backupInput = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!intent) return;
    if (!visible || intent.unverified !== usageStale) {
      setIntent(undefined);
      return;
    }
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
  }, [intent, visible, usageStale]);
  async function review(change: Change, trigger: HTMLButtonElement) {
    if (usageStale && requiresFreshUsage(change)) return;
    const parsed = preference.safeParse(change);
    if (!parsed.success) {
      const daily = change.control === "daily";
      setErrors((prev) => ({ ...prev, [daily ? "daily" : "fallback"]: true }));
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
      setIntent({
        change: parsed.data,
        operation,
        preview: preview.data,
        remaining,
        unverified: usageStale,
      });
    }
  }
  function cancel() {
    setIntent(undefined);
    requestAnimationFrame(() => previous.current?.focus());
  }
  async function save() {
    if (!intent || stale || busy) return;
    if (
      intent.remaining() <= 0 ||
      (requiresFreshUsage(intent.change) && elapsed() >= data.refreshAt - data.asOf)
    ) {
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
      localize(tr, "Spending preference saved.", "Harcama ayarı kaydedildi."),
    );
    // A subsequent keyboard action may already have moved outside this section.
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active === document.body || active?.matches("main h1") || active?.closest("#spending"))
        document.getElementById("spending")?.focus();
    });
  }
  const on = localize(tr, "On", "Açık"),
    off = localize(tr, "Off", "Kapalı");
  const fallback = localize(tr, "Paid model fallback", "Ücretli modele otomatik geçiş");
  const extra = localize(tr, "Extra Usage", "Ek Kullanım");
  const label = localize(tr, "Daily limit", "Günlük limit");
  const cap = (v: string | null) =>
    v ? `${decimal(v, tr)} USD` : localize(tr, "No limit", "Limit yok");
  function selection(reason: Limits["extraReason"] | Limits["fallbackReason"], enabled: boolean) {
    if (reason) return blocks[reason][tr ? 1 : 0];
    return enabled ? on : off;
  }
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
      invalid = errors[id];
    const value = isDaily ? daily : monthly;
    const format = localize(
      tr,
      "Use a decimal point, for example 2.75. Do not group digits.",
      "Ondalık ayırıcı olarak virgül kullanın, örneğin 2,75. Binlik ayırıcı kullanmayın.",
    );
    const issue = amountIssue(value, tr, format);
    return (
      <div>
        <label htmlFor={id}>
          {isDaily ? label : localize(tr, "Monthly fallback limit", "Aylık otomatik geçiş limiti")}{" "}
          (USD)
        </label>
        <input
          id={id}
          ref={isDaily ? cashInput : backupInput}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : `${id}-format`}
          inputMode="decimal"
          value={value}
          onChange={(e) => {
            setErrors((prev) => ({ ...prev, [id]: false }));
            (isDaily ? setDaily : setMonthly)(e.target.value);
          }}
        />
        {invalid ? (
          <p className="amount-issue" role="alert" id={`${id}-error`}>
            {issue}
          </p>
        ) : (
          <small id={`${id}-format`}>{format}</small>
        )}
      </div>
    );
  }
  const controls = !usageStale && (
    <>
      <Balances data={data} tr={tr} />
      <fieldset disabled={busy || !!intent}>
        <legend>
          {extra} · {data.extra ? on : off}
        </legend>
        {data.extraReason && (
          <p>
            {localize(tr, "Extra Usage paused.", "Ek Kullanım duraklatıldı.")}{" "}
            {blocks[data.extraReason][tr ? 1 : 0]}
          </p>
        )}
        <p>
          {localize(
            tr,
            "Included usage and eligible credits come first. This allows spending from your purchased balance. Auto-recharge stays separate.",
            "Önce paket, ardından uygun krediler kullanılır. Bu izin satın aldığınız bakiyeden harcamaya olanak verir. Otomatik yüklemeyi açmaz.",
          )}
        </p>
        <button
          type="button"
          onClick={(e) => void review({ control: "extra", enabled: !data.extra }, e.currentTarget)}
        >
          {data.extra
            ? localize(tr, "Disable Extra Usage", "Ek Kullanımı kapat")
            : localize(tr, "Enable Extra Usage", "Ek Kullanımı aç")}
        </button>
      </fieldset>
      <fieldset disabled={busy || !!intent}>
        <legend>
          {localize(tr, "Daily purchased spending", "Satın alınan bakiyeden günlük harcama")}
        </legend>
        {summary(data.daily, tr, data.asOf)}
        <div className="row">
          {input(true)}
          <button
            type="button"
            onClick={(e) =>
              void review({ control: "daily", capUSD: amount(daily, tr) }, e.currentTarget)
            }
          >
            {localize(tr, "Set daily limit", "Limiti düzenle")}
          </button>
          {data.daily.limitUSD && (
            <button
              type="button"
              onClick={(e) => void review({ control: "daily", capUSD: null }, e.currentTarget)}
            >
              {localize(tr, "Remove daily limit", "Günlük limiti kaldır")}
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
            {localize(
              tr,
              "When included capacity remains but Free options are unavailable, Extra Usage can fund an automatic switch. This monthly limit covers automatic switches only.",
              "Paket hakkı varken uygun ücretsiz modeller yanıt vermezse, Ek Kullanım izniyle ücretli modele geçilebilir. Bu aylık limit yalnızca otomatik geçişleri kapsar.",
            )}
          </p>
          {data.fallbackReason && (
            <p>
              {localize(tr, "Fallback paused.", "Otomatik geçiş duraklatıldı.")}{" "}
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
                    ? localize(tr, "Update monthly limit", "Aylık limiti değiştir")
                    : localize(tr, "Enable with limit", "Limitle etkinleştir")}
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
                {localize(tr, "Disable fallback and remove limit", "Geçişi kapat ve limiti kaldır")}
              </button>
            )}
          </div>
        </fieldset>
      )}
    </>
  );
  return (
    <section
      className="surface-card spending"
      id="spending"
      data-return-id="spending"
      tabIndex={-1}
    >
      <h2>{localize(tr, "Spending preferences", "Harcama ayarları")}</h2>
      {usageStale && (
        <>
          <p>
            {localize(
              tr,
              "Spending settings are unverified. Refresh spending details above before increasing access.",
              "Harcama ayarları doğrulanamadı. İzinleri artırmadan önce yukarıdan harcama bilgilerini yenileyin.",
            )}
          </p>
          {data.extra && (
            <button
              type="button"
              disabled={busy || !!intent}
              onClick={(e) => void review({ control: "extra", enabled: false }, e.currentTarget)}
            >
              {localize(tr, "Review disabling Extra Usage", "Ek Kullanımı kapatmayı incele")}
            </button>
          )}
          {(data.fallback || data.monthly.limitUSD) && (
            <button
              type="button"
              disabled={busy || !!intent}
              onClick={(e) =>
                void review(
                  { control: "fallback", enabled: false, monthlyUSD: null },
                  e.currentTarget,
                )
              }
            >
              {localize(tr, "Disable fallback and remove limit", "Geçişi kapat ve limiti kaldır")}
            </button>
          )}
        </>
      )}
      {controls}
      {intent && (
        <div className="spend-review">
          <h3>{localize(tr, "Review change", "Değişikliği inceleyin")}</h3>
          <p id="review-amount">
            {user.email} ·{" "}
            {usageStale ? localize(tr, "Unverified", "Doğrulanamadı") : describe(data)} →{" "}
            {describe(intent.preview)}
          </p>
          <div id="review-effect">
            {stale && (
              <p role="alert">
                {localize(
                  tr,
                  "This preview is no longer valid. Cancel and review again.",
                  "Önizleme artık geçerli değil. Vazgeçip yeniden inceleyin.",
                )}
              </p>
            )}
            <p>
              {localize(
                tr,
                "Applies on confirmation. Spent and pending amounts stay recorded.",
                "Onayladığınızda hemen uygulanır. Harcanan ve bekleyen tutarlar korunur.",
              )}
            </p>
            {intent.change.control === "extra" && intent.change.enabled && (
              <p>
                {localize(
                  tr,
                  "Allows spending from the purchased balance. Auto-recharge remains separate.",
                  "Satın alınmış bakiyeden harcamaya izin verir. Otomatik yüklemeyi açmaz.",
                )}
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
                  {localize(
                    tr,
                    "No limit remains. New spending under this cap will stop.",
                    "Kalan limit sıfır. Bu limite bağlı yeni harcamalar durur.",
                  )}
                </p>
              )}
            <p>
              {extra} · {selection(intent.preview.extraReason, intent.preview.extra)}
            </p>
            {(data.plan === "Free" || data.fallback) && (
              <p>
                {fallback} · {selection(intent.preview.fallbackReason, intent.preview.fallback)}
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
              {localize(tr, "Cancel", "Vazgeç")}
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy || stale}
              aria-describedby="review-amount review-effect"
              onClick={() => void save()}
            >
              {localize(tr, "Confirm change", "Değişikliği onayla")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
