import type { WindowState } from "@portal/contracts";
import { useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { PortalMark } from "./portal-mark.tsx";
import { asOf, plans, samples } from "./samples.ts";
import "./style.css";

export { PortalMark };

type Screen = "portal" | "admin";
type Language = "en" | "tr";
const english = {
  area: { portal: "Personal workspace", admin: "Staff preview" },
  preview: "Offline sample",
  title: { portal: "Included usage", admin: "Usage display review" },
  heading: "Five-hour window",
  select: "Sample account state",
  choice: [
    "In progress",
    "Before the first request",
    "Next window not started",
    "Exhausted",
    "Checking a request",
    "No five-hour limit",
    "Active, no usage",
    "Almost exhausted",
    "80% warning",
    "No five-hour limit (Max)",
  ],
  first: "Starts with your first included request",
  next: "Starts with your next included request",
  used: "used",
  at: "Sample time",
  absent: "This plan has no five-hour limit. Other plan limits still apply.",
  warning: "You’ve used at least 80% of this window’s allowance.",
  stopped:
    "The limit has been reached. No other funds are available in this sample. Wait for the window to reset.",
  until: "Resets at",
  pending: "Checking the request status. Wait for confirmation before trying again.",
  foot: "This sample uses fictional data. No account is connected.",
  plan: "Plan",
};
const turkish: typeof english = {
  area: { portal: "Kişisel alan", admin: "Personel önizlemesi" },
  preview: "Çevrimdışı örnek",
  title: { portal: "Paket içi kullanım", admin: "Kullanım görünümü incelemesi" },
  heading: "Beş saatlik pencere",
  select: "Örnek hesap durumu",
  choice: [
    "Kullanım sürüyor",
    "İlk istekten önce",
    "Sonraki pencere başlamadı",
    "Limit doldu",
    "İstek kontrol ediliyor",
    "Beş saatlik sınır yok",
    "Etkin, kullanım yok",
    "Limit dolmak üzere",
    "%80 uyarısı",
    "Beş saatlik sınır yok (Max)",
  ],
  first: "İlk paket içi kullanımınızda başlayacak",
  next: "Sonraki paket içi kullanımınızda başlayacak",
  used: "kullanıldı",
  at: "Örnek zamanı",
  absent: "Bu planda beş saatlik kullanım sınırı yok. Diğer plan sınırları geçerli.",
  warning: "Bu penceredeki kullanım hakkınızın en az %80’ini kullandınız.",
  stopped:
    "Sınıra ulaştınız. Bu örnekte kullanılabilecek başka bakiye yok. Pencerenin sıfırlanmasını bekleyin.",
  until: "Pencerenin sıfırlanacağı zaman",
  pending: "İsteğin durumu kontrol ediliyor. Tekrar denemeden önce sonucu bekleyin.",
  foot: "Bu örnekte kurgusal veriler kullanılır. Bağlı bir hesap yok.",
  plan: "Plan",
};
const copy = { en: english, tr: turkish };
function Timestamp({ lang, value }: Readonly<{ lang: Language; value: string }>) {
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(lang, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZoneName: "shortOffset",
        hourCycle: "h23",
      }).format(new Date(value))}
    </time>
  );
}
function WindowMessage({ lang, sample }: Readonly<{ lang: Language; sample: WindowState }>) {
  const t = copy[lang];
  if (sample.state === "absent") return <p>{t.absent}</p>;
  if (sample.state === "uncertain") return <p>{t.pending}</p>;
  if (sample.state === "unopened") return <p>{t[sample.next]}</p>;
  return (
    <>
      {sample.usedBps >= 8000 && (
        <p className="warning">{sample.state === "exhausted" ? t.stopped : t.warning}</p>
      )}
      <p>
        {t.until} <Timestamp lang={lang} value={sample.reset} />
      </p>
    </>
  );
}
const product = "Relavium Access";

function Preview({ screen, revision }: Readonly<{ screen: Screen; revision: string }>) {
  const [lang, setLang] = useState<Language>(() =>
    new URL(location.href).searchParams.get("lang") === "tr" ? "tr" : "en",
  );
  const [index, setIndex] = useState(0);
  const t = copy[lang];
  useLayoutEffect(() => {
    const priorLang = document.documentElement.lang;
    const priorTitle = document.title;
    document.documentElement.lang = lang;
    const workspace = screen === "portal" ? "Portal" : { en: "Admin", tr: "Yönetim" }[lang];
    document.title = `${product} · ${workspace} · ${t.title[screen]}`;
    return () => {
      document.documentElement.lang = priorLang;
      document.title = priorTitle;
    };
  }, [lang, screen, t]);
  function switchLanguage() {
    const next = lang === "en" ? "tr" : "en";
    const url = new URL(location.href);
    url.searchParams.set("lang", next);
    history.replaceState(null, "", url);
    setLang(next);
  }
  const sample = samples[index];
  if (!sample) return null;
  const amount = "usedBps" in sample ? sample.usedBps : null;
  const percent =
    amount === null
      ? null
      : new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 2 }).format(
          amount / 10000,
        );
  return (
    <>
      <header>
        <strong>
          {screen === "portal" ? (
            <PortalMark />
          ) : (
            <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
              <path
                fill="currentColor"
                d="M2 3h14a9 9 0 0 1 2 17l7 6h-9L4 15h12a3 3 0 0 0 0-6H2zM2 20l7 6H2z"
              />
            </svg>
          )}
          {product}
        </strong>
        <button
          type="button"
          lang={lang === "en" ? "tr" : "en"}
          aria-label={lang === "en" ? "Türkçeye geç" : "Switch to English"}
          onClick={switchLanguage}
        >
          {lang === "en" ? "Türkçe" : "English"}
        </button>
      </header>
      <main>
        <p className="overline">
          {t.area[screen]} · {t.preview}
        </p>
        <h1>{t.title[screen]}</h1>
        <section>
          <label>
            {t.select}
            <select value={index} onChange={(e) => setIndex(e.target.selectedIndex)}>
              {t.choice.map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <div role="status" aria-atomic="true">
            <div className="selection" aria-hidden="true">
              {t.choice[index]}
            </div>
            <div className="row">
              {sample.state !== "absent" && <h2>{t.heading}</h2>}
              <span>
                {t.plan} · {plans[index]}
              </span>
            </div>
            {amount !== null && (
              <>
                <p id="used" className="metric">
                  {percent} <small>{t.used}</small>
                </p>
                <meter
                  aria-label={t.heading}
                  aria-describedby="used"
                  aria-valuetext={`${percent} ${t.used}`}
                  value={amount / 100}
                  max={100}
                />
              </>
            )}
            <WindowMessage lang={lang} sample={sample} />
          </div>
        </section>
        <p className="timestamp">
          {t.at} · <Timestamp lang={lang} value={asOf(sample)} />
        </p>
      </main>
      <footer>
        {t.foot} · {revision}
      </footer>
    </>
  );
}
export function mount(screen: Screen, revision: string) {
  const root = document.getElementById("root");
  if (!root) return;
  root.classList.add("usage-preview");
  createRoot(root, {
    onUncaughtError() {
      const notice = document.createElement("p");
      notice.setAttribute("role", "alert");
      notice.lang = new URL(location.href).searchParams.get("lang") === "tr" ? "tr" : "en";
      notice.textContent =
        notice.lang === "tr"
          ? "Önizleme açılamadı. Sayfayı yenileyip tekrar deneyin."
          : "The preview could not open. Reload this page to try again.";
      root.replaceChildren(notice);
    },
  }).render(<Preview screen={screen} revision={revision} />);
}
