import { language } from "@portal/contracts";
import { z } from "zod";
import { classification, mailRoute, purposes, type Route, senderAddress, slug } from "./config.ts";
import { recipientAddress, stamp } from "./content.ts";

const rights = ["messages.write", "messages.read", "messages.cancel", "events.read"] as const;
export type Right = (typeof rights)[number];
const time = z.iso.datetime({ precision: 0 });
const messageId = z.string().regex(/^msg_[\w-]{16,64}$/);
const sub = z.string().regex(/^sub_[\w-]{24}$/);
const cursor = z.string().regex(/^[\w-]{16,512}$/);
const horizonSeconds = 90 * 86400;
const header = z
  .string()
  .min(1)
  .refine((value) => value.isWellFormed() && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value));
const direct = z.strictObject({
  sender: z.strictObject({ profile: slug, address: senderAddress }),
  to: z.tuple([z.strictObject({ address: recipientAddress })]),
  content: z.strictObject({
    locale: language,
    subject: header,
    text: z.string().min(1),
  }),
  expiresAt: time,
  classification: classification.optional(),
});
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
      state: z.enum(["queued", "scheduled", "suppressed"]),
      revision: z.literal(1),
    }),
  ]),
});
const cancelled = z.strictObject({ cancelled: z.literal(true) });
const messageState = z.strictObject({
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
// Validate the producer's optional opaque reference without retaining it
// in the event journal or using it to identify a Portal intent.
const message = messageState
  .extend({
    reference: z
      .string()
      .regex(/^[\w-]{1,96}$/)
      .optional(),
  })
  .transform(({ reference: _reference, ...view }) => view);
// Delivery evidence can arrive independently of revisioned messages and out of order.
const evidenceTime = z.union([time, z.iso.datetime({ precision: 3 })]);
const delivery = z
  .strictObject({
    id: messageId,
    state: messageState.shape.state,
    cancellationRequested: z.boolean(),
    providerAcceptedAt: evidenceTime.optional(),
    deliveredAt: evidenceTime.optional(),
  })
  .refine((d) => d.state !== "cancelled" || d.cancellationRequested);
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
const capabilities = z.strictObject({
  apiVersion: z.literal(2),
  scope: z.string(),
  rights: z.tuple([z.enum(rights)]),
  policyRevision: z.int().positive(),
  credentialExpiresAt: z.iso.datetime().regex(/:\d{2}:\d{2}(?:\.\d+)?Z$/),
  retentionDays: z.int().positive(),
  content: z.array(z.enum(["direct", "template"])),
  copies: z.boolean(),
  schedule: z.boolean(),
  assets: z.boolean(),
  senders: z.array(
    z.strictObject({
      profile: slug,
      address: senderAddress,
      class: z.enum(["identity", "notification", "transactional"]),
      replyProfiles: z.array(slug),
      name: header.optional(),
    }),
  ),
  defaultProfile: slug.optional(),
  defaultAddress: senderAddress.optional(),
  validitySeconds: z.int().min(1).max(horizonSeconds).optional(),
  classifications: z.array(classification).min(1).max(256).optional(),
  oneClickOrigins: z
    .array(
      z
        .string()
        .max(260)
        .regex(
          /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
        ),
    )
    .min(1)
    .max(16)
    .optional(),
  quota: z.strictObject({
    revision: z.int().nonnegative(),
    mode: z.enum(["off", "warn", "enforce"]),
  }),
});
export type Message = z.infer<typeof message>;
export type Delivery = z.infer<typeof delivery>;
export type Receipt = z.infer<typeof receipt>;
export type Page = z.infer<typeof page>;
type Expected = { deadline: number; language: string; purpose?: string; policy?: number | null };
type Operation =
  | "discover"
  | "validate"
  | "submit"
  | "lookup"
  | "status"
  | "delivery"
  | "cancel"
  | "cancelMessage"
  | "events";
type Grant = {
  retention: number;
  quota: z.infer<typeof capabilities>["quota"];
  expires: number;
  classifications: readonly z.infer<typeof classification>[];
};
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
  return new MailFault("retry", Number(delay) * 1000);
}

function problem(operation: Operation, response: Response, value: unknown, id: string) {
  const { code } = z.object({ code: z.string(), requestId: z.literal(id) }).parse(value);
  const status = response.status;
  if (status === 404 && code === "missing") return new MailFault("missing");
  if (status === 410 && code === "cursor_expired" && operation === "events")
    return new MailFault("expired");
  if (status === 409) {
    if (operation === "submit" && code === "cancelled") return new MailFault("blocked");
    if ((operation === "cancel" || operation === "cancelMessage") && code === "too_late")
      return new MailFault("late");
    return new MailFault("conflict");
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
  if (key !== undefined) {
    if (!z.uuid().safeParse(key).success) throw new MailFault("invalid");
    headers.set("Idempotency-Key", key);
  }
  if (body !== undefined) {
    if (Buffer.byteLength(body) > 32768) throw new MailFault("invalid");
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

function verifyCatalog(c: z.infer<typeof capabilities>, route: Route) {
  const { sender } = route;
  // The producer deduplicates by profile and folded address, then selects an exact pair.
  const pairs = new Set(c.senders.map((s) => `${s.profile}:${s.address.toLowerCase()}`));
  if (pairs.size !== c.senders.length) throw new MailFault("configuration");
  const matches = c.senders.filter(
    (s) => s.profile === sender.profile && s.address === sender.address,
  );
  if (
    matches.length !== 1 ||
    matches[0]?.class !== sender.class ||
    !c.content.includes("direct") ||
    new Set(c.content).size !== c.content.length
  )
    throw new MailFault("configuration");
  if (c.defaultProfile !== undefined || c.defaultAddress !== undefined) {
    const defaults = c.senders.filter(
      (s) =>
        (c.defaultProfile === undefined || s.profile === c.defaultProfile) &&
        (c.defaultAddress === undefined || s.address === c.defaultAddress),
    );
    if (defaults.length !== 1) throw new MailFault("configuration");
  }
}

function verifyBody(raw: string, expected: Expected, route: Route, grant: Grant, now: number) {
  if (Buffer.byteLength(raw) > 32768) throw new MailFault("invalid");
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new MailFault("invalid");
  }
  const result = direct.safeParse(data);
  if (!result.success) throw new MailFault("invalid");
  const { sender, content, expiresAt, classification: pair } = result.data;
  const end = Date.parse(expiresAt);
  if (end <= now + timeout || end > now + 1000 * horizonSeconds) throw new MailFault("invalid");
  if (
    sender.profile !== route.sender.profile ||
    sender.address !== route.sender.address ||
    content.locale !== expected.language ||
    expiresAt !== stamp(expected.deadline)
  )
    throw new MailFault("conflict");
  // A retry may carry an older approved version or omit the field entirely.
  if (
    pair &&
    (!Object.entries(purposes).some(
      ([key, family]) => pair.key === key && family === route.family,
    ) ||
      (expected.purpose !== undefined && pair.key !== expected.purpose) ||
      !grant.classifications.some((c) => c.key === pair.key && c.version === pair.version))
  )
    throw new MailFault("configuration");
}

function exchangeFault(error: unknown, accepted: boolean) {
  // An incomplete 202 may already have produced a message. Recover by key.
  if (accepted) return new MailFault("unconfirmed");
  if (error instanceof MailFault) return error;
  if (error instanceof z.ZodError || error instanceof SyntaxError) return new MailFault("invalid");
  return new MailFault("unconfirmed");
}

function bindPeers(input: Record<Right, Peer>) {
  // Rotation creates a fresh client. Never reuse discovery across credential bundles.
  const peers = new Map<Right, Peer>();
  const tokens = new Set<string>();
  for (const right of rights) {
    const peer = input[right];
    if (!peer || tokens.has(peer.token) || typeof peer.exchange !== "function")
      throw new MailFault("configuration");
    tokens.add(peer.token);
    peers.set(right, { token: peer.token, validUntil: peer.validUntil, exchange: peer.exchange });
  }
  return (right: Right) => {
    const peer = peers.get(right);
    if (!peer) throw new MailFault("configuration");
    return peer;
  };
}

export function rest(config: Route, peers: Record<Right, Peer>, clock: () => number) {
  const parsed = mailRoute.safeParse(config);
  if (!parsed.success) throw new MailFault("configuration");
  const peerFor = bindPeers(peers);
  const route = parsed.data;
  const { family, scope, sender, policyRevision } = route;
  const cached = new Map<Right, { until: number; grant: Grant }>();
  const totals = new Map<string, { attempts: number; durationMs: number }>();
  async function request<T>(
    right: Right,
    operation: Operation,
    path: string,
    schema: z.ZodType<T>,
    body?: string,
    write?: { expected: Expected; key?: string },
  ): Promise<T> {
    const key = write?.key;
    if (operation !== "discover") {
      const grant = await authorize(right);
      if (write) verifyBody(body ?? "", write.expected, route, grant, clock());
    }
    const peer = peerFor(right);
    const headers = prepareHeaders(peer, scope, clock(), body, key);
    const control = new AbortController();
    const limit = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      control.abort();
      limit.reject(new MailFault("unconfirmed"));
    }, timeout);
    let accepted = false;
    const start = performance.now();
    let outcome = "ok";
    try {
      const req = new Request(`https://hodeconnect.invalid/v2/${path}`, {
        method: body === undefined && operation !== "cancelMessage" ? "GET" : "POST",
        body: body ?? null,
        redirect: "error",
        headers,
        signal: control.signal,
      });
      const response = await Promise.race([peer.exchange(req), limit.promise]);
      if (response.redirected || (response.status >= 300 && response.status < 400))
        throw new MailFault("configuration");
      if (response.status === 429 || response.status === 503) outcome = String(response.status);
      accepted = key !== undefined && response.status === 202;
      const id = requestId.parse(response.headers.get("x-request-id"));
      const data = await Promise.race([read(response), limit.promise]);
      if (response.status !== (key !== undefined ? 202 : 200))
        throw problem(operation, response, data, id);
      return schema.parse(data);
    } catch (error) {
      control.abort();
      cached.delete(right);
      const fault = exchangeFault(error, accepted);
      if (outcome === "ok") outcome = fault.kind;
      throw fault;
    } finally {
      clearTimeout(timer);
      const label = `${operation}.${outcome}`;
      const metric = totals.get(label) ?? { attempts: 0, durationMs: 0 };
      metric.attempts++;
      metric.durationMs += performance.now() - start;
      totals.set(label, metric);
    }
  }
  async function discover(right: Right): Promise<Grant> {
    cached.delete(right);
    const c = await request(right, "discover", "capabilities", capabilities);
    const expires = Math.min(Date.parse(c.credentialExpiresAt), peerFor(right).validUntil);
    const now = clock();
    if (
      c.scope !== scope ||
      c.rights[0] !== right ||
      c.policyRevision !== policyRevision ||
      !Number.isFinite(expires) ||
      expires <= now + timeout ||
      c.retentionDays < 32 ||
      c.copies ||
      c.schedule ||
      c.assets
    )
      throw new MailFault("configuration");
    if (right === "messages.write") verifyCatalog(c, route);
    else if (c.content.length || c.senders.length || c.defaultProfile || c.defaultAddress)
      throw new MailFault("configuration");
    const grant = Object.freeze({
      retention: c.retentionDays,
      quota: c.quota,
      expires,
      classifications: Object.freeze(c.classifications ?? []),
    });
    cached.set(right, { until: Math.min(now + 30000, expires - timeout), grant });
    return grant;
  }
  async function authorize(right: Right): Promise<Grant> {
    const hit = cached.get(right);
    if (hit && hit.until > clock()) return hit.grant;
    return discover(right);
  }
  async function preflight() {
    const grants = await Promise.all(rights.map(discover));
    const writer = grants[0];
    const expires = Math.min(...grants.map((g) => g.expires));
    if (!writer || expires <= clock() + timeout) throw new MailFault("configuration");
    return { ...writer, expires };
  }
  function check(s: z.infer<typeof selection>, expected: Expected, policy = policyRevision) {
    if (
      s.senderProfile !== sender.profile ||
      s.policyRevision !== policy ||
      s.resolvedLocale !== expected.language
    )
      throw new MailFault("conflict");
  }
  function match(r: Receipt, e: Expected, policy = policyRevision) {
    check(r.selection, e, policy);
    if (r.expiresAt !== stamp(e.deadline) || r.acceptedAt >= r.expiresAt)
      throw new MailFault("conflict");
    return r;
  }
  return {
    family,
    route,
    discover,
    preflight,
    metrics: () => structuredClone(Object.fromEntries(totals)),
    async validUntil() {
      return (await preflight()).expires;
    },
    async validate(body: string, e: Expected) {
      const result = await request(
        "messages.write",
        "validate",
        "messages/validate",
        z.strictObject({ valid: z.literal(true), recipientCount: z.literal(1), selection }),
        body,
        { expected: e },
      );
      check(result.selection, e);
    },
    async submit(key: string, body: string, e: Expected) {
      return match(
        await request("messages.write", "submit", "messages", receipt, body, { expected: e, key }),
        e,
      );
    },
    async lookup(key: string, e: Expected) {
      const result = await request(
        "messages.read",
        "lookup",
        "submissions/lookup",
        z.union([receipt, cancelled]),
        JSON.stringify({ key: z.uuid().parse(key) }),
      );
      return "cancelled" in result ? result : match(result, e, e.policy ?? policyRevision);
    },
    async status(id: string) {
      const result = await request(
        "messages.read",
        "status",
        `messages/${messageId.parse(id)}`,
        message,
      );
      if (result.id !== id) throw new MailFault("conflict");
      return result;
    },
    async delivery(id: string) {
      const result = await request(
        "messages.read",
        "delivery",
        `messages/${messageId.parse(id)}/delivery`,
        delivery,
      );
      if (result.id !== id) throw new MailFault("conflict");
      return result;
    },
    async cancelMessage(id: string) {
      const result = await request(
        "messages.cancel",
        "cancelMessage",
        `messages/${messageId.parse(id)}/cancel`,
        message,
      );
      if (result.id !== id || result.state !== "cancelled") throw new MailFault("conflict");
      return result;
    },
    cancel(key: string) {
      return request(
        "messages.cancel",
        "cancel",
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
      return request("events.read", "events", `events?${query}`, page);
    },
  };
}
export type Client = ReturnType<typeof rest>;
