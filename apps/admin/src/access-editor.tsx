import {
  capability,
  type Manage,
  role as roleSchema,
  type StaffChange,
  type StaffView,
} from "@portal/contracts/staff";
import { localize } from "@portal/ui/localize";
import { useLayoutEffect, useRef, useState } from "react";
import { reasonLabel } from "./management-reason.ts";
import "./access-editor.css";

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
export type Operation =
  | Omit<Extract<StaffChange, { action: "assign" }>, "actor" | "operation" | "reason" | "revision">
  | { action: "save"; role: StaffView["roles"][number] }
  | { action: "exercise"; resource: string; permission: (typeof capability.options)[number] };
type Props = Readonly<{
  user: StaffView;
  busy: boolean;
  tr: boolean;
  why: Manage["reason"] | undefined;
  send: (command: Operation) => void;
}>;
export function Editor({ user, busy, tr, send, why }: Props) {
  const [review, stage] = useState<Change>();
  const purpose = useRef(why);
  useLayoutEffect(() => {
    if (purpose.current !== why) stage(undefined);
    purpose.current = why;
  }, [why]);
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
      {review && why && (
        <Review
          change={review}
          user={user}
          tr={tr}
          why={why}
          busy={busy}
          cancel={() => stage(undefined)}
          confirm={() => {
            stage(undefined);
            send(review);
          }}
        />
      )}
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
        data-unsaved={dirty}
        data-dirty={dirty || undefined}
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
          stage({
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
              stage({ action: "assign", staff: person, role, resource, enabled: !assigned })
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
type Change = Exclude<Operation, { action: "exercise" }>;
type Permission = (typeof capability.options)[number];
function Review({
  change,
  user,
  tr,
  why,
  busy,
  cancel,
  confirm,
}: Readonly<{
  change: Change;
  user: StaffView;
  tr: boolean;
  why: Manage["reason"];
  busy: boolean;
  cancel: () => void;
  confirm: () => void;
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const id = change.action === "save" ? change.role.id : change.role;
  const old = user.roles.find((r) => r.id === id);
  const after = change.action === "save" ? change.role : old;
  const targets =
    change.action === "assign" ? [change] : user.assignments.filter((a) => a.role === id);
  const before = old?.permissions ?? [];
  const next = after?.permissions ?? [];
  const list = (items: Permission[]) =>
    items.map((p) => labels[p][tr ? 1 : 0]).join(", ") || t("None", "Yok");
  const added =
    change.action === "assign"
      ? change.enabled
        ? next
        : []
      : next.filter((p) => !before.includes(p));
  const removed =
    change.action === "assign"
      ? change.enabled
        ? []
        : before
      : before.filter((p) => !next.includes(p));
  const title =
    change.action === "save"
      ? t("Review role", "Rolü inceleyin")
      : change.enabled
        ? t("Review assignment", "Atamayı inceleyin")
        : t("Review removal", "Atamanın kaldırılmasını inceleyin");
  return (
    <dialog ref={dialog} className="access-review" aria-labelledby="access-title" onCancel={cancel}>
      <h2 id="access-title">{title}</h2>
      <p>
        {reasonLabel(why, tr)} · {old && old.label !== after?.label && <>{old.label} → </>}
        <strong>{after?.label}</strong>
      </p>
      <p>
        {t("Added to this role or assignment", "Bu role veya atamaya eklenenler")} · {list(added)}
      </p>
      <p>
        {t("Removed from this role or assignment", "Bu rolden veya atamadan kaldırılanlar")} ·{" "}
        {list(removed)}
      </p>
      {targets.length > 0 && (
        <>
          <strong>{t("Affected staff and scope", "Etkilenen personel ve kapsam")}</strong>
          <ul>
            {targets.map((row) => (
              <li key={row.staff + row.resource}>
                {row.staff} · {user.resources.find((r) => r.id === row.resource)?.label} ·{" "}
                <code>{row.resource}</code>
              </li>
            ))}
          </ul>
        </>
      )}
      <p>
        {t(
          "Changes apply immediately. Permissions from other roles remain in place.",
          "Değişiklikler hemen uygulanır. Diğer rollerden gelen izinler korunur.",
        )}
      </p>
      <div className="actions">
        <button type="button" onClick={cancel}>
          {t("Go back", "Geri dön")}
        </button>
        <button type="button" className="primary" disabled={busy} onClick={confirm}>
          {t("Confirm access change", "Yetki değişikliğini onayla")}
        </button>
      </div>
    </dialog>
  );
}

export function PermissionCheck({ user, tr, busy, why, send }: Props) {
  const [scope, select] = useState(user.resources[0]?.id ?? "");
  const [selected, setSelected] = useState("");
  const row = user.resources.find((r) => r.id === scope);
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  if (!row)
    return (
      <p>
        {t("No assigned access.", "Atanmış erişim yok.")}{" "}
        {t(
          "Ask the owner to assign a role and scope.",
          "Platform sahibinden rol ve kapsam atamasını isteyin.",
        )}
      </p>
    );
  const available = (p: Permission) =>
    row.permissions.includes(p) && (!p.startsWith("campaign.") || user.campaignResource === row.id);
  const permission = capability.options.find((p) => p === selected && available(p));
  return (
    <fieldset className="permission-check">
      <legend>{t("Test permissions", "İzinleri sınayın")}</legend>
      <p>
        {t(
          "This check records a permission decision only. It cannot change access, move money or publish changes.",
          "Bu sınama yalnızca yetki kararını kaydeder. Erişimi değiştirmez, ödeme yapmaz veya değişiklik yayınlamaz.",
        )}
      </p>
      <label>
        {t("Test scope", "Sınama kapsamı")}
        <select
          disabled={busy}
          value={row.id}
          onChange={(e) => {
            select(e.target.value);
            setSelected("");
          }}
        >
          {user.resources.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label} · {r.id.slice(0, 8)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("Permission to test", "Sınanacak izin")}
        <select
          value={permission ?? ""}
          disabled={busy}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">{t("Choose a permission", "Bir izin seçin")}</option>
          {capability.options.map((p) => (
            <option key={p} value={p} disabled={!available(p)}>
              {labels[p][tr ? 1 : 0]}
            </option>
          ))}
        </select>
      </label>
      {permission && (
        <p>
          {row.label} · <code>{row.id}</code> · {labels[permission][tr ? 1 : 0]}
        </p>
      )}
      {permission === "catalog.publish" && !row.permissions.includes("catalog.review") && (
        <p>
          {t(
            "Catalog review is also required to open the desk.",
            "Masayı açmak için katalog inceleme izni de gerekir.",
          )}
        </p>
      )}
      <button
        type="button"
        disabled={busy || !why || !permission}
        onClick={() => permission && send({ action: "exercise", resource: row.id, permission })}
      >
        {t("Check permission", "İzni kontrol et")}
      </button>
    </fieldset>
  );
}
