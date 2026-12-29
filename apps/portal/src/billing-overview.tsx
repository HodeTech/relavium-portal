import type { AccountView } from "@portal/contracts/access";
import { shortcuts } from "@portal/contracts/checkout";
import { useState } from "react";
import { Icon } from "./art.tsx";
import { type Actions, cents, localize, Price, usd } from "./checkout-ui.tsx";
import { money } from "./limits.tsx";
import { RenewalSummary, rechargeStatus } from "./payments.tsx";
import "./billing-overview.css";

function Shortcuts({ tr }: Readonly<{ tr: boolean }>) {
  const labels = {
    fund: ["download", tr ? "Bakiye yükle" : "Add funds"],
    profile: ["account", tr ? "Fatura profili" : "Billing profile"],
    methods: ["billing", tr ? "Ödeme yöntemleri" : "Payment methods"],
    auto: ["refresh", tr ? "Otomatik yükleme" : "Auto-recharge"],
    history: ["receipt", tr ? "Ödeme geçmişi" : "Payment history"],
  } as const;
  function jump(id: string) {
    const heading = document.getElementById(id);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "start" });
  }
  return (
    <nav
      className="billing-shortcuts"
      aria-label={tr ? "Faturalandırma bölümleri" : "Billing sections"}
    >
      {Object.entries(labels).map(([id, [icon, label]]) => (
        <button
          key={id}
          aria-controls={`billing-${id}`}
          type="button"
          onClick={() => jump(`billing-${id}`)}
        >
          <Icon name={icon} size={17} />
          {label}
        </button>
      ))}
    </nav>
  );
}

type Overview = Actions & {
  user: AccountView;
  usageStale: boolean;
  stale: boolean;
  explore: () => void;
};

export function BillingOverview(props: Overview) {
  const { user, tr, busy, data, unverified, usageStale, stale, explore } = props;
  const usage = user.usage;
  const refreshing = stale || !usage;
  return (
    <div className="billing-hub surface-card">
      <div className="billing-balance">
        <span className="section-heading">
          <Icon name="wallet" size={20} />
          {localize(tr, "Available purchased funds", "Yüklediğiniz bakiyeden kalan tutar")}
        </span>
        <h2>
          {usageStale || (unverified && !refreshing)
            ? localize(tr, "Unverified", "Doğrulanamadı")
            : refreshing
              ? localize(tr, "Refreshing…", "Güncelleniyor…")
              : money(usage.balances.purchased, tr)}
        </h2>
        {!unverified && (
          <small>
            {localize(tr, "Auto-recharge", "Otomatik yükleme")} · {rechargeStatus(data, tr)}
          </small>
        )}
      </div>
      <div className="billing-plan">
        <h2 className="section-heading">
          <Icon name="plans" size={20} />
          {localize(tr, "Current plan", "Mevcut plan")} ·{" "}
          {stale ? localize(tr, "Refreshing…", "Güncelleniyor…") : user.plan}
        </h2>
        <RenewalSummary {...props} />
        <button type="button" className="text-button" disabled={busy} onClick={explore}>
          {localize(tr, "Explore plans", "Planları incele")}
          <Icon name="arrow" size={16} />
        </button>
      </div>
      <Shortcuts tr={tr} />
    </div>
  );
}

export function Funding({ data, tr, busy, run, blocked }: Actions & { blocked: boolean }) {
  const [draft, setDraft] = useState({ text: "10", tr });
  const parsed = cents(draft.text, draft.tr);
  const amount =
    draft.tr === tr || parsed < 0 ? draft.text : draft.text.replace(/[.,]/, tr ? "," : ".");
  const value = cents(amount, tr);
  const valid = value >= 500 && value <= 20000;
  return (
    <section className="panel stack surface-card funding" data-return-id="billing-fund">
      <h2 className="section-heading" id="billing-fund" tabIndex={-1}>
        <Icon name="download" />
        {tr ? "Bakiye yükle" : "Add funds"}
      </h2>
      <p>
        {tr
          ? "Bakiyeniz Free planında da korunur. Yükleme yaptığınızda Ek Kullanım ve otomatik yükleme ayarlarınız değişmez."
          : "Your funds stay available on Free. Adding funds leaves Extra Usage and auto-recharge unchanged."}
      </p>
      <fieldset className="options" aria-labelledby="billing-fund">
        {shortcuts.map((n) => (
          <button
            key={n}
            type="button"
            disabled={busy}
            aria-pressed={n === value}
            onClick={() => setDraft({ text: String(n / 100), tr })}
          >
            <span>{usd(n, tr)}</span>
            {n === 1000 && <small>{tr ? "Önerilen" : "Suggested"}</small>}
          </button>
        ))}
      </fieldset>
      <div className="row between top-up-review">
        <label>
          {tr ? "Yükleme tutarı" : "Top-up amount"} (5–200 USD)
          <input
            inputMode="decimal"
            maxLength={6}
            value={amount}
            disabled={busy}
            onChange={(event) => setDraft({ text: event.target.value, tr })}
            aria-invalid={!valid}
            aria-describedby={!valid ? "amount-error" : "before-tax"}
          />
        </label>
        {valid ? (
          <div className="top-up-estimate">
            <small id="before-tax">{tr ? "Vergi hariç tutar" : "Before tax"}</small>
            <Price data={data} tr={tr} value={value} />
          </div>
        ) : (
          <span role="alert" id="amount-error">
            {tr
              ? "5 ile 200 USD arasında bir tutar girin. Ondalık ayırıcı virgüldür."
              : "Enter 5 to 200 USD. Use a decimal point."}
          </span>
        )}
        <button
          type="button"
          className="primary"
          disabled={blocked || busy || !valid}
          onClick={() => void run({ kind: "preview", item: { kind: "manual", cents: value } })}
        >
          {tr ? "Yüklemeyi incele" : "Review top-up"}
          <Icon name="arrow" size={16} />
        </button>
      </div>
    </section>
  );
}
