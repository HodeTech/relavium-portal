import {
  capability,
  reason,
  role as roleSchema,
  type StaffAction,
  type StaffChange,
  type StaffView,
  staffView,
} from "@portal/contracts/staff";
import { Frame, useWorkspace } from "@portal/ui/private";
import { useEffect, useRef, useState } from "react";

import { Catalog } from "./catalog.tsx";

const alerts = {
  normal: ["Below target.", "Hedefin altında."],
  approaching: ["Approaching target.", "Hedefe yaklaşıldı."],
  reached: ["Target reached.", "Hedefe ulaşıldı."],
  exceeded: ["Target exceeded.", "Hedef aşıldı."],
};
function usd(parts: number, tr: boolean) {
  return new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 6,
  }).format(parts / 24000000);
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
      <h2>{tr ? "Roller ve izinler" : "Roles and permissions"}</h2>
      <label>
        {tr ? "Rol" : "Role"}
        <select
          disabled={busy || dirty}
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setDirty(false);
          }}
        >
          <option value="">{tr ? "Yeni rol" : "New role"}</option>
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
          const label = String(data.get("label")).trim();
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
          {tr ? "Rol adı" : "Role name"}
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
              ? tr
                ? "Bu rol adı zaten kullanılıyor."
                : "This role name is already in use."
              : tr
                ? "Harf, sayı, boşluk, nokta, alt çizgi veya kısa çizgi kullanın."
                : "Use letters, numbers, spaces, periods, underscores or hyphens."}
          </p>
        )}
        <fieldset>
          <legend>{tr ? "Tek tek izinler" : "Individual permissions"}</legend>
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
          {tr
            ? "Değişiklikler bu rolü taşıyan herkes için hemen uygulanır."
            : "Changes immediately affect every assignee of this role."}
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
            {tr ? "Rolü kaydet" : "Save role"}
          </button>
          {dirty && (
            <button type="reset" disabled={busy}>
              {tr ? "Düzenlemeleri geri al" : "Discard changes"}
            </button>
          )}
        </div>
      </form>
      {current && (
        <fieldset>
          <legend>{tr ? "Rol ataması" : "Role assignment"}</legend>
          <p id="saved-permissions">
            {tr ? "Kayıtlı izinler" : "Saved permissions"} ·{" "}
            {current.permissions.map((key) => labels[key][tr ? 1 : 0]).join(", ") ||
              (tr ? "Yok" : "None")}
          </p>
          {dirty && (
            <p role="status">
              {tr
                ? "Önce rolü kaydedin veya düzenlemeleri geri alın."
                : "Save the role or discard changes before assigning."}
            </p>
          )}
          <label>
            {tr ? "Personel" : "Staff member"}
            <select value={person} disabled={busy} onChange={(e) => setPerson(e.target.value)}>
              {user.staff.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id}
                  {item.active ? "" : tr ? " (devre dışı)" : " (inactive)"}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr ? "Kapsam" : "Scope"}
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
              ? tr
                ? "Atamayı kaldır"
                : "Remove assignment"
              : tr
                ? "Rolü ata"
                : "Assign role"}
          </button>
        </fieldset>
      )}
    </>
  );
}
function decode(data: unknown) {
  return staffView.parse(data);
}
function Console({
  user,
  elapsed,
  tr,
  busy,
  refresh,
  clearStatus,
}: Readonly<{
  user: StaffView;
  tr: boolean;
  busy: boolean;
  refresh: (body?: StaffAction, message?: string) => Promise<unknown>;
  elapsed: () => number;
  clearStatus: () => void;
}>) {
  const [why, setWhy] = useState("");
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
        ? tr
          ? "İzin doğrulandı. Gerçek işlem yapılmadı."
          : "Permission confirmed. No live action taken."
        : tr
          ? "Yetkiler güncellendi."
          : "Access updated.",
    );
  };
  return (
    <section onChangeCapture={clearStatus}>
      <h1 tabIndex={-1}>{tr ? "Personel erişimi" : "Staff access"}</h1>
      <p>
        {user.actor} · {tr ? "Yetki sürümü" : "Access revision"} {user.revision}
      </p>
      <button type="button" disabled={busy} onClick={() => void refresh()}>
        {tr ? "Yenile" : "Refresh"}
      </button>
      <label>
        {tr ? "İşlem gerekçesi" : "Reason for action"}
        <select value={why} required disabled={busy} onChange={(e) => setWhy(e.target.value)}>
          <option value="">{tr ? "Gerekçe seçin" : "Choose a reason"}</option>
          {reason.options.map((value) => (
            <option key={value} value={value}>
              {reasons[value][index]}
            </option>
          ))}
        </select>
      </label>
      {user.budget && (
        <section>
          <h2>{tr ? "Free maliyeti" : "Free costs"}</h2>
          <p>
            {new Date(user.budget.asOf).toLocaleString(tr ? "tr-TR" : "en-US", {
              timeZone: "UTC",
              dateStyle: "medium",
              timeStyle: "short",
            })}{" "}
            UTC · {usd(user.budget.sums.free, tr)} / {usd(user.budget.target, tr)} ·{" "}
            {tr ? "Ay sonu tahmini" : "Projected"} {usd(user.budget.projected, tr)}
          </p>
          <p role="status">
            {alerts[user.budget.alert][index]}{" "}
            {tr ? "Kayıt ve kullanım açık kalır." : "Sign-up and access remain open."}
          </p>
          <p>
            {tr ? "Abonelik" : "Subscription"} {usd(user.budget.sums.subscription, tr)} ·{" "}
            {tr ? "Satın alınan" : "Purchased"} {usd(user.budget.sums.purchased, tr)} ·{" "}
            {tr ? "Hediye" : "Goodwill"} {usd(user.budget.sums.goodwill, tr)} ·{" "}
            {tr ? "Promosyon" : "Promotion"} {usd(user.budget.sums.promotion, tr)}
          </p>
          {user.budget.previous.map((m) => (
            <p key={m.month}>
              {m.month} · {usd(m.parts, tr)} ·{" "}
              {
                alerts[
                  m.parts > 12000000000
                    ? "exceeded"
                    : m.parts === 12000000000
                      ? "reached"
                      : "approaching"
                ][index]
              }
            </p>
          ))}
          {user.budget.incidents.map((item) => (
            <section key={item.incident}>
              <h3>
                {tr ? "Tekrarlanan istekler" : "Repeated requests"} · {item.incident}
              </h3>
              <p>
                {item.scope} · {tr ? "Olay anındaki risk" : "Exposure at review"}{" "}
                {usd(item.atRisk * 24, tr)} · {tr ? "Şu anda bekleyen" : "Currently held"}{" "}
                {usd(item.pending * 24, tr)}
                <br />
                {tr ? "İlgili denemeler" : "Attempts"} · {item.evidence.join(", ")}
              </p>
              <p>
                {tr
                  ? "İstekleri ve bekleyen işlemleri doğrulayın. Onay bu hesabı yeniden açar."
                  : "Verify requests and outstanding work. Confirmation resumes this account."}
              </p>
              {(["false-positive", "loop-stopped"] as const).map((reason) => (
                <button
                  disabled={busy}
                  aria-label={`${reason === "false-positive" ? (tr ? "Yanlış alarm" : "False positive") : tr ? "Döngü durduruldu" : "Loop stopped"} · ${item.scope}`}
                  key={reason}
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        `${tr ? "Erişimi yeniden aç" : "Restore access"} · ${item.scope} · ${item.incident} · ${reason === "false-positive" ? (tr ? "Yanlış alarm" : "False positive") : tr ? "Döngü durduruldu" : "Loop stopped"}`,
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
                        tr ? "İnceleme tamamlandı." : "Review completed.",
                      );
                  }}
                >
                  {reason === "false-positive"
                    ? tr
                      ? "Yanlış alarm"
                      : "False positive"
                    : tr
                      ? "Döngü durduruldu"
                      : "Loop stopped"}
                </button>
              ))}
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
              tr ? "Katalog kararı kaydedildi." : "Catalog decision recorded.",
            );
          }}
        />
      )}
      {user.owner && <Editor user={user} busy={busy || !why} send={send} tr={tr} />}
      <h2>{tr ? "İzin kontrolü" : "Check a permission"}</h2>
      <p>
        {tr
          ? "Bu deneme yalnızca izin kararını kaydeder. Ödeme veya yayın yapılmaz."
          : "This rehearsal records an access decision only. It cannot issue payments or publish changes."}
      </p>
      {!user.resources.length && <p>{tr ? "Atanmış erişim yok." : "No assigned access."}</p>}
      {user.resources.map((row) => (
        <fieldset key={row.id}>
          <legend>{row.label}</legend>
          <div className="actions">
            {capability.options.map((permission) => (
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
  const state = useWorkspace("staff", decode);
  const { user, lang, busy, setLang, refresh, signout, setDone } = state;
  const tr = lang === "tr";
  return (
    <Frame
      {...state}
      staff
      toggle={() => {
        setDone("");
        setLang(tr ? "en" : "tr");
      }}
      signout={user ? signout : undefined}
    >
      {user === null && (
        <section className="login">
          <h1 tabIndex={-1}>{tr ? "Personel girişi" : "Staff sign-in"}</h1>
          <p>
            {tr
              ? "Yalnızca yerel personel kimliği ve kullanıcı doğrulamalı geçiş anahtarı denemesi."
              : "Local staff identity and user-verified passkey simulation only."}
          </p>
          <button
            disabled={busy}
            type="button"
            className="primary"
            onClick={() => void refresh({ action: "signin" })}
          >
            {tr ? "Geçiş anahtarı ile giriş yap" : "Sign in with passkey"}
          </button>
        </section>
      )}
      {user && (
        <Console
          elapsed={state.elapsed}
          key={`${user.actor}-${user.revision}`}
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
