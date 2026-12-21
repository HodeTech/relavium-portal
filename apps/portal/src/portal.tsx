import {
  type AccountView,
  accountView,
  currency,
  issuer,
  type Language,
  mailbox,
} from "@portal/contracts/access";
import { Frame, useWorkspace } from "@portal/ui/private";
import { useLayoutEffect, useRef, useState } from "react";
import { Devices, Warning } from "./devices.tsx";

const titles = {
  setup: ["Get started", "Başlangıç"],
  usage: ["Usage", "Kullanım"],
  account: ["Account", "Hesap"],
  devices: ["CLI devices", "CLI cihazları"],
  plans: ["Plans", "Planlar"],
  billing: ["Billing", "Faturalandırma"],
  privacy: ["Privacy", "Gizlilik"],
  support: ["Support", "Destek"],
} as const;
type Area = keyof typeof titles;
function isArea(value: string): value is Area {
  return Object.hasOwn(titles, value);
}
const pages = {
  plans: [
    "Free is active. Paid subscriptions are unavailable in this local rehearsal.",
    "Free etkin. Yerel denemede ücretli abonelik kullanılamaz.",
  ],
  billing: [
    "There are no charges or invoices. Payment collection is disabled.",
    "Ücret veya fatura yok. Ödeme işlemleri kapalı.",
  ],
  privacy: [
    "Your files, workflows and personal keys stay on your device. A request to a selected Relavium model can include context.",
    "Dosyalarınız, iş akışlarınız ve kişisel anahtarlarınız cihazınızda kalır. Seçtiğiniz Relavium modeline gönderilen istek bağlam içerebilir.",
  ],
  support: [
    "For sign-in problems, use email recovery. If a device is unfamiliar, disconnect it under CLI devices. Support messages are disabled in this rehearsal.",
    "Giriş sorunlarında e-postayla hesap kurtarmayı kullanın. Tanımadığınız bir cihaz varsa CLI cihazları bölümünde bağlantısını kesin. Bu denemede destek mesajları kapalı.",
  ],
};
const methods = { github: "GitHub", google: "Google" };
const languages = { en: "tr", tr: "en" } as const;
function decode(data: unknown) {
  return accountView.parse(data);
}
function Guide({ lang }: Readonly<{ lang: Language }>) {
  const tr = lang === "tr";
  return (
    <>
      <p>
        {tr
          ? "Kendi anahtarlarınızla çalışmaya devam edebilirsiniz. Giriş yapmak sağlayıcıyı değiştirmez."
          : "You can keep using your own keys. Signing in leaves your provider unchanged."}
      </p>
      <ol>
        <li>
          {tr
            ? "Node.js kurulu bir terminalde CLI aracını yükleyin."
            : "Install the CLI in a terminal with Node.js."}
          <code>npm install -g relavium</code>
        </li>
        <li>
          {tr
            ? "Giriş yapın. Terminaldeki bağlantıyı bu cihazda veya başka bir cihazda açın. Cihaz kodunu kontrol edip bağlantıyı onaylayın."
            : "Sign in. Open the terminal link here or on another device. Check the device code and approve the connection."}
          <code>relavium login</code>
        </li>
        <li>
          {tr
            ? "Model seçicisinde Relavium’u ve bir Free modeli seçin. Atlarsanız mevcut sağlayıcınızla devam edersiniz."
            : "In the model picker, choose Relavium and a Free model. Skip to keep your current provider."}
        </li>
        <li>
          {tr
            ? "CLI üzerinden seçtiğiniz Relavium modeline istek gönderin. Yalnızca Relavium Access ile ilk başarılı isteğiniz ana sayfayı kullanıma geçirir."
            : "Send a request to the selected Relavium model in the CLI. Only a successful Relavium Access request switches your home page to usage."}
        </li>
      </ol>
      <small>
        {tr
          ? "Yerel deneme gerçek CLI veya model sağlayıcılarına bağlanmaz."
          : "This local rehearsal does not connect to the released CLI or model providers."}
      </small>
    </>
  );
}
type Workspace = ReturnType<typeof useWorkspace<AccountView>>;
function SignIn({ state }: Readonly<{ state: Workspace }>) {
  const { lang, refresh, busy, setDone, setError } = state;
  const [email, setEmail] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [sent, setSent] = useState(false);
  const code = useRef<HTMLInputElement>(null);
  const tr = lang === "tr";
  const details = { email: email.trim(), language: lang, recovery };
  async function send() {
    if (!mailbox.safeParse(details.email).success) {
      setError("invalid");
      return;
    }
    const delivered = await refresh(
      { action: "send", ...details },
      tr ? "Kod gönderildi." : "Code sent.",
      false,
    );
    if (delivered && code.current) code.current.value = "";
    setSent(true);
    requestAnimationFrame(() => code.current?.focus());
  }
  function reset() {
    setSent(false);
    setDone("");
    setError("");
  }
  return (
    <section className="login">
      <h1>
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
            void refresh({ action: "verify", otp: code.current?.value, ...details });
          }}
        >
          <p>
            {email} ·{" "}
            {tr
              ? "Kod 5 dakika geçerlidir. CLI cihaz kodunu burada kullanmayın."
              : "The code expires in 5 minutes. Do not enter your CLI device code here."}
          </p>
          <label>
            {tr ? "E-posta giriş kodu" : "Email sign-in code"}
            <input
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
          <p>{tr ? "Yalnızca yerel test adresi kullanın." : "Use a local test address only."}</p>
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
                maxLength={128}
                placeholder="name@example.invalid"
                value={email}
                autoComplete="off"
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button disabled={busy} className="primary" type="submit">
              {tr ? "Kod gönder" : "Send code"}
            </button>
          </form>
          {!recovery && (
            <div className="actions">
              {issuer.options.map((provider) => (
                <button
                  type="button"
                  disabled={busy}
                  key={provider}
                  onClick={() =>
                    void refresh({ action: "login", issuer: provider, language: lang })
                  }
                >
                  {tr ? `${methods[provider]} ile devam et` : `Continue with ${methods[provider]}`}
                </button>
              ))}
            </div>
          )}
          <button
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
  );
}
export function Portal() {
  const state = useWorkspace("account", decode);
  const { user, lang, setLang, busy, refresh, setDone, setError } = state;
  const [page, setPage] = useState<Area>();
  const heading = useRef<HTMLHeadingElement>(null);
  const tr = lang === "tr";
  const index = tr ? 1 : 0;
  const scope = user?.scope;
  const prior = useRef(scope);
  useLayoutEffect(() => {
    if (prior.current !== scope) setPage(undefined);
    prior.current = scope;
  }, [scope]);
  const area =
    page ?? (location.pathname === "/device" ? "devices" : user?.success ? "usage" : "setup");
  const intent = { scope: user?.scope, revision: user?.revision };
  function preferences(language: Language, currency: string) {
    void refresh(
      { action: "preferences", ...intent, language, currency },
      language === "tr" ? "Tercihler kaydedildi." : "Preferences saved.",
    );
  }
  useLayoutEffect(() => {
    if (scope || page) heading.current?.focus();
  }, [page, scope]);
  function navigate(id: Area) {
    setPage(id);
    setDone("");
    setError("");
    if (id === area) heading.current?.focus();
  }
  function toggle() {
    if (user) preferences(languages[lang], user.currency);
    else {
      setDone("");
      setLang(languages[lang]);
    }
  }
  return (
    <Frame
      {...state}
      toggle={toggle}
      signout={
        user
          ? () => {
              setPage(undefined);
              state.signout();
            }
          : undefined
      }
    >
      {user === null && <SignIn state={state} />}
      {user && (
        <>
          <b>
            {user.email} · {user.plan}
          </b>
          <Warning user={user} busy={busy} refresh={refresh} />
          <div className="layout">
            <nav aria-label="Portal">
              {Object.entries(titles).map(([id, label]) => (
                <button
                  type="button"
                  key={id}
                  disabled={busy}
                  aria-current={area === id ? "page" : undefined}
                  onClick={() => {
                    if (isArea(id)) navigate(id);
                  }}
                >
                  {label[index]}
                </button>
              ))}
            </nav>
            <section>
              <h1 tabIndex={-1} ref={heading}>
                {titles[area][index]}
              </h1>
              {area === "devices" ? (
                <Devices
                  key={`${user.scope}-${user.revision}`}
                  user={user}
                  busy={busy}
                  refresh={refresh}
                />
              ) : area === "setup" ? (
                <Guide lang={lang} />
              ) : area === "account" ? (
                <>
                  <label>
                    {tr ? "Gösterim para birimi" : "Display currency"}
                    <select
                      disabled={busy}
                      value={user.currency}
                      onChange={(e) => preferences(lang, e.target.value)}
                    >
                      {currency.options.map((code) => (
                        <option key={code}>{code}</option>
                      ))}
                    </select>
                  </label>
                  <p>
                    {tr
                      ? "Tahminler içindir. Ödemeler USD olarak yapılır."
                      : "For estimates only. Charges are in USD."}
                  </p>
                  <h2>{tr ? "Giriş yöntemleri" : "Sign-in methods"}</h2>
                  <p>
                    {tr
                      ? "Yalnızca aynı doğrulanmış e-posta adresine ait yöntemleri bağlayın."
                      : "Only link methods with the same verified email address."}
                  </p>
                  <div className="actions">
                    {issuer.options.map((provider) =>
                      user.linked.includes(provider) ? (
                        <span key={provider}>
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
                </>
              ) : area === "usage" ? (
                <>
                  <h2>
                    {user.success
                      ? tr
                        ? "İlk istek başarılı"
                        : "First request succeeded"
                      : tr
                        ? "Henüz başarılı istek yok"
                        : "No successful requests yet"}
                  </h2>
                  <p>
                    {tr
                      ? "Bu denemede kullanım oranları ve sıfırlama zamanı mevcut değil."
                      : "Usage percentages and reset times are unavailable in this rehearsal."}
                  </p>
                  <button type="button" disabled={busy} onClick={() => void refresh()}>
                    {tr ? "Yenile" : "Refresh"}
                  </button>
                </>
              ) : (
                <p>{pages[area][index]}</p>
              )}
            </section>
          </div>
        </>
      )}
    </Frame>
  );
}
