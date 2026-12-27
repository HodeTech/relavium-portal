import { useState } from "react";
import { localize } from "./localize.ts";
import { example } from "./status-model.ts";
import "./status.css";

type Copy = Readonly<{ tr: boolean }>;

export function StatusLink({ tr }: Copy) {
  return (
    <a
      className="service-health-link"
      href="https://status.relavium.ai/"
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      aria-label={localize(tr, "Service status (new tab)", "Hizmet durumu (yeni sekme)")}
    >
      {localize(tr, "Service status", "Hizmet durumu")} <span aria-hidden="true">↗</span>
    </a>
  );
}

const names = {
  entry: ["Gateway", "Ağ geçidi"],
  billing: ["Billing", "Faturalandırma"],
  first: ["Model family A", "Model ailesi A"],
  second: ["Model family B", "Model ailesi B"],
} as const;
const states = {
  operational: ["Operational", "Çalışıyor"],
  down: ["Unavailable", "Kullanılamıyor"],
  unknown: ["Insufficient data", "Yetersiz veri"],
} as const;
const components = Object.keys(example.components) as (keyof typeof names)[];

function AlertPreferences({ tr }: Copy) {
  // Page-only controls exercise independent scopes without storing a subscriber in Portal.
  const [enabled, setEnabled] = useState({ entry: true, billing: true, first: true, second: true });
  const lang = tr ? 1 : 0;
  return (
    <fieldset>
      <legend>{localize(tr, "Sample email alerts", "Örnek e-posta bildirimleri")}</legend>
      <p>
        {localize(
          tr,
          "Clear a selection to stop its alerts. This example sends no email and resets when you leave.",
          "Bildirimleri durdurmak için ilgili seçimi kaldırın. Bu örnek e-posta göndermez ve sayfadan ayrıldığınızda sıfırlanır.",
        )}
      </p>
      {components.map((key) => (
        <label key={key}>
          <input
            type="checkbox"
            checked={enabled[key]}
            onChange={() => setEnabled((previous) => ({ ...previous, [key]: !previous[key] }))}
          />
          {names[key][lang]}
        </label>
      ))}
    </fieldset>
  );
}

export function Status({ tr }: Copy) {
  const lang = tr ? 1 : 0;
  const format = new Intl.DateTimeFormat(tr ? "tr-TR" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const time = (iso: string) => <time dateTime={iso}>{format.format(new Date(iso))}</time>;
  return (
    <section
      className="service-health"
      aria-label={localize(tr, "Service health", "Hizmet sağlığı")}
    >
      <StatusLink tr={tr} />
      <details>
        <summary>{localize(tr, "Explore a sample incident", "Örnek kesintiyi inceleyin")}</summary>
        <h3>
          {localize(
            tr,
            "Sample · Model family A is unavailable",
            "Örnek · Model ailesi A kullanılamıyor",
          )}
        </h3>
        <p>
          {localize(tr, "Last observation", "Son gözlem")} · {time(example.observed)}
        </p>
        <dl>
          {components.map((key) => (
            <div key={key}>
              <dt>{names[key][lang]}</dt>
              <dd data-state={example.components[key]}>{states[example.components[key]][lang]}</dd>
            </div>
          ))}
        </dl>
        <h3>{localize(tr, "Scheduled maintenance", "Planlı bakım")}</h3>
        <p>
          {localize(
            tr,
            "Gateway access may be interrupted.",
            "Ağ geçidi erişimi kesintiye uğrayabilir.",
          )}
        </p>
        <p>
          {time(example.maintenance.begins)} – {time(example.maintenance.ends)}
        </p>
        <h3>{localize(tr, "Incident history", "Olay geçmişi")}</h3>
        <p>
          {time(example.incident.published)} ·{" "}
          {localize(
            tr,
            "Investigating failed requests for model family A.",
            "Model ailesi A için başarısız istekler inceleniyor.",
          )}
        </p>
        <p>
          {localize(tr, "Next update", "Sonraki güncelleme")} · {time(example.next)}
        </p>
        <AlertPreferences tr={tr} />
      </details>
    </section>
  );
}
