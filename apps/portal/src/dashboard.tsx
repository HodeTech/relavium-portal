import { type AccountView, reference } from "@portal/contracts/access";
import { localize } from "@portal/ui/localize";
import { Status } from "@portal/ui/status";
import type { ReactNode } from "react";
import { ActivityPanel, PlanOverview } from "./activity.tsx";
import { Icon } from "./art.tsx";
import { Allowances, Balances, Spending } from "./limits.tsx";
import type { Area, Workspace } from "./portal.tsx";
import "./dashboard.css";

type Overview = Readonly<{
  user: AccountView;
  busy: boolean;
  usageStale: boolean;
  refresh: Workspace["refresh"];
  navigate: (id: Area, shortcut?: string) => void;
  sample: { summary: ReactNode; activity: ReactNode } | undefined;
}>;

function Plan(props: Overview) {
  const { user, navigate, busy, usageStale, refresh } = props;
  const tr = user.language === "tr";
  return (
    <>
      {user.usage ? (
        <PlanOverview
          key={`${user.scope}/${user.revision}/${user.usage.sequence}`}
          data={user.usage}
          busy={busy}
          refresh={refresh}
          user={user}
          usageStale={usageStale}
        />
      ) : (
        <strong>{user.plan}</strong>
      )}
      <div className="row plan-actions">
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => navigate("plans")}
        >
          {localize(tr, "View plan", "Planı incele")} <Icon name="arrow" size={16} />
        </button>
        {user.checkoutEnabled && user.usage && (
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => navigate("billing", "#billing-auto")}
          >
            {localize(tr, "Manage auto-recharge", "Otomatik yüklemeyi yönet")}
          </button>
        )}
      </div>
    </>
  );
}

function Windows({ user, busy, refresh, usageStale, sample }: Overview) {
  const tr = user.language === "tr";
  if (sample) return sample.summary;
  if (user.usage)
    return (
      <Allowances
        user={user}
        data={user.usage}
        busy={busy}
        refresh={refresh}
        usageStale={usageStale}
      />
    );
  return (
    <div className="row between">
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
    </div>
  );
}

function DeviceSummary({ user, navigate, busy }: Overview) {
  const tr = user.language === "tr";
  const moreDevices = user.devices.length > 3 || !!user.next;
  const date = new Intl.DateTimeFormat(user.language, { dateStyle: "medium", timeStyle: "short" });
  return (
    <section className="surface-card connections">
      <h2 className="section-heading">
        <Icon name="devices" />
        {localize(tr, "Connected devices", "Bağlı cihazlar")}
      </h2>
      {user.devices.length === 0 ? (
        <p>{localize(tr, "No CLI devices connected yet.", "Henüz bir CLI cihazı bağlamadınız.")}</p>
      ) : (
        <ul>
          {user.devices.slice(0, 3).map((device) => (
            <li key={device.device}>
              <div>
                <b>{device.label}</b>
                <small>{reference(device.device)}</small>
              </div>
              <time dateTime={new Date(device.activity).toISOString()}>
                {date.format(device.activity)}
              </time>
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
  );
}

function Relief() {
  return (
    <svg
      className="relief"
      viewBox="0 0 560 200"
      preserveAspectRatio="none"
      aria-hidden="true"
      fill="none"
    >
      <path
        d={Array.from(
          { length: 32 },
          (_, i) =>
            `M-8 ${180 + i * 2} C160 ${230 - i * 3} 160 ${-130 + i * 12} 346 ${86 + i * 4} S535 ${10 + i * 6} 580 ${3 * i - 8}`,
        ).join(" ")}
      />
    </svg>
  );
}

export function Dashboard(props: Overview) {
  const { user, busy, navigate, usageStale } = props;
  const tr = user.language === "tr";
  return (
    <div className="stack dashboard overview">
      <section className="plan-banner">
        <Relief />
        <div>
          <h2>
            <Icon name="plans" />
            {localize(tr, "Your plan", "Planınız")}
          </h2>
          <Plan {...props} />
        </div>
      </section>
      <section className="surface-card allowance">
        <div className="plan-line">
          <h2 className="section-heading">
            <Icon name="usage" />
            {localize(tr, "Plan limits", "Plan limitleri")}
          </h2>
          <button
            className="text-button"
            type="button"
            disabled={busy}
            onClick={() => navigate("usage", "#reports")}
          >
            {localize(tr, "Open usage report", "Kullanım raporunu aç")}
            <Icon name="arrow" size={16} />
          </button>
        </div>
        <Windows {...props} />
      </section>
      <div className="summary-pair">
        <section className="surface-card funds">
          <h2 className="section-heading">
            <Icon name="wallet" />
            {localize(tr, "Available balances", "Kullanılabilir bakiyeler")}
          </h2>
          {user.usage && !usageStale ? (
            <Balances data={user.usage} tr={tr} />
          ) : (
            <p>{localize(tr, "Balances could not be verified.", "Bakiyeler doğrulanamadı.")}</p>
          )}
          {user.usage && (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => navigate("usage", "#spending")}
            >
              {localize(tr, "Spending settings", "Harcama ayarları")}
              <Icon name="arrow" size={16} />
            </button>
          )}
        </section>
        <DeviceSummary {...props} />
      </div>
      <Status tr={tr} />
    </div>
  );
}

export function Usage(
  props: Overview & Readonly<{ spending: boolean; elapsed: Workspace["elapsed"] }>,
) {
  const { user, busy, refresh, elapsed, usageStale, navigate, sample } = props;
  const tr = user.language === "tr";
  const spending = props.spending && !!user.usage;
  return (
    <div className="stack dashboard usage-page">
      <section className="surface-card allowance">
        <div className="plan-line">
          <h2 className="section-heading">
            <Icon name="usage" />
            {localize(tr, "Plan limits", "Plan limitleri")}
          </h2>
          <Plan {...props} />
        </div>
        <Windows {...props} />
      </section>
      {user.usage && (
        <fieldset
          className="usage-switch"
          aria-label={localize(tr, "Usage view", "Kullanım görünümü")}
        >
          <button
            type="button"
            disabled={busy}
            aria-pressed={!spending}
            aria-controls="reports"
            onClick={() => navigate("usage", "#reports")}
          >
            <Icon name="activity" />
            {localize(tr, "Reports", "Raporlar")}
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={spending}
            aria-controls="spending"
            onClick={() => navigate("usage", "#spending")}
          >
            <Icon name="settings" />
            {localize(tr, "Spending settings", "Harcama ayarları")}
          </button>
        </fieldset>
      )}
      <div id="reports" hidden={spending}>
        {sample?.activity ??
          (user.usage ? (
            <ActivityPanel
              visible={!spending}
              user={user}
              data={user.usage}
              busy={busy}
              refresh={refresh}
            />
          ) : (
            <section className="surface-card">
              <h2 id="report-title" tabIndex={-1}>
                {localize(tr, "Request history", "İstek geçmişi")}
              </h2>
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
          ))}
      </div>
      {user.usage && (
        <div hidden={!spending}>
          <Spending
            visible={spending}
            elapsed={elapsed}
            key={`${user.scope}-${user.usage.term}-${user.usage.revision}-${user.revision}`}
            usageStale={usageStale}
            user={user}
            data={user.usage}
            busy={busy}
            refresh={refresh}
          />
        </div>
      )}
    </div>
  );
}
