import { type AccountView, reference } from "@portal/contracts/access";
import { localize } from "@portal/ui/localize";
import { Status, StatusLink } from "@portal/ui/status";
import { type ReactNode, useRef, useState } from "react";
import { reconnect, recoveryEffects } from "./account.tsx";
import { PlanOverview } from "./activity.tsx";
import { Icon } from "./art.tsx";
import { notices } from "./fonts.ts";
import type { Area, Workspace } from "./portal.tsx";

type Actions = Readonly<{ busy: boolean; navigate: (page: Area) => void }>;
type Page = Actions & { tr: boolean; plan: AccountView["plan"]; active: boolean };

function Command({ value, tr }: Readonly<{ value: string; tr: boolean }>) {
  const [result, setResult] = useState<"copied" | "manual">();
  const code = useRef<HTMLElement>(null);
  const copy = localize(tr, "Copy", "Kopyala");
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
      <output className="copy-status">
        {result === "manual" && localize(tr, "Copy manually.", "Elle kopyalayın.")}
        {result === "copied" && localize(tr, "Copied", "Kopyalandı")}
      </output>
    </>
  );
}
export function Guide({
  tr,
  busy,
  navigate,
  plan,
  active,
  catalogEnabled,
  browseIncluded,
}: Page & { catalogEnabled: boolean; browseIncluded: () => void }) {
  return (
    <div className="stack">
      <p className="intro">
        {localize(
          tr,
          "Local rehearsal only. The commands below are examples. This portal does not connect to the released CLI or model providers. Signing in leaves your provider unchanged.",
          "Yalnızca yerel deneme. Aşağıdaki komutlar örnektir. Bu portal gerçek CLI veya model sağlayıcılarına bağlanmaz. Giriş yapmak mevcut sağlayıcınızı değiştirmez.",
        )}
      </p>
      <div className="columns">
        <ol className="panel steps">
          <li>
            <h2>{localize(tr, "Install the CLI", "CLI aracını yükleyin")}</h2>
            <p>
              {localize(
                tr,
                "Installation example for a terminal with Node.js.",
                "Node.js yüklü bir cihaz için örnek kurulum komutu.",
              )}
            </p>
            <Command tr={tr} value="npm install -g relavium" />
          </li>
          <li>
            <h2>{localize(tr, "Connect your device", "Cihazınızı bağlayın")}</h2>
            <p>
              {localize(
                tr,
                "Run the command and open the terminal link on this or another device. Check the device and code before approving.",
                "Komutu çalıştırın. Terminaldeki bağlantıyı bu cihazda veya başka bir cihazda açın. Cihazı ve kodu kontrol edip bağlantıyı onaylayın.",
              )}
            </p>
            <Command tr={tr} value="relavium login" />
            <button
              disabled={busy}
              type="button"
              className="primary"
              onClick={() => navigate("devices")}
            >
              {localize(tr, "Enter device code", "Cihaz kodu gir")}
              <Icon name="arrow" />
            </button>
          </li>
          <li>
            <h2>
              {!active
                ? localize(tr, "Check model availability", "Model erişimini kontrol edin")
                : tr
                  ? `${plan} planınıza uygun bir model seçin`
                  : `Pick a model included in ${plan}`}
            </h2>
            <p>
              {!active
                ? localize(
                    tr,
                    "Verify your current plan before sending a request.",
                    "İstek göndermeden önce güncel planınızı doğrulayın.",
                  )
                : localize(
                    tr,
                    "Select Relavium in the CLI model picker and choose an included model. Skip this step to keep your current provider.",
                    "CLI model seçicisinde Relavium’u ve ardından planınıza dahil bir modeli seçin. Bu adımı atlarsanız mevcut sağlayıcınızla devam edersiniz.",
                  )}
            </p>
            {active && catalogEnabled && (
              <button type="button" disabled={busy} onClick={browseIncluded}>
                {localize(tr, "Browse included models", "Plana dahil modellere göz at")}
              </button>
            )}
          </li>
          {active ? (
            <li>
              <h2>{localize(tr, "Make your first request", "İlk isteği gönderin")}</h2>
              <p>
                {localize(
                  tr,
                  "Send a request to the selected model from the CLI. After your first successful Relavium Access request, new visits open on Usage. The allowance clock starts with your first included request.",
                  "CLI üzerinden seçtiğiniz modele istek gönderin. Relavium Access ile ilk başarılı isteğinizden sonra yeni ziyaretlerde Kullanım açılır. Limit süresi plana dahil ilk istekle başlar.",
                )}
              </p>
            </li>
          ) : (
            <li>
              <h2>{localize(tr, "Check plan access", "Plan erişimini kontrol edin")}</h2>
              <button disabled={busy} type="button" onClick={() => navigate("plans")}>
                {localize(tr, "View plan", "Planı incele")}
              </button>
            </li>
          )}
        </ol>
        <div className="stack">
          <section className="panel">
            <Icon name="lock" size={22} />
            <h2>{localize(tr, "You stay in control", "Kontrol sizde")}</h2>
            <p>
              {localize(
                tr,
                "Your own keys stay on your device. You can continue using them without an account.",
                "Kişisel anahtarlarınız cihazınızda kalır. Kendi anahtarlarınızla hesap açmadan da çalışabilirsiniz.",
              )}
            </p>
            <button
              className="text-button"
              disabled={busy}
              type="button"
              onClick={() => navigate("privacy")}
            >
              {localize(tr, "How your data is used", "Veri gizliliği")}
              <Icon name="arrow" />
            </button>
          </section>
          <Status tr={tr} />
        </div>
      </div>
    </div>
  );
}

export function Usage({
  user,
  usageStale,
  busy,
  navigate,
  refresh,
  summary,
  activity,
}: Actions & {
  user: AccountView;
  usageStale: boolean;
  refresh: Workspace["refresh"];
  summary: ReactNode;
  activity: ReactNode;
}) {
  const tr = user.language === "tr";
  const moreDevices = user.devices.length > 3 || !!user.next;
  const date = new Intl.DateTimeFormat(user.language, { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="stack dashboard">
      <section className="allowance">
        <div className="plan-line">
          <h2>{localize(tr, "Plan limits", "Plan limitleri")}</h2>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => navigate("plans")}
          >
            {localize(tr, "View plan", "Planı incele")}
            <Icon name="arrow" size={16} />
          </button>
        </div>
        {user.usage && (
          <PlanOverview
            key={`${user.scope}/${user.revision}/${user.usage.sequence}`}
            usageStale={usageStale}
            user={user}
            data={user.usage}
            busy={busy}
            refresh={refresh}
            navigate={navigate}
          />
        )}
        {summary ?? (
          <>
            <h3>
              {user.success
                ? localize(tr, "First request succeeded", "İlk istek başarılı")
                : localize(tr, "No successful requests yet", "Henüz başarılı istek yok")}
            </h3>
            <p>
              {localize(
                tr,
                "Usage percentages and reset times are unavailable in this rehearsal.",
                "Bu denemede kullanım oranları ve sıfırlama zamanları mevcut değil.",
              )}
            </p>
            <button type="button" disabled={busy} onClick={() => void refresh()}>
              <Icon name="refresh" />
              {localize(tr, "Refresh", "Yenile")}
            </button>
          </>
        )}
      </section>
      {activity}
      <div className={activity ? "report-footer" : "columns"}>
        {!activity && (
          <section className="panel">
            <h2>{localize(tr, "Request history", "İstek geçmişi")}</h2>
            <p>
              {user.success
                ? localize(
                    tr,
                    "Detailed usage reports are unavailable in this rehearsal.",
                    "Bu denemede ayrıntılı kullanım raporları sunulmuyor.",
                  )
                : localize(
                    tr,
                    "Connect a device and choose a model in the CLI for your first request.",
                    "İlk isteğiniz için cihazınızı bağlayın ve CLI üzerinden bir model seçin.",
                  )}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => navigate(user.success ? "support" : "setup")}
            >
              {user.success
                ? localize(tr, "Get help", "Yardım al")
                : localize(tr, "Open setup", "Kuruluma git")}
              <Icon name="arrow" />
            </button>
          </section>
        )}
        <section className="panel connections">
          <div className="row">
            <h2>{localize(tr, "Connected devices", "Bağlı cihazlar")}</h2>
          </div>
          {user.devices.length === 0 ? (
            <p>
              {localize(tr, "No CLI devices connected yet.", "Henüz bir CLI cihazı bağlamadınız.")}
            </p>
          ) : (
            <ul>
              {user.devices.slice(0, 3).map((device) => (
                <li key={device.device}>
                  <span className="tile">
                    <Icon name="terminal" />
                  </span>
                  <div>
                    <b>
                      {device.label} · {reference(device.device)}
                    </b>
                    <small>{date.format(device.activity)}</small>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {moreDevices && (
            <small>{localize(tr, "Showing the first 3 devices", "İlk 3 cihaz gösteriliyor")}</small>
          )}
          <button
            className="text-button"
            disabled={busy}
            type="button"
            onClick={() => navigate("devices")}
          >
            {moreDevices
              ? localize(tr, "View all devices", "Tüm cihazları görüntüle")
              : localize(tr, "Manage devices", "Cihazları yönet")}
            <Icon name="arrow" size={16} />
          </button>
        </section>
      </div>
      <Status tr={tr} />
    </div>
  );
}
function PersonalPlan({ tr, busy, navigate, plan, active }: Page) {
  const rows = [
    [
      "usage",
      localize(tr, "Allowance", "Kullanım hakkı"),
      localize(
        tr,
        "Requests from all your devices count toward the same account limits.",
        "Tüm cihazlarınızdaki istekler aynı hesap limitlerine sayılır.",
      ),
      localize(tr, "See usage", "Kullanımı görüntüle"),
    ],
    [
      "devices",
      localize(tr, "CLI access", "CLI erişimi"),
      localize(
        tr,
        "Connect your own devices. Each person signs in with their own account.",
        "Kendi cihazlarınızı bağlayabilirsiniz. Her kullanıcı kendi hesabıyla giriş yapmalıdır.",
      ),
      localize(tr, "Manage devices", "Cihazları yönet"),
    ],
    [
      "billing",
      localize(tr, "Subscription fee", "Abonelik ücreti"),
      plan !== "Free"
        ? localize(
            tr,
            "Subscription payments are disabled in this rehearsal.",
            "Bu denemede abonelik tahsilatları kapalı.",
          )
        : localize(
            tr,
            "Free has no subscription fee. Connecting a device does not enable paid usage.",
            "Free planı ücretsizdir. Cihaz bağlamak ücretli kullanımı açmaz.",
          ),
      localize(tr, "View invoices", "Faturaları görüntüle"),
    ],
  ] as const;
  return (
    <section className="panel settings personal-plan">
      <h2>{tr ? `${plan} planı` : `${plan} plan`}</h2>
      <p>
        {active
          ? localize(tr, "Personal plan", "Bireysel plan")
          : localize(tr, "Plan expired.", "Plan süresi sona erdi.")}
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
    `Sign out and choose Recover account. Verify by email. ${recoveryEffects[0]} ${reconnect[0]}`,
    `Çıkış yapın ve Hesabı kurtar seçeneğini kullanın. E-posta ile doğrulayın. ${recoveryEffects[1]} ${reconnect[1]}`,
  ],
  [
    "Can I still use my own keys?",
    "Kendi anahtarlarımı kullanabilir miyim?",
    "Yes. You can continue using your own provider without a Relavium account.",
    "Evet. Relavium hesabı olmadan kendi sağlayıcınızı kullanmaya devam edebilirsiniz.",
  ],
] as const;
export function Info({
  sample,
  area,
  plan,
  active,
  tr,
  busy,
  navigate,
}: Page & { sample: boolean; area: keyof typeof topics | "plans" | "support" }) {
  const i = tr ? 1 : 0;
  if (area === "plans") return <PersonalPlan {...{ tr, busy, navigate, plan, active }} />;
  if (area === "support")
    return (
      <section className="panel faq">
        <h2 id="common-questions" tabIndex={-1}>
          {localize(tr, "Frequently asked questions", "Sık sorulan sorular")}
        </h2>
        {questions.map((q) => (
          <details key={q[0]}>
            <summary>{q[i]}</summary>
            <p>{q[tr ? 3 : 2]}</p>
            {q === questions[1] && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  navigate("devices");
                  requestAnimationFrame(() =>
                    document.getElementById("connected-devices")?.focus(),
                  );
                }}
              >
                {localize(tr, "Manage devices", "Cihazları yönet")}
              </button>
            )}
          </details>
        ))}
        <details>
          <summary>{localize(tr, "Font licenses", "Yazı tipi lisansları")}</summary>
          {notices.map((license) => (
            <pre lang="en" key={license}>
              {license}
            </pre>
          ))}
        </details>
        <StatusLink tr={tr} />
        {sample && (
          <p>
            {localize(
              tr,
              "Support messages are disabled in this rehearsal.",
              "Bu denemede destek mesajları kapalı.",
            )}
          </p>
        )}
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
