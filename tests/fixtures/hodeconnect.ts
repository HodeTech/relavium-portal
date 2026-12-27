import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { type Family, mailRoute, type Route } from "../../apps/api/src/mail/config.ts";
import { stamp } from "../../apps/api/src/mail/content.ts";
import {
  type Delivery,
  type Message,
  type Page,
  type Peer,
  type Receipt,
  type Right,
  rest,
} from "../../apps/api/src/mail/rest.ts";

export const routes = {
  identity: mailRoute.parse({
    family: "identity",
    environment: "development",
    scope: "hodetech/relavium/portal-identity/development",
    policyRevision: 1,
    sender: { profile: "accounts", address: "accounts@example.invalid", class: "identity" },
    classifications: {
      "sign-in": { key: "sign-in", version: "1" },
      recovery: { key: "recovery", version: "1" },
    },
  }),
  device: mailRoute.parse({
    family: "device",
    environment: "development",
    scope: "hodetech/relavium/portal-device/development",
    policyRevision: 1,
    sender: { profile: "devices", address: "devices@example.invalid", class: "notification" },
    classifications: {
      "device-connected": { key: "device-connected", version: "1" },
      "device-disconnected": { key: "device-disconnected", version: "1" },
    },
  }),
  billing: mailRoute.parse({
    family: "billing",
    environment: "development",
    scope: "hodetech/relavium/portal-billing/development",
    policyRevision: 1,
    sender: { profile: "billing", address: "billing@example.invalid", class: "transactional" },
    classifications: {
      receipt: { key: "receipt", version: "1" },
      "recharge-paid": { key: "recharge-paid", version: "1" },
      "recharge-failed": { key: "recharge-failed", version: "1" },
      "renewal-failed": { key: "renewal-failed", version: "1" },
      "renewal-reminder": { key: "renewal-reminder", version: "1" },
    },
  }),
} satisfies Record<Family, Route>;

export function sink(family: Family, clock: () => number, route: Route = routes[family]) {
  assert.equal(route.family, family);
  const requests = new Map<string, string>();
  const receipts = new Map<string, Receipt>();
  const messages = new Map<string, Message>();
  const barriers = new Set<string>();
  const cancellations = new Set<string>();
  const history: string[] = [];
  const fixture = {
    lost: false,
    incomplete: false,
    throttle: 0,
    wait: 90,
    failCancel: false,
    lostCancel: false,
    failStatus: false,
    failLookup: false,
    failEvents: false,
    failDelivery: false,
    deliveries: new Map<string, Delivery>(),
    capabilities: {} as Partial<Record<Right, Record<string, unknown>>>,
    expired: false,
    stalled: false,
    broad: false,
    malformed: false,
    tooLate: false,
    after: undefined as string | undefined,
    wrongScope: false,
    invalidGrant: false,
    items: [] as Page["items"],
    before: undefined as undefined | (() => Promise<void>),
    requests,
    receipts,
    messages,
    history,
  };
  const { sender, scope, policyRevision, classifications } = route;
  const requestId = `req_${randomBytes(18).toString("base64url")}`;
  function response(value: unknown, status = 200, wait?: number) {
    return Response.json(value, {
      status,
      headers: { "x-request-id": requestId, ...(wait ? { "retry-after": String(wait) } : {}) },
    });
  }
  const missing = () => response({ requestId, code: "missing" }, 404);
  function cancel(m: Message) {
    if (["queued", "scheduled", "retry_wait", "dispatching"].includes(m.state))
      cancellations.add(m.id);
    if (["queued", "scheduled", "retry_wait"].includes(m.state)) {
      m.state = "cancelled";
      m.revision++;
      m.updatedAt = stamp(clock());
    }
  }
  function cancelResponse(value: unknown) {
    if (fixture.lostCancel) throw new Error("lost");
    return response(value);
  }
  function capabilities(right: Right) {
    const writer = right === "messages.write";
    return response({
      scope: fixture.wrongScope ? "other" : scope,
      apiVersion: 2,
      rights: [right],
      credentialExpiresAt: stamp(clock() + (fixture.invalidGrant ? -1 : 60000)),
      policyRevision,
      senders: writer ? [{ ...sender, replyProfiles: [] }] : [],
      content: writer ? ["direct"] : [],
      copies: fixture.broad,
      assets: false,
      schedule: false,
      retentionDays: 32,
      quota: { revision: 0, mode: "off" },
      ...(writer && Object.keys(classifications).length
        ? { classifications: Object.values(classifications) }
        : {}),
      ...fixture.capabilities[right],
    });
  }
  function events(right: Right, url: URL) {
    assert.equal(right, "events.read");
    if (fixture.failEvents) throw new Error("offline");
    assert.equal(url.searchParams.get("limit"), "50");
    if (fixture.expired) return response({ code: "cursor_expired", requestId }, 410);
    fixture.after = url.searchParams.get("after") ?? undefined;
    const nextCursor =
      (!fixture.items.length || fixture.stalled) && fixture.after
        ? fixture.after
        : randomBytes(16).toString("base64url");
    return response({ items: fixture.items, nextCursor });
  }
  function submission(right: Right, path: string, raw: string) {
    const payload = JSON.parse(raw);
    assert.deepEqual(Object.keys(payload), ["key"]);
    const r = receipts.get(payload.key);
    if (path === "submissions/lookup") {
      assert.equal(right, "messages.read");
      if (fixture.failLookup) throw new Error("offline");
      if (barriers.has(payload.key)) return response({ cancelled: true });
      return r ? response(r) : missing();
    }
    assert.equal(right, "messages.cancel");
    if (fixture.failCancel) throw new Error("offline");
    if (!r) {
      barriers.add(payload.key);
      return cancelResponse({ cancelled: true });
    }
    const m = messages.get(r.recipients[0].messageId);
    assert.ok(m);
    if (fixture.tooLate) return response({ requestId, code: "too_late" }, 409);
    cancel(m);
    return cancelResponse({ id: r.id, recipientCount: 1, results: [m] });
  }
  function cancelMessage(right: Right, path: string, req: Request) {
    assert.equal(right, "messages.cancel");
    assert.equal(req.method, "POST");
    assert.equal(req.body, null);
    assert.equal(req.headers.get("content-type"), null);
    if (fixture.failCancel) throw new Error("offline");
    const m = messages.get(path.slice(9, -7));
    if (!m) return missing();
    cancel(m);
    return m.state === "cancelled"
      ? cancelResponse(m)
      : response({ requestId, code: "too_late" }, 409);
  }
  function readMessage(path: string, req: Request) {
    assert.equal(req.method, "GET");
    const delivery = path.endsWith("/delivery");
    if (delivery ? fixture.failDelivery : fixture.failStatus) throw new Error("offline");
    const m = messages.get(path.slice(9, delivery ? -9 : undefined));
    if (fixture.malformed) return response({});
    if (!m) return missing();
    if (!delivery) return response(m);
    return response(
      fixture.deliveries.get(m.id) ?? {
        id: m.id,
        state: m.state,
        cancellationRequested: cancellations.has(m.id) || m.state === "cancelled",
      },
    );
  }
  async function writeMessage(path: string, raw: string, key: string | null) {
    const payload = JSON.parse(raw);
    const now = stamp(clock());
    const selection = {
      mode: "direct" as const,
      senderProfile: sender.profile,
      policyRevision,
      resolvedLocale: payload.content.locale,
    };
    if (path === "messages/validate")
      return response({ selection, valid: true, recipientCount: 1 });
    assert.ok(key);
    if (barriers.has(key)) return response({ requestId, code: "cancelled" }, 409);
    if (requests.has(key) && requests.get(key) !== raw)
      return response({ requestId, code: "conflict" }, 409);
    if (receipts.has(key)) return response(receipts.get(key), 202);
    requests.set(key, raw);
    if (fixture.throttle)
      return response(
        { requestId, code: fixture.throttle === 503 ? "unavailable" : "throttled" },
        fixture.throttle,
        fixture.wait,
      );
    const id = `msg_${randomBytes(18).toString("base64url")}`;
    const times = { acceptedAt: now, expiresAt: payload.expiresAt };
    const r: Receipt = {
      id: `sub_${randomBytes(18).toString("base64url")}`,
      selection,
      ...times,
      recipients: [{ role: "to", index: 0, messageId: id, state: "queued", revision: 1 }],
    };
    receipts.set(key, r);
    messages.set(id, { id, ...times, state: "queued", revision: 1, updatedAt: now });
    await fixture.before?.();
    if (fixture.lost) throw new Error("lost");
    if (fixture.incomplete) return response({}, 202);
    return response(r, 202);
  }
  function peer(right: Right): Peer {
    const token = randomBytes(32).toString("base64url");
    return {
      token,
      validUntil: clock() + 365 * 86400000,
      async exchange(req) {
        const url = new URL(req.url);
        const path = url.pathname.slice(4);
        assert.ok(req.headers.get("authorization") === `Bearer ${token}`);
        assert.equal(req.headers.get("x-hodeconnect-expected-scope"), scope);
        const key = req.headers.get("idempotency-key");
        assert.equal(!!key, path === "messages");
        history.push(path);
        if (path === "capabilities") return capabilities(right);
        if (path === "events") return events(right, url);
        if (path.startsWith("submissions/")) return submission(right, path, await req.text());
        if (path.endsWith("/cancel")) return cancelMessage(right, path, req);
        if (right === "messages.read") return readMessage(path, req);
        assert.equal(right, "messages.write");
        return writeMessage(path, await req.text(), key);
      },
    };
  }
  const peers = () => ({
    "messages.write": peer("messages.write"),
    "messages.read": peer("messages.read"),
    "messages.cancel": peer("messages.cancel"),
    "events.read": peer("events.read"),
  });
  const rotate = (policyRevision = route.policyRevision) =>
    rest({ ...route, policyRevision }, peers(), clock);
  return { fixture, rotate, peers, client: rotate() };
}
