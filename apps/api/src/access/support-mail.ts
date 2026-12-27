import { supportBody, topic } from "@portal/contracts/support";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { z } from "zod";

const id = z.uuid().toLowerCase();
// Synthetic provider assertions. A delivery event, a raw From header or a
// quoted ticket identifier is never a sender proof or a routing decision.
const envelope = z.strictObject({
  kind: z.literal("customer-message"),
  automatic: z.literal(false),
  attachments: z.literal(0),
  messageId: id,
  sender: id,
  route: id,
  topic: topic.optional(),
  body: z.string().max(3600).pipe(supportBody),
});
const captured = z.strictObject({
  language: z.enum(["en", "tr"]),
  alias: id,
  body: supportBody,
  refund: id.nullable(),
});

function render(value: z.infer<typeof captured>) {
  const tr = value.language === "tr";
  const lines = [
    tr ? "Destek ekibi talebinizi yanıtladı." : "Support replied to your request.",
    value.body,
  ];
  if (value.refund) {
    lines.push(
      tr
        ? "Abonelik iadesini inceleyin. Yalnızca siz onaylarsanız talep oluşturulur."
        : "Review your subscription refund. A request is filed only if you confirm.",
      `https://portal.invalid/account#refund=${value.refund}`,
    );
  }
  lines.push(
    tr
      ? "Yerel deneme. Talebinizi portalda takip edin."
      : "Local rehearsal. Follow your request in the portal.",
  );
  return {
    kind: "support-reply",
    automatic: true,
    language: value.language,
    replyTo: value.alias,
    subject: tr ? "Relavium destek yanıtı" : "Relavium support reply",
    text: lines.join("\n\n"),
  };
}

// Retry with the same provider ID or delivery token. The underlying SQL
// error can carry message text and must not escape the capture boundary.
export class SupportMailRetry extends Error {}

function captureFailure(error: unknown): never {
  const cause = error instanceof Error ? (error.cause ?? error) : error;
  if (
    cause &&
    typeof cause === "object" &&
    "code" in cause &&
    (cause.code === "55P03" || cause.code === "57014" || cause.code === "40P01")
  )
    throw new SupportMailRetry("Retry the same support message.");
  throw new Error("Support capture unavailable.");
}

// Isolated M8 substitute only. There is no web endpoint, recipient override,
// SMTP client or REST v2 transport. The transaction itself is the local sink.
export function supportMail(database: postgres.Sql) {
  const db = drizzle(database);
  function run<T>(query: ReturnType<typeof sql>, read: (result: unknown) => T) {
    return db
      .transaction(async (tx) => {
        await tx.execute(sql`set local lock_timeout='2s'`);
        await tx.execute(sql`set local statement_timeout='3s'`);
        const [row] = await tx.execute(query);
        return read(row?.result);
      })
      .catch(captureFailure);
  }
  return {
    receive(raw: unknown) {
      const message = envelope.safeParse(raw).data;
      const key = message?.messageId ?? z.object({ messageId: id }).safeParse(raw).data?.messageId;
      if (!key) return Promise.resolve(null);
      // Quarantine malformed events using only their ID. Never persist their contents.
      return run(
        sql`select helpdesk.receive_mail(${key},${message?.sender ?? null},
          ${message?.route ?? null},${message?.topic ?? null},${message?.body ?? null}) as result`,
        (result) => id.nullable().parse(result),
      );
    },
    capture(token: string) {
      return run(sql`select helpdesk.capture_mail(${id.parse(token)}) as result`, (result) =>
        result === null ? null : render(captured.parse(result)),
      );
    },
  };
}
