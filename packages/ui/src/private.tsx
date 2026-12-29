import {
  type CustomerAction,
  customerAction,
  customerReplies,
  type Language,
  workspaceError,
} from "@portal/contracts/access";
import { type StaffAction, staffAction, staffReplies } from "@portal/contracts/staff";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { localize } from "./localize.ts";
import { PortalMark } from "./portal-mark.tsx";
import "./private.css";

export function renderWorkspace(view: ReactNode, surface: "workspace" | "customer" = "workspace") {
  const root = document.getElementById("root");
  if (!root) return;
  root.classList.add(surface);
  createRoot(root, {
    onUncaughtError: () => {
      root.replaceChildren();
      const p = document.createElement("p");
      p.role = "alert";
      p.textContent =
        document.documentElement.lang === "tr" ? "Sayfayı yenileyin." : "Reload this page.";
      root.append(p);
    },
  }).render(view);
}
const errors = {
  price: [
    "Your remaining credit covers the new price. No payment was taken. You can choose this plan for renewal.",
    "Kalan kullanım hakkınızın değeri yeni fiyatı karşılıyor. Ödeme alınmadı. Bu planı yenileme için seçebilirsiniz.",
  ],
  stale: [
    "Billing details changed. Review the latest amount and terms before confirming.",
    "Ödeme bilgileri değişti. Onaylamadan önce güncel tutarı ve koşulları inceleyin.",
  ],
  pending: [
    "A payment or refund is under review. Check the status before continuing.",
    "Bir ödeme veya iade inceleniyor. Devam etmeden önce durumunu kontrol edin.",
  ],
  recipient: [
    "Review the recipient and country in your billing profile.",
    "Fatura profilinizdeki alıcıyı ve ülkeyi kontrol edin.",
  ],
  ineligible: [
    "This request is unavailable. Check your account and payment history.",
    "Bu talep kullanılamıyor. Hesabınızı ve ödeme geçmişinizi kontrol edin.",
  ],
  cap: [
    "Check the monthly cap and remaining amount under Auto-recharge.",
    "Otomatik yükleme bölümünden aylık limiti ve kalan tutarı kontrol edin.",
  ],
  method: [
    "Check your default payment method in Billing.",
    "Faturalandırma bölümünden varsayılan ödeme yönteminizi kontrol edin.",
  ],
  operation: [
    "This request conflicts with an earlier one. Check payment history before retrying.",
    "Bu istek önceki bir işlemle çakışıyor. Tekrar denemeden önce ödeme geçmişinizi kontrol edin.",
  ],
  device: [
    "This request is unavailable. Check the account or start again in the CLI.",
    "İstek kullanılamıyor. Hesabı kontrol edin veya CLI üzerinden yeniden başlatın.",
  ],
  throttled: [
    "Too many checks. Wait a minute before trying again.",
    "Çok fazla deneme yaptınız. Bir dakika bekleyin.",
  ],
  delivery: [
    "Delivery is unconfirmed. Enter the code if received, or wait to request a new one.",
    "Gönderim doğrulanamadı. Kod geldiyse girin veya yenisini istemek için bekleyin.",
  ],
  unavailable: [
    "We couldn’t confirm the result. Refresh to check before trying again.",
    "Sonucu doğrulayamadık. Tekrar denemeden önce sayfayı yenileyin.",
  ],
  denied: [
    "Access denied. Check the account and try again.",
    "Erişim reddedildi. Hesabı kontrol edip yeniden deneyin.",
  ],
  recent: [
    "Sign out and back in to link a provider.",
    "Hesap bağlamak için çıkış yapıp tekrar giriş yapın.",
  ],
  "pending-work": [
    "Cancel queued work and reconcile sent requests in this series before closing the case.",
    "İncelemeyi kapatmadan önce bu serideki sırada bekleyen işleri iptal edin ve gönderilen isteklerin sonuçlarını doğrulayın.",
  ],
  conflict: [
    "Something changed. Review the latest details before continuing.",
    "Bilgiler değişti. Devam etmeden önce güncel durumu inceleyin.",
  ],
  code: [
    "That code is invalid or expired. Check your email or request another code.",
    "Kod geçersiz veya süresi dolmuş. E-postanızı kontrol edin ya da yeni kod isteyin.",
  ],
  session: ["Your session ended. Sign in again.", "Oturumunuz sona erdi. Yeniden giriş yapın."],
  wait: [
    "Codes can be requested every 30 seconds. Try again shortly.",
    "30 saniyede bir kod isteyebilirsiniz. Biraz sonra yeniden deneyin.",
  ],
  link: [
    "Sign in by email first. Then link this method in Account.",
    "Önce e-posta ile giriş yapın. Ardından Hesap bölümünden bu yöntemi bağlayın.",
  ],
  invalid: ["Check your entries and try again.", "Bilgileri kontrol edip yeniden deneyin."],
};
export function notice(reason: string, lang: Language) {
  const pair = Object.entries(errors).find(([key]) => key === reason)?.[1] ?? errors.unavailable;
  return pair[lang === "tr" ? 1 : 0];
}
type Action = CustomerAction | StaffAction;
// Dashboard readback has its own lifetime and must not displace an interactive request.
export function readBilling(scope: string, revision: number) {
  return send("account", {
    action: "checkout",
    version: "checkout-1",
    scope,
    revision,
    expected: 1,
    operation: crypto.randomUUID(),
    command: { kind: "read" },
  });
}
async function send(path: "account" | "staff", body: Action) {
  const command = path === "account" ? customerAction.safeParse(body) : staffAction.safeParse(body);
  if (!command.success) throw new Error("invalid");
  const response = await fetch(`/private/v1/${path}`, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(command.data),
    signal: AbortSignal.timeout(8000),
  });
  const data: unknown = await response.json().catch(() => {
    throw new Error("unavailable");
  });
  if (!response.ok) throw new Error(workspaceError.safeParse(data).data?.error ?? "unavailable");
  const input = command.data;
  if (input.action === "view") return data;
  const schema =
    input.action === "campaign" ||
    input.action === "finance" ||
    input.action === "finance-status" ||
    input.action === "inbox" ||
    input.action === "manage" ||
    input.action === "timeline" ||
    input.action === "mail-summary" ||
    input.action === "resolve" ||
    input.action === "save" ||
    input.action === "assign" ||
    input.action === "exercise" ||
    input.action === "catalog" ||
    input.action === "signin"
      ? staffReplies[input.action]
      : customerReplies[input.action];
  const result = schema.safeParse(data);
  if (
    !result.success ||
    (input.action === "campaign" &&
      (!("decisionId" in result.data && "actor" in result.data && "resource" in result.data) ||
        result.data.actor !== input.actor ||
        result.data.resource !== input.resource ||
        result.data.decisionId !== input.decisionId)) ||
    (input.action === "finance-status" &&
      (!(
        "decisionId" in result.data &&
        "actor" in result.data &&
        "resource" in result.data &&
        "kind" in result.data
      ) ||
        result.data.actor !== input.actor ||
        result.data.kind !== input.kind ||
        result.data.resource !== input.resource ||
        result.data.decisionId !== input.decisionId)) ||
    (input.action === "finance" &&
      (input.task.kind === "inspect"
        ? !("order" in result.data) ||
          result.data.order !== input.task.order ||
          ("closed" in result.data && !input.task.includeClosed)
        : !("recorded" in result.data))) ||
    (input.action === "mail-summary" &&
      (!("actor" in result.data) || result.data.actor !== input.actor)) ||
    (input.action === "inbox" &&
      (!("resource" in result.data) || result.data.resource !== input.resource)) ||
    ((input.action === "notices" ||
      input.action === "checkout" ||
      input.action === "activity" ||
      input.action === "support") &&
      (!("scope" in result.data) || result.data.scope !== input.scope)) ||
    (input.action === "decide" &&
      !("approved" in result.data && result.data.approved === input.approve))
  )
    throw new Error("unavailable");
  return result.data;
}
// Start before sending so a slow response can only shorten a server deadline.
export function viewTimer() {
  const start = performance.now();
  const wall = Date.now();
  return () => Math.max(performance.now() - start, Date.now() - wall);
}
function focusTarget(unavailable: boolean, completed: boolean) {
  if (unavailable) return "main [data-retry]";
  return completed ? "main .message" : "main h1";
}
function reportsFailure(action: Action | undefined) {
  return (
    action &&
    [
      "checkout",
      "finance",
      "finance-status",
      "resolve",
      "campaign",
      "manage",
      "timeline",
      "activity",
      "support",
      "inbox",
      "notices",
      "mail-summary",
    ].includes(action.action)
  );
}
function failureReason(e: unknown) {
  if (e instanceof TypeError || e instanceof DOMException) return "unavailable";
  return e instanceof Error ? e.message : "unavailable";
}
function updatesUsage(body: Action | undefined, value: unknown) {
  if (body?.action === "spending") return true;
  if (body?.action === "preferences")
    return (
      !!value &&
      typeof value === "object" &&
      "checkoutEnabled" in value &&
      value.checkoutEnabled === true
    );
  return (
    body?.action === "checkout" &&
    !["read", "document", "return", "checkGrant"].includes(body.command.kind)
  );
}
function sameMembership(action: Extract<Action, { action: "support" }>, view: object | undefined) {
  return (
    view &&
    "scope" in view &&
    view.scope === action.scope &&
    "revision" in view &&
    view.revision === action.revision
  );
}
function isSignIn(result: unknown) {
  return !!result && typeof result === "object" && "signedIn" in result && result.signedIn === true;
}
function pendingCheckout(body: Action, reason: string, readError: unknown) {
  return (
    body.action === "checkout" &&
    reason === "unavailable" &&
    (readError instanceof TypeError ||
      readError instanceof DOMException ||
      (readError instanceof Error && readError.message === "unavailable"))
  );
}
export function useWorkspace<T extends { language?: Language; expires: number }>(
  path: "account" | "staff",
  decode: (value: unknown, previous?: T) => T,
  onSignout?: () => void,
) {
  const [lang, setLang] = useState<Language>(() =>
    new URL(location.href).searchParams.get("lang") === "tr" ? "tr" : "en",
  );
  const [user, setUser] = useState<T | null>();
  // A transient view failure hides account data but does not end the session.
  const [recovering, setRecovering] = useState(false);
  const [elapsed, setElapsed] = useState(viewTimer);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const priorFocus = useRef<HTMLElement | null>(null);
  const priorSection = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (busy || checking) return;
    const prior = priorFocus.current;
    const section = priorSection.current;
    priorSection.current = undefined;
    priorFocus.current = null;
    if (document.activeElement !== document.body) return;
    if (prior?.isConnected) prior.focus({ preventScroll: true });
    if (document.activeElement === document.body && section)
      document.getElementById(section)?.focus();
    if (document.activeElement === document.body)
      document
        .querySelector<HTMLElement>(focusTarget(user === undefined, !!done && path === "staff"))
        ?.focus();
  }, [busy, checking, user, done, path]);
  const last = useRef<T | undefined>(undefined);
  const usageGeneration = useRef(0);
  const [usagePending, setUsagePending] = useState(false);
  useLayoutEffect(() => {
    if (path !== "account") return;
    const invalidate = () => {
      usageGeneration.current++;
      setUsagePending(true);
    };
    window.addEventListener("private-usage", invalidate);
    return () => window.removeEventListener("private-usage", invalidate);
  }, [path]);
  const activeAction = useRef(false);
  const generation = useRef(0);
  const peers = useRef<BroadcastChannel | null>(null);
  const refresh = useCallback(
    async (body?: Action, success = "", read = true, background = false): Promise<unknown> => {
      if (background && activeAction.current) return false;
      activeAction.current = !!body;
      const run = ++generation.current;
      begin();
      function begin() {
        const active = document.activeElement;
        if (active instanceof HTMLElement && active !== document.body) {
          priorFocus.current = active;
          priorSection.current = active.closest<HTMLElement>("[data-return-id]")?.dataset.returnId;
        }
        if (!background) {
          setBusy(true);
          setError("");
          setDone("");
        }
      }
      const current = () => generation.current === run;
      const apply = async () => {
        const epoch = usageGeneration.current;
        const timer = viewTimer();
        const raw = await send(path, { action: "view" });
        if (!current()) return;
        const value = decode(raw, last.current);
        if (path === "account") {
          last.current = value;
          setUsagePending(epoch !== usageGeneration.current);
        }
        setElapsed(() => timer);
        setRecovering(false);
        setUser(value);
        if (value.language) setLang(value.language);
      };
      let signedIn = false;
      function failedReadback(action: Action, reason: string, readError: unknown) {
        if (!current()) return;
        if (pendingCheckout(action, reason, readError)) {
          // Commerce keeps the last details and offers a status check.
          return;
        }
        const signedOut = readError instanceof Error && readError.message === "session";
        last.current = undefined;
        setRecovering(action.action !== "signout" && failureReason(readError) === "unavailable");
        setUser(signedOut ? null : undefined);
        if (signedOut && action.action === "signout") return;
        // A sign-in refusal is expected to leave the browser signed out.
        if (!signedOut || !["login", "verify", "signin"].includes(action.action))
          reason = signedOut ? "session" : "unavailable";
        if (current()) setError(reason);
      }
      async function reconcile(action: Action, reason: string) {
        // A membership conflict precedes support replay. Only a fresh view
        // of the same revision can distinguish a rejected ticket change.
        const message =
          reason === "conflict" && action.action === "support" && action.task.kind !== "read";
        try {
          await apply();
          if (message && !sameMembership(action, last.current)) return { error: "unavailable" };
          if (current() && ["login", "verify", "signin"].includes(action.action)) {
            if (!signedIn) peers.current?.postMessage("reset");
            return signedIn && action.action === "verify" && action.recovery
              ? { signedIn: true }
              : undefined;
          }
        } catch (readError) {
          if (message && failureReason(readError) === "unavailable")
            return { error: "unavailable" };
          failedReadback(action, reason, readError);
          if (
            signedIn &&
            action.action === "verify" &&
            action.recovery &&
            failureReason(readError) === "unavailable"
          )
            return { signedIn: true };
          return message ? { error: "unavailable" } : undefined;
        }
        if (current() && !reportsFailure(action)) setError(reason);
      }
      function handleFailure(reason: string) {
        if (body?.action === "send" && reason === "wait") return { wait: true };
        if (body?.action === "send" && !["invalid", "session", "denied"].includes(reason)) {
          setError("delivery");
          return { unconfirmed: true };
        }
        // A lost reply needs the original message or decision ID. A second unavailable
        // request would tear down the only in-memory copy of that retry.
        if (
          reason === "unavailable" &&
          (body?.action === "notices" ||
            body?.action === "activity" ||
            body?.action === "mail-summary" ||
            body?.action === "inbox" ||
            body?.action === "support" ||
            body?.action === "campaign" ||
            body?.action === "finance-status" ||
            body?.action === "finance" ||
            body?.action === "manage")
        )
          return;
        if (background && !body && reason === "unavailable") return false;
        if (reason === "session") {
          last.current = undefined;
          setRecovering(false);
          setUser(null);
          if (!body) return;
        } else if (!body) {
          last.current = undefined;
          setRecovering(reason === "unavailable");
          setUser(undefined);
        } else if (!["invalid", "code", "link", "recent", "wait"].includes(reason)) {
          return reconcile(body, reason);
        }
        if (current() && (!reportsFailure(body) || reason === "session")) setError(reason);
      }

      function notifyPeers(result: unknown) {
        // The shared cookie already changed, even if this tab's view cannot load.
        signedIn = isSignIn(result);
        if (signedIn) peers.current?.postMessage("reset");
        if (updatesUsage(body, last.current)) peers.current?.postMessage("usage");
      }
      try {
        const result = body ? await send(path, body) : undefined;
        if (!current()) return;
        notifyPeers(result);
        if (read) await apply();
        if (!current()) return;
        if (!background) setDone(success);
        return background ? true : result;
      } catch (e) {
        if (!current()) return;
        const reason = failureReason(e);
        const outcome = await handleFailure(reason);
        // The invoking screen knows which read or decision can safely be retried.
        if (current() && reportsFailure(body)) return outcome ?? { error: reason };
        return outcome;
      } finally {
        if (current()) {
          activeAction.current = false;
          setBusy(false);
          setChecking(false);
        }
      }
    },
    [path, decode],
  );
  useEffect(() => {
    const update = () => {
      void refresh();
    };
    const clear = () => {
      generation.current++;
      last.current = undefined;
      setRecovering(false);
      setUser(undefined);
      setDone("");
      setError("");
      setBusy(true);
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) update();
    };
    update();
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", restore);
    const channel = new BroadcastChannel(path);
    peers.current = channel;
    let timer: number | undefined;
    channel.onmessage = (event) => {
      clearTimeout(timer);
      if (event.data === "usage") {
        // Invalidate funding hints before waiting for the new account view.
        if (path === "account") window.dispatchEvent(new Event("private-usage"));
        const sync = () => {
          if (activeAction.current) timer = window.setTimeout(sync, 250);
          else
            void refresh(undefined, "", true, true).then((ok) => {
              if (ok === true) window.dispatchEvent(new Event("private-checkout"));
            });
        };
        sync();
        return;
      }
      if (event.data === "clear") onSignout?.();
      clear();
      if (event.data === "reset") update();
      else timer = window.setTimeout(update, 18000);
    };
    return () => {
      clearTimeout(timer);
      peers.current = null;
      channel.close();
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", restore);
    };
  }, [refresh, path, onSignout]);
  useEffect(() => {
    if (!user) return;
    const resume = () => {
      if (!document.hidden && !busy) {
        setChecking(true);
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", resume);
    // A valid response can still look expired on a fast client clock.
    const remaining = user.expires - Date.now();
    const delay = remaining > 0 ? remaining : 30000;
    const expiry = busy ? undefined : window.setTimeout(resume, delay);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      clearTimeout(expiry);
    };
  }, [refresh, user, busy]);
  function signout() {
    onSignout?.();
    last.current = undefined;
    setRecovering(false);
    setUser(undefined);
    peers.current?.postMessage("clear");
    void refresh({ action: "signout" }, "", false)
      .then((result) => {
        if (result) setUser(null);
      })
      .finally(() => {
        peers.current?.postMessage("reset");
      });
  }
  useEffect(() => {
    document.documentElement.lang = lang;
    const url = new URL(location.href);
    if (url.searchParams.get("lang") !== lang) {
      url.searchParams.set("lang", lang);
      history.replaceState(history.state, "", url);
    }
    document.title = `Relavium Access · ${path === "account" ? "Portal" : localize(lang === "tr", "Admin", "Yönetim")}`;
  }, [lang, path]);
  return {
    user,
    usagePending,
    recovering,
    elapsed,
    busy,
    checking,
    lang,
    setLang,
    error,
    setError,
    done,
    setDone,
    refresh,
    signout,
  };
}
export function Frame({
  lang,
  checking,
  staff = false,
  retryView,
  user,
  busy,
  error,
  done,
  toggle,
  signout,
  children,
}: Readonly<{
  lang: Language;
  checking: boolean;
  staff?: boolean;
  retryView?: (() => void) | undefined;
  user: unknown;
  busy: boolean;
  error: string;
  done: string;
  toggle: () => void;
  signout: (() => void) | undefined;
  children: ReactNode;
}>) {
  const tr = lang === "tr";
  return (
    <>
      {staff && !!user && (
        <button
          type="button"
          className="skip-work"
          onClick={() => document.querySelector<HTMLElement>("main h1")?.focus()}
        >
          {localize(tr, "Skip to work", "İşlem alanına geç")}
        </button>
      )}
      <header>
        <div className="brand">
          <PortalMark />
          <span>
            Relavium <span className="brand-access">Access</span>
          </span>
          {staff && <strong lang="en">Admin</strong>}
        </div>
        <div className="actions">
          <button
            type="button"
            disabled={busy}
            lang={tr ? "en" : "tr"}
            aria-describedby="language-description"
            onClick={toggle}
          >
            {localize(tr, "Türkçe", "English")}
            <span id="language-description" hidden>
              {localize(tr, "Dili Türkçe yap", "Switch language to English")}
            </span>
          </button>
          {signout && (
            <button type="button" disabled={busy} onClick={signout}>
              {localize(tr, "Sign out", "Çıkış yap")}
            </button>
          )}
        </div>
      </header>
      <main>
        <div className="bar">
          {(!staff || !user) && localize(tr, "Local rehearsal", "Yerel deneme")}
        </div>
        <output className="message" tabIndex={-1}>
          {busy ? localize(tr, "Checking…", "Kontrol ediliyor…") : done}
        </output>
        {error && (
          <p className="error" role="alert">
            {notice(error, lang)}
          </p>
        )}
        {error && !busy && user === undefined && (
          <button data-retry type="button" onClick={retryView ?? (() => location.reload())}>
            {localize(tr, "Check status", "Durumu kontrol et")}
          </button>
        )}
        <div hidden={checking} aria-busy={busy}>
          {children}
        </div>
      </main>
    </>
  );
}
