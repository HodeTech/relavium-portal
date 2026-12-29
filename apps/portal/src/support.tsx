import { type AccountView, workspaceError } from "@portal/contracts/access";
import {
  type SupportAction,
  type SupportReply,
  supportAction,
  supportReply,
  topic,
} from "@portal/contracts/support";
import { localize } from "@portal/ui/localize";
import { type Dispatch, type SetStateAction, useLayoutEffect, useRef, useState } from "react";
import { when } from "./payments.tsx";
import type { Workspace } from "./portal.tsx";
import "./support.css";

type Props = Readonly<{
  user: AccountView;
  busy: boolean;
  refresh: Workspace["refresh"];
  submitted: SupportAction | undefined;
  setRetry: Dispatch<SetStateAction<SupportAction | undefined>>;
}>;
type Ticket = SupportReply["tickets"][number];
type Task = SupportAction["task"];
type Submit = (task: Task) => void;
const topics = {
  account: ["Account access", "Hesap erişimi"],
  billing: ["Billing and payments", "Faturalar ve ödemeler"],
  subscription: ["Subscription and refunds", "Abonelik ve iadeler"],
  usage: ["Usage limits", "Kullanım limitleri"],
  technical: ["Technical issue", "Teknik sorun"],
  feedback: ["Feedback", "Geri bildirim"],
};
const states = {
  open: ["Open", "Açık"],
  waiting: ["Waiting for your reply", "Yanıtınız bekleniyor"],
  resolved: ["Resolved", "Çözüldü"],
};
function title(ticket: Ticket, tr: boolean) {
  return [
    topics[ticket.topic][tr ? 1 : 0],
    states[ticket.state][tr ? 1 : 0],
    ticket.id.slice(0, 8),
  ].join(" · ");
}

type Records = NonNullable<SupportReply["recent"]>;
function References({
  busy,
  tr,
  send,
  link,
  records,
}: Readonly<{
  busy: boolean;
  tr: boolean;
  send: Submit;
  link: string;
  records: Records | undefined;
}>) {
  const [reference, setReference] = useState("");
  const chooser = useRef<HTMLSelectElement>(null);
  const rows = link === "payment" ? records?.payment : records?.usage;
  useLayoutEffect(() => {
    if (rows?.length) chooser.current?.focus();
  }, [rows]);
  const currency = new Intl.NumberFormat(tr ? "tr-TR" : "en-US", {
    style: "currency",
    currency: "USD",
    currencyDisplay: "code",
  });
  return (
    <div className="stack">
      {!rows && (
        <div>
          <button type="button" disabled={busy} onClick={() => send({ kind: "read", pick: true })}>
            {localize(tr, "Find recent records", "Son kayıtları bul")}
          </button>
        </div>
      )}
      {rows &&
        (rows.length ? (
          <label>
            {localize(tr, "Choose a recent record", "Son kayıtlardan seçin")}
            <select
              disabled={busy}
              ref={chooser}
              name="recent"
              value={rows.some((r) => r.reference === reference) ? reference : ""}
              onChange={(e) => setReference(e.target.value)}
            >
              <option value="">
                {localize(tr, "Enter a reference manually", "Referansı kendim gireceğim")}
              </option>
              {rows.map((r) => (
                <option key={r.reference} value={r.reference}>
                  {when(r.at, tr)} ·{" "}
                  {"cents" in r &&
                    typeof r.cents === "number" &&
                    `${currency.format(r.cents / 100)} · `}
                  {r.reference.slice(0, 12)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <small>{localize(tr, "No recent records.", "Yakın tarihli kayıt yok.")}</small>
        ))}
      <label>
        {link === "payment"
          ? localize(tr, "Order ID", "Sipariş kimliği")
          : localize(
              tr,
              "Support reference from request details",
              "İstek ayrıntılarındaki destek kodu",
            )}
        <input
          required
          type="text"
          autoComplete="off"
          name="reference"
          aria-describedby="safe-support"
          maxLength={64}
          disabled={busy}
          value={reference}
          onChange={(e) => setReference(e.target.value)}
        />
      </label>
    </div>
  );
}
function field(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}
function NewRequest({
  busy,
  tr,
  send,
  records,
}: Readonly<{ busy: boolean; tr: boolean; send: Submit; records: Records | undefined }>) {
  const [link, setLink] = useState("");
  return (
    <form
      className="panel stack"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const reference = field(form, "reference").trim();
        const subject = topic.safeParse(form.get("topic"));
        if (!subject.success) return;
        send({
          kind: "open",
          topic: subject.data,
          body: field(form, "body"),
          ...(link === "payment" ? { payment: reference } : {}),
          ...(link === "usage" ? { usage: reference } : {}),
        });
      }}
    >
      <h2>{localize(tr, "New request", "Yeni talep")}</h2>
      <div className="columns">
        <label>
          {localize(tr, "Topic", "Konu")}
          <select name="topic" disabled={busy}>
            {topic.options.map((value) => (
              <option value={value} key={value}>
                {topics[value][tr ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {localize(tr, "Link a record (optional)", "Kayıt bağla (isteğe bağlı)")}
          <select
            name="link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            disabled={busy}
          >
            <option value="">{localize(tr, "No record", "Kayıt yok")}</option>
            <option value="payment">{localize(tr, "Payment", "Ödeme")}</option>
            <option value="usage">{localize(tr, "Usage", "Kullanım")}</option>
          </select>
        </label>
      </div>
      {link && (
        <References key={link} link={link} records={records} send={send} busy={busy} tr={tr} />
      )}
      <label>
        {localize(tr, "Message", "Mesaj")}
        <textarea
          aria-describedby="safe-support"
          name="body"
          rows={4}
          maxLength={1200}
          required
          disabled={busy}
        />
      </label>
      <div>
        <button type="submit" disabled={busy} className="primary">
          {localize(tr, "Send request", "Talep gönder")}
        </button>
      </div>
    </form>
  );
}

function Conversation({
  ticket,
  view,
  tr,
  busy,
  send,
  checkout,
  draft,
  edit,
}: Readonly<{
  checkout: boolean;
  draft: string;
  edit: (value: string) => void;
  ticket: Ticket;
  view: SupportReply;
  tr: boolean;
  busy: boolean;
  send: Submit;
}>) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  const labels = {
    portal: localize(tr, "You", "Siz"),
    staff: localize(tr, "Support", "Destek"),
    email: localize(tr, "You · email", "Siz · e-posta"),
  };
  return (
    <section className="panel stack support-thread">
      <h2 ref={heading} tabIndex={-1}>
        {title(ticket, tr)}
      </h2>
      {ticket.payment && (
        <small>
          {localize(tr, "Order", "Sipariş")} · {ticket.payment}
        </small>
      )}
      {ticket.usage && (
        <small>
          {localize(tr, "Request", "İstek")} · {ticket.usage}
        </small>
      )}
      <div className="row">
        {view.before && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              send({ kind: "read", ticket: ticket.id, before: view.before ?? undefined })
            }
          >
            {localize(tr, "Earlier messages", "Önceki mesajlar")}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => send({ kind: "read", ticket: ticket.id })}
        >
          {localize(tr, "Latest messages", "Son mesajlar")}
        </button>
      </div>
      {view.messages.map((m) => (
        <article key={m.ordinal}>
          <strong>{labels[m.source]}</strong> · <small>{when(m.at, tr)}</small>
          <p dir="auto">{m.body}</p>
          {m.source === "staff" &&
            m.refund &&
            (checkout && m.order ? (
              <a href={`#refund=${m.order}`}>{localize(tr, "Review refund", "İadeyi incele")}</a>
            ) : (
              <small>
                {localize(
                  tr,
                  "Refund review is unavailable.",
                  "İade incelemesi şu anda kullanılamıyor.",
                )}
              </small>
            ))}
        </article>
      ))}
      {view.historical ? (
        <p>
          {localize(
            tr,
            "Viewing older messages. Select Latest messages to reply.",
            "Önceki mesajlar gösteriliyor. Yanıtlamak için Son mesajlar’ı seçin.",
          )}
        </p>
      ) : (
        <form
          key={ticket.version}
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            send({
              kind: "reply",
              ticket: ticket.id,
              expected: ticket.version,
              body: field(new FormData(e.currentTarget), "reply"),
            });
          }}
        >
          <label>
            {localize(tr, "Your reply", "Yanıtınız")}
            <textarea
              aria-describedby="safe-support"
              name="reply"
              value={draft}
              onChange={(e) => edit(e.target.value)}
              rows={3}
              maxLength={1200}
              required
              disabled={busy}
            />
          </label>
          <div>
            <button type="submit" disabled={busy}>
              {localize(tr, "Send reply", "Yanıt gönder")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function PendingMessage({
  task,
  tr,
  resend,
}: Readonly<{ task: Exclude<Task, { kind: "read" }>; tr: boolean; resend: () => void }>) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section className="support-pending warning" aria-labelledby="pending-message">
      <h2 id="pending-message" tabIndex={-1} ref={heading}>
        {localize(tr, "Support message unconfirmed", "Destek mesajı doğrulanamadı")}
      </h2>
      <p role="alert" id="retry-effect">
        {localize(
          tr,
          "Retrying may send this message to support now if it wasn’t saved. A saved message won’t be sent twice.",
          "Yeniden denemek, kaydedilmediyse bu mesajı şimdi desteğe gönderebilir. Kaydedilmiş bir mesaj ikinci kez gönderilmez.",
        )}
      </p>
      <p id="retry-destination">
        {task.kind === "reply" ? (
          <strong>
            {localize(tr, "Reply to request", "Talebe yanıt")} · {task.ticket.slice(0, 8)}
          </strong>
        ) : (
          <>
            <strong>
              {localize(tr, "New request", "Yeni talep")} · {topics[task.topic][tr ? 1 : 0]}
            </strong>
            {task.payment && (
              <small>
                {localize(tr, "Order", "Sipariş")} · {task.payment}
              </small>
            )}
            {task.usage && (
              <small>
                {localize(tr, "Request", "İstek")} · {task.usage}
              </small>
            )}
          </>
        )}
      </p>
      <p dir="auto">{task.body}</p>
      <button type="button" aria-describedby="retry-destination retry-effect" onClick={resend}>
        {localize(tr, "Retry sending the same message", "Aynı mesajı yeniden gönder")}
      </button>
    </section>
  );
}

export function Support({ user, busy, refresh, submitted, setRetry }: Props) {
  const retry = submitted?.scope === user.scope ? submitted : undefined;
  const tr = user.language === "tr";
  const [view, setView] = useState<SupportReply>();
  const [drafts, setDrafts] = useState(() => new Map<string, string>());
  function edit(id: string, value: string) {
    setDrafts((previous) => {
      const next = new Map(previous);
      if (value) next.set(id, value);
      else next.delete(id);
      return next;
    });
  }
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const [failedRead, setFailedRead] = useState<SupportAction>();
  const [saved, setSaved] = useState("");
  const [records, setRecords] = useState<Records>();
  const [formKey, setFormKey] = useState("");
  const locked = busy || !!retry;
  function handleFailure(command: SupportAction, result: unknown) {
    const task = command.task;
    const reason = workspaceError.safeParse(result).data?.error;
    if (task.kind === "read" && reason === "unavailable") {
      setFailedRead(command);
      return true;
    }
    setView(undefined);
    if (task.kind === "read") {
      setRecords(undefined);
      setError(
        localize(
          tr,
          "Requests changed or access expired. Reload requests.",
          "Talepler değişti veya erişim süresi doldu. Talepleri yeniden yükleyin.",
        ),
      );
      return true;
    }
    if (!reason || reason === "unavailable" || reason === "session") return true;

    return false;
  }
  async function invoke(input: SupportAction) {
    if (busy || input.scope !== user.scope) return;
    setFailedRead(undefined);
    setSaved("");
    setError("");
    // The server checks the live membership revision on every attempt. The
    // message identity and payload must stay unchanged across that check.
    const command = supportAction.safeParse({ ...input, revision: user.revision });
    if (!command.success) {
      setError(
        localize(
          tr,
          "Check the reference and enter a short message without hidden characters.",
          "Referansı kontrol edin ve gizli karakterler içermeyen kısa bir mesaj yazın.",
        ),
      );
      return;
    }
    const task = command.data.task;
    if (task.kind !== "read" && !retry) setRetry(command.data);
    const result = await refresh(command.data, "", false);
    const data = supportReply.safeParse(result).data;
    const clear = () =>
      setRetry((held) => (held?.messageId === input.messageId ? undefined : held));
    if (
      data?.scope !== user.scope ||
      (task.kind === "open" &&
        (data.selected?.topic !== task.topic ||
          data.selected.payment !== (task.payment ?? null) ||
          data.selected.usage !== (task.usage ?? null))) ||
      ("ticket" in task && task.ticket && task.ticket !== data.selected?.id)
    ) {
      if (handleFailure(command.data, result)) return;
      clear();
      setError(
        localize(
          tr,
          "Check your reference and reload requests for the latest status.",
          "Referansı kontrol edin ve son durumu görmek için talepleri yeniden yükleyin.",
        ),
      );
      return;
    }
    clear();
    if (data.recent) {
      setRecords(data.recent);
      return;
    }
    if (task.kind === "reply") edit(task.ticket, "");
    setView(data);
    setOffset(task.kind === "read" ? (task.offset ?? 0) : 0);
    if (task.kind !== "read") setSaved(localize(tr, "Message saved.", "Mesaj kaydedildi."));
    if (task.kind === "open") setFormKey(input.messageId);
  }
  function send(task: Task) {
    if (locked) return;
    const read = task.kind === "read" && task.ticket ? { ...task, offset } : task;
    void invoke({
      action: "support",
      scope: user.scope,
      revision: user.revision,
      messageId: crypto.randomUUID(),
      task:
        read.kind === "read" && read.offset && view ? { ...read, snapshot: view.snapshot } : read,
    });
  }
  return (
    <div className="support stack">
      {retry && retry.task.kind !== "read" && !busy && (
        <PendingMessage task={retry.task} tr={tr} resend={() => void invoke(retry)} />
      )}
      <p id="safe-support">
        {localize(
          tr,
          "Local rehearsal only. Messages stay here. Never include keys, codes, prompts, responses or payment details.",
          "Yalnızca yerel deneme. Mesajlar burada kalır. Anahtar, kod, istem, model yanıtı veya ödeme bilgisi paylaşmayın.",
        )}{" "}
        {localize(
          tr,
          "Up to 1,200 characters and 3,600 UTF-8 bytes.",
          "En fazla 1.200 karakter ve 3.600 UTF-8 bayt.",
        )}
      </p>
      <div className="panel stack">
        <div className="row between">
          <h2>{localize(tr, "Your requests", "Talepleriniz")}</h2>
          <button type="button" disabled={locked} onClick={() => send({ kind: "read" })}>
            {localize(tr, "Load requests", "Talepleri yükle")}
          </button>
        </div>
        {view && (
          <div className="stack support-cases">
            {!view.tickets.length && <p>{localize(tr, "No requests yet.", "Henüz talep yok.")}</p>}
            {view.tickets.map((ticket) => (
              <button
                type="button"
                key={ticket.id}
                disabled={locked}
                aria-pressed={ticket.id === view.selected?.id}
                onClick={() => send({ kind: "read", ticket: ticket.id })}
              >
                {title(ticket, tr)} <small>{when(ticket.updated, tr)}</small>
              </button>
            ))}
            <div className="row">
              {offset > 0 && (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => send({ kind: "read", offset: offset - 10 })}
                >
                  {localize(tr, "Newer requests", "Daha yeni talepler")}
                </button>
              )}
              {view.more && (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => send({ kind: "read", offset: offset + 10 })}
                >
                  {localize(tr, "Older requests", "Daha eski talepler")}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {failedRead && (
        <div>
          <p role="alert">
            {localize(
              tr,
              "Could not refresh requests. Any messages shown may be out of date.",
              "Talepler yenilenemedi. Görünen mesajlar güncel olmayabilir.",
            )}
          </p>
          <button type="button" disabled={locked} onClick={() => void invoke(failedRead)}>
            {localize(tr, "Retry loading", "Yeniden yükle")}
          </button>
        </div>
      )}
      {saved && <output>{saved}</output>}
      {view?.selected && (
        <Conversation
          key={view.selected.id}
          checkout={!!user.checkoutEnabled}
          draft={drafts.get(view.selected.id) ?? ""}
          edit={(value) => {
            if (view.selected) edit(view.selected.id, value);
          }}
          ticket={view.selected}
          view={view}
          send={send}
          tr={tr}
          busy={locked}
        />
      )}
      <div hidden={!!retry}>
        <NewRequest records={records} key={formKey} send={send} tr={tr} busy={locked} />
      </div>
    </div>
  );
}
