import { type AccountView, workspaceError } from "@portal/contracts/access";
import {
  type SupportAction,
  type SupportReply,
  supportAction,
  supportBody,
  supportReply,
  topic,
} from "@portal/contracts/support";
import { localize } from "@portal/ui/localize";
import { type Dispatch, type SetStateAction, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./art.tsx";
import { when } from "./payments.tsx";
import type { Workspace } from "./portal.tsx";
import "./support.css";

type Props = Readonly<{
  user: AccountView;
  busy: boolean;
  refresh: Workspace["refresh"];
  reviewRefund: (order: string) => void;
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
  initial,
  busy,
  tr,
  send,
  link,
  records,
  invalid,
  clear,
}: Readonly<{
  initial: string;
  invalid: boolean;
  clear: () => void;
  busy: boolean;
  tr: boolean;
  send: Submit;
  link: string;
  records: Records | undefined;
}>) {
  const [reference, setReference] = useState(initial);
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
              onChange={(e) => {
                setReference(e.target.value);
                clear();
              }}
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
          aria-invalid={invalid}
          aria-describedby={invalid ? "reference-error safe-support" : "safe-support"}
          maxLength={64}
          disabled={busy}
          value={reference}
          onChange={(e) => {
            setReference(e.target.value);
            clear();
          }}
        />
      </label>
    </div>
  );
}
function MessageField({
  value,
  edit,
  tr,
  reply,
  busy,
  invalid,
}: Readonly<{
  value: string;
  edit: (text: string) => void;
  tr: boolean;
  reply: boolean;
  busy: boolean;
  invalid: boolean;
}>) {
  const name = reply ? "reply" : "body";
  const remaining = 1200 - value.length;
  const bytes = 3600 - new TextEncoder().encode(value.trim()).length;
  return (
    <>
      <label>
        {reply ? localize(tr, "Your reply", "Yanıtınız") : localize(tr, "Message", "Mesaj")}
        <textarea
          name={name}
          required
          value={value}
          onChange={(e) => edit(e.target.value)}
          aria-invalid={invalid}
          aria-describedby={`safe-support ${name}-remaining${invalid ? ` ${name}-error` : ""}`}
          rows={reply ? 3 : 4}
          maxLength={1200}
          disabled={busy}
        />
      </label>
      {invalid && (
        <p id={`${name}-error`} role="alert">
          {!value.trim()
            ? localize(tr, "Enter a message.", "Mesaj yazın.")
            : localize(
                tr,
                "Remove hidden characters and check the message length.",
                "Gizli karakterleri kaldırıp mesaj uzunluğunu kontrol edin.",
              )}
        </p>
      )}
      <small id={`${name}-remaining`}>
        {tr
          ? `Kalan: ${remaining} karakter · ${bytes} bayt`
          : `Remaining: ${remaining} characters · ${bytes} bytes`}
      </small>
    </>
  );
}

function NewRequest({
  initial,
  busy,
  tr,
  send,
  records,
  submitted,
}: Readonly<{
  busy: boolean;
  tr: boolean;
  send: Submit;
  records: Records | undefined;
  initial: Extract<Task, { kind: "open" }> | undefined;
  submitted: boolean;
}>) {
  const [link, setLink] = useState(initial?.payment ? "payment" : initial?.usage ? "usage" : "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [subject, setSubject] = useState<(typeof topic.options)[number]>(
    initial?.topic ?? "account",
  );
  const [issue, setIssue] = useState<"reference" | "body">();
  return (
    <form
      data-unsaved={!submitted && (!!link || !!body || subject !== topic.options[0])}
      className="panel stack surface-card new-request"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const reference = String(new FormData(form).get("reference") ?? "").trim();
        const task = {
          kind: "open" as const,
          topic: subject,
          body,
          ...(link === "payment" ? { payment: reference } : {}),
          ...(link === "usage" ? { usage: reference } : {}),
        };
        const parsed = supportAction.shape.task.safeParse(task);
        if (!parsed.success) {
          const field = parsed.error.issues.some(
            (i) => i.path.includes("payment") || i.path.includes("usage"),
          )
            ? "reference"
            : "body";
          setIssue(field);
          form.querySelector<HTMLElement>(`[name=${field}]`)?.focus();
          return;
        }
        setIssue(undefined);
        send(task);
      }}
    >
      <h2 id="new-request" tabIndex={-1}>
        <Icon name="mail" /> {localize(tr, "New request", "Yeni talep")}
      </h2>
      <div className="columns">
        <label>
          {localize(tr, "Topic", "Konu")}
          <select
            name="topic"
            value={subject}
            onChange={(e) => setSubject(topic.parse(e.target.value))}
            disabled={busy}
          >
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
            onChange={(e) => {
              setLink(e.target.value);
              setIssue(undefined);
            }}
            disabled={busy}
          >
            <option value="">{localize(tr, "No record", "Kayıt yok")}</option>
            <option value="payment">{localize(tr, "Payment", "Ödeme")}</option>
            <option value="usage">{localize(tr, "Usage", "Kullanım")}</option>
          </select>
        </label>
      </div>
      {link && (
        <References
          initial={link === "payment" ? (initial?.payment ?? "") : (initial?.usage ?? "")}
          invalid={issue === "reference"}
          clear={() => {
            if (issue === "reference") setIssue(undefined);
          }}
          key={link}
          link={link}
          records={records}
          send={send}
          busy={busy}
          tr={tr}
        />
      )}
      {issue === "reference" && (
        <p id="reference-error" role="alert">
          {link === "payment"
            ? localize(
                tr,
                "Choose a recent order or enter its full order ID.",
                "Son siparişlerden birini seçin veya sipariş kimliğinin tamamını girin.",
              )
            : localize(
                tr,
                "Enter the support reference from request details.",
                "İstek ayrıntılarındaki destek kodunu girin.",
              )}
        </p>
      )}
      <MessageField
        value={body}
        reply={false}
        invalid={issue === "body"}
        busy={busy}
        tr={tr}
        edit={(v) => {
          setBody(v);
          if (issue === "body") setIssue(undefined);
        }}
      />
      <div>
        <button type="submit" disabled={busy} className="primary">
          {localize(tr, "Send request", "Talep gönder")}
          <Icon name="arrow" size={16} />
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
  reviewRefund,
  draft,
  changed,
  edit,
}: Readonly<{
  changed: boolean;
  checkout: boolean;
  reviewRefund: Props["reviewRefund"];
  draft: string;
  edit: (value: string) => void;
  ticket: Ticket;
  view: SupportReply;
  tr: boolean;
  busy: boolean;
  send: Submit;
}>) {
  const [invalid, setInvalid] = useState(false);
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
    <section className="panel stack support-thread surface-card">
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
        <article key={m.ordinal} data-author={m.source}>
          <strong>{labels[m.source]}</strong> · <small>{when(m.at, tr)}</small>
          <p dir="auto">{m.body}</p>
          {m.source === "staff" &&
            m.refund &&
            (checkout && m.order ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => m.order && reviewRefund(m.order)}
              >
                {localize(tr, "Review refund", "İadeyi incele")}
              </button>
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
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (changed) return;
            if (!supportBody.safeParse(draft).success) {
              setInvalid(true);
              e.currentTarget.querySelector("textarea")?.focus();
              return;
            }
            send({ kind: "reply", ticket: ticket.id, expected: ticket.version, body: draft });
          }}
        >
          {changed && (
            <div className="warning">
              <p>
                {localize(
                  tr,
                  "This request changed. Review the latest messages before replying.",
                  "Talep değişti. Yanıtlamadan önce son mesajları inceleyin.",
                )}
              </p>
              <button type="button" disabled={busy} onClick={() => edit(draft)}>
                {localize(tr, "I reviewed the changes", "Değişiklikleri inceledim")}
              </button>
            </div>
          )}
          <MessageField
            value={draft}
            reply
            invalid={invalid}
            busy={busy || changed}
            tr={tr}
            edit={(v) => {
              setInvalid(false);
              edit(v);
            }}
          />
          <div>
            <button type="submit" disabled={busy || changed} className="primary">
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

export function Support({ user, busy, refresh, submitted, setRetry, reviewRefund }: Props) {
  const retry = submitted?.scope === user.scope ? submitted : undefined;
  const tr = user.language === "tr";
  const [view, setView] = useState<SupportReply>();
  const [drafts, setDrafts] = useState(() => {
    const pending = new Map<string, { body: string; version: number }>();
    const task = retry?.task;
    if (task?.kind === "reply")
      pending.set(task.ticket, { body: task.body, version: task.expected });
    return pending;
  });
  function edit(id: string, value: string, version = 0) {
    setDrafts((previous) => {
      const next = new Map(previous);
      if (value) next.set(id, { body: value, version });
      else next.delete(id);
      return next;
    });
  }
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<"load" | "invalid" | "changed">();
  const [failedRead, setFailedRead] = useState<SupportAction>();
  const [saved, setSaved] = useState(false);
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
      setError("load");
      return true;
    }
    if (!reason || reason === "unavailable" || reason === "session") return true;

    return false;
  }
  async function invoke(input: SupportAction) {
    if (busy || input.scope !== user.scope) return;
    setFailedRead(undefined);
    setSaved(false);
    setError(undefined);
    // The server checks the live membership revision on every attempt. The
    // message identity and payload must stay unchanged across that check.
    const command = supportAction.safeParse({ ...input, revision: user.revision });
    if (!command.success) {
      setError("invalid");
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
      setError("changed");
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
    if (task.kind !== "read") setSaved(true);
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
    <div
      className="support stack"
      data-unsaved={Array.from(drafts.keys()).some(
        (id) => retry?.task.kind !== "reply" || id !== retry.task.ticket,
      )}
    >
      {retry && retry.task.kind !== "read" && !busy && (
        <PendingMessage task={retry.task} tr={tr} resend={() => void invoke(retry)} />
      )}
      <div className="support-links">
        <div className="row">
          {!retry && (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => document.getElementById("new-request")?.focus()}
            >
              <Icon name="mail" size={16} /> {localize(tr, "Write a request", "Talep yaz")}
            </button>
          )}
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => document.getElementById("common-questions")?.focus()}
          >
            <Icon name="support" size={16} />
            {localize(tr, "Go to common questions", "Sık sorulan sorulara git")}
          </button>
        </div>
      </div>
      <p id="safe-support">
        <Icon name="lock" size={16} />
        <span>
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
        </span>
      </p>
      <div className="support-desk">
        <section className="panel stack surface-card request-list">
          <div className="row between">
            <h2>
              <Icon name="clock" /> {localize(tr, "Your requests", "Talepleriniz")}
            </h2>
          </div>
          {!view && !error && !failedRead && (
            <p>
              {localize(
                tr,
                "Check the status of a request or reply to a conversation.",
                "Bir talebin durumunu kontrol edin veya yazışmaya yanıt verin.",
              )}
            </p>
          )}
          <div>
            <button type="button" disabled={locked} onClick={() => send({ kind: "read" })}>
              <Icon name="refresh" size={16} />
              {localize(tr, "Load requests", "Talepleri yükle")}
            </button>
          </div>
          {view && (
            <div className="stack support-cases">
              {!view.tickets.length && (
                <p>{localize(tr, "No requests yet.", "Henüz talep yok.")}</p>
              )}
              {view.tickets.map((ticket) => (
                <button
                  type="button"
                  key={ticket.id}
                  disabled={locked}
                  aria-pressed={ticket.id === view.selected?.id}
                  onClick={() => send({ kind: "read", ticket: ticket.id })}
                >
                  <strong>{topics[ticket.topic][tr ? 1 : 0]}</strong>
                  <span className="ticket-state" data-state={ticket.state}>
                    {states[ticket.state][tr ? 1 : 0]}
                  </span>
                  <small>
                    {ticket.id.slice(0, 8)} · {when(ticket.updated, tr)}
                  </small>
                  {drafts.has(ticket.id) && retry?.task.kind !== "reply" && (
                    <small className="draft">
                      {localize(tr, "Unsent reply", "Gönderilmemiş yanıt")}
                    </small>
                  )}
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
        </section>
        <div className="support-compose">
          {error && (
            <p role="alert">
              {error === "load"
                ? localize(
                    tr,
                    "Requests changed or access expired. Reload requests.",
                    "Talepler değişti veya erişim süresi doldu. Talepleri yeniden yükleyin.",
                  )
                : error === "invalid"
                  ? localize(
                      tr,
                      "Review the message and try again.",
                      "Mesajı inceleyip yeniden deneyin.",
                    )
                  : localize(
                      tr,
                      "Reload requests and check the linked record before sending.",
                      "Göndermeden önce talepleri yenileyip bağlı kaydı kontrol edin.",
                    )}
            </p>
          )}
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
          {saved && <output>{localize(tr, "Message saved.", "Mesaj kaydedildi.")}</output>}
          {view?.selected && (
            <Conversation
              key={view.selected.id}
              checkout={!!user.checkoutEnabled}
              reviewRefund={reviewRefund}
              draft={drafts.get(view.selected.id)?.body ?? ""}
              changed={
                drafts.has(view.selected.id) &&
                drafts.get(view.selected.id)?.version !== view.selected.version
              }
              edit={(value) => {
                if (view.selected) edit(view.selected.id, value, view.selected.version);
              }}
              ticket={view.selected}
              view={view}
              send={send}
              tr={tr}
              busy={locked}
            />
          )}
          <div hidden={!!retry}>
            <NewRequest
              initial={retry?.task.kind === "open" ? retry.task : undefined}
              submitted={retry?.task.kind === "open"}
              records={records}
              key={formKey}
              send={send}
              tr={tr}
              busy={locked}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
