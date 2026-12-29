import { workspaceError } from "@portal/contracts/access";
import { reason, type StaffAction, type StaffView, staffView } from "@portal/contracts/staff";
import type { InboxAction } from "@portal/contracts/support";
import { sansLicense } from "@portal/ui/fonts";
import { localize } from "@portal/ui/localize";
import { MailSummary } from "@portal/ui/mail";
import { mayLeave } from "@portal/ui/navigation";
import { Frame, notice, useWorkspace } from "@portal/ui/private";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { Editor, type Operation, PermissionCheck } from "./access-editor.tsx";
import { CampaignDesk, canRetry, type PendingDecision } from "./campaign-desk.tsx";
import { Catalog } from "./catalog.tsx";
import { FinancialDesk, useFinance } from "./finance.tsx";
import { Inbox } from "./inbox.tsx";
import { Management, useDecisions } from "./management.tsx";
import { reasons } from "./management-reason.ts";
import { Operations } from "./operations.tsx";
import { accounts, label, Overview, type Task, TaskMenu, useTask } from "./staff-navigation.tsx";

const alerts = {
  normal: ["Below target.", "Hedefin altında."],
  approaching: ["Approaching target.", "Hedefe yaklaşıldı."],
  reached: ["Target reached.", "Hedefe ulaşıldı."],
  exceeded: ["Target exceeded.", "Hedef aşıldı."],
};
function alertLevel(parts: number, target: number) {
  if (parts > target) return "exceeded";
  return parts === target ? "reached" : "approaching";
}
function usd(parts: number, tr: boolean, perUSD: number) {
  return new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 8,
  }).format(parts / perUSD);
}
function decode(data: unknown) {
  return staffView.parse(data);
}
type ConsoleProps = Readonly<{
  user: StaffView;
  tr: boolean;
  busy: boolean;
  refresh: (body?: StaffAction, message?: string, read?: boolean) => Promise<unknown>;
  elapsed: () => number;
  clearStatus: () => void;
}>;
type PendingCampaign = Readonly<{
  pendingCampaign: PendingDecision | undefined;
  setPendingCampaign: (value: PendingDecision | undefined) => void;
}>;
type PendingInbox = Readonly<{
  retry: InboxAction | undefined;
  setRetry: (action: InboxAction, pending: boolean) => void;
}>;
type Pending = PendingCampaign &
  PendingInbox &
  Readonly<{
    decisions: ReturnType<typeof useDecisions>;
    recovery: ReturnType<typeof useFinance>;
  }>;
function StaffSession(props: ConsoleProps & Pending) {
  const { user, tr } = props;
  const { busy, refresh, elapsed } = props;
  useEffect(() => {
    if (busy || !user.budget) return;
    const delay = user.budget.end - user.budget.asOf - elapsed();
    const timer = window.setTimeout(
      () => void refresh(),
      Math.min(2147483647, Math.max(200, delay)),
    );
    return () => window.clearTimeout(timer);
  }, [busy, user.budget, elapsed, refresh]);
  const [acknowledged, setAcknowledged] = useState(user.revision);
  return (
    <>
      <div aria-live="polite">
        {acknowledged !== user.revision && user.resources.length > 0 && (
          <p>
            {localize(
              tr,
              "Access changed. Unsent drafts and staged changes were cleared. Reload the account to review current permissions.",
              "Yetkiler değişti. Gönderilmemiş taslaklar ve onay bekleyen değişiklikler temizlendi. Güncel yetkileri görmek için hesabı yeniden yükleyin.",
            )}
            <button type="button" onClick={() => setAcknowledged(user.revision)}>
              {localize(tr, "Dismiss", "Kapat")}
            </button>
          </p>
        )}
      </div>
      <Workspace key={user.revision} {...props} />
    </>
  );
}
function Workspace(props: ConsoleProps & Pending) {
  const { user, tr, busy, retry, recovery, decisions, pendingCampaign, clearStatus } = props;
  const nav = useTask(user, busy, tr, clearStatus);
  const { area, title, pages } = nav;
  const [refreshed, setRefreshed] = useState(0);
  const pending = new Set<Task>();
  if (retry) pending.add("inbox");
  if (recovery.pending.length) pending.add("accounts");
  for (const { item } of decisions.items)
    pending.add(item.resource === user.planResource ? "plans" : "accounts");
  if (pendingCampaign) pending.add("campaigns");
  return (
    <>
      <div className={pages.length ? "staff-grid" : "staff-empty"}>
        {pages.length > 0 && <TaskMenu nav={nav} pending={pending} />}
        <div className="desk">
          <div className="desk-head">
            <div>
              <small>
                {localize(tr, "Local rehearsal", "Yerel deneme")} · {user.actor} ·{" "}
                {localize(tr, "Access revision", "Yetki sürümü")} {user.revision}
              </small>
              <h1 ref={title} data-area={area ?? "empty"} tabIndex={-1}>
                {label(area, tr)}
              </h1>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (
                  (area === "catalog" ||
                    area === "accounts" ||
                    area === "plans" ||
                    area === "campaigns") &&
                  !mayLeave(tr)
                )
                  return;
                setRefreshed((n) => n + 1);
                void props.refresh();
              }}
            >
              {localize(tr, "Refresh", "Yenile")}
            </button>
          </div>
          {!area && (
            <p>
              {localize(
                tr,
                "Ask the platform owner to assign a role and scope. Refresh after access changes.",
                "Platform sahibinden rol ve kapsam atamasını isteyin. Erişim değiştiğinde yenileyin.",
              )}
            </p>
          )}
          {area === "work" && <Overview nav={nav} user={user} pending={pending} />}
          {area && area !== "work" && (
            <Console
              refreshed={refreshed}
              key={
                area === "campaigns"
                  ? `${area}-${user.resources
                      .find((r) => r.id === user.campaignResource)
                      ?.permissions.toSorted()
                      .join(",")}`
                  : area
              }
              area={area}
              {...props}
            />
          )}
        </div>
      </div>
      <footer>
        <details>
          <summary>{localize(tr, "Typeface license", "Yazı tipi lisansı")}</summary>
          <pre>{sansLicense}</pre>
        </details>
      </footer>
    </>
  );
}
function Console({
  refreshed,
  area,
  user,
  elapsed,
  tr,
  busy,
  refresh,
  clearStatus,
  decisions,
  recovery,
  retry,
  setRetry,
  pendingCampaign,
  setPendingCampaign,
}: ConsoleProps & Pending & { readonly area: Task; readonly refreshed: number }) {
  const [selected, select] = useState("");
  const [order, setOrder] = useState<{ refreshed: number; resource: string; order: string }>();
  const [incidentError, setIncidentError] = useState<{
    refreshed: number;
    id: string;
    message: string;
  }>();
  const failureAlert = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (incidentError) failureAlert.current?.focus();
  }, [incidentError]);
  const targets = accounts(user);
  const plan = user.resources.find(
    (r) => r.id === user.planResource && r.permissions.includes("plan.edit"),
  );
  if (plan && !targets.some((r) => r.id === plan.id)) targets.push(plan);
  const target = area === "plans" ? plan : targets.find((r) => r.id === selected);
  function choose(id: string) {
    if (id !== selected && !mayLeave(tr)) return false;
    setOrder(undefined);
    select(id);
    return true;
  }
  const [edits, setChanges] = useState(0);
  const changes = edits + refreshed;
  const [reviews, setReviewVersion] = useState(0);
  const reviewVersion = reviews + refreshed;
  const update: typeof refresh = (body, message, read) => {
    const reviewChanged = !body || (body.action === "finance" && body.task.kind !== "inspect");
    if (reviewChanged) setReviewVersion((n) => n + 1);
    if (
      reviewChanged ||
      (body.action === "manage" && !["subscription", "terms", "access"].includes(body.task.kind))
    )
      setChanges((n) => n + 1);
    return refresh(body, message, read);
  };
  const campaign = user.resources.find((r) => r.id === user.campaignResource);
  const [why, setWhy] = useState<string>(
    area === "inbox"
      ? (retry?.reason ?? "")
      : area === "campaigns" && canRetry(pendingCampaign, user.actor, campaign)
        ? (pendingCampaign?.action.reason ?? "")
        : "",
  );
  const index = tr ? 1 : 0;
  const send = (command: Operation) => {
    const result = reason.safeParse(why);
    if (!result.success) return;
    void refresh(
      {
        ...command,
        actor: user.actor,
        reason: result.data,
        revision: user.revision,
        operation: crypto.randomUUID(),
      },
      command.action === "exercise"
        ? localize(
            tr,
            "Permission confirmed. No live action taken.",
            "İzin doğrulandı. Gerçek işlem yapılmadı.",
          )
        : localize(tr, "Access updated.", "Yetkiler güncellendi."),
    );
  };
  const budget = user.budget;
  const cost = (parts: number) => budget && usd(parts, tr, budget.partsPerUSD);
  return (
    <div className="desk-content" onChangeCapture={clearStatus}>
      {area !== "reports" && (
        <div className="purpose">
          <label>
            {localize(tr, "Reason for action", "İşlem gerekçesi")}
            <select
              value={why}
              required
              disabled={busy}
              onChange={(e) => {
                if (["campaigns", "accounts", "plans", "catalog"].includes(area) && !mayLeave(tr))
                  return;
                setOrder(undefined);
                setWhy(e.target.value);
                setChanges((n) => n + 1);
              }}
            >
              <option value="">{localize(tr, "Choose a reason", "Gerekçe seçin")}</option>
              {reason.options.map((value) => (
                <option key={value} value={value}>
                  {reasons[value][index]}
                </option>
              ))}
            </select>
          </label>
          {why === "training" && (
            <p role="status" className="warn">
              {target?.id && target.id === user.planResource
                ? localize(
                    tr,
                    "Training records a reason. Approved changes apply across the pilot.",
                    "Eğitim yalnızca işlem gerekçesidir. Onaylanan değişiklikler tüm pilot için geçerlidir.",
                  )
                : localize(
                    tr,
                    "Training is an audit reason. Confirmed changes affect this test account.",
                    "Eğitim bir denetim gerekçesidir. Onayladığınız değişiklikler bu test hesabını etkiler.",
                  )}
            </p>
          )}
        </div>
      )}
      {area === "inbox" && (
        <Inbox
          changes={changes}
          retry={retry}
          setRetry={setRetry}
          user={user}
          tr={tr}
          busy={busy}
          refresh={update}
          why={reason.safeParse(why).data}
        />
      )}
      {area === "campaigns" && (
        <CampaignDesk
          key={`${refreshed}-${why}-${campaign?.id}-${campaign?.permissions.toSorted().join(",")}`}
          user={user}
          busy={busy}
          tr={tr}
          why={reason.safeParse(why).data}
          refresh={refresh}
          pending={pendingCampaign}
          remember={setPendingCampaign}
        />
      )}
      {area === "accounts" && targets.length > 0 && (
        <label>
          {localize(tr, "Change target", "İşlem hedefi")}
          <select disabled={busy} value={target?.id ?? ""} onChange={(e) => choose(e.target.value)}>
            <option value="">{localize(tr, "Select target", "Hedef seçin")}</option>
            {targets.map((row) => (
              <option value={row.id} key={row.id}>
                {row.id === user.planResource
                  ? localize(tr, "Plan terms · simulation", "Plan koşulları · simülasyon")
                  : targets.some((other) => other.id !== row.id && other.label === row.label)
                    ? `${row.label} · ${row.id}`
                    : row.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {target && (
        <p className="target" aria-live="polite">
          {target.label} · <code>{target.id}</code>
        </p>
      )}
      {area === "accounts" && (
        <Operations
          target={target?.id ?? ""}
          choose={choose}
          inspect={(value) => setOrder({ ...value, refreshed })}
          key={`reports-${why}-${changes}`}
          user={user}
          tr={tr}
          busy={busy}
          refresh={refresh}
          why={reason.safeParse(why).data}
        />
      )}
      {(area === "accounts" || area === "plans") && (
        <Management
          target={target?.id ?? ""}
          reviewVersion={reviewVersion}
          decisions={decisions}
          user={user}
          busy={busy}
          tr={tr}
          refresh={update}
          why={reason.safeParse(why).data}
        />
      )}
      {area === "accounts" && (
        <FinancialDesk
          key={refreshed}
          recovery={recovery}
          target={target?.id ?? ""}
          inspect={order?.refreshed === refreshed ? order : undefined}
          user={user}
          tr={tr}
          busy={busy}
          refresh={update}
          why={reason.safeParse(why).data}
        />
      )}
      {area === "reports" && budget && (
        <section>
          <h2>{localize(tr, "Provider costs", "Sağlayıcı maliyetleri")}</h2>
          <p>
            {new Date(budget.asOf).toLocaleString(tr ? "tr-TR" : "en-US", {
              timeZone: "UTC",
              dateStyle: "medium",
              timeStyle: "short",
            })}{" "}
            UTC · Free {cost(budget.sums.free)} / {cost(budget.target)}
            {budget.asOf - budget.start >= 86400000 && (
              <>
                {" "}
                · {localize(tr, "Projected", "Ay sonu tahmini")} {cost(budget.projected)}
              </>
            )}
          </p>
          <p>
            <output>
              {alerts[budget.alert][index]}{" "}
              {localize(tr, "Sign-up and access remain open.", "Kayıt ve kullanım açık kalır.")}
            </output>
          </p>
          <p>
            {localize(tr, "Subscription", "Abonelik")} {cost(budget.sums.subscription)} ·{" "}
            {localize(tr, "Purchased", "Satın alınan")} {cost(budget.sums.purchased)} ·{" "}
            {localize(tr, "Goodwill", "Hediye")} {cost(budget.sums.goodwill)} ·{" "}
            {localize(tr, "Promotion", "Promosyon")} {cost(budget.sums.promotion)}
          </p>
          {budget.previous.map((m) => (
            <p key={m.month}>
              {new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString(tr ? "tr-TR" : "en-US", {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })}{" "}
              · {cost(m.parts)} · {alerts[alertLevel(m.parts, budget.target)][index]}
            </p>
          ))}
          {budget.incidents.map((item) => (
            <section className="incident" key={item.incident}>
              <h3>
                {localize(tr, "Repeated requests", "Tekrarlanan istekler")} ·{" "}
                {item.label ?? item.scope}
              </h3>
              <p>
                {localize(tr, "Case", "Olay")} · {item.incident}
                <br />
                {item.scope} · {localize(tr, "Exposure at review", "Olay anındaki risk")}{" "}
                {cost(item.atRisk * 24)} · {localize(tr, "Currently held", "Şu anda bekleyen")}{" "}
                {cost(item.pending * 24)}
                <br />
                {localize(tr, "Attempts", "İlgili denemeler")} ·{" "}
                {item.evidence.map((id) => (
                  <code key={id}>{id} </code>
                ))}
              </p>
              <p>
                {localize(
                  tr,
                  "Verify requests and outstanding work. Confirmation clears only this pause. No request is retried.",
                  "İstekleri ve bekleyen işlemleri doğrulayın. Onay yalnızca bu duraklatmayı kaldırır. İstekler tekrarlanmaz.",
                )}
              </p>
              {incidentError?.refreshed === refreshed && incidentError.id === item.incident && (
                <p role="alert" className="error" tabIndex={-1} ref={failureAlert}>
                  {notice(incidentError.message, tr ? "tr" : "en")}{" "}
                  {localize(
                    tr,
                    "Ask the operations owner to check these attempts. Refresh the report before reviewing again.",
                    "Bu denemeleri operasyon sorumlusuyla kontrol edin. Tekrar incelemeden önce raporu yenileyin.",
                  )}
                </p>
              )}
              <div className="actions">
                {(["false-positive", "loop-stopped"] as const).map((reason) => (
                  <button
                    disabled={busy}
                    aria-label={`${reason === "false-positive" ? localize(tr, "False positive", "Yanlış alarm") : localize(tr, "Loop stopped", "Döngü durduruldu")} · ${item.scope}`}
                    key={reason}
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          `${localize(tr, "Clear this pause without resending work", "Duraklatmayı kaldır. İstekler tekrarlanmaz")} · ${item.scope} · ${item.incident} · ${reason === "false-positive" ? localize(tr, "False positive", "Yanlış alarm") : localize(tr, "Loop stopped", "Döngü durduruldu")}`,
                        )
                      )
                        void refresh(
                          {
                            action: "resolve",
                            decision: crypto.randomUUID(),
                            actor: user.actor,
                            revision: user.revision,
                            scope: item.scope,
                            incident: item.incident,
                            reason,
                          },
                          localize(tr, "Review completed.", "İnceleme tamamlandı."),
                        ).then((outcome) => {
                          const failure = workspaceError.safeParse(outcome).data;
                          setIncidentError(
                            failure
                              ? {
                                  refreshed,
                                  id: item.incident,
                                  message: failure.error,
                                }
                              : undefined,
                          );
                        });
                    }}
                  >
                    {reason === "false-positive"
                      ? localize(tr, "False positive", "Yanlış alarm")
                      : localize(tr, "Loop stopped", "Döngü durduruldu")}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </section>
      )}
      {area === "catalog" && user.catalog && (
        <Catalog
          key={`${refreshed}/${why}`}
          elapsed={elapsed}
          scope={
            user.resources.find((r) => r.id === user.catalog?.resource)?.label ??
            user.catalog.resource
          }
          needsReason={!why}
          data={user.catalog}
          tr={tr}
          busy={busy || !why}
          send={(decision) => {
            const result = reason.safeParse(why);
            if (!result.success || !user.catalog) return;
            const { resource, source, version } = user.catalog;
            void refresh(
              {
                action: "catalog",
                actor: user.actor,
                operation: crypto.randomUUID(),
                reason: result.data,
                revision: user.revision,
                resource,
                source,
                version,
                decision,
              },
              localize(tr, "Catalog decision recorded.", "Katalog kararı kaydedildi."),
            );
          }}
        />
      )}
      {area === "reports" && user.owner && (
        <MailSummary
          key={`${user.actor}/${user.revision}`}
          owner
          busy={busy}
          tr={tr}
          read={() =>
            refresh(
              { action: "mail-summary", actor: user.actor, revision: user.revision },
              "",
              false,
            )
          }
        />
      )}
      {area === "roles" && user.owner && (
        <Editor
          why={reason.safeParse(why).data}
          user={user}
          busy={busy || !why}
          send={send}
          tr={tr}
        />
      )}
      {area === "checks" && (
        <PermissionCheck
          user={user}
          busy={busy}
          tr={tr}
          why={reason.safeParse(why).data}
          send={send}
        />
      )}
    </div>
  );
}
export function Admin() {
  // A missing view or expired session does not settle a submitted decision.
  const [pendingCampaign, setPendingCampaign] = useState<PendingDecision>();
  const [retries, setRetries] = useState<InboxAction[]>([]);
  function setRetry(action: InboxAction, pending: boolean) {
    setRetries((list) => {
      const rest = list.filter((item) => item.messageId !== action.messageId);
      return pending ? [...rest, action] : rest;
    });
  }
  const clearPending = useRef<() => void>(() => {});
  const forget = useCallback(() => {
    history.replaceState(null, "", location.pathname + location.search);
    setPendingCampaign(undefined);
    setRetries([]);
    clearPending.current();
  }, []);
  const state = useWorkspace("staff", decode, forget);
  const { user, lang, busy, setLang, refresh, signout, setDone } = state;
  const tr = lang === "tr";
  const decisions = useDecisions(user);
  const recovery = useFinance(user);
  useLayoutEffect(() => {
    clearPending.current = () => {
      decisions.clear();
      recovery.clear();
    };
  }, [decisions.clear, recovery.clear]);
  const retry = retries.find(
    (retry) =>
      user?.actor === retry.actor &&
      user.accounts?.includes(retry.resource) &&
      user.queue?.some((q) => q.resource === retry.resource) &&
      user.resources.some((r) => r.id === retry.resource && r.permissions.includes("support")),
  );
  useEffect(() => {
    if (user && retries.some((item) => user.actor !== item.actor))
      setRetries((list) => list.filter((item) => item.actor === user.actor));
  }, [user, retries]);
  useEffect(() => {
    if (user && pendingCampaign && pendingCampaign.action.actor !== user.actor)
      setPendingCampaign(undefined);
  }, [user, pendingCampaign]);
  // Revocation can come from a different operator on a different device.
  // Keep the submitted decision across a failed check, but hide details until
  // a successful read supplies a new view timer.
  const delegated = user && !user.owner;
  const [unverified, setUnverified] = useState<() => number>();
  const revalidate = useEffectEvent(async () => {
    if (busy || document.hidden) return;
    const ok = await refresh(undefined, "", true, true);
    if (ok === false) setUnverified(() => state.elapsed);
  });
  useEffect(() => {
    if (!delegated) return;
    const timer = window.setInterval(() => void revalidate(), 30000);
    return () => window.clearInterval(timer);
  }, [delegated]);
  return (
    <Frame
      {...state}
      error={
        user && !user.resources.length && ["denied", "conflict"].includes(state.error)
          ? ""
          : state.error
      }
      staff
      retryView={() => void refresh()}
      toggle={() => {
        setDone("");
        setLang(tr ? "en" : "tr");
      }}
      signout={user || pendingCampaign || retries.length || state.recovering ? signout : undefined}
    >
      {user === null && (
        <section className="login">
          <h1 tabIndex={-1}>{localize(tr, "Staff sign-in", "Personel girişi")}</h1>
          <p>
            {localize(
              tr,
              "Local staff identity and user-verified passkey simulation only.",
              "Yalnızca yerel personel kimliği ve kullanıcı doğrulamalı geçiş anahtarı denemesi.",
            )}
          </p>
          <button
            disabled={busy}
            type="button"
            className="primary"
            onClick={() => {
              history.replaceState(null, "", location.pathname + location.search);
              void refresh({ action: "signin" });
            }}
          >
            {localize(tr, "Sign in with passkey", "Geçiş anahtarı ile giriş yap")}
          </button>
        </section>
      )}
      {user && unverified === state.elapsed && (
        <section>
          <h1 tabIndex={-1}>{localize(tr, "Check access", "Erişimi kontrol edin")}</h1>
          <p role="alert">
            {localize(
              tr,
              "Could not verify your permissions. Refresh to continue.",
              "Yetkileriniz doğrulanamadı. Devam etmek için yenileyin.",
            )}
          </p>
          <button type="button" disabled={busy} onClick={() => void refresh()}>
            {localize(tr, "Refresh", "Yenile")}
          </button>
        </section>
      )}
      {user && unverified !== state.elapsed && (
        <StaffSession
          decisions={decisions}
          recovery={recovery}
          retry={retry}
          setRetry={setRetry}
          elapsed={state.elapsed}
          key={user.actor}
          pendingCampaign={
            pendingCampaign?.action.actor === user.actor ? pendingCampaign : undefined
          }
          setPendingCampaign={setPendingCampaign}
          user={user}
          tr={tr}
          busy={busy}
          refresh={refresh}
          clearStatus={() => {
            setDone("");
            state.setError("");
          }}
        />
      )}
    </Frame>
  );
}
