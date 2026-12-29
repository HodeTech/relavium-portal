import { type AccountView, accountView, currency, readLimits } from "@portal/contracts/access";
import type { SupportAction } from "@portal/contracts/support";
import { localize } from "@portal/ui/localize";
import { notice, useWorkspace } from "@portal/ui/private";
import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from "react";
import { Account, SignIn } from "./account.tsx";
import { ActivityPanel } from "./activity.tsx";
import { Brand, Icon } from "./art.tsx";
import { Commerce } from "./commerce.tsx";
import { Devices, Warning } from "./devices.tsx";
import { Allowances, Spending } from "./limits.tsx";
import { Models } from "./models.tsx";
import { Guide, Info, Usage } from "./pages.tsx";
import { clearCreditCache, readCredit } from "./promotions.tsx";
import { Support } from "./support.tsx";
import "./customer.css";

const titles = {
  setup: ["Get started", "Başlangıç"],
  models: ["Models", "Modeller"],
  usage: ["Usage", "Kullanım"],
  account: ["Account", "Hesap"],
  devices: ["CLI devices", "CLI cihazları"],
  plans: ["Plans", "Planlar"],
  billing: ["Billing", "Faturalandırma"],
  privacy: ["Privacy", "Gizlilik"],
  support: ["Support", "Destek"],
} as const;
export type Area = keyof typeof titles;
const groups = [
  ["usage", "models", "devices", "setup"],
  ["plans", "billing", "account", "privacy"],
  ["support"],
] as const;
function selectedArea(
  user: AccountView | null | undefined,
  page: Area | undefined,
  link: string,
): Area {
  const currentPage = page === "models" && !user?.catalogEnabled ? undefined : page;
  if (currentPage) return currentPage;
  if (user?.checkoutEnabled) {
    if (link === "#subscription") return "plans";
    if (link === "#billing" || /^#(?:receipt|refund)=/.test(link)) return "billing";
  }
  if (location.pathname === "/device") return "devices";
  return user?.success ? "usage" : "setup";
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
  const state = useWorkspace("account", decode, clearCreditCache);
  return <Customer state={state} />;
}

function needsRecovery(state: Workspace, support?: SupportAction, scope?: string) {
  if (!state.recovering || state.user !== undefined) return false;
  return !!support || !!(scope && readCredit(scope).operation);
}

type Sample = Readonly<{ asOf: number; summary: ReactNode; activity: ReactNode; enter: ReactNode }>;
export function Customer({ state, sample }: Readonly<{ state: Workspace; sample?: Sample }>) {
  const { user, lang, busy, checking, error, done, setLang, setError, setDone, refresh } = state;
  const [page, setPage] = useState<Area>();
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const heading = useRef<HTMLHeadingElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const tr = lang === "tr";
  const otherLanguage = tr ? "en" : "tr";
  const areaTitle = (id: Area) => titles[id][tr ? 1 : 0];
  const scope = user?.scope;
  const [support, setSupport] = useState<SupportAction>();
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
    if (prior.current !== scope) {
      setSupport(undefined);
      receipt.current = null;
      setPage(undefined);
      if (prior.current && link) {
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
  const [usageStale, setUsageStale] = useState(false);
  useLayoutEffect(() => {
    setUsageStale(false);
    if (!user?.usage) return;
    const invalidate = () => setUsageStale(true);
    window.addEventListener("private-usage", invalidate);
    return () => window.removeEventListener("private-usage", invalidate);
  }, [user?.usage]);
  useLayoutEffect(() => {
    const live = user?.usage;
    if (!live || busy || checking) return;
    let cancelled = false;
    let timer: number;
    const lifetime = live.refreshAt - live.asOf;
    async function reload() {
      if (state.elapsed() >= lifetime) setUsageStale(true);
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

  useLayoutEffect(() => {
    function update() {
      receipt.current = null;
      setLink(location.hash);
      setPage(undefined);
    }
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const area = selectedArea(user, page, link);
  const focusTitle = useCallback((title: HTMLHeadingElement | null) => {
    heading.current = title;
    if (title) {
      title.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, []);
  function navigate(id: Area) {
    if (busy) return;
    drawer.current?.close();
    if (link) {
      receipt.current = null;
      history.replaceState(null, "", location.pathname + location.search);
      setLink("");
    }
    setPage(id);

    setDone("");
    setError("");
    if (id === area) heading.current?.focus();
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
        {groups.map((items) => (
          <div key={items[0]}>
            {items
              .filter((id) => id !== "models" || (!sample && user.catalogEnabled))
              .map((id) => (
                <button
                  type="button"
                  key={id}
                  disabled={busy}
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
      <header className={showHeader ? "compact-head" : undefined}>
        <div className="mast">
          {showHeader && (
            <button
              type="button"
              className="mobile icon"
              aria-label={menu}
              ref={menuButton}
              aria-haspopup="dialog"
              onClick={() => drawer.current?.showModal()}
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
                    onClick={() => (retainRequest ? void refresh() : location.reload())}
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
                  <SignIn state={state} offline={Boolean(sample)} />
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
                  <Warning {...controls} />
                  {area === "devices" && (
                    <Devices offline={Boolean(sample)} key={user.scope} {...controls} />
                  )}
                  {area === "account" && <Account state={state} preferences={preferences} />}
                  {(area === "plans" || area === "billing") && user.checkoutEnabled && (
                    <Commerce
                      key={user.scope}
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
                      plan={user.plan}
                      active={user.usage?.active ?? true}
                      tr={tr}
                      busy={busy}
                      navigate={navigate}
                    />
                  )}
                  {area === "models" && (
                    <Models
                      key={user.scope}
                      tr={tr}
                      data={user.inventory}
                      usage={usageStale ? undefined : user.usage}
                      elapsed={state.elapsed}
                      refresh={refresh}
                      busy={busy}
                      skip={() => navigate("usage")}
                    />
                  )}
                  {area === "usage" && (
                    <Usage
                      {...controls}
                      navigate={navigate}
                      summary={
                        sample?.summary ??
                        (user.usage && (
                          <Allowances user={user} data={user.usage} busy={busy} refresh={refresh} />
                        ))
                      }
                      activity={
                        sample?.activity ??
                        (user.usage && (
                          <>
                            <ActivityPanel
                              key={`${user.scope}/${user.usage.sequence}`}
                              user={user}
                              data={user.usage}
                              busy={busy}
                              refresh={refresh}
                            />
                            <Spending
                              key={`${user.scope}-${user.usage.term}-${user.usage.revision}-${user.revision}`}
                              user={user}
                              data={user.usage}
                              busy={busy}
                              refresh={refresh}
                            />
                          </>
                        ))
                      }
                    />
                  )}
                  {area === "support" && !sample && (
                    <Support
                      key={user.scope}
                      {...controls}
                      submitted={support}
                      setRetry={setSupport}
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
