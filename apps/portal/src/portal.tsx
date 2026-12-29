import { type AccountView, accountView, currency, readLimits } from "@portal/contracts/access";
import type { SupportAction } from "@portal/contracts/support";
import { localize } from "@portal/ui/localize";
import { mayLeave, savedPage, useTraversal, visit } from "@portal/ui/navigation";
import { notice, useWorkspace } from "@portal/ui/private";
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Account, SignIn } from "./account.tsx";
import { Brand, Icon } from "./art.tsx";
import { Commerce } from "./commerce.tsx";
import { Dashboard, Usage } from "./dashboard.tsx";
import { Devices, Warning } from "./devices.tsx";
import { emptyModelFilters, Models } from "./models.tsx";
import { Guide, Info } from "./pages.tsx";
import { clearCreditCache, readCredit } from "./promotions.tsx";
import { Support } from "./support.tsx";
import "./customer.css";

const titles = {
  dashboard: ["Dashboard", "Genel bakış"],
  setup: ["Get started", "Başlangıç"],
  models: ["Models", "Modeller"],
  usage: ["Usage", "Kullanım"],
  account: ["Account", "Hesap"],
  devices: ["Connected devices", "Bağlı cihazlar"],
  plans: ["Plans", "Planlar"],
  billing: ["Billing", "Faturalandırma"],
  privacy: ["Privacy", "Gizlilik"],
  support: ["Support", "Destek"],
} as const;
export type Area = keyof typeof titles;
const groups = [
  ["dashboard", "usage", "models", "devices", "setup"],
  ["plans", "billing"],
  ["account", "privacy", "support"],
] as const;
const captions = [
  ["Workspace", "Çalışma alanı"],
  ["Plan and payments", "Plan ve ödemeler"],
  ["Account and help", "Hesap ve yardım"],
];
const sections = groups.flat();
function currentSection() {
  return location.hash ? undefined : savedPage(sections);
}
function selectedArea(
  user: AccountView | null | undefined,
  page: Area | undefined,
  link: string,
): Area {
  const currentPage = page === "models" && !user?.catalogEnabled ? undefined : page;
  if (currentPage) return currentPage;
  if (link === "#spending" || link === "#reports") return "usage";
  if (user?.checkoutEnabled) {
    if (link === "#subscription") return "plans";
    if (link === "#billing" || link === "#billing-auto" || /^#(?:receipt|refund)=/.test(link))
      return "billing";
  }
  if (location.pathname === "/device") return "devices";
  return user?.success ? "dashboard" : "setup";
}
function shortcutTarget(area: Area, link: string) {
  if (area === "usage") {
    if (link === "#reports") return "report-title";
    if (link === "#spending") return "spending";
  }
  if (area === "billing" && link === "#billing-auto") return "billing-auto";
}
function displayChoice(code?: string) {
  if (code === undefined) return "keep";
  return code ? "manual" : "country";
}
function decode(data: unknown, prev?: AccountView) {
  const v = accountView.safeParse(data).data;
  if (!v) throw new Error("unavailable");
  if (prev?.scope === v.scope && (v.revision < prev.revision || (prev.success && !v.success)))
    throw new Error("unavailable");
  if (
    prev?.scope === v.scope &&
    prev.usage &&
    (!v.usage || typeof readLimits(v.usage, v.scope, prev.usage) === "string")
  )
    throw new Error("unavailable");
  return v;
}
export type Workspace = ReturnType<typeof useWorkspace<AccountView>>;
export function Portal() {
  // Only an unresolved submission may survive a temporary loss of the account view.
  const [submitted, setRetry] = useState<SupportAction>();
  const forget = useCallback(() => {
    clearCreditCache();
    setRetry(undefined);
  }, []);
  const state = useWorkspace("account", decode, forget);
  const owner = state.user?.scope;
  useLayoutEffect(() => {
    if (owner && submitted && submitted.scope !== owner) setRetry(undefined);
  }, [owner, submitted]);
  return <Customer state={state} supportRecovery={{ submitted, setRetry }} />;
}

function needsRecovery(state: Workspace, support?: SupportAction, scope?: string) {
  if (!state.recovering || state.user !== undefined) return false;
  return !!support || !!(scope && readCredit(scope).operation);
}

type Sample = Readonly<{ asOf: number; summary: ReactNode; activity: ReactNode; enter: ReactNode }>;
type CustomerProps = Readonly<{
  state: Workspace;
  sample?: Sample;
  supportRecovery?: Pick<ComponentProps<typeof Support>, "submitted" | "setRetry">;
}>;
export function Customer({ state, sample, supportRecovery }: CustomerProps) {
  const { user, lang, busy, checking, error, done, setLang, setError, setDone, refresh } = state;
  const [page, setPage] = useState<Area | undefined>(currentSection);
  const [filters, setFilters] = useState(emptyModelFilters);
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const heading = useRef<HTMLHeadingElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const tr = lang === "tr";
  const otherLanguage = tr ? "en" : "tr";
  const areaTitle = (id: Area) => titles[id][tr ? 1 : 0];
  const scope = user?.scope;
  const support = supportRecovery?.submitted;
  const [recoveredFor, setRecoveredFor] = useState<string>();
  useLayoutEffect(() => {
    if (recoveredFor && !state.recovering && user?.email !== recoveredFor)
      setRecoveredFor(undefined);
  }, [recoveredFor, user?.email, state.recovering]);
  const [link, setLink] = useState(() => location.hash);
  // A receipt hash changes the Commerce key. Hand it to the billing mount once.
  const receipt = useRef<{ kind: "return" | "document"; order: string } | null>(null);
  const clearReceipt = useCallback(() => {
    if (/^#(?:receipt|refund)=/.test(link)) {
      if (location.hash === link) {
        receipt.current = {
          kind: link.startsWith("#refund=") ? "return" : "document",
          order: link.slice(link.indexOf("=") + 1),
        };
        history.replaceState(null, "", `${location.pathname}${location.search}#billing`);
        setLink("#billing");
      }
      return;
    }
    const order = receipt.current;
    receipt.current = null;
    return order;
  }, [link]);
  const prior = useRef(scope);
  const retainRequest = needsRecovery(state, support, prior.current);
  useLayoutEffect(() => {
    if (retainRequest) return;
    if (prior.current && prior.current !== scope) {
      receipt.current = null;
      setFilters(emptyModelFilters);
      setPage(undefined);
      if (link || history.state) {
        setLink("");
        history.replaceState(null, "", location.pathname + location.search);
      }
    }
    prior.current = scope;
  }, [scope, link, retainRequest]);
  useLayoutEffect(() => {
    const button = menuButton.current;
    if (!button || !scope || checking) return;
    const observer = new ResizeObserver(() => {
      if (!button.offsetWidth && drawer.current?.open) {
        drawer.current.close();
        heading.current?.focus();
      }
    });
    observer.observe(button);
    return () => observer.disconnect();
  }, [scope, checking]);
  const [invalidUsage, setInvalidUsage] = useState(false);
  const usage = user?.usage;
  const usageStale =
    !!usage &&
    (state.usagePending || invalidUsage || state.elapsed() >= usage.refreshAt - usage.asOf);
  useLayoutEffect(() => {
    setInvalidUsage(false);
    if (!usage) return;
    // An outstanding action can postpone the read, never the expiry of a spending hint.
    const invalidate = () => setInvalidUsage(true);
    const lifetime = usage.refreshAt - usage.asOf;
    const checkExpiry = () => {
      if (state.elapsed() >= lifetime) invalidate();
    };
    const timer = window.setTimeout(invalidate, Math.max(0, Math.ceil(lifetime - state.elapsed())));
    document.addEventListener("visibilitychange", checkExpiry);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", checkExpiry);
    };
  }, [usage, state.elapsed]);
  useLayoutEffect(() => {
    const live = user?.usage;
    if (!live || busy || checking) return;
    let cancelled = false;
    let timer: number;
    const lifetime = live.refreshAt - live.asOf;
    async function reload() {
      const ok = await refresh(undefined, "", true, true);
      if (!cancelled && ok === false) timer = window.setTimeout(reload, 15000);
    }
    const delay = lifetime - state.elapsed();
    timer = window.setTimeout(reload, Math.max(200, live.lookup ? Math.min(15000, delay) : delay));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [user, busy, checking, state.elapsed, refresh]);

  const area = selectedArea(user, page, link);
  useLayoutEffect(() => {
    if (user === null && page) {
      setPage(undefined);
      history.replaceState(null, "", location.pathname + location.search + location.hash);
    }
  }, [user, page]);
  useTraversal(
    () => {
      // An unavailable view may hold the only pending submission in memory.
      if (!user) {
        if (user === null) setLink(location.hash);
        return;
      }
      const next = currentSection();
      const hash = location.hash;
      if (busy || (area !== selectedArea(user, next, hash) && !mayLeave(tr))) {
        // A rejected external deep link must not retain its locator in Forward.
        if (/^#(?:receipt|refund)=/.test(hash)) visit("billing", true);
        return false;
      }
      drawer.current?.close();
      receipt.current = null;
      setDone("");
      setError("");
      setLink(hash);
      setPage(next);
      if (!hash && area === selectedArea(user, next, hash)) heading.current?.focus();
    },
    () =>
      visit(
        area,
        false,
        link === "#spending" || link === "#reports" || link === "#billing-auto" ? link : "",
      ),
  );
  useLayoutEffect(() => {
    if (!scope || checking || page !== "models" || (user?.catalogEnabled && !sample)) return;
    setPage(undefined);
    history.replaceState(null, "", location.pathname + location.search);
  }, [scope, checking, page, user?.catalogEnabled, sample]);
  // Follow a shortcut once. Background account checks must not interrupt a task.
  const followed = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const id = shortcutTarget(area, link);
    if (!scope || !id) {
      followed.current = undefined;
      return;
    }
    const target = `${scope}/${id}`;
    if (checking || followed.current === target) return;
    const find = () => {
      const el = document.getElementById(id);
      if (!el) return false;
      followed.current = target;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: "start" });
      // History restoration may scroll again after popstate. Only follow
      // the original target while it still owns keyboard focus.
      requestAnimationFrame(() => {
        if (document.activeElement !== el) return;
        const rect = el.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= window.innerHeight)
          el.scrollIntoView({ block: "start" });
      });
      return true;
    };
    if (find()) return;
    const observer = new MutationObserver(() => {
      if (find()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [area, link, scope, checking]);
  const focusTitle = useCallback((title: HTMLHeadingElement | null) => {
    heading.current = title;
    if (title) {
      title.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, []);
  function navigate(id: Area, shortcut = "", refundOrder?: string) {
    if (busy || (id !== area && !mayLeave(tr))) return false;
    setRecoveredFor(undefined);
    drawer.current?.close();
    receipt.current = refundOrder ? { kind: "return", order: refundOrder } : null;
    if (id !== area || link !== shortcut) {
      visit(id, false, shortcut);
    }
    setLink(shortcut);
    if (id === "models" && area !== "models") setFilters(emptyModelFilters);
    setPage(id);
    setDone("");
    setError("");
    if (id === area && shortcut && shortcut === link) {
      const target = shortcutTarget(area, shortcut);
      if (target) document.getElementById(target)?.focus();
    }
    if (id === area && !shortcut) {
      heading.current?.focus();
      window.scrollTo(0, 0);
    }
    return true;
  }
  function preferences(language: "tr" | "en", code?: string) {
    if (!user) return;
    void refresh(
      {
        action: "preferences",
        scope: user.scope,
        revision: user.revision,
        language,
        currency: currency.parse(code || user.currency),
        ...(user.followCountry !== undefined ? { display: displayChoice(code) } : {}),
      },
      language === "tr" ? "Tercihler kaydedildi." : "Preferences saved.",
    );
  }
  function toggle() {
    const next = otherLanguage;
    if (user) preferences(next);
    else {
      setDone("");
      setLang(next);
    }
  }
  const menu = localize(tr, "Menu", "Menü");
  const signout = localize(tr, "Sign out", "Çıkış yap");
  const theme = dark
    ? { label: localize(tr, "Light theme", "Açık tema"), icon: "sun" as const }
    : { label: localize(tr, "Dark theme", "Koyu tema"), icon: "moon" as const };
  const showHeader = !!user && !checking;
  const actions = (
    <div className="tools">
      <span className="environment">
        {sample
          ? localize(tr, "Sample data", "Örnek veriler")
          : localize(tr, "Local rehearsal", "Yerel deneme")}
        {sample && (
          <time dateTime={new Date(sample.asOf).toISOString()}>
            ·{" "}
            {new Date(sample.asOf).toLocaleTimeString(lang, {
              hour: "2-digit",
              minute: "2-digit",
              hourCycle: "h23",
            })}
          </time>
        )}
      </span>
      <button
        type="button"
        disabled={busy}
        lang={otherLanguage}
        onClick={toggle}
        aria-label={localize(tr, "Türkçe", "English")}
        aria-describedby="language-description"
      >
        <Icon name="language" />
        <span>{localize(tr, "Türkçe", "English")}</span>
      </button>
      <button
        type="button"
        aria-label={theme.label}
        title={theme.label}
        className="icon"
        onClick={() => setDark(!dark)}
      >
        <Icon name={theme.icon} />
      </button>
      {showHeader && (
        <button
          type="button"
          className="icon"
          aria-label={signout}
          title={signout}
          disabled={busy}
          onClick={state.signout}
        >
          <Icon name="exit" />
        </button>
      )}
    </div>
  );
  const navigation = user && (
    <>
      <div className="rail-head">
        <Brand />
        <button
          className="mobile icon"
          type="button"
          onClick={() => drawer.current?.close()}
          aria-label={localize(tr, "Close menu", "Menüyü kapat")}
        >
          <Icon name="close" />
        </button>
      </div>
      <nav className="navigation" aria-label="Portal">
        {groups.map((items, i) => (
          <div key={items[0]}>
            <span className="nav-group">{captions[i]?.[tr ? 1 : 0]}</span>
            {items
              .filter((id) => id !== "models" || (!sample && user.catalogEnabled))
              .map((id) => (
                <button
                  type="button"
                  key={id}
                  disabled={busy}
                  data-area={id}
                  aria-current={id === area ? "page" : undefined}
                  onClick={() => navigate(id)}
                >
                  <Icon name={id} size={19} />
                  {areaTitle(id)}
                </button>
              ))}
          </div>
        ))}
      </nav>
    </>
  );
  const controls = user && { user, busy, refresh };
  return (
    <div className={dark ? "surface dark" : "surface"}>
      <span id="language-description" hidden>
        {localize(tr, "Dili Türkçe yap", "Switch language to English")}
      </span>
      {showHeader && (
        <button type="button" className="skip-work" onClick={() => heading.current?.focus()}>
          {localize(tr, "Skip to content", "İçeriğe geç")}
        </button>
      )}
      <header className={showHeader ? "compact-head" : undefined}>
        <div className="mast">
          {showHeader && (
            <button
              type="button"
              className="mobile icon"
              aria-label={menu}
              ref={menuButton}
              aria-haspopup="dialog"
              onClick={(e) => {
                e.currentTarget.focus({ preventScroll: true });
                drawer.current?.showModal();
              }}
            >
              <Icon name="menu" size={21} />
            </button>
          )}
          <Brand />
          {actions}
        </div>
      </header>
      <div className={showHeader ? "shell" : "guest"}>
        {showHeader && (
          <>
            <aside className="rail">
              {navigation}
              {actions}
            </aside>
            <dialog aria-label={menu} ref={drawer} className="drawer">
              <div>{navigation}</div>
            </dialog>
          </>
        )}
        <div className="body">
          <main>
            <output className="message">
              {busy ? localize(tr, "Checking…", "Kontrol ediliyor…") : done}
            </output>
            {error && (
              <div>
                <div role="alert" id="account-error">
                  {notice(error, lang)}
                </div>
                {!busy && user === undefined && (
                  <button
                    data-retry
                    type="button"
                    onClick={() =>
                      retainRequest || recoveredFor ? void refresh() : location.reload()
                    }
                  >
                    {localize(tr, "Check status", "Durumu kontrol et")}
                  </button>
                )}
              </div>
            )}
            <div hidden={checking} aria-busy={busy}>
              {user === null && (
                <>
                  {sample?.enter}
                  <SignIn state={state} offline={Boolean(sample)} onRecovered={setRecoveredFor} />
                </>
              )}
              {user && controls && (
                <>
                  <div className="page-title">
                    <h1 tabIndex={-1} key={`${scope}-${area}`} ref={focusTitle}>
                      {areaTitle(area)}
                    </h1>
                    {area !== "account" && (
                      <div className="owner">
                        <span>{user.email}</span>
                        <b>
                          {localize(tr, "Personal", "Bireysel")} · {user.plan}
                        </b>
                      </div>
                    )}
                  </div>
                  <Warning navigate={navigate} {...controls} />
                  {user.email === recoveredFor && (
                    <section className="sample-notice">
                      <p role="status">
                        {localize(
                          tr,
                          "Account recovered. Connect your CLI devices again and link any sign-in methods you want to keep using.",
                          "Hesap kurtarıldı. CLI cihazlarınızı ve kullanmaya devam etmek istediğiniz giriş yöntemlerini yeniden bağlayın.",
                        )}
                      </p>
                      <div className="actions">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            navigate("devices");
                            requestAnimationFrame(() =>
                              document.getElementById("cli-device-code")?.focus(),
                            );
                          }}
                        >
                          {localize(tr, "Reconnect CLI", "CLI bağlantısını yeniden kur")}
                        </button>
                        <button type="button" disabled={busy} onClick={() => navigate("account")}>
                          {localize(tr, "Review sign-in methods", "Giriş yöntemlerini incele")}
                        </button>
                      </div>
                    </section>
                  )}
                  {area !== "support" && support?.scope === user.scope && (
                    <div className="warning">
                      <p>
                        {localize(
                          tr,
                          "Support message unconfirmed.",
                          "Destek mesajı doğrulanamadı.",
                        )}
                      </p>
                      <button type="button" disabled={busy} onClick={() => navigate("support")}>
                        {localize(tr, "Review message", "Mesajı incele")}
                      </button>
                    </div>
                  )}
                  {area === "devices" && (
                    <Devices
                      error={state.error}
                      offline={Boolean(sample)}
                      key={user.scope}
                      {...controls}
                    />
                  )}
                  {area === "account" && <Account state={state} preferences={preferences} />}
                  {(area === "plans" || area === "billing") && user.checkoutEnabled && (
                    <Commerce
                      key={user.scope}
                      usageStale={usageStale}
                      pageKey={`${area}-${link}`}
                      area={area}
                      user={user}
                      state={state}
                      clearLocator={clearReceipt}
                      navigate={navigate}
                      preferences={preferences}
                    />
                  )}
                  {area === "setup" && (
                    <Guide
                      browseIncluded={() => {
                        navigate("models");
                        setFilters({ ...emptyModelFilters, included: true });
                      }}
                      usage={user.usage}
                      catalogEnabled={!!user.catalogEnabled}
                      plan={user.plan}
                      active={sample ? true : !!user.usage?.active && !usageStale}
                      tr={tr}
                      busy={busy}
                      navigate={navigate}
                    />
                  )}
                  {area === "models" && (
                    <Models
                      filters={filters}
                      setFilters={setFilters}
                      key={user.scope}
                      tr={tr}
                      data={user.inventory}
                      usage={usageStale ? undefined : user.usage}
                      elapsed={state.elapsed}
                      refresh={refresh}
                      busy={busy}
                      skip={() => navigate("usage")}
                      spending={user.usage ? () => navigate("usage", "#spending") : undefined}
                    />
                  )}
                  {area === "dashboard" && (
                    <Dashboard
                      {...controls}
                      usageStale={usageStale}
                      navigate={navigate}
                      sample={sample}
                    />
                  )}
                  {area === "usage" && (
                    <Usage
                      key={user.scope}
                      {...controls}
                      elapsed={state.elapsed}
                      usageStale={usageStale}
                      navigate={navigate}
                      spending={link === "#spending"}
                      sample={sample}
                    />
                  )}
                  {area === "support" && !sample && supportRecovery && (
                    <Support
                      key={user.scope}
                      {...controls}
                      {...supportRecovery}
                      reviewRefund={(order) => navigate("billing", "", order)}
                    />
                  )}
                  {(area === "privacy" ||
                    area === "support" ||
                    ((area === "billing" || area === "plans") && !user.checkoutEnabled)) && (
                    <Info
                      sample={Boolean(sample)}
                      plan={user.plan}
                      active={user.usage?.active ?? true}
                      area={area}
                      tr={tr}
                      busy={busy}
                      navigate={navigate}
                    />
                  )}
                </>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
