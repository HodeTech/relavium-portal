import type { WindowState } from "@portal/contracts";
import { useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { planFor, samples } from "./samples.ts";
import "./style.css";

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
    "Before the next window",
    "Exhausted",
    "Checking a request",
    "No five-hour limit",
    "Active, no usage",
    "Almost exhausted",
  ],
  first: "Starts with your first included request",
  next: "Starts with your next included request",
  used: "used",
  until: "Resets at",
  pending: "Checking the request status. Wait for confirmation before trying again.",
  foot: "This sample uses fictional data. No account is connected.",
  plan: "Plan",
};
const turkish: typeof english = {
  area: { portal: "Kişisel alan", admin: "Personel önizlemesi" },
  preview: "Çevrimdışı örnek",
  title: { portal: "Paket içi kullanım", admin: "Kullanım önizlemesi" },
  heading: "Beş saatlik pencere",
  select: "Örnek hesap durumu",
  choice: [
    "Kullanım sürüyor",
    "İlk istekten önce",
    "Yeni pencereden önce",
    "Limit doldu",
    "İstek kontrol ediliyor",
    "Beş saatlik sınır yok",
    "Etkin, kullanım yok",
    "Limit dolmak üzere",
  ],
  first: "İlk paket içi kullanımınızda başlayacak",
  next: "Sonraki paket içi kullanımınızda başlayacak",
  used: "kullanıldı",
  until: "Yenilenme zamanı",
  pending: "İsteğin durumu kontrol ediliyor. Tekrar denemeden önce sonucu bekleyin.",
  foot: "Bu örnekte kurgusal veriler kullanılır. Bağlı bir hesap yok.",
  plan: "Plan",
};
const copy = { en: english, tr: turkish };
function WindowMessage({ lang, sample }: Readonly<{ lang: Language; sample: WindowState }>) {
  const t = copy[lang];
  if (sample.state === "absent") return null;
  if (sample.state === "uncertain") return <p>{t.pending}</p>;
  if (sample.state === "unopened") return <p>{t[sample.next]}</p>;
  return (
    <p>
      {t.until}{" "}
      <time dateTime={sample.reset}>
        {new Intl.DateTimeFormat(lang, {
          timeZone: "UTC",
          dateStyle: "medium",
          timeStyle: "medium",
          hourCycle: "h23",
        }).format(new Date(sample.reset))}{" "}
        UTC
      </time>
    </p>
  );
}
function Preview({ screen, revision }: Readonly<{ screen: Screen; revision: string }>) {
  const [lang, setLang] = useState<Language>("en");
  const [index, setIndex] = useState(0);
  const t = copy[lang];
  useLayoutEffect(() => {
    document.documentElement.lang = lang;
    const workspace = screen === "admin" ? "Admin" : "Portal";
    document.title = `Relavium · ${workspace} · ${t.title[screen]}`;
  }, [lang, screen, t]);
  const sample = samples[index];
  if (!sample) return null;
  const amount = "usedBps" in sample ? sample.usedBps : null;
  return (
    <>
      <header>
        <strong>
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
            <path
              fill="currentColor"
              d="M2 3h14a9 9 0 0 1 2 17l7 6h-9L4 15h12a3 3 0 0 0 0-6H2zM2 20l7 6H2z"
            />
          </svg>
          Relavium
        </strong>
        <button
          type="button"
          lang={lang === "en" ? "tr" : "en"}
          aria-label={lang === "en" ? "Türkçeye geç" : "Switch to English"}
          onClick={() => setLang(lang === "en" ? "tr" : "en")}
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
            <div className="row">
              {sample.state !== "absent" && <h2>{t.heading}</h2>}
              <span>
                {t.plan} · {planFor(sample) === "ultra" ? "Ultra" : "Plus"}
              </span>
            </div>
            {amount !== null && (
              <>
                <p className="metric">
                  {new Intl.NumberFormat(lang, {
                    style: "percent",
                    maximumFractionDigits: 2,
                  }).format(amount / 10000)}{" "}
                  <small>{t.used}</small>
                </p>
                <meter aria-label={t.heading} value={amount} max={10000} />
              </>
            )}
            <WindowMessage lang={lang} sample={sample} />
          </div>
        </section>
        <footer>
          {t.foot} · {revision}
        </footer>
      </main>
    </>
  );
}
export function mount(screen: Screen, revision: string) {
  const root = document.getElementById("root");
  if (!root) return;
  root.classList.add("usage-preview");
  createRoot(root).render(<Preview screen={screen} revision={revision} />);
}
