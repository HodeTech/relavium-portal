import { workspaceError } from "@portal/contracts/access";
import type { StaffAction, StaffView } from "@portal/contracts/staff";
import {
  type InboxAction,
  type InboxReply,
  inboxAction,
  inboxReply,
} from "@portal/contracts/support";
import { localize } from "@portal/ui/localize";
import { mayLeave } from "@portal/ui/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { reasonLabel } from "./management-reason.ts";
import { Operations } from "./operations.tsx";
import "./inbox.css";

type Props = Readonly<{
  user: StaffView;
  busy: boolean;
  tr: boolean;
  why: InboxAction["reason"] | undefined;
  changes: number;
  retry: InboxAction | undefined;
  setRetry: (action: InboxAction, pending: boolean) => void;
  refresh: (input?: StaffAction, message?: string, read?: boolean) => Promise<unknown>;
}>;
type Ticket = InboxReply["tickets"][number];
type Task = InboxAction["task"];
type Send = (task: Task) => void;
type Draft = {
  reply: string;
  note: string;
  order: string;
  agent?: string | undefined;
  state?: Ticket["state"] | undefined;
};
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
    timeZone: "UTC",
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
function accountLabels(rows: StaffView["resources"]) {
  const groups = new Map<string, string[]>();
  for (const { label, id } of rows) {
    const ids = groups.get(label) ?? [];
    ids.push(id);
    groups.set(label, ids);
  }
  const labels = new Map<string, { display: string; reference: string }>();
  for (const [label, ids] of groups) {
    let length = 8;
    while (new Set(ids.map((id) => id.slice(0, length))).size < ids.length && length < 36)
      length += 4;
    for (const id of ids) {
      const reference = `${label} · ${id.slice(0, length)}`;
      labels.set(id, { display: ids.length > 1 ? reference : label, reference });
    }
  }
  return labels;
}

function canReview(user: StaffView, input: InboxAction) {
  const { task } = input;
  const row = user.resources.find((r) => r.id === input.resource);
  return (
    user.actor === input.actor &&
    row?.permissions.includes("support") &&
    (task.kind !== "reply" || !task.refund || row.permissions.includes("payment.read"))
  );
}
type ThreadProps = Readonly<{
  account: string;
  saved: boolean;
  ticket: Ticket;
  tr: boolean;
  busy: boolean;
  view: InboxReply;
  send: Send;
  draft: Draft;
  edit: (draft: Draft) => void;
}>;
function Handling({ ticket, view, busy, tr, send, draft, edit }: ThreadProps) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const state = draft.state ?? ticket.state;
  const agent = draft.agent ?? ticket.assignee ?? "";
  const target = { ticket: ticket.id, expected: ticket.version };
  return (
    <div className="inbox-actions">
      <div>
        <label>
          {t("Assigned to", "Atanan kişi")}
          <select
            name="agent"
            value={agent}
            onChange={(e) => edit({ ...draft, agent: e.target.value })}
            disabled={busy}
          >
            <option value="">{t("Unassigned", "Atanmamış")}</option>
            {ticket.assignee && !view.agents.includes(ticket.assignee) && (
              <option value={ticket.assignee} disabled>
                {t("Previous assignee", "Önceki görevli")} · {ticket.assignee}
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
            onChange={(e) => edit({ ...draft, state: e.target.value as Ticket["state"] })}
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
function Compose({ ticket, view, busy, tr, send, draft, edit, account, saved }: ThreadProps) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  const target = { ticket: ticket.id, expected: ticket.version };
  const order = view.orders.some((o) => o.id === draft.order) ? draft.order : "";
  const destination = `${account} · ${label(ticket, tr)}`;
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
        <div className="inbox-recipient" id="reply-recipient">
          <strong>{t("Customer-visible reply", "Müşterinin göreceği yanıt")}</strong>
          {destination}
        </div>
        {saved && view.delivery && <Saved delivery={view.delivery} tr={tr} />}
        <label>
          {t("Reply to customer", "Müşteriye yanıt")}
          <textarea
            aria-describedby="reply-recipient inbox-guidance"
            name="reply"
            value={draft.reply}
            onChange={(e) => edit({ ...draft, reply: e.target.value })}
            rows={3}
            disabled={busy}
            maxLength={1200}
            required
          />
        </label>
        {ticket.payment && view.orders.some((o) => o.id === ticket.payment) && (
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
              {view.orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.plan} · {date(o.at, tr)} ·{" "}
                  {(o.cents / 100).toLocaleString(tr ? "tr-TR" : "en-US", {
                    style: "currency",
                    currency: "USD",
                    currencyDisplay: "code",
                  })}{" "}
                  · {t("Paid", "Ödendi")} · {o.id.slice(0, 8)}
                </option>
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
        <div className="inbox-recipient" id="note-recipient">
          <strong>{t("Staff only", "Yalnızca personel")}</strong>
          {destination}
        </div>
        <label>
          {t("Internal note · staff only", "İç not · yalnızca personel")}
          <textarea
            aria-describedby="note-recipient inbox-guidance"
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
    heading.current?.focus();
  }, []);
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
      {!view.historical && <Handling {...props} />}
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
          <strong>{m.note ? t("Internal note", "İç not") : labels[m.source]}</strong>
          {m.author && ` · ${m.author}`} · <small>{date(m.at, tr)}</small>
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
  if (data?.resource !== input.resource) return;
  const { task } = input;
  if (task.ticket && data.selected?.id !== task.ticket) return;
  if (task.kind === "read" && task.snapshot && task.snapshot !== data.snapshot) return;
  if (task.kind === "reply" && !data.delivery) return;
  return data;
}
function Saved({ delivery, tr }: Readonly<{ delivery: InboxReply["delivery"]; tr: boolean }>) {
  if (delivery === "blocked")
    return (
      <p role="alert">
        {localize(
          tr,
          "Reply saved. Email blocked. Check delivery before continuing.",
          "Yanıt kaydedildi. E-posta engellendi. Devam etmeden önce teslimatı kontrol edin.",
        )}
      </p>
    );
  if (delivery === "pending")
    return (
      <output>
        {localize(
          tr,
          "Reply saved. Email pending in the local queue. No email was sent.",
          "Yanıt kaydedildi. E-posta yerel sırada bekliyor. E-posta gönderilmedi.",
        )}
      </output>
    );
  if (delivery === "captured")
    return (
      <output>
        {localize(
          tr,
          "Reply saved. Email captured locally. No email was sent.",
          "Yanıt kaydedildi. E-posta yerel olarak kaydedildi. E-posta gönderilmedi.",
        )}
      </output>
    );
  return <output>{localize(tr, "Request updated.", "Talep güncellendi.")}</output>;
}
const retryLabels = {
  assign: ["Retry assignment", "Atamayı yeniden dene"],
  status: ["Retry status change", "Durum değişikliğini yeniden dene"],
  note: ["Retry saving this note", "Bu notu yeniden kaydet"],
  reply: ["Retry sending this reply", "Bu yanıtı yeniden gönder"],
} as const;
const retryEffects = {
  assign: ["This may change the assignee now.", "Bu işlem görevliyi şimdi değiştirebilir."],
  status: ["This may change the status now.", "Bu işlem durumu şimdi değiştirebilir."],
  note: ["This may save the internal note now.", "Bu işlem iç notu şimdi kaydedebilir."],
  reply: [
    "This may post the reply to the customer and queue an email now.",
    "Bu işlem yanıtı şimdi müşteriye gösterebilir ve e-postayı sıraya ekleyebilir.",
  ],
} as const;

function PendingAction({
  input,
  account,
  why,
  tr,
  submit,
}: Pick<Props, "why" | "tr"> & {
  account: string;
  input: InboxAction;
  submit: () => void;
}) {
  const { task, reason } = input;
  const index = tr ? 1 : 0;
  if (task.kind === "read") return null;
  return (
    <section className="inbox-pending" aria-labelledby="inbox-target">
      <h3 id="inbox-target">
        {account} · {localize(tr, "Request", "Talep")} · {task.ticket.slice(0, 8)}
      </h3>
      <p>
        {localize(tr, "Original reason", "İlk gerekçe")} · {reasonLabel(reason, tr)}
      </p>
      <p id="inbox-retry-effect">{retryEffects[task.kind][index]}</p>
      {why === reason ? (
        <>
          {task.kind === "assign" && (
            <p>
              {localize(tr, "Assignee", "Görevli")} ·{" "}
              {task.assignee ?? localize(tr, "Unassigned", "Atanmamış")}
            </p>
          )}
          {task.kind === "status" && (
            <p>
              {localize(tr, "New status", "Yeni durum")} · {stateLabels[task.state][index]}
            </p>
          )}
          {task.kind === "note" && (
            <div className="inbox-note">
              <strong>
                {localize(tr, "Internal note · Staff only", "İç not · Yalnızca personel")}
              </strong>
              <p dir="auto">{task.body}</p>
            </div>
          )}
          {task.kind === "reply" && (
            <>
              <strong>{localize(tr, "Reply to customer", "Müşteriye yanıt")}</strong>
              <p dir="auto">{task.body}</p>
              {task.refund && (
                <p>
                  {localize(tr, "Includes a refund link", "İade bağlantısı içerir")} ·{" "}
                  {task.order ?? localize(tr, "Linked order", "Bağlı sipariş")}
                </p>
              )}
            </>
          )}
        </>
      ) : (
        <p>
          {localize(
            tr,
            "Select the original reason to review this action.",
            "İşlemi incelemek için ilk gerekçeyi seçin.",
          )}
        </p>
      )}
      <button
        type="button"
        disabled={why !== reason}
        aria-describedby="inbox-target inbox-retry-effect"
        onClick={submit}
      >
        {retryLabels[task.kind][index]}
      </button>
    </section>
  );
}

function Desk({
  user,
  busy,
  tr,
  why,
  refresh,
  resource,
  account,
  changes,
  retry,
  setRetry,
}: Props & { resource: string; account: string }) {
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  // Explicit reload, a changed purpose or a related mutation invalidates the readback.
  const [readback, setReadback] = useState<{
    changes: number;
    data: InboxReply;
    offset: number;
    saved: boolean;
  }>();
  const current = readback?.changes === changes ? readback : undefined;
  const view = current?.data;
  const offset = current?.offset ?? 0;
  const [drafts, setDrafts] = useState(() => new Map<string, Draft>());
  const [error, setError] = useState("");
  // A denied retry cannot settle an earlier write. Wait for a subsequent
  // authorized view, even when the denial's automatic readback looked valid.
  const [deniedAt, setDeniedAt] = useState<StaffView | null>();
  useLayoutEffect(() => {
    if (deniedAt === null) setDeniedAt(user);
    else if (deniedAt && deniedAt !== user) setDeniedAt(undefined);
  }, [deniedAt, user]);
  const masked = !!retry && (deniedAt !== undefined || !canReview(user, retry));
  const locked = busy || !!retry || !why;
  const alert = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (!busy && (error || retry)) alert.current?.focus();
  }, [busy, error, retry]);
  function edit(ticket: string, update: Partial<Draft>) {
    setDrafts((previous) => {
      const copy = new Map(previous);
      const next = { ...(previous.get(ticket) ?? blank), ...update };
      if (next.note || next.reply || next.order || next.state || next.agent !== undefined)
        copy.set(ticket, next);
      else copy.delete(ticket);
      return copy;
    });
  }
  function reconcileDraft(task: Task, data: InboxReply) {
    if (task.kind === "assign") edit(task.ticket, { agent: undefined });
    if (task.kind === "status") edit(task.ticket, { state: undefined });
    // A private note, status or assignment must not discard a public
    // draft or carry its contents into the other form.
    if (task.kind === "reply") edit(task.ticket, { reply: "", order: "" });
    if (task.kind === "note") edit(task.ticket, { note: "" });
    if (data.selected) {
      const order = drafts.get(data.selected.id)?.order;
      if (order && !data.orders.some((o) => o.id === order)) edit(data.selected.id, { order: "" });
    }
  }
  async function invoke(input: InboxAction) {
    if (
      busy ||
      masked ||
      input.resource !== resource ||
      !canReview(user, input) ||
      input.reason !== why
    )
      return;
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
    if (input.task.kind !== "read") setRetry(parsed.data, true);
    const result = await refresh(parsed.data, "", false);
    const data = checkedResult(result, input);
    const task = input.task;
    if (!data) {
      setReadback(undefined);
      const reason = workspaceError.safeParse(result).data?.error;
      if (retry && reason === "denied") {
        setDeniedAt(null);
        return;
      }
      if (task.kind !== "read" && (!reason || reason === "unavailable" || reason === "session"))
        return;
      if (task.kind !== "read") setRetry(input, false);
      setError(
        t(
          "Review access and reload the latest request.",
          "Erişimi kontrol edin ve talebi yeniden yükleyin.",
        ),
      );
      return;
    }
    if (task.kind !== "read") setRetry(input, false);
    reconcileDraft(task, data);
    setReadback({
      changes,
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
  const unsent = Array.from(drafts).some(([id, draft]) => {
    const action = retry?.task.ticket === id ? retry.task.kind : undefined;
    return (
      (action !== "reply" && (draft.reply || draft.order)) ||
      (action !== "note" && draft.note) ||
      (action !== "assign" && draft.agent !== undefined) ||
      (action !== "status" && draft.state)
    );
  });
  return (
    <div data-unsaved={unsent}>
      <button type="button" disabled={locked} onClick={() => send({ kind: "read" })}>
        {t("Load inbox", "Gelen kutusunu yükle")}
      </button>
      {(error || (retry && !busy)) && (
        <p role="alert" ref={alert} tabIndex={-1}>
          {masked
            ? t(
                "Result unconfirmed. This action is hidden. Refresh access or ask an authorized operator to reconcile it.",
                "Sonuç doğrulanmadı. İşlem gizlendi. Yetkileri yenileyin veya yetkili bir görevliden sonucu doğrulamasını isteyin.",
              )
            : error ||
              t(
                "Result unconfirmed. Review the original action before retrying. A saved action won’t be applied twice.",
                "Sonuç doğrulanmadı. Yeniden denemeden önce ilk işlemi inceleyin. Kaydedilmiş işlem ikinci kez uygulanmaz.",
              )}
        </p>
      )}
      {retry && !busy && !masked && (
        <PendingAction
          input={retry}
          account={account}
          why={why}
          tr={tr}
          submit={() => void invoke(retry)}
        />
      )}
      {current?.saved && !current.data.delivery && !error && !busy && !retry && (
        <Saved delivery={current.data.delivery} tr={tr} />
      )}
      {view && !masked && (
        <Tickets view={view} offset={offset} locked={locked} tr={tr} send={send} />
      )}
      {view?.selected && !masked && (
        <Thread
          account={account}
          saved={!!current?.saved && !busy && !error && !retry}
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
    </div>
  );
}
export function Inbox(props: Props) {
  const { user, busy, tr, why } = props;
  const [selection, setSelection] = useState(props.retry?.resource ?? "");
  const [limit, setLimit] = useState(8);
  const area = useRef<HTMLElement>(null);
  const [filter, setFilter] = useState<"all" | "assigned" | "waiting">("all");
  const accounts = new Set(user.accounts);
  const allowed = user.resources.filter(
    (r) => accounts.has(r.id) && r.permissions.includes("support"),
  );
  const available = new Set(allowed.map((row) => row.id));
  const queue = (user.queue ?? []).filter((item) => available.has(item.resource));
  const active = new Set(queue.map((item) => item.resource));
  const candidates = allowed.filter((row) => active.has(row.id));
  if (!candidates.length) return null;
  const labels = accountLabels(candidates);
  const row = candidates.find((r) => r.id === (props.retry?.resource ?? selection));
  const pending = queue.filter((item) =>
    filter === "all" ? item.open > 0 || item.waiting > 0 : item[filter] > 0,
  );
  const t = (en: string, turkish: string) => localize(tr, en, turkish);
  function choose(id: string) {
    if (id === row?.id) return;
    if (area.current && !mayLeave(tr, area.current)) return;
    setSelection(id);
  }
  return (
    <section className="inbox" ref={area}>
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
      <div className="actions inbox-filters">
        {(["all", "assigned", "waiting"] as const).map((mode) => (
          <button
            type="button"
            key={mode}
            aria-pressed={filter === mode}
            onClick={() => {
              setLimit(8);
              setFilter(mode);
            }}
          >
            {mode === "all"
              ? t("All unresolved", "Tüm açık talepler")
              : mode === "assigned"
                ? t("Assigned to me", "Bana atanan")
                : t("Waiting for customer", "Müşteri yanıtı bekleniyor")}
          </button>
        ))}
      </div>
      <div className="inbox-queue">
        {pending.length === 0 && (
          <p role="status">
            {filter === "all"
              ? t("No pending requests.", "Bekleyen talep yok.")
              : t("No accounts match this filter.", "Bu filtreye uyan hesap yok.")}
          </p>
        )}
        {pending.slice(0, limit).map((item) => (
          <button
            type="button"
            key={item.resource}
            disabled={busy || !why || !!props.retry}
            aria-pressed={item.resource === row?.id}
            onClick={() => choose(item.resource)}
          >
            <strong>{labels.get(item.resource)?.display}</strong>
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
          disabled={busy || !why || !!props.retry}
          value={row?.id ?? ""}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{localize(tr, "Select an account", "Hesap seçin")}</option>
          {candidates.map((r) => (
            <option key={r.id} value={r.id}>
              {labels.get(r.id)?.display}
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
          key={`${row.id}/${row.permissions.includes("payment.read")}`}
          resource={row.id}
          account={labels.get(row.id)?.reference ?? row.id}
        />
      )}
      {row && (row.permissions.includes("payment.read") || row.permissions.includes("report")) && (
        <Operations key={`ops-${row.id}-${props.changes}`} only={row.id} {...props} />
      )}
    </section>
  );
}
