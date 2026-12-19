import type { WindowState } from "@portal/contracts";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

type Screen = "portal" | "admin";
const copy = {
  en: {
    area: { portal: "Personal workspace", admin: "Staff preview" },
    preview: "Offline sample",
    title: { portal: "Included usage", admin: "Usage display review" },
    heading: "Five-hour window",
    select: "Sample account state",
    choice: [
      "In progress",
      "First request pending",
      "New interval pending",
      "Exhausted",
      "Awaiting confirmation",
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
  },
  tr: {
    area: { portal: "Kişisel alan", admin: "Personel önizlemesi" },
    preview: "Çevrimdışı örnek",
    title: { portal: "Paket içi kullanım", admin: "Kullanım görünümü incelemesi" },
    heading: "Beş saatlik pencere",
    select: "Örnek hesap durumu",
    choice: [
      "Kullanım sürüyor",
      "İlk istek bekleniyor",
      "Yeni dönem bekleniyor",
      "Limit doldu",
      "Doğrulama bekleniyor",
      "Beş saatlik sınır yok",
      "Etkin, kullanım yok",
      "Limit dolmak üzere",
    ],
    first: "İlk paket içi kullanımınızda başlayacak",
    next: "Sonraki paket içi kullanımınızda başlayacak",
    used: "kullanıldı",
    until: "Yenilenme saati",
    pending: "İsteğin durumu kontrol ediliyor. Tekrar denemeden önce sonucu bekleyin.",
    foot: "Bu örnekte kurgusal veriler kullanılır. Bağlı bir hesap yok.",
    plan: "Plan",
  },
};
const interval = {
  interval: "sample",
  start: "2026-12-19T13:55:00Z",
  reset: "2026-12-19T18:55:00Z",
};
const samples: WindowState[] = [
  { state: "active", ...interval, usedBps: 3800 },
  { state: "unopened", next: "first", usedBps: 0 },
  { state: "unopened", next: "next", usedBps: 0 },
  { state: "exhausted", ...interval, usedBps: 10000 },
  { state: "uncertain", operation: "sample", attempt: "sample", candidate: interval.start },
  { state: "absent" },
  { state: "active", ...interval, usedBps: 0 },
  {
    state: "active",
    ...interval,
    usedBps: 9999,
    start: "2026-12-19T21:10:30Z",
    reset: "2026-12-20T02:10:30Z",
  },
];
function Preview({ screen, revision }: { screen: Screen; revision: string }) {
  const [lang, setLang] = useState<"en" | "tr">("en");
  const [index, select] = useState(0);
  const t = copy[lang];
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
          onClick={() => {
            const next = lang === "en" ? "tr" : "en";
            document.documentElement.lang = next;
            document.title = `Relavium · ${copy[next].title[screen]}`;
            setLang(next);
          }}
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
            <select value={index} onChange={(e) => select(e.target.selectedIndex)}>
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
                {t.plan} · {sample.state === "absent" ? "Ultra" : "Plus"}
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
            <p>
              {sample.state === "uncertain" ? (
                t.pending
              ) : sample.state === "absent" ? null : sample.state === "unopened" ? (
                t[sample.next]
              ) : (
                <>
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
                </>
              )}
            </p>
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
  if (root) createRoot(root).render(<Preview screen={screen} revision={revision} />);
}
