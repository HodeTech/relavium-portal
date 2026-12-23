import type { AccountView } from "@portal/contracts/access";
import { type ReactNode, useRef, useState } from "react";
import { Icon } from "./art.tsx";
import { notices } from "./fonts.ts";
import type { Area, Workspace } from "./portal.tsx";

type Actions = Readonly<{ busy: boolean; navigate: (page: Area) => void }>;
type Page = Actions & { tr: boolean; plan: AccountView["plan"]; active: boolean };

function Command({ value, tr }: Readonly<{ value: string; tr: boolean }>) {
  const [result, setResult] = useState<"copied" | "manual">();
  const code = useRef<HTMLElement>(null);
  const copy = tr ? "Kopyala" : "Copy";
  async function copyText() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("copied");
    } catch {
      if (code.current) {
        const range = document.createRange();
        range.selectNodeContents(code.current);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setResult("manual");
    }
  }
  return (
    <>
      <div className="command">
        <Icon name="terminal" />
        <code ref={code}>{value}</code>
        <button
          type="button"
          title={copy}
          aria-label={`${copy} · ${value}`}
          onClick={copyText}
          onBlur={() => setResult(undefined)}
        >
          <Icon name={result === "copied" ? "check" : "copy"} />
        </button>
      </div>
      <small role="status" className="copy-status">
        {result === "manual"
          ? tr
            ? "Elle kopyalayın."
            : "Copy manually."
          : result === "copied"
            ? tr
              ? "Kopyalandı"
              : "Copied"
            : ""}
      </small>
    </>
  );
}
export function Guide({ tr, busy, navigate, plan, active }: Page) {
  return (
    <div className="stack">
      <p className="intro">
        {tr
          ? "Relavium Access ile ilk isteğinizi terminalden gönderin. Giriş yapmak mevcut sağlayıcınızı değiştirmez."
          : "Send your first Relavium Access request from the terminal. Signing in leaves your provider unchanged."}
      </p>
      <div className="columns">
        <ol className="panel steps">
          <li>
            <h2>{tr ? "CLI aracını yükleyin" : "Install the CLI"}</h2>
            <p>
              {tr
                ? "Node.js yüklü bir cihazda terminali açın ve bu komutu çalıştırın."
                : "Open a terminal on a device with Node.js and run this command."}
            </p>
            <Command tr={tr} value="npm install -g relavium" />
          </li>
          <li>
            <h2>{tr ? "Cihazınızı bağlayın" : "Connect your device"}</h2>
            <p>
              {tr
                ? "Komutu çalıştırın. Terminaldeki bağlantıyı bu cihazda veya başka bir cihazda açın. Cihazı ve kodu kontrol edip bağlantıyı onaylayın."
                : "Run the command and open the terminal link on this or another device. Check the device and code before approving."}
            </p>
            <Command tr={tr} value="relavium login" />
            <button
              disabled={busy}
              type="button"
              className="primary"
              onClick={() => navigate("devices")}
            >
              {tr ? "Cihaz kodu gir" : "Enter device code"}
              <Icon name="arrow" />
            </button>
          </li>
          <li>
            <h2>
              {tr ? `${plan} planınıza uygun bir model seçin` : `Pick a model included in ${plan}`}
            </h2>
            <p>
              {!active
                ? tr
                  ? "İstek göndermeden önce güncel planınızı doğrulayın."
                  : "Verify your current plan before sending a request."
                : tr
                  ? "Model seçicisinde Relavium’u ve ardından planınıza dahil bir modeli seçin. Bu adımı atlarsanız mevcut sağlayıcınızla devam edersiniz."
                  : "Select Relavium in the model picker and choose an included model. Skip this step to keep your current provider."}
            </p>
          </li>
          <li>
            <h2>{tr ? "İlk isteği gönderin" : "Make your first request"}</h2>
            <p>
              {tr
                ? "CLI üzerinden seçtiğiniz modele istek gönderin. Relavium Access ile ilk başarılı isteğinizden sonra portal Kullanım sayfasıyla açılır."
                : "Send a request to the selected model from the CLI. After your first successful Relavium Access request, the portal opens on Usage."}
            </p>
          </li>
        </ol>
        <div className="stack">
          <section className="panel">
            <Icon name="lock" size={22} />
            <h2>{tr ? "Kontrol sizde" : "You stay in control"}</h2>
            <p>
              {tr
                ? "Kişisel anahtarlarınız cihazınızda kalır. Kendi anahtarlarınızla hesap açmadan da çalışabilirsiniz."
                : "Your own keys stay on your device. You can continue using them without an account."}
            </p>
            <button
              className="text-button"
              disabled={busy}
              type="button"
              onClick={() => navigate("privacy")}
            >
              {tr ? "Veri gizliliği" : "How your data is used"}
              <Icon name="arrow" />
            </button>
          </section>
          <p className="aside-note">
            {tr
              ? "Bu yerel deneme gerçek CLI veya model sağlayıcılarına bağlanmaz."
              : "This local rehearsal does not connect to the released CLI or model providers."}
          </p>
        </div>
      </div>
    </div>
  );
}

export function Usage({
  user,
  busy,
  navigate,
  refresh,
  summary,
  activity,
}: Actions & {
  user: AccountView;
  refresh: Workspace["refresh"];
  summary: ReactNode;
  activity: ReactNode;
}) {
  const tr = user.language === "tr";
  const date = new Intl.DateTimeFormat(user.language, { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="stack dashboard">
      <section className="allowance">
        <div className="plan-line">
          <h2>{tr ? "Plan limitleri" : "Plan limits"}</h2>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => navigate("plans")}
          >
            {tr ? "Planı incele" : "View plan"}
            <Icon name="arrow" size={16} />
          </button>
        </div>
        {summary ?? (
          <>
            <h3>
              {user.success
                ? tr
                  ? "İlk istek başarılı"
                  : "First request succeeded"
                : tr
                  ? "Henüz başarılı istek yok"
                  : "No successful requests yet"}
            </h3>
            <p>
              {tr
                ? "Bu denemede kullanım oranları ve sıfırlama zamanları mevcut değil."
                : "Usage percentages and reset times are unavailable in this rehearsal."}
            </p>
            <button type="button" disabled={busy} onClick={() => void refresh()}>
              <Icon name="refresh" />
              {tr ? "Yenile" : "Refresh"}
            </button>
          </>
        )}
      </section>
      {activity}
      <div className={activity ? "report-footer" : "columns"}>
        {!activity && (
          <section className="panel">
            <h2>{tr ? "İstek geçmişi" : "Request history"}</h2>
            <p>
              {user.success
                ? tr
                  ? "Bu denemede ayrıntılı kullanım raporları sunulmuyor."
                  : "Detailed usage reports are unavailable in this rehearsal."
                : tr
                  ? "İlk isteğiniz için cihazınızı bağlayın ve CLI üzerinden bir model seçin."
                  : "Connect a device and choose a model in the CLI for your first request."}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => navigate(user.success ? "support" : "setup")}
            >
              {user.success ? (tr ? "Yardım al" : "Get help") : tr ? "Kuruluma git" : "Open setup"}
              <Icon name="arrow" />
            </button>
          </section>
        )}
        <section className="panel connections">
          <div className="row">
            <h2>{tr ? "Bağlı cihazlar" : "Connected devices"}</h2>
          </div>
          {user.devices.length === 0 ? (
            <p>{tr ? "Henüz bir CLI cihazı bağlamadınız." : "No CLI devices connected yet."}</p>
          ) : (
            <ul>
              {user.devices.slice(0, 3).map((device) => (
                <li key={device.device}>
                  <span className="tile">
                    <Icon name="terminal" />
                  </span>
                  <div>
                    <b>{device.label}</b>
                    <small>{date.format(device.activity)}</small>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <button
            className="text-button"
            disabled={busy}
            type="button"
            onClick={() => navigate("devices")}
          >
            {tr ? "Cihazları yönet" : "Manage devices"}
            <Icon name="arrow" size={16} />
          </button>
        </section>
      </div>
    </div>
  );
}
function PersonalPlan({ tr, busy, navigate, plan, active }: Page) {
  const rows = [
    [
      "usage",
      tr ? "Kullanım hakkı" : "Allowance",
      tr
        ? "Tüm cihazlarınızdaki istekler aynı hesap limitlerine sayılır."
        : "Requests from all your devices count toward the same account limits.",
      tr ? "Kullanımı görüntüle" : "See usage",
    ],
    [
      "devices",
      tr ? "CLI erişimi" : "CLI access",
      tr
        ? "Kendi cihazlarınızı bağlayabilirsiniz. Her kullanıcı kendi hesabıyla giriş yapmalıdır."
        : "Connect your own devices. Each person signs in with their own account.",
      tr ? "Cihazları yönet" : "Manage devices",
    ],
    [
      "billing",
      tr ? "Abonelik ücreti" : "Subscription fee",
      plan !== "Free"
        ? tr
          ? "Bu denemede abonelik tahsilatları kapalı."
          : "Subscription payments are disabled in this rehearsal."
        : tr
          ? "Free planı ücretsizdir. Cihaz bağlamak ücretli kullanımı açmaz."
          : "Free has no subscription fee. Connecting a device does not enable paid usage.",
      tr ? "Faturaları görüntüle" : "View invoices",
    ],
  ] as const;
  return (
    <section className="panel settings personal-plan">
      <h2>{tr ? `${plan} planı` : `${plan} plan`}</h2>
      <p>
        {active
          ? tr
            ? "Bireysel plan"
            : "Personal plan"
          : tr
            ? "Plan süresi sona erdi."
            : "Plan expired."}
      </p>
      {rows.map(([to, title, body, label]) => (
        <div className="row between" key={to}>
          <div>
            <b>{title}</b>
            <p>{body}</p>
          </div>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => navigate(to)}
          >
            {label}
            <Icon name="arrow" size={16} />
          </button>
        </div>
      ))}
    </section>
  );
}
const topics = {
  billing: [
    ["No invoices yet", "Henüz fatura yok"],
    ["Payment collection is disabled in this rehearsal.", "Bu denemede ödeme işlemleri kapalı."],
    [
      "Display currency only affects estimates. Charges are in USD.",
      "Gösterim para birimi yalnızca tahminleri etkiler. Ödemeler USD olarak yapılır.",
    ],
  ],
  privacy: [
    ["What stays on your device", "Cihazınızda kalanlar"],
    [
      "Your files, workflow history and personal provider keys stay on your device. Disconnecting the CLI preserves them.",
      "Dosyalarınız, iş akışı geçmişiniz ve kişisel sağlayıcı anahtarlarınız cihazınızda kalır. CLI bağlantısını kesmek bunları silmez.",
    ],
    [
      "A request to a Relavium model you select can include context. Check what you share before sending.",
      "Seçtiğiniz Relavium modeline gönderilen bir istek bağlam içerebilir. Göndermeden önce paylaştığınız bilgileri kontrol edin.",
    ],
  ],
} as const;
const questions = [
  [
    "How do I connect the CLI?",
    "CLI aracını nasıl bağlarım?",
    "Run relavium login in your terminal. Open the link, check the device code and review the device before approving.",
    "Terminalde relavium login komutunu çalıştırın. Bağlantıyı açın, cihaz kodunu kontrol edin ve onaylamadan önce cihazı inceleyin.",
  ],
  [
    "I don’t recognize a device",
    "Tanımadığım bir cihaz var",
    "Open CLI devices and disconnect the device. If you suspect account sharing, sign out and recover by email.",
    "CLI cihazları bölümünden cihazın bağlantısını kesin. Hesabınızı başkasının kullandığından şüpheleniyorsanız çıkış yapın ve hesabınızı e-postayla kurtarın.",
  ],
  [
    "How do I recover my account?",
    "Hesabımı nasıl kurtarırım?",
    "Sign out and choose Recover account. Verification by email ends other sessions and removes linked sign-in methods.",
    "Çıkış yapın ve Hesabı kurtar seçeneğini kullanın. E-posta ile doğrulama diğer oturumları kapatır ve bağlı giriş yöntemlerini kaldırır.",
  ],
  [
    "Can I still use my own keys?",
    "Kendi anahtarlarımı kullanabilir miyim?",
    "Yes. You can continue using your own provider without a Relavium account.",
    "Evet. Relavium hesabı olmadan kendi sağlayıcınızı kullanmaya devam edebilirsiniz.",
  ],
] as const;
export function Info({
  area,
  plan,
  active,
  tr,
  busy,
  navigate,
}: Page & { area: keyof typeof topics | "plans" | "support" }) {
  const i = tr ? 1 : 0;
  if (area === "plans") return <PersonalPlan {...{ tr, busy, navigate, plan, active }} />;
  if (area === "support")
    return (
      <section className="panel faq">
        <h2>{tr ? "Sık sorulan sorular" : "Frequently asked questions"}</h2>
        {questions.map((q) => (
          <details key={q[0]}>
            <summary>{q[i]}</summary>
            <p>{q[tr ? 3 : 2]}</p>
          </details>
        ))}
        <details>
          <summary>{tr ? "Yazı tipi lisansları" : "Font licenses"}</summary>
          {notices.map((license) => (
            <pre lang="en" key={license}>
              {license}
            </pre>
          ))}
        </details>
        <p>
          {tr
            ? "Bu denemede destek mesajları kapalı."
            : "Support messages are disabled in this rehearsal."}
        </p>
      </section>
    );
  const [title, body, note] = topics[area];
  const links = {
    billing: ["account", "Open preferences", "Tercihleri aç"],
    privacy: ["devices", "Manage devices", "Cihazları yönet"],
  } as const;
  const [to, en, turkish] = links[area];
  return (
    <section className="panel info">
      <span className="tile">
        <Icon name={area === "billing" ? "receipt" : area} size={24} />
      </span>
      <h2>{title[i]}</h2>
      <p>{body[i]}</p>
      <p>{note[i]}</p>
      <button disabled={busy} type="button" onClick={() => navigate(to)}>
        {tr ? turkish : en}
        <Icon name="arrow" />
      </button>
    </section>
  );
}
