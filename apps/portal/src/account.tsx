import { currency, issuer, type Language, mailbox } from "@portal/contracts/access";
import { useRef, useState } from "react";
import { Icon } from "./art.tsx";
import type { Workspace } from "./portal.tsx";

const methods = { github: "GitHub", google: "Google" };
export function SignIn({ state, offline }: Readonly<{ state: Workspace; offline: boolean }>) {
  const { lang, refresh, setDone, setError } = state;
  const busy = state.busy || offline;
  const [email, setEmail] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [sent, setSent] = useState(false);
  const address = useRef<HTMLInputElement>(null);
  const code = useRef<HTMLInputElement>(null);
  const tr = lang === "tr";
  const details = { email: email.trim(), language: lang, recovery };
  async function send() {
    if (!mailbox.safeParse(details.email).success) {
      setError("invalid");
      address.current?.focus();
      return;
    }
    const delivered = await refresh(
      { action: "send", ...details },
      tr ? "Kod gönderildi." : "Code sent.",
      false,
    );
    if (!delivered) return;
    if (code.current && typeof delivered === "object" && "sent" in delivered)
      code.current.value = "";
    setSent(true);
    requestAnimationFrame(() => code.current?.focus());
  }
  function reset() {
    setSent(false);
    requestAnimationFrame(() => address.current?.focus());
    setDone("");
    setError("");
  }
  return (
    <div className="welcome">
      <section className="login">
        <h1 tabIndex={-1}>
          {sent
            ? tr
              ? "E-postanızı kontrol edin"
              : "Check your email"
            : recovery
              ? tr
                ? "Hesabı kurtar"
                : "Recover account"
              : tr
                ? "Giriş yap veya kaydol"
                : "Sign in or register"}
          <span aria-hidden="true" className="period">
            .
          </span>
        </h1>
        {recovery && (
          <p>
            {tr
              ? "Kurtarma diğer oturumları kapatır ve bağlı giriş yöntemlerini kaldırır."
              : "Recovery ends other sessions and removes linked sign-in methods."}
          </p>
        )}
        {sent ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void refresh({ action: "verify", otp: code.current?.value ?? "", ...details });
            }}
          >
            <p>
              {email} ·{" "}
              {tr
                ? "Kod 5 dakika geçerlidir. CLI cihaz kodunu burada kullanmayın."
                : "The code expires in 5 minutes. Do not enter your CLI device code here."}
            </p>
            <label>
              {recovery
                ? tr
                  ? "Hesap kurtarma kodu"
                  : "Account recovery code"
                : tr
                  ? "E-posta giriş kodu"
                  : "Email sign-in code"}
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
            <button disabled={busy} className="primary" type="submit">
              {tr ? "Doğrula" : "Verify"}
            </button>
            <button disabled={busy} type="button" onClick={send}>
              {tr ? "Yeni kod gönder" : "Resend code"}
            </button>
            <button disabled={busy} type="button" onClick={reset}>
              {tr ? "Geri dön" : "Back"}
            </button>
          </form>
        ) : (
          <>
            {!offline && (
              <p>
                {tr
                  ? "Bu denemede @example.invalid uzantılı bir adres kullanın."
                  : "Use an @example.invalid address for this rehearsal."}
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <label>
                {tr ? "E-posta" : "Email"}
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
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <button disabled={busy} className="primary" type="submit">
                <Icon name="mail" /> {tr ? "Kod gönder" : "Send code"}
              </button>
            </form>
            {!recovery && (
              <div className="providers">
                <span className="or">{tr ? "veya" : "or"}</span>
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
                ? tr
                  ? "Girişe dön"
                  : "Back to sign-in"
                : tr
                  ? "Hesabı kurtar"
                  : "Recover account"}
            </button>
          </>
        )}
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
    <div className="stack">
      <section className="panel row profile">
        <span aria-hidden="true" className="avatar">
          {user.email[0]?.toUpperCase()}
        </span>
        <div>
          <h2>{user.email}</h2>
          <p>
            {tr ? "Bireysel hesap" : "Personal account"} · {user.plan}
          </p>
        </div>
      </section>
      <section className="panel settings">
        <h2>{tr ? "Tercihler" : "Preferences"}</h2>
        <div className="row between">
          <div>
            <b>{tr ? "Dil" : "Language"}</b>
            <p>
              {tr
                ? "Portal ve hesap e-postaları için kullanılır."
                : "Used for the portal and account emails."}
            </p>
          </div>
          <button type="button" disabled={busy} onClick={() => preferences(tr ? "en" : "tr")}>
            <Icon name="language" />
            {tr ? "İngilizceye geç" : "Switch to Turkish"}
          </button>
        </div>
        <div className="row between">
          <div>
            <label htmlFor="currency">{tr ? "Gösterim para birimi" : "Display currency"}</label>
            <p>
              {tr
                ? "Yalnızca tahminlerde kullanılır. Ödemeler USD olarak yapılır."
                : "For estimates only. Charges are in USD."}
            </p>
          </div>
          <select
            id="currency"
            disabled={busy}
            value={user.followCountry ? "" : user.currency}
            onChange={(e) => preferences(lang, e.target.value)}
          >
            {user.checkoutEnabled && (
              <option value="">{tr ? "Fatura ülkesine göre" : "By billing country"}</option>
            )}
            {currency.options.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </div>
      </section>
      <section className="panel">
        <h2>{tr ? "Giriş yöntemleri" : "Sign-in methods"}</h2>
        <p>
          {tr
            ? "Yalnızca aynı doğrulanmış e-posta adresine ait yöntemleri bağlayın."
            : "Only link methods with the same verified email address."}
        </p>
        <div className="actions">
          {issuer.options.map((provider) =>
            user.linked.includes(provider) ? (
              <span className="linked" key={provider}>
                <Icon name="check" />
                {methods[provider]} · {tr ? "Bağlı" : "Linked"}
              </span>
            ) : (
              <button
                type="button"
                disabled={busy}
                key={provider}
                onClick={() =>
                  void refresh(
                    { action: "link", ...intent, issuer: provider },
                    tr ? "Hesap bağlandı." : "Account linked.",
                  )
                }
              >
                {tr ? `${methods[provider]} bağla` : `Link ${methods[provider]}`}
              </button>
            ),
          )}
        </div>
      </section>
    </div>
  );
}
