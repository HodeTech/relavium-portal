import {
  capability,
  reason,
  role as roleSchema,
  type StaffAction,
  type StaffChange,
  type StaffView,
  staffView,
} from "@portal/contracts/staff";
import type { InboxAction } from "@portal/contracts/support";
import { localize } from "@portal/ui/localize";
import { MailSummary } from "@portal/ui/mail";
import { Frame, useWorkspace } from "@portal/ui/private";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { CampaignDesk, type PendingDecision } from "./campaign-desk.tsx";
import { Catalog } from "./catalog.tsx";
import { FinancialDesk } from "./finance.tsx";
import { Inbox } from "./inbox.tsx";
import { Management, useDecisions } from "./management.tsx";
import { Operations } from "./operations.tsx";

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
const labels = {
  "catalog.review": ["Review catalog", "Kataloğu incele"],
  "catalog.publish": ["Publish catalog", "Kataloğu yayınla"],
  support: ["Handle support", "Destek ver"],
  "payment.read": ["Read payments", "Ödemeleri görüntüle"],
  refund: ["Approve refund", "İadeyi onayla"],
  correction: ["Correct usage", "Kullanımı düzelt"],
  goodwill: ["Grant credit", "Kredi tanımla"],
  "subscription.edit": ["Edit subscription", "Aboneliği düzenle"],
  "plan.edit": ["Edit plan", "Planı düzenle"],
  suspension: ["Suspend account", "Hesabı askıya al"],
  "campaign.edit": ["Edit campaign", "Kampanyayı düzenle"],
  "campaign.publish": ["Publish campaigns", "Kampanyaları yayınla"],
  "campaign.expense": ["Record campaign expense", "Kampanya gideri gir"],
  report: ["Read reports", "Raporları görüntüle"],
};
const reasons = {
  "access-review": ["Access review", "Erişim incelemesi"],
  "case-review": ["Case review", "Vaka incelemesi"],
  training: ["Training", "Eğitim"],
};
type Operation =
  | Omit<Extract<StaffChange, { action: "assign" }>, "actor" | "operation" | "reason" | "revision">
  | { action: "save"; role: StaffView["roles"][number] }
  | { action: "exercise"; resource: string; permission: (typeof capability.options)[number] };
type Props = Readonly<{
  user: StaffView;
  busy: boolean;
  tr: boolean;
  send: (command: Operation) => void;
}>;
function Editor({ user, busy, tr, send }: Props) {
  const [role, setRole] = useState("");
  const [dirty, setDirty] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [issue, setIssue] = useState<"duplicate" | "invalid">();
  const [person, setPerson] = useState(user.staff[0]?.id ?? "");
  const [resource, setResource] = useState(user.resources[0]?.id ?? "");
  const current = user.roles.find((item) => item.id === role);
  const assignees = user.assignments.filter((item) => item.role === role);
  const active = user.staff.find((item) => item.id === person)?.active;
  const assigned = user.assignments.some(
    (item) => item.role === role && item.staff === person && item.resource === resource,
  );
  return (
    <>
      <h2>{localize(tr, "Roles and permissions", "Roller ve izinler")}</h2>
      <label>
        {localize(tr, "Role", "Rol")}
        <select
          disabled={busy || dirty}
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setDirty(false);
          }}
        >
          <option value="">{localize(tr, "New role", "Yeni rol")}</option>
          {user.roles.map((row) => (
            <option key={row.id} value={row.id}>
              {row.label}
            </option>
          ))}
        </select>
      </label>
      <form
        key={role}
        onChange={() => setDirty(true)}
        onReset={() => {
          setDirty(false);
          setIssue(undefined);
          input.current?.focus();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const value = data.get("label");
          const label = typeof value === "string" ? value.trim() : "";
          const invalid = !roleSchema.shape.label.safeParse(label).success;
          const duplicate = user.roles.some(
            (r) => r.id !== role && r.label.toLowerCase() === label.toLowerCase(),
          );
          if (invalid || duplicate) {
            setIssue(invalid ? "invalid" : "duplicate");
            input.current?.focus();
            return;
          }
          send({
            action: "save",
            role: {
              id: current?.id ?? crypto.randomUUID(),
              label,
              permissions: capability.options.filter((item) => data.has(item)),
            },
          });
        }}
      >
        <label>
          {localize(tr, "Role name", "Rol adı")}
          <input
            name="label"
            ref={input}
            aria-invalid={!!issue}
            aria-describedby={issue ? "role-issue" : undefined}
            onChange={() => setIssue(undefined)}
            required
            maxLength={48}
            defaultValue={current?.label}
            disabled={busy}
          />
        </label>
        {issue && (
          <p role="alert" className="error" id="role-issue">
            {issue === "duplicate"
              ? localize(tr, "This role name is already in use.", "Bu rol adı zaten kullanılıyor.")
              : localize(
                  tr,
                  "Use letters, numbers, spaces, periods, underscores or hyphens.",
                  "Harf, sayı, boşluk, nokta, alt çizgi veya kısa çizgi kullanın.",
                )}
          </p>
        )}
        <fieldset>
          <legend>{localize(tr, "Individual permissions", "Tek tek izinler")}</legend>
          {capability.options.map((item) => (
            <label className="permission" key={item}>
              <input
                type="checkbox"
                name={item}
                disabled={busy}
                defaultChecked={current?.permissions.includes(item)}
              />
              {labels[item][tr ? 1 : 0]}
            </label>
          ))}
        </fieldset>
        <p>
          {localize(
            tr,
            "Changes immediately affect every assignee of this role.",
            "Değişiklikler bu rolü taşıyan herkes için hemen uygulanır.",
          )}
        </p>
        {assignees.length > 0 && (
          <ul>
            {assignees.map((item) => (
              <li key={item.staff + item.resource}>
                {item.staff} · {user.resources.find((row) => row.id === item.resource)?.label}
              </li>
            ))}
          </ul>
        )}
        <div className="actions">
          <button className="primary" type="submit" disabled={busy || !dirty}>
            {localize(tr, "Save role", "Rolü kaydet")}
          </button>
          {dirty && (
            <button type="reset" disabled={busy}>
              {localize(tr, "Discard changes", "Düzenlemeleri geri al")}
            </button>
          )}
        </div>
      </form>
      {current && (
        <fieldset>
          <legend>{localize(tr, "Role assignment", "Rol ataması")}</legend>
          <p id="saved-permissions">
            {localize(tr, "Saved permissions", "Kayıtlı izinler")} ·{" "}
            {current.permissions.map((key) => labels[key][tr ? 1 : 0]).join(", ") ||
              localize(tr, "None", "Yok")}
          </p>
          {dirty && (
            <p>
              <output>
                {localize(
                  tr,
                  "Save the role or discard changes before assigning.",
                  "Önce rolü kaydedin veya düzenlemeleri geri alın.",
                )}
              </output>
            </p>
          )}
          <label>
            {localize(tr, "Staff member", "Personel")}
            <select value={person} disabled={busy} onChange={(e) => setPerson(e.target.value)}>
              {user.staff.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id}
                  {item.active ? "" : localize(tr, " (inactive)", " (devre dışı)")}
                </option>
              ))}
            </select>
          </label>
          <label>
            {localize(tr, "Scope", "Kapsam")}
            <select value={resource} disabled={busy} onChange={(e) => setResource(e.target.value)}>
              {user.resources.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-describedby="saved-permissions"
            disabled={busy || dirty || !person || !resource || (!active && !assigned)}
            onClick={() =>
              send({ action: "assign", staff: person, role, resource, enabled: !assigned })
            }
          >
            {assigned
              ? localize(tr, "Remove assignment", "Atamayı kaldır")
              : localize(tr, "Assign role", "Rolü ata")}
          </button>
        </fieldset>
      )}
    </>
  );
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
  campaignUnavailable: boolean;
}>;
type PendingInbox = Readonly<{
  retry: InboxAction | undefined;
  setRetry: (action: InboxAction | undefined) => void;
}>;
function StaffSession(props: ConsoleProps & PendingCampaign) {
  const decisions = useDecisions();
  const { user, tr } = props;
  const [retry, setRetry] = useState<InboxAction>();
  const [acknowledged, setAcknowledged] = useState(user.revision);
  const permitted = retry && user.queue?.some((q) => q.resource === retry.resource);
  useEffect(() => {
    if (retry && !permitted) setRetry(undefined);
  }, [retry, permitted]);
  return (
    <>
      <div aria-live="polite">
        {acknowledged !== user.revision && (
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
      <Console
        key={user.revision}
        {...props}
        decisions={decisions}
        retry={permitted ? retry : undefined}
        setRetry={setRetry}
      />
    </>
  );
}
function Console({
  user,
  elapsed,
  tr,
  busy,
  refresh,
  clearStatus,
  decisions,
  retry,
  setRetry,
  pendingCampaign,
  setPendingCampaign,
  campaignUnavailable,
}: ConsoleProps &
  PendingCampaign &
  PendingInbox &
  Readonly<{ decisions: ReturnType<typeof useDecisions> }>) {
  const [changes, setChanges] = useState(0);
  const [reviewVersion, setReviewVersion] = useState(0);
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
  const [why, setWhy] = useState<string>(retry?.reason ?? "");
  useEffect(() => {
    if (busy || !user.budget) return;
    const delay = user.budget.end - user.budget.asOf - elapsed();
    const timer = window.setTimeout(
      () => void refresh(),
      Math.min(2147483647, Math.max(200, delay)),
    );
    return () => window.clearTimeout(timer);
  }, [busy, user.budget, elapsed, refresh]);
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
  const campaign = user.resources.find((r) => r.id === user.campaignResource);
  const cost = (parts: number) => budget && usd(parts, tr, budget.partsPerUSD);
  return (
    <section onChangeCapture={clearStatus}>
      <h1 tabIndex={-1}>{localize(tr, "Staff access", "Personel erişimi")}</h1>
      <p>
        {user.actor} · {localize(tr, "Access revision", "Yetki sürümü")} {user.revision}
      </p>
      <button type="button" disabled={busy} onClick={() => void update()}>
        {localize(tr, "Refresh", "Yenile")}
      </button>
      <label>
        {localize(tr, "Reason for action", "İşlem gerekçesi")}
        <select
          value={why}
          required
          disabled={busy}
          onChange={(e) => {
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
      {campaignUnavailable ? (
        <p role="alert">
          {localize(
            tr,
            "Campaign access could not be verified. Refresh to check permissions.",
            "Kampanya erişimi doğrulanamadı. Yetkileri kontrol etmek için sayfayı yenileyin.",
          )}
        </p>
      ) : (
        <CampaignDesk
          key={`${why}-${campaign?.id}-${campaign?.permissions.toSorted().join(",")}`}
          user={user}
          busy={busy}
          tr={tr}
          why={reason.safeParse(why).data}
          refresh={refresh}
          pending={pendingCampaign}
          remember={setPendingCampaign}
        />
      )}
      <Operations
        key={`reports-${why}-${changes}`}
        user={user}
        tr={tr}
        busy={busy}
        refresh={refresh}
        why={reason.safeParse(why).data}
      />
      {budget && (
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
            <section key={item.incident}>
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
                        );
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
      {user.catalog && (
        <Catalog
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
      {user.owner && (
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
      {user.owner && <Editor user={user} busy={busy || !why} send={send} tr={tr} />}
      <Management
        reviewVersion={reviewVersion}
        decisions={decisions}
        user={user}
        busy={busy}
        tr={tr}
        refresh={update}
        why={reason.safeParse(why).data}
      />
      <FinancialDesk
        user={user}
        tr={tr}
        busy={busy}
        refresh={update}
        why={reason.safeParse(why).data}
      />
      <h2>{localize(tr, "Check a permission", "İzin kontrolü")}</h2>
      <p>
        {localize(
          tr,
          "These checks record permission decisions. They do not trigger financial actions or publish changes.",
          "Bu kontroller yetki kararını kaydeder. Finansal işlem veya yayın başlatmaz.",
        )}
      </p>
      {!user.resources.length && (
        <p>{localize(tr, "No assigned access.", "Atanmış erişim yok.")}</p>
      )}
      {user.resources.map((row) => (
        <fieldset key={row.id}>
          <legend>{row.label}</legend>
          <div className="actions">
            {capability.options
              .filter(
                (permission) =>
                  !permission.startsWith("campaign.") ||
                  (!campaignUnavailable && row.id === user.campaignResource),
              )
              .map((permission) => (
                <button
                  type="button"
                  key={permission}
                  disabled={busy || !why || !row.permissions.includes(permission)}
                  onClick={() => send({ action: "exercise", resource: row.id, permission })}
                >
                  {labels[permission][index]}
                </button>
              ))}
          </div>
        </fieldset>
      ))}
    </section>
  );
}
export function Admin() {
  // A missing view or expired session does not settle a submitted decision.
  const [pendingCampaign, setPendingCampaign] = useState<PendingDecision>();
  const forget = useCallback(() => setPendingCampaign(undefined), []);
  const state = useWorkspace("staff", decode, forget);
  const { user, lang, busy, setLang, refresh, signout, setDone } = state;
  const tr = lang === "tr";
  useEffect(() => {
    if (user && pendingCampaign && pendingCampaign.action.actor !== user.actor) forget();
  }, [user, pendingCampaign, forget]);
  // Revocation can come from a different operator on a different device.
  // Keep the submitted decision across a failed check, but hide details until
  // a successful read supplies a new view timer.
  const delegated = user && !user.owner && (!!user.queue?.length || !!user.campaignResource);
  const [unverified, setUnverified] = useState<() => number>();
  const revalidate = useEffectEvent(async () => {
    if (busy || document.hidden) return;
    const ok = await refresh(undefined, "", true, true);
    if (ok === false && user?.campaignResource) setUnverified(() => state.elapsed);
  });
  useEffect(() => {
    if (!delegated) return;
    const timer = window.setInterval(() => void revalidate(), 30000);
    return () => window.clearInterval(timer);
  }, [delegated]);
  return (
    <Frame
      {...state}
      staff
      retryView={pendingCampaign ? () => void refresh() : undefined}
      toggle={() => {
        setDone("");
        setLang(tr ? "en" : "tr");
      }}
      signout={user || pendingCampaign ? signout : undefined}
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
            onClick={() => void refresh({ action: "signin" })}
          >
            {localize(tr, "Sign in with passkey", "Geçiş anahtarı ile giriş yap")}
          </button>
        </section>
      )}
      {user && (
        <StaffSession
          elapsed={state.elapsed}
          key={user.actor}
          pendingCampaign={
            pendingCampaign?.action.actor === user.actor ? pendingCampaign : undefined
          }
          setPendingCampaign={setPendingCampaign}
          campaignUnavailable={unverified === state.elapsed}
          user={user}
          tr={tr}
          busy={busy}
          refresh={refresh}
          clearStatus={() => setDone("")}
        />
      )}
    </Frame>
  );
}
