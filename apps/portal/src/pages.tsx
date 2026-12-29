import type { AccountView } from "@portal/contracts/access";
import { localize } from "@portal/ui/localize";
import { Status, StatusLink } from "@portal/ui/status";
import { useRef, useState } from "react";
import { reconnect, recoveryEffects } from "./account.tsx";
import { Icon } from "./art.tsx";
import { notices } from "./fonts.ts";
import type { Area } from "./portal.tsx";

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
  usage,
  browseIncluded,
}: Page & { catalogEnabled: boolean; usage: AccountView["usage"]; browseIncluded: () => void }) {
  const pending = !!usage?.lookup || usage?.next === "wait";
  const checkUsage = pending || (active && (usage?.next === "stop" || usage?.next === "review"));
  return (
    <div className="stack setup-guide">
      <p className="intro">
        {localize(
          tr,
          "Local rehearsal only. The commands below are examples. This portal does not connect to the released CLI or model providers. Signing in leaves your provider unchanged.",
          "Yalnızca yerel deneme. Aşağıdaki komutlar örnektir. Bu portal gerçek CLI veya model sağlayıcılarına bağlanmaz. Giriş yapmak mevcut sağlayıcınızı değiştirmez.",
        )}
      </p>
      <div className="columns">
        <ol className="panel steps surface-card">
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
          {checkUsage ? (
            <li>
              <h2>
                {pending
                  ? localize(tr, "Check request status", "İstek durumunu kontrol edin")
                  : localize(tr, "Check your usage", "Kullanımınızı kontrol edin")}
              </h2>
              <p>
                {pending
                  ? localize(
                      tr,
                      "Do not resend the request until its outcome is known.",
                      "Sonucu netleşene kadar isteği tekrar göndermeyin.",
                    )
                  : localize(
                      tr,
                      "Review your limits and available balances before sending a request.",
                      "İstek göndermeden önce limitlerinizi ve kullanılabilir bakiyenizi inceleyin.",
                    )}
              </p>
              <button disabled={busy} type="button" onClick={() => navigate("usage")}>
                {localize(tr, "View usage", "Kullanımı görüntüle")}
              </button>
            </li>
          ) : active ? (
            <li>
              <h2>{localize(tr, "Make your first request", "İlk isteği gönderin")}</h2>
              <p>
                {localize(
                  tr,
                  "Send a request from the CLI. After your first successful Relavium Access request, new visits open on the dashboard.",
                  "CLI üzerinden bir istek gönderin. Relavium Access ile ilk başarılı isteğinizden sonra Genel bakış sayfası açılış ekranınız olur.",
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
          <section className="panel surface-card">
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
function Privacy({ tr, busy, navigate }: Actions & { tr: boolean }) {
  return (
    <div className="privacy-guide">
      <section className="panel surface-card">
        <span className="tile">
          <Icon name="lock" size={23} />
        </span>
        <h2>{localize(tr, "What stays on your device", "Cihazınızda kalanlar")}</h2>
        <p>
          {localize(
            tr,
            "Your files, workflow history and personal provider keys stay on your device. Disconnecting it ends CLI access to this account and preserves your local work.",
            "Dosyalarınız, iş akışı geçmişiniz ve kişisel sağlayıcı anahtarlarınız cihazınızda kalır. Bağlantıyı kesmek cihazın bu hesaba CLI erişimini sonlandırır. Yerel çalışmalarınız korunur.",
          )}
        </p>
        <button
          disabled={busy}
          className="text-button"
          type="button"
          onClick={() => navigate("devices")}
        >
          {localize(tr, "Manage devices", "Cihazları yönet")} <Icon name="arrow" />
        </button>
      </section>
      <section className="panel surface-card">
        <span className="tile">
          <Icon name="terminal" size={23} />
        </span>
        <h2>{localize(tr, "What a model receives", "Modele iletilenler")}</h2>
        <p>
          {localize(
            tr,
            "When you select a Relavium model, your request can include context from your work. Check the selected model and remove sensitive information before sending.",
            "Relavium modeline gönderdiğiniz istekte çalışmanızla ilgili bilgiler de yer alabilir. Göndermeden önce seçtiğiniz modeli ve paylaşılacak içeriği kontrol edin. Hassas bilgileri çıkarın.",
          )}
        </p>
        <button
          disabled={busy}
          className="text-button"
          type="button"
          onClick={() => navigate("setup")}
        >
          {localize(tr, "Review setup", "Kurulumu incele")} <Icon name="arrow" />
        </button>
      </section>
      <section className="panel surface-card privacy-support">
        <div>
          <h2>
            <Icon name="privacy" />{" "}
            {localize(tr, "Sharing with support", "Destek ekibiyle paylaşım")}
          </h2>
          <p>
            {localize(
              tr,
              "Link a payment or usage record to your request when needed. Keep codes, keys, payment details, prompts and model responses out of messages.",
              "Gerektiğinde talebinize bir ödeme veya kullanım kaydı bağlayın. Mesajlarınıza kod, anahtar, ödeme bilgisi, istem veya model yanıtı eklemeyin.",
            )}
          </p>
        </div>
        <button disabled={busy} type="button" onClick={() => navigate("support")}>
          {localize(tr, "Get help", "Yardım al")} <Icon name="arrow" />
        </button>
      </section>
    </div>
  );
}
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
    "Open Connected devices and disconnect the device. If you suspect account sharing, sign out and recover by email.",
    "Bağlı cihazlar bölümünden cihazın bağlantısını kesin. Hesabınızı başkasının kullandığından şüpheleniyorsanız çıkış yapın ve hesabınızı e-postayla kurtarın.",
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
}: Page & { sample: boolean; area: "privacy" | "billing" | "plans" | "support" }) {
  const i = tr ? 1 : 0;
  if (area === "plans") return <PersonalPlan {...{ tr, busy, navigate, plan, active }} />;
  if (area === "privacy") return <Privacy {...{ tr, busy, navigate }} />;
  if (area === "support")
    return (
      <section className="panel faq surface-card">
        <div className="row between">
          <h2 id="common-questions" tabIndex={-1}>
            <Icon name="support" />{" "}
            {localize(tr, "Frequently asked questions", "Sık sorulan sorular")}
          </h2>
          <StatusLink tr={tr} />
        </div>
        {questions.map((q) => (
          <details key={q[0]}>
            <summary>{q[i]}</summary>
            <p>{q[tr ? 3 : 2]}</p>
            {q === questions[0] && (
              <button type="button" disabled={busy} onClick={() => navigate("setup")}>
                {localize(tr, "Open setup", "Kuruluma git")} <Icon name="arrow" />
              </button>
            )}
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
  return (
    <section className="panel info surface-card">
      <span className="tile">
        <Icon name="receipt" size={24} />
      </span>
      <h2>{localize(tr, "No invoices yet", "Henüz fatura yok")}</h2>
      <p>
        {localize(
          tr,
          "Payment collection is disabled in this rehearsal.",
          "Bu denemede ödeme işlemleri kapalı.",
        )}
      </p>
      <p>
        {localize(
          tr,
          "Display currency only affects estimates. Charges are in USD.",
          "Gösterim para birimi yalnızca tahminleri etkiler. Ödemeler USD olarak yapılır.",
        )}
      </p>
      <button disabled={busy} type="button" onClick={() => navigate("account")}>
        {localize(tr, "Open preferences", "Tercihleri aç")}
        <Icon name="arrow" />
      </button>
    </section>
  );
}
