// Offline design fixture. Never imported by the application entry point.
import "@portal/contracts/browser";
import { accountView, customerAction, type Language } from "@portal/contracts/access";
import { renderWorkspace } from "@portal/ui/private";
import { useEffect, useState } from "react";
import { Customer, type Workspace } from "../src/portal.tsx";
import { Activity, Limits } from "../src/report.tsx";
import { history, models } from "./history.ts";

const now = Date.now();
const hour = 3_600_000;
const day = 24 * hour;
const initial = accountView.parse({
  email: "deniz@example.invalid",
  language: "tr",
  currency: "TRY",
  plan: "Free",
  scope: "bef1fa1c-b804-4782-8ba0-4753562cfe32",
  revision: 1,
  linked: ["github"],
  sharing: "clear",
  acknowledged: false,
  success: true,
  next: null,
  expires: now + hour,
  devices: [
    {
      device: "8e73178f-7eff-4644-a012-251528755563",
      label: "MacBook Pro",
      activity: now - 4 * 60000,
    },
    {
      device: "73f8c29d-276f-46c1-8238-2d5b52462067",
      label: "Studio Linux",
      activity: now - 2 * hour,
    },
    {
      device: "f64533a4-ce8e-4722-92d6-f3bef15c72db",
      label: "ThinkPad X1",
      activity: now - 27 * hour,
    },
  ],
});
const requests = history(now);
const windows = [
  { used: 36, end: now + 2 * hour },
  { used: 58, end: now + 3 * day },
  { used: 24, end: now + 16 * day },
];

function Review() {
  const [lang, setLang] = useState<Language>("tr");
  const [user, setUser] = useState<Workspace["user"]>(initial);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const tr = lang === "tr";
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const state: Workspace = {
    usagePending: false,
    elapsed: () => 0,
    lang,
    setLang,
    user,
    done,
    setDone,
    error,
    setError,
    busy: false,
    checking: false,
    recovering: false,
    signout() {
      setUser(null);
      setDone("");
      setError("");
    },
    refresh(body, message) {
      return Promise.resolve().then(() => {
        setDone("");
        setError("");
        if (!body || !user) return;
        const action = customerAction.parse(body);
        if (action.action === "preferences") {
          setUser({ ...user, language: action.language, currency: action.currency });
          setLang(action.language);
        } else if (action.action === "revoke") {
          setUser({
            ...user,
            devices: user.devices.filter(
              (d) => action.device !== "all" && d.device !== action.device,
            ),
          });
        } else {
          setDone(
            tr ? "Çevrimdışı önizlemede hesap bağlanamaz." : "Account linking is disabled offline.",
          );
          return;
        }
        setDone(message ?? "");
      });
    },
  };
  return (
    <Customer
      state={state}
      sample={{
        asOf: now,
        summary: <Limits asOf={now} lang={lang} windows={windows} />,
        activity: <Activity asOf={now} lang={lang} days={requests} models={models} />,
        enter: (
          <div className="row between sample-notice">
            {tr ? "Önizlemede giriş alanları kapalı." : "Sign-in is disabled in preview."}
            <button type="button" onClick={() => setUser({ ...initial, language: lang })}>
              {tr ? "Örnek hesaba dön" : "Return to sample account"}
            </button>
          </div>
        ),
      }}
    />
  );
}
renderWorkspace(<Review />, "customer");
