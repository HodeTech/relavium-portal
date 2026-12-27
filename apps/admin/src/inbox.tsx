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
  refresh: (input: StaffAction, message: string, read: boolean) => Promise<unknown>;
}>;
type Ticket = InboxReply["tickets"][number];
type Task = InboxAction["task"];
type Send = (task: Task) => void;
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
function Compose({ ticket, busy, tr, send }: ThreadProps) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const target = { ticket: ticket.id, expected: ticket.version };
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
          const data = new FormData(e.currentTarget);
          send({
            ...target,
            kind: "reply",
            body: String(data.get("reply")),
            refund: data.has("refund"),
          });
        }}
      >
        <label>
          {t("Reply to customer", "Müşteriye yanıt")}
          <textarea
            aria-describedby="inbox-guidance"
            name="reply"
            rows={3}
            disabled={busy}
            maxLength={1200}
            required
          />
        </label>
        {ticket.payment && (
          <label className="permission">
            <input type="checkbox" name="refund" disabled={busy} />
            {t("Include refund link", "İade bağlantısı ekle")}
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
            body: String(new FormData(e.currentTarget).get("note")),
          });
        }}
      >
        <label>
          {t("Internal note · staff only", "İç not · yalnızca personel")}
          <textarea
            aria-describedby="inbox-guidance"
            name="note"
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
      <Handling key={`assignment-${ticket.version}`} {...props} />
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
          {m.refund && <small>{t("Refund link included", "İade bağlantısı eklendi")}</small>}
        </article>
      ))}
      <Compose key={`actions-${ticket.version}`} {...props} />
    </div>
  );
}
function Desk({ user, busy, tr, why, refresh, resource }: Props & { resource: string }) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const [view, setView] = useState<InboxReply>();
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState<InboxAction>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const locked = busy || !!retry;
  async function invoke(input: InboxAction) {
    if (busy || !why) return;
    setError("");
    setSaved(false);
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
    const data = inboxReply.safeParse(result).data;
    const task = input.task;
    setRetry(undefined);
    if (!data || data.resource !== resource || (task.ticket && task.ticket !== data.selected?.id)) {
      setView(undefined);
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
    setView(data);
    setOffset(task.kind === "read" ? (task.offset ?? 0) : 0);
    setSaved(task.kind !== "read");
  }
  function send(task: Task) {
    if (!why || locked) return;
    void invoke({
      action: "inbox",
      resource,
      reason: why,
      actor: user.actor,
      revision: user.revision,
      messageId: crypto.randomUUID(),
      task: task.kind === "read" && task.ticket ? { ...task, offset } : task,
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
      {saved && <p role="status">{t("Request updated.", "Talep güncellendi.")}</p>}
      {view && (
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
      )}
      {view?.selected && (
        <Thread
          key={view.selected.id}
          view={view}
          ticket={view.selected}
          send={send}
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
  const accounts = new Set(user.accounts);
  const candidates = user.resources.filter(
    (r) => accounts.has(r.id) && r.permissions.includes("support"),
  );
  if (!candidates.length) return null;
  const row = candidates.find((r) => r.id === selection);
  return (
    <section className="inbox">
      <h2>{localize(tr, "Support inbox", "Destek kutusu")}</h2>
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
      {row && <Desk {...props} key={row.id} resource={row.id} />}
      {row && (row.permissions.includes("payment.read") || row.permissions.includes("report")) && (
        <Operations key={`ops-${row.id}`} only={row.id} {...props} />
      )}
    </section>
  );
}
