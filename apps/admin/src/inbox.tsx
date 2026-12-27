import { workspaceError } from "@portal/contracts/access";
import type { StaffAction, StaffView } from "@portal/contracts/staff";
import {
  type InboxAction,
  type InboxReply,
  inboxAction,
  inboxReply,
} from "@portal/contracts/support";
import { localize } from "@portal/ui/localize";
import { useLayoutEffect, useRef, useState } from "react";
import { Operations } from "./operations.tsx";
import "./inbox.css";

type Props = Readonly<{
  user: StaffView;
  busy: boolean;
  tr: boolean;
  why: InboxAction["reason"] | undefined;
  refresh: (input?: StaffAction, message?: string, read?: boolean) => Promise<unknown>;
}>;
type Ticket = InboxReply["tickets"][number];
type Task = InboxAction["task"];
type Send = (task: Task) => void;
type Draft = { reply: string; note: string; order: string };
const blank: Draft = { reply: "", note: "", order: "" };
const stateLabels = {
  open: ["Open", "Açık"],
  waiting: ["Waiting for customer", "Müşteri yanıtı bekleniyor"],
  resolved: ["Resolved", "Çözüldü"],
};
const topicLabels = {
  account: ["Account access", "Hesap erişimi"],
  billing: ["Billing and payments", "Faturalar ve ödemeler"],
  subscription: ["Subscription and refunds", "Abonelik ve iadeler"],
  usage: ["Usage limits", "Kullanım limitleri"],
  technical: ["Technical issue", "Teknik sorun"],
  feedback: ["Feedback", "Geri bildirim"],
};
function date(at: number, tr: boolean) {
  return new Date(at).toLocaleString(tr ? "tr-TR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "long",
  });
}
function label(ticket: Ticket, tr: boolean) {
  const lang = tr ? 1 : 0;
  return [
    topicLabels[ticket.topic][lang],
    stateLabels[ticket.state][lang],
    ticket.id.slice(0, 8),
  ].join(" · ");
}
type ThreadProps = Readonly<{
  ticket: Ticket;
  tr: boolean;
  busy: boolean;
  view: InboxReply;
  send: Send;
  draft: Draft;
  edit: (draft: Draft) => void;
}>;
function Handling({ ticket, view, busy, tr, send }: ThreadProps) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const [state, setState] = useState(ticket.state);
  const [agent, setAgent] = useState(ticket.assignee ?? "");
  const target = { ticket: ticket.id, expected: ticket.version };
  return (
    <div className="inbox-actions">
      <div>
        <label>
          {t("Assigned to", "Atanan kişi")}
          <select
            name="agent"
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            disabled={busy}
          >
            <option value="">{t("Unassigned", "Atanmamış")}</option>
            {ticket.assignee && !view.agents.includes(ticket.assignee) && (
              <option value={ticket.assignee} disabled>
                {ticket.assignee}
              </option>
            )}
            {view.agents.map((a) => (
              <option value={a} key={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy || agent === (ticket.assignee ?? "")}
          onClick={() => send({ ...target, kind: "assign", assignee: agent || null })}
        >
          {t("Save assignment", "Atamayı kaydet")}
        </button>
      </div>
      <div>
        <label>
          {t("Request status", "Talep durumu")}
          <select
            name="status"
            value={state}
            onChange={(e) => setState(e.target.value as Ticket["state"])}
            disabled={busy}
          >
            {Object.entries(stateLabels).map(([key, labels]) => (
              <option key={key} value={key}>
                {labels[tr ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy || state === ticket.state}
          onClick={() => send({ ...target, kind: "status", state })}
        >
          {t("Update status", "Durumu güncelle")}
        </button>
      </div>
    </div>
  );
}
function Compose({ ticket, view, busy, tr, send, draft, edit }: ThreadProps) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const target = { ticket: ticket.id, expected: ticket.version };
  const order = view.orders.includes(draft.order) ? draft.order : "";
  return (
    <>
      <p id="inbox-guidance">
        {t(
          "Omit keys, codes, prompts, model responses and payment details. Assignment grants no refund authority.",
          "Anahtar, kod, istem, model yanıtı ve ödeme bilgilerini eklemeyin. Atama iade yetkisi vermez.",
        )}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send({
            ...target,
            kind: "reply",
            body: draft.reply,
            refund: !!order,
            ...(!ticket.payment && order ? { order } : {}),
          });
        }}
      >
        <label>
          {t("Reply to customer", "Müşteriye yanıt")}
          <textarea
            aria-describedby="inbox-guidance"
            name="reply"
            value={draft.reply}
            onChange={(e) => edit({ ...draft, reply: e.target.value })}
            rows={3}
            disabled={busy}
            maxLength={1200}
            required
          />
        </label>
        {ticket.payment && view.orders.includes(ticket.payment) && (
          <label className="permission">
            <input
              type="checkbox"
              name="refund"
              disabled={busy}
              checked={order === ticket.payment}
              onChange={(e) =>
                edit({ ...draft, order: e.target.checked ? (ticket.payment ?? "") : "" })
              }
            />
            {t("Include refund link", "İade bağlantısı ekle")}
          </label>
        )}
        {!ticket.payment && view.orders.length > 0 && (
          <label>
            {t(
              "Refund link for subscription order (optional)",
              "Abonelik siparişi için iade bağlantısı (isteğe bağlı)",
            )}
            <select
              name="order"
              disabled={busy}
              value={order}
              onChange={(e) => edit({ ...draft, order: e.target.value })}
            >
              <option value="">{t("No refund link", "İade bağlantısı yok")}</option>
              {view.orders.map((id) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
        )}
        <button type="submit" disabled={busy}>
          {t("Send reply", "Yanıt gönder")}
        </button>
      </form>
      <form
        className="inbox-note"
        onSubmit={(e) => {
          e.preventDefault();
          send({
            ...target,
            kind: "note",
            body: draft.note,
          });
        }}
      >
        <label>
          {t("Internal note · staff only", "İç not · yalnızca personel")}
          <textarea
            aria-describedby="inbox-guidance"
            name="note"
            value={draft.note}
            onChange={(e) => edit({ ...draft, note: e.target.value })}
            rows={3}
            disabled={busy}
            maxLength={1200}
            required
          />
        </label>
        <button type="submit" disabled={busy}>
          {t("Add internal note", "İç not ekle")}
        </button>
      </form>
    </>
  );
}
function Thread(props: ThreadProps) {
  const { ticket, view, busy, tr, send } = props;
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (view.selected) heading.current?.focus();
  }, [view]);
  const labels = {
    staff: t("Staff", "Personel"),
    email: t("Customer · email", "Müşteri · e-posta"),
    portal: t("Customer · portal", "Müşteri · portal"),
  };
  const delivery = {
    pending: t("Email pending", "E-posta beklemede"),
    captured: t("Email captured locally", "E-posta yerel olarak kaydedildi"),
    blocked: t("Email blocked", "E-posta engellendi"),
  };
  return (
    <div className="inbox-thread">
      <h3 ref={heading} tabIndex={-1}>
        {label(ticket, tr)}
      </h3>
      {ticket.payment && (
        <p>
          {t("Order", "Sipariş")} · {ticket.payment}
        </p>
      )}
      {ticket.usage && (
        <p>
          {t("Usage reference", "Kullanım kodu")} · {ticket.usage}
        </p>
      )}
      {!view.historical && <Handling key={`assignment-${ticket.version}`} {...props} />}
      <div className="actions">
        {view.before && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              send({ kind: "read", ticket: ticket.id, before: view.before ?? undefined })
            }
          >
            {t("Earlier messages", "Önceki mesajlar")}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => send({ kind: "read", ticket: ticket.id })}
        >
          {t("Latest messages", "Son mesajlar")}
        </button>
      </div>
      {view.messages.map((m) => (
        <article key={m.ordinal} className={m.note ? "inbox-note" : undefined}>
          <strong>{m.note ? t("Internal note", "İç not") : labels[m.source]}</strong> {m.author} ·{" "}
          <small>{date(m.at, tr)}</small>
          <p dir="auto">{m.body}</p>
          {m.refund && (
            <small>
              {t("Refund link included", "İade bağlantısı eklendi")} · {m.order}
            </small>
          )}
          {m.mail && <small>{delivery[m.mail]}</small>}
        </article>
      ))}
      {!view.historical && <Compose {...props} />}
    </div>
  );
}
function Tickets({
  view,
  offset,
  locked,
  tr,
  send,
}: Readonly<{ view: InboxReply; offset: number; locked: boolean; tr: boolean; send: Send }>) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  return (
    <div className="inbox-cases">
      {!view.tickets.length && <p>{t("No requests.", "Talep yok.")}</p>}
      {view.tickets.map((ticket) => (
        <button
          type="button"
          key={ticket.id}
          disabled={locked}
          aria-pressed={ticket.id === view.selected?.id}
          onClick={() => send({ kind: "read", ticket: ticket.id })}
        >
          {label(ticket, tr)} · {ticket.assignee ?? t("Unassigned", "Atanmamış")} ·{" "}
          {date(ticket.updated, tr)}
        </button>
      ))}
      <div className="actions">
        {offset > 0 && (
          <button
            type="button"
            disabled={locked}
            onClick={() => send({ kind: "read", offset: offset - 10 })}
          >
            {t("Newer requests", "Daha yeni talepler")}
          </button>
        )}
        {view.more && (
          <button
            type="button"
            disabled={locked}
            onClick={() => send({ kind: "read", offset: offset + 10 })}
          >
            {t("Older requests", "Daha eski talepler")}
          </button>
        )}
      </div>
    </div>
  );
}
function checkedResult(result: unknown, input: InboxAction) {
  const data = inboxReply.safeParse(result).data;
  if (!data || data.resource !== input.resource) return;
  const { task } = input;
  if (task.ticket && task.ticket !== data.selected?.id) return;
  if (task.kind === "read" && task.snapshot && task.snapshot !== data.snapshot) return;
  return data;
}
function Desk({ user, busy, tr, why, refresh, resource }: Props & { resource: string }) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  // A successful staff refresh invalidates this conversation, even when
  // actor and policy revision stay the same. Never display a past result.
  const [readback, setReadback] = useState<{
    owner: StaffView;
    data: InboxReply;
    offset: number;
    saved: boolean;
  }>();
  const current = readback?.owner === user ? readback : undefined;
  const view = current?.data;
  const offset = current?.offset ?? 0;
  const [drafts, setDrafts] = useState(() => new Map<string, Draft>());
  const [retry, setRetry] = useState<InboxAction>();
  const [error, setError] = useState("");
  const locked = busy || !!retry;
  function edit(ticket: string, update: Partial<Draft>) {
    setDrafts((previous) => {
      const copy = new Map(previous);
      const next = { ...(previous.get(ticket) ?? blank), ...update };
      if (next.note || next.reply || next.order) copy.set(ticket, next);
      else copy.delete(ticket);
      return copy;
    });
  }
  async function invoke(input: InboxAction) {
    if (busy || !why) return;
    setError("");
    const parsed = inboxAction.safeParse(input);
    if (!parsed.success) {
      setError(
        t(
          "Check the message length and remove hidden characters.",
          "Mesaj uzunluğunu kontrol edin ve gizli karakterleri kaldırın.",
        ),
      );
      return;
    }
    const result = await refresh(parsed.data, "", false);
    const data = checkedResult(result, input);
    const task = input.task;
    setRetry(undefined);
    if (!data) {
      setReadback(undefined);
      const reason = workspaceError.safeParse(result).data?.error;
      if (task.kind !== "read" && (!reason || reason === "unavailable")) {
        setRetry(input);
        setError(
          t(
            "Result unconfirmed. Check this action before continuing.",
            "Sonuç doğrulanmadı. Devam etmeden önce işlemi kontrol edin.",
          ),
        );
      } else
        setError(
          t(
            "Review access and reload the latest request.",
            "Erişimi kontrol edin ve talebi yeniden yükleyin.",
          ),
        );
      return;
    }
    // A private note, status or assignment must not discard a public
    // draft or carry its contents into the other form.
    if (task.kind === "reply") edit(task.ticket, { reply: "", order: "" });
    if (task.kind === "note") edit(task.ticket, { note: "" });
    if (data.selected) {
      const order = drafts.get(data.selected.id)?.order;
      if (order && !data.orders.includes(order)) edit(data.selected.id, { order: "" });
    }
    setReadback({
      owner: user,
      data,
      offset: task.kind === "read" ? (task.offset ?? 0) : 0,
      saved: task.kind !== "read",
    });
  }
  function send(task: Task) {
    if (!why || locked) return;
    if (task.kind === "read") {
      const page = task.ticket ? offset : (task.offset ?? 0);
      if (page > 0 && !view) return;
      task = { ...task, offset: page, ...(page > 0 && view ? { snapshot: view.snapshot } : {}) };
    }
    void invoke({
      action: "inbox",
      resource,
      reason: why,
      actor: user.actor,
      revision: user.revision,
      messageId: crypto.randomUUID(),
      task,
    });
  }
  return (
    <>
      <button type="button" disabled={locked || !why} onClick={() => send({ kind: "read" })}>
        {t("Load inbox", "Gelen kutusunu yükle")}
      </button>
      {error && <p role="alert">{error}</p>}
      {retry && (
        <button type="button" disabled={busy} onClick={() => void invoke(retry)}>
          {t("Check inbox action", "Destek işlemini kontrol et")}
        </button>
      )}
      {current?.saved && !error && !busy && (
        <p role="status">{t("Request updated.", "Talep güncellendi.")}</p>
      )}
      {view && <Tickets view={view} offset={offset} locked={locked} tr={tr} send={send} />}
      {view?.selected && (
        <Thread
          key={view.selected.id}
          view={view}
          ticket={view.selected}
          send={send}
          draft={drafts.get(view.selected.id) ?? blank}
          edit={(draft) => {
            if (view.selected) edit(view.selected.id, draft);
          }}
          tr={tr}
          busy={locked}
        />
      )}
    </>
  );
}
export function Inbox(props: Props) {
  const { user, busy, tr, why } = props;
  const [selection, setSelection] = useState("");
  const [limit, setLimit] = useState(8);
  const accounts = new Set(user.accounts);
  const allowed = user.resources.filter(
    (r) => accounts.has(r.id) && r.permissions.includes("support"),
  );
  const labels = new Map(allowed.map((row) => [row.id, row.label]));
  const queue = (user.queue ?? []).filter((item) => labels.has(item.resource));
  const active = new Set(queue.map((item) => item.resource));
  const candidates = allowed.filter((row) => active.has(row.id));
  if (!candidates.length) return null;
  const row = candidates.find((r) => r.id === selection);
  const pending = queue.filter((item) => item.open > 0 || item.waiting > 0);
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  return (
    <section className="inbox">
      <h2>{localize(tr, "Support inbox", "Destek kutusu")}</h2>
      <p>
        {t(
          "Unresolved requests at last refresh, newest first.",
          "Son yenilemede açık kalan talepler, en yeniden en eskiye.",
        )}
      </p>
      <button type="button" disabled={busy} onClick={() => void props.refresh()}>
        {t("Refresh queue", "Sırayı yenile")}
      </button>
      <div className="inbox-queue">
        {pending.length === 0 && <p>{t("No pending requests.", "Bekleyen talep yok.")}</p>}
        {pending.slice(0, limit).map((item) => (
          <button
            type="button"
            key={item.resource}
            disabled={busy || !why}
            aria-pressed={item.resource === row?.id}
            onClick={() => setSelection(item.resource)}
          >
            <strong>{labels.get(item.resource)}</strong>
            <span>
              {t("Open", "Açık")} · {item.open} / {t("Waiting", "Bekleyen")} · {item.waiting}
            </span>
            <span>
              {t("Assigned to me", "Bana atanan")} · {item.assigned}
            </span>
            <small>{date(item.updated, tr)}</small>
          </button>
        ))}
      </div>
      {limit < pending.length && (
        <button type="button" disabled={busy} onClick={() => setLimit((n) => n + 8)}>
          {t("More pending accounts", "Diğer bekleyen hesaplar")}
        </button>
      )}
      <label>
        {localize(tr, "Support account", "Destek hesabı")}
        <select
          name="customer"
          disabled={busy || !why}
          value={row?.id ?? ""}
          onChange={(e) => setSelection(e.target.value)}
        >
          <option value="">{localize(tr, "Select an account", "Hesap seçin")}</option>
          {candidates.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      {!why && (
        <small>
          {localize(tr, "Select a reason above first.", "Önce yukarıdan bir gerekçe seçin.")}
        </small>
      )}
      {row && (
        <Desk
          {...props}
          key={[row.id, user.actor, user.revision, why].join("/")}
          resource={row.id}
        />
      )}
      {row && (row.permissions.includes("payment.read") || row.permissions.includes("report")) && (
        <Operations key={`ops-${row.id}`} only={row.id} {...props} />
      )}
    </section>
  );
}
