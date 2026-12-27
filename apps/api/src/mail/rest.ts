import { z } from "zod";
import { type Family, profiles, stamp } from "./content.ts";

const rights = ["messages.write", "messages.read", "messages.cancel", "events.read"] as const;
export type Right = (typeof rights)[number];
const time = z.iso.datetime({ precision: 0 });
const messageId = z.string().regex(/^msg_[\w-]{16,64}$/);
const sub = z.string().regex(/^sub_[\w-]{24}$/);
const cursor = z.string().regex(/^[\w-]{16,512}$/);
const selection = z.strictObject({
  mode: z.literal("direct"),
  senderProfile: z.string(),
  policyRevision: z.int().positive(),
  resolvedLocale: z.enum(["en", "tr"]),
});
const receipt = z.strictObject({
  id: sub,
  acceptedAt: time,
  expiresAt: time,
  selection,
  recipients: z.tuple([
    z.strictObject({
      role: z.literal("to"),
      index: z.literal(0),
      messageId,
      state: z.enum(["queued", "suppressed"]),
      revision: z.literal(1),
    }),
  ]),
});
const cancelled = z.strictObject({ cancelled: z.literal(true) });
const message = z.strictObject({
  id: messageId,
  state: z.enum([
    "scheduled",
    "queued",
    "dispatching",
    "retry_wait",
    "unknown",
    "submitted",
    "delayed",
    "delivered",
    "bounced",
    "complained",
    "suppressed",
    "failed",
    "expired",
    "cancelled",
  ]),
  revision: z.int().positive(),
  acceptedAt: time,
  updatedAt: time,
  expiresAt: time,
});
const page = z.strictObject({
  nextCursor: cursor,
  items: z
    .array(
      z.strictObject({
        eventId: z.string().regex(/^evt_[\w-]{16,64}$/),
        kind: z.enum([
          "admission",
          "dispatch",
          "feedback",
          "cancellation",
          "expiry",
          "policy",
          "reconciliation",
        ]),
        recordedAt: time,
        message,
      }),
    )
    .max(50),
});
const capabilities = z.object({
  apiVersion: z.literal(2),
  scope: z.string(),
  rights: z.tuple([z.enum(rights)]),
  policyRevision: z.int().positive(),
  credentialExpiresAt: z.iso.datetime(),
  retentionDays: z.int().positive(),
  content: z.array(z.enum(["direct", "template"])),
  copies: z.boolean(),
  schedule: z.boolean(),
  assets: z.boolean(),
  senders: z.array(
    z.object({
      profile: z.string(),
      address: z.string(),
      class: z.enum(["identity", "notification", "transactional"]),
      replyProfiles: z.array(z.string()),
    }),
  ),
  quota: z.object({ revision: z.int().nonnegative(), mode: z.enum(["off", "warn", "enforce"]) }),
});
export type Message = z.infer<typeof message>;
export type Receipt = z.infer<typeof receipt>;
export type Page = z.infer<typeof page>;
type Expected = { deadline: number; language: string };
export const timeout = 5000;
export class MailFault extends Error {
  readonly kind:
    | "retry"
    | "unconfirmed"
    | "configuration"
    | "conflict"
    | "missing"
    | "expired"
    | "blocked"
    | "late"
    | "stalled"
    | "invalid";
  readonly wait: number;
  constructor(kind: MailFault["kind"], wait = 0) {
    super(kind);
    this.kind = kind;
    this.wait = wait;
  }
}
const requestId = z.string().regex(/^req_[\w-]{1,92}$/);
async function read(response: Response) {
  if (!response.body || response.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new MailFault("invalid");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "",
    bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 1048576) throw new MailFault("invalid");
    text += decoder.decode(chunk, { stream: true });
  }
  return JSON.parse(text + decoder.decode()) as unknown;
}
function retryFault(response: Response) {
  const delay = response.headers.get("retry-after");
  if ((delay !== null || response.status === 429) && !/^[1-9]\d{0,9}$/.test(delay ?? ""))
    return new MailFault("configuration");
  if (Number(delay) > 86400) return new MailFault("configuration");
  return new MailFault("retry", Number(delay) * 1000);
}

function problem(response: Response, value: unknown, id: string) {
  const { code } = z.object({ code: z.string(), requestId: z.literal(id) }).parse(value);
  const status = response.status;
  if (status === 404 && code === "missing") return new MailFault("missing");
  if (status === 410 && code === "cursor_expired") return new MailFault("expired");
  if (status === 409) {
    if (code === "cancelled") return new MailFault("blocked");
    return new MailFault(code === "too_late" ? "late" : "conflict");
  }
  if (status === 401 || status === 403 || code === "sender_unavailable")
    return new MailFault("configuration");
  if (status === 429 || status === 503) return retryFault(response);
  return new MailFault(status >= 400 && status < 500 ? "invalid" : "unconfirmed");
}

// The rehearsal supplies a scoped in-process peer. No ambient origin, credentials or default fetch.
export type Peer = {
  token: string;
  validUntil: number;
  exchange: (request: Request) => Promise<Response>;
};
function prepareHeaders(peer: Peer, scope: string, now: number, body?: string, key?: string) {
  if (
    !/^[\w-]{43}$/.test(peer.token) ||
    !Number.isSafeInteger(peer.validUntil) ||
    peer.validUntil <= now + timeout
  )
    throw new MailFault("configuration");
  const headers = new Headers({
    "X-HodeConnect-Expected-Scope": scope,
    authorization: `Bearer ${peer.token}`,
  });
  if (key) headers.set("Idempotency-Key", z.uuid().parse(key));
  if (body !== undefined) {
    if (Buffer.byteLength(body) > 32768) throw new MailFault("invalid");
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

export function rest(family: Family, peers: Record<Right, Peer>, clock: () => number) {
  const scope = `hodetech/relavium/portal-${family}/development`;
  const sender = profiles[family];
  const policy = 1;
  if (new Set(rights.map((r) => peers[r].token)).size !== rights.length)
    throw new MailFault("configuration");
  async function request<T>(
    right: Right,
    path: string,
    schema: z.ZodType<T>,
    body?: string,
    key?: string,
  ) {
    const peer = peers[right];
    const headers = prepareHeaders(peer, scope, clock(), body, key);
    const control = new AbortController();
    const limit = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      control.abort();
      limit.reject(new MailFault("unconfirmed"));
    }, timeout);
    let accepted = false;
    try {
      const req = new Request(`https://hodeconnect.invalid/v2/${path}`, {
        method: body === undefined ? "GET" : "POST",
        body: body ?? null,
        redirect: "error",
        headers,
        signal: control.signal,
      });
      const response = await Promise.race([peer.exchange(req), limit.promise]);
      if (response.redirected || (response.status >= 300 && response.status < 400))
        throw new MailFault("configuration");
      accepted = key !== undefined && response.status === 202;
      const id = requestId.parse(response.headers.get("x-request-id"));
      const data = await Promise.race([read(response), limit.promise]);
      if (response.status !== (key ? 202 : 200)) throw problem(response, data, id);
      return schema.parse(data);
    } catch (error) {
      control.abort();
      // An incomplete 202 may already have produced a message. Recover by key.
      if (accepted) throw new MailFault("unconfirmed");
      if (error instanceof z.ZodError || error instanceof SyntaxError)
        throw new MailFault("invalid");
      throw error instanceof MailFault ? error : new MailFault("unconfirmed");
    } finally {
      clearTimeout(timer);
    }
  }
  async function discover(right: Right) {
    const c = await request(right, "capabilities", capabilities);
    const match = c.senders.some(
      (s) =>
        s.profile === sender.profile &&
        s.address === sender.address &&
        s.class === sender.class &&
        s.replyProfiles.length === 0,
    );
    const writer = right === "messages.write";
    if (
      c.scope !== scope ||
      c.rights[0] !== right ||
      c.policyRevision !== policy ||
      Date.parse(c.credentialExpiresAt) <= clock() + timeout ||
      c.retentionDays < 32 ||
      c.copies ||
      c.schedule ||
      c.assets ||
      c.quota.mode !== "off" ||
      c.quota.revision !== 0 ||
      (writer
        ? !match || c.senders.length !== 1 || c.content.length !== 1 || c.content[0] !== "direct"
        : c.content.length || c.senders.length)
    )
      throw new MailFault("configuration");
    return {
      retention: c.retentionDays,
      quota: c.quota,
      expires: Math.min(Date.parse(c.credentialExpiresAt), peers[right].validUntil),
    };
  }
  function check(s: z.infer<typeof selection>, expected: Expected) {
    if (
      s.senderProfile !== sender.profile ||
      s.policyRevision !== policy ||
      s.resolvedLocale !== expected.language
    )
      throw new MailFault("conflict");
  }
  function match(r: Receipt, e: Expected) {
    check(r.selection, e);
    if (r.expiresAt !== stamp(e.deadline) || r.acceptedAt >= r.expiresAt)
      throw new MailFault("conflict");
    return r;
  }
  return {
    family,
    discover,
    async validUntil() {
      return Math.min(...(await Promise.all(rights.map(discover))).map((c) => c.expires));
    },
    async validate(body: string, e: Expected) {
      const result = await request(
        "messages.write",
        "messages/validate",
        z.strictObject({ valid: z.literal(true), recipientCount: z.literal(1), selection }),
        body,
      );
      check(result.selection, e);
    },
    async submit(key: string, body: string, e: Expected) {
      return match(await request("messages.write", "messages", receipt, body, key), e);
    },
    async lookup(key: string, e: Expected) {
      const result = await request(
        "messages.read",
        "submissions/lookup",
        z.union([receipt, cancelled]),
        JSON.stringify({ key: z.uuid().parse(key) }),
      );
      return "cancelled" in result ? result : match(result, e);
    },
    async status(id: string) {
      const result = await request("messages.read", `messages/${messageId.parse(id)}`, message);
      if (result.id !== id) throw new MailFault("conflict");
      return result;
    },
    cancel(key: string) {
      return request(
        "messages.cancel",
        "submissions/cancel",
        z.union([
          cancelled,
          z.strictObject({ id: sub, recipientCount: z.literal(1), results: z.tuple([message]) }),
        ]),
        JSON.stringify({ key: z.uuid().parse(key) }),
      );
    },
    events(after?: string) {
      const query = new URLSearchParams();
      if (after !== undefined) query.set("after", cursor.parse(after));
      query.set("limit", "50");
      return request("events.read", `events?${query}`, page);
    },
  };
}
export type Client = ReturnType<typeof rest>;
