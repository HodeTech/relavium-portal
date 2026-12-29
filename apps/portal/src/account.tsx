import { currency, issuer, type Language, mailbox } from "@portal/contracts/access";
import { localize } from "@portal/ui/localize";
import { MailSummary } from "@portal/ui/mail";
import { StatusLink } from "@portal/ui/status";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./art.tsx";
import type { Workspace } from "./portal.tsx";
import "./care.css";

const methods = { github: "GitHub", google: "Google" };
export const recoveryEffects = [
  "Recovery ends other sessions, removes linked sign-in methods and cancels pending device approvals for this account.",
  "Kurtarma diğer oturumları kapatır, bağlı giriş yöntemlerini kaldırır ve bu hesabın bekleyen cihaz onaylarını iptal eder.",
] as const;
export const reconnect = [
  "All CLI devices disconnect. You’ll need to reconnect them. Local files and personal keys stay on each device.",
  "Tüm CLI cihazlarının bağlantısı kesilir. Cihazları yeniden bağlamanız gerekir. Yerel dosyalar ve kişisel anahtarlar her cihazda korunur.",
] as const;
export function SignIn({
  state,
  offline,
  onRecovered,
}: Readonly<{ state: Workspace; offline: boolean; onRecovered: (email: string) => void }>) {
  const { lang, refresh, setDone, setError } = state;
  const busy = state.busy || offline;
  const [email, setEmail] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [sent, setSent] = useState(false);
  const [refused, setRefused] = useState(false);
  const address = useRef<HTMLInputElement>(null);
  const code = useRef<HTMLInputElement>(null);
  const tr = lang === "tr";
  const entryTitle = recovery
    ? localize(tr, "Recover account", "Hesabı kurtar")
    : localize(tr, "Sign in or register", "Giriş yap veya kaydol");
  const details = { email: email.trim(), language: lang, recovery };
  // In-memory hints only. The service independently enforces the interval
  // for this address and purpose, including requests from other tabs.
  const waits = useRef(new Map<string, number>());
  const purpose = `${recovery}/${details.email.toLowerCase()}`;
  const [now, setNow] = useState(Date.now);
  const until = waits.current.get(purpose) ?? 0;
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (!seconds) return;
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [seconds]);
  const waiting = seconds > 0;
  const cooldown = (
    <>
      {waiting && (
        <small id="resend-wait">
          {tr
            ? `${seconds} saniye sonra yeniden kod isteyebilirsiniz.`
            : `Resend available in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`}
        </small>
      )}
      <span role="status">
        {waiting &&
          refused &&
          localize(
            tr,
            "A code was requested recently. No new code was sent. Enter the one you received.",
            "Yakın zamanda kod istendi. Yeni kod gönderilmedi. Aldığınız kodu girin.",
          )}
        {!waiting &&
          until > 0 &&
          localize(tr, "You can request another code now.", "Şimdi yeniden kod isteyebilirsiniz.")}
      </span>
    </>
  );
  const effects = recovery ? "recovery-effects" : undefined;
  async function verify() {
    const result = await refresh({ action: "verify", otp: code.current?.value ?? "", ...details });
    if (recovery && result && typeof result === "object" && "signedIn" in result && result.signedIn)
      onRecovered(details.email.toLowerCase());
  }
  async function send() {
    if (waiting || busy) return;
    if (!mailbox.safeParse(details.email).success) {
      setError("invalid");
      address.current?.focus();
      return;
    }
    const requested = await refresh(
      { action: "send", ...details },
      localize(
        tr,
        "Code requested. Delivery may take a moment.",
        "Kod talep edildi. Ulaşması biraz sürebilir.",
      ),
      false,
    );
    if (!requested) return;
    // A refusal can follow a request from another tab. The service gives
    // no remaining duration, so start a full interval without clearing the code.
    setRefused(typeof requested === "object" && "wait" in requested);
    const at = Date.now();
    for (const [key, deadline] of waits.current) if (deadline <= at) waits.current.delete(key);
    waits.current.set(purpose, at + 30000);
    setNow(at);
    if (code.current && typeof requested === "object" && "sent" in requested)
      code.current.value = "";
    setSent(true);
    requestAnimationFrame(() => code.current?.focus());
  }
  function reset() {
    setRefused(false);
    setSent(false);
    requestAnimationFrame(() => address.current?.focus());
    setDone("");
    setError("");
  }
  return (
    <div className="welcome">
      <section className="login">
        <h1 tabIndex={-1}>
          {sent ? localize(tr, "Check your email", "E-postanızı kontrol edin") : entryTitle}
          <span aria-hidden="true" className="period">
            .
          </span>
        </h1>
        {recovery && (
          <div id={effects} className="warning">
            <p>{recoveryEffects[tr ? 1 : 0]}</p>
            <p>{reconnect[tr ? 1 : 0]}</p>
          </div>
        )}
        {sent ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
          >
            <p>
              {email} ·{" "}
              {localize(
                tr,
                "The code expires in 5 minutes. Do not enter your CLI device code here.",
                "Kod 5 dakika geçerlidir. CLI cihaz kodunu burada kullanmayın.",
              )}
            </p>
            <label>
              {recovery
                ? localize(tr, "Account recovery code", "Hesap kurtarma kodu")
                : localize(tr, "Email sign-in code", "E-posta giriş kodu")}
              <input
                aria-invalid={state.error === "code"}
                aria-describedby={state.error ? "account-error" : undefined}
                disabled={busy}
                ref={code}
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="[0-9]{6}"
              />
            </label>
            <button disabled={busy} className="primary" type="submit" aria-describedby={effects}>
              {recovery ? entryTitle : localize(tr, "Verify", "Doğrula")}
            </button>
            {cooldown}
            <button
              disabled={busy || waiting}
              aria-describedby={waiting ? "resend-wait" : undefined}
              type="button"
              onClick={send}
            >
              {localize(tr, "Resend code", "Yeni kod gönder")}
            </button>
            <button disabled={busy} type="button" onClick={reset}>
              {localize(tr, "Back", "Geri dön")}
            </button>
          </form>
        ) : (
          <>
            {!offline && (
              <p>
                {localize(
                  tr,
                  "Use an @example.invalid address for this rehearsal.",
                  "Bu denemede @example.invalid uzantılı bir adres kullanın.",
                )}
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <label>
                {localize(tr, "Email", "E-posta")}
                <input
                  required
                  disabled={busy}
                  type="email"
                  ref={address}
                  aria-invalid={state.error === "invalid"}
                  aria-describedby={state.error ? "account-error" : undefined}
                  maxLength={128}
                  placeholder="name@example.invalid"
                  value={email}
                  autoComplete="off"
                  onChange={(e) => {
                    setNow(Date.now());
                    setEmail(e.target.value);
                  }}
                />
              </label>
              {cooldown}
              <button
                disabled={busy || waiting}
                className="primary"
                type="submit"
                aria-describedby={
                  [effects, waiting ? "resend-wait" : undefined].filter(Boolean).join(" ") ||
                  undefined
                }
              >
                <Icon name="mail" /> {localize(tr, "Send code", "Kod gönder")}
              </button>
            </form>
            {!recovery && (
              <div className="providers">
                <span className="or">{localize(tr, "or", "veya")}</span>
                {issuer.options.map((provider) => (
                  <button
                    type="button"
                    disabled={busy}
                    key={provider}
                    onClick={() =>
                      void refresh({ action: "login", issuer: provider, language: lang })
                    }
                  >
                    {tr
                      ? `${methods[provider]} ile devam et`
                      : `Continue with ${methods[provider]}`}
                  </button>
                ))}
              </div>
            )}
            <button
              className="text-button"
              disabled={busy}
              type="button"
              onClick={() => {
                reset();
                setRecovery(!recovery);
              }}
            >
              {recovery
                ? localize(tr, "Back to sign-in", "Girişe dön")
                : localize(tr, "Recover account", "Hesabı kurtar")}
            </button>
          </>
        )}
        <StatusLink tr={tr} />
      </section>
    </div>
  );
}
export function Account({
  state,
  preferences,
}: Readonly<{ state: Workspace; preferences: (language: Language, currency?: string) => void }>) {
  const { user, busy, refresh, lang } = state;
  if (!user) return null;
  const tr = lang === "tr";
  const intent = { scope: user.scope, revision: user.revision };
  return (
    <div className="account-workspace">
      <section className="panel row profile surface-card">
        <span aria-hidden="true" className="avatar">
          {user.email[0]?.toUpperCase()}
        </span>
        <div>
          <h2>{user.email}</h2>
          <p>{localize(tr, "Personal account", "Bireysel hesap")}</p>
        </div>
        <span className="linked">
          <Icon name="plans" size={16} /> {user.plan}
        </span>
      </section>
      <section className="panel settings surface-card">
        <h2>
          <Icon name="language" /> {localize(tr, "Preferences", "Tercihler")}
        </h2>
        <div className="row between">
          <div>
            <b>
              {localize(tr, "Language", "Dil")} ·{" "}
              <span lang={lang}>{tr ? "Türkçe" : "English"}</span>
            </b>
            <p>
              {localize(
                tr,
                "Used for the portal and account emails.",
                "Portal ve hesap e-postaları için kullanılır.",
              )}
            </p>
          </div>
          <button type="button" disabled={busy} onClick={() => preferences(tr ? "en" : "tr")}>
            {localize(tr, "Switch to Turkish", "İngilizceye geç")}
          </button>
        </div>
        <div className="row between">
          <div>
            <label htmlFor="currency">
              {localize(tr, "Display currency", "Gösterim para birimi")}
            </label>
            <p id="currency-hint">
              {localize(
                tr,
                "For estimates only. Charges are in USD.",
                "Yalnızca tahminlerde kullanılır. Ödemeler USD olarak yapılır.",
              )}
            </p>
          </div>
          <select
            id="currency"
            aria-describedby="currency-hint"
            disabled={busy}
            value={user.followCountry ? "" : user.currency}
            onChange={(e) => preferences(lang, e.target.value)}
          >
            {user.checkoutEnabled && (
              <option value="">{localize(tr, "By billing country", "Fatura ülkesine göre")}</option>
            )}
            {currency.options.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </div>
      </section>
      <section className="panel sign-in-options surface-card">
        <h2>
          <Icon name="lock" /> {localize(tr, "Sign-in methods", "Giriş yöntemleri")}
        </h2>
        <p>
          {localize(
            tr,
            "Only link methods with the same verified email address.",
            "Yalnızca aynı doğrulanmış e-posta adresine ait yöntemleri bağlayın.",
          )}
        </p>
        <ul>
          <li>
            <b>{localize(tr, "Email", "E-posta")}</b>
            <small>{localize(tr, "One-time code", "Tek kullanımlık kod")}</small>
          </li>
          {issuer.options.map((provider) => (
            <li key={provider}>
              <b>{methods[provider]}</b>
              {user.linked.includes(provider) ? (
                <span className="linked">
                  <Icon name="check" />
                  {localize(tr, "Linked", "Bağlı")}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void refresh(
                      { action: "link", ...intent, issuer: provider },
                      localize(tr, "Account linked.", "Hesap bağlandı."),
                    )
                  }
                >
                  {tr ? `${methods[provider]} bağla` : `Link ${methods[provider]}`}
                </button>
              )}
            </li>
          ))}
        </ul>
        <details>
          <summary>
            {localize(tr, "How account recovery works", "Hesap kurtarma nasıl çalışır?")}
          </summary>
          <p>
            {localize(
              tr,
              "Sign out, choose Recover account and verify by email.",
              "Çıkış yapın, Hesabı kurtar seçeneğini seçin ve e-postayla doğrulayın.",
            )}
          </p>
          <p>{recoveryEffects[tr ? 1 : 0]}</p>
          <p>{reconnect[tr ? 1 : 0]}</p>
        </details>
      </section>
      <div className="mail-check surface-card">
        <MailSummary
          key={`${user.scope}/${user.revision}`}
          busy={busy}
          tr={tr}
          read={() => refresh({ action: "notices", ...intent }, "", false)}
        />
      </div>
    </div>
  );
}
