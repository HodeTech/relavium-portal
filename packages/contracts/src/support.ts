import { z } from "zod";
import { planName } from "./limits.ts";
import { ref } from "./service.ts";

const o = z.strictObject;
const id = z.uuid().toLowerCase();
const positive = z.int().positive();
const actor = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
export const topic = z.enum([
  "account",
  "billing",
  "subscription",
  "usage",
  "technical",
  "feedback",
]);
const state = z.enum(["open", "waiting", "resolved"]);
export const supportBody = z
  .string()
  .trim()
  .min(1)
  .max(1200)
  .refine(
    (s) =>
      !/[\p{Cc}\p{Cf}]/u.test(s.replaceAll(/[\n\r\t]/g, "")) &&
      new TextEncoder().encode(s).length <= 3600,
  );
const target = { ticket: id, expected: positive };
const snapshot = z.string().regex(/^[0-9a-f]{64}$/);
const read = o({
  snapshot: snapshot.optional(),
  kind: z.literal("read"),
  ticket: id.optional(),
  offset: z.int().nonnegative().max(2147483647).optional(),
  before: positive.optional(),
});
const open = o({
  kind: z.literal("open"),
  topic,
  body: supportBody,
  payment: id.optional(),
  usage: ref.optional(),
}).refine((x) => !(x.payment && x.usage));
const reply = { kind: z.literal("reply"), ...target, body: supportBody };
const fields = { revision: positive, messageId: id };
export const supportAction = o({
  action: z.literal("support"),
  scope: id,
  ...fields,
  task: z.discriminatedUnion("kind", [
    open,
    read.extend({ pick: z.literal(true).optional() }),
    o(reply),
  ]),
});
export const inboxAction = o({
  action: z.literal("inbox"),
  resource: id,
  actor,
  reason: z.enum(["case-review", "access-review", "training"]),
  ...fields,
  task: z.discriminatedUnion("kind", [
    read,
    o({ ...reply, refund: z.boolean(), order: id.optional() }).refine((x) => !x.order || x.refund),
    o({ kind: z.literal("note"), ...target, body: supportBody }),
    o({ kind: z.literal("assign"), ...target, assignee: actor.nullable() }),
    o({ kind: z.literal("status"), ...target, state }),
  ]),
});
const summary = {
  id,
  topic,
  state,
  updated: positive,
  version: positive,
  payment: id.nullable(),
  usage: ref.nullable(),
};
const line = {
  ordinal: positive,
  at: positive,
  source: z.enum(["portal", "email", "staff"]),
  body: supportBody,
  refund: z.boolean(),
  order: id.nullable(),
};
const message = o(line);
const delivery = z.enum(["captured", "pending", "blocked"]).nullable();
const internal = o({
  ...line,
  mail: delivery,
  note: z.boolean(),
  author: z.string().nullable(),
});
const ticket = o(summary);
const review = o({ ...summary, assignee: actor.nullable() });
export const supportReply = o({
  snapshot,
  scope: id,
  tickets: z.array(ticket).max(10),
  recent: o({
    payment: z.array(o({ reference: id, at: positive, cents: z.int().nonnegative() })).max(10),
    usage: z.array(o({ reference: ref, at: positive })).max(10),
  }).optional(),
  more: z.boolean(),
  selected: ticket.nullable(),
  messages: z.array(message).max(20),
  historical: z.boolean(),
  before: positive.nullable(),
});
export const inboxReply = o({
  snapshot,
  orders: z
    .array(
      o({
        id,
        plan: planName,
        at: positive,
        cents: z.int().nonnegative(),
        state: z.literal("paid"),
      }),
    )
    .max(10),
  delivery,
  resource: id,
  tickets: z.array(review).max(10),
  more: z.boolean(),
  selected: review.nullable(),
  messages: z.array(internal).max(20),
  historical: z.boolean(),
  before: positive.nullable(),
  agents: z.array(actor).max(100),
});
export type SupportAction = z.infer<typeof supportAction>;
export type InboxAction = z.infer<typeof inboxAction>;
export type SupportReply = z.infer<typeof supportReply>;
export type InboxReply = z.infer<typeof inboxReply>;
