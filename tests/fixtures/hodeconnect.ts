import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { type Family, profiles, stamp } from "../../apps/api/src/mail/content.ts";
import {
  type Message,
  type Page,
  type Peer,
  type Receipt,
  type Right,
  rest,
} from "../../apps/api/src/mail/rest.ts";

export function sink(family: Family, clock: () => number) {
  const requests = new Map<string, string>();
  const receipts = new Map<string, Receipt>();
  const messages = new Map<string, Message>();
  const barriers = new Set<string>();
  const history: string[] = [];
  const fixture = {
    lost: false,
    incomplete: false,
    throttle: 0,
    failCancel: false,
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
  const sender = profiles[family];
  const scope = `hodetech/relavium/portal-${family}/development`;
  const requestId = `req_${randomBytes(18).toString("base64url")}`;
  function response(value: unknown, status = 200, wait?: number) {
    return Response.json(value, {
      status,
      headers: { "x-request-id": requestId, ...(wait ? { "retry-after": String(wait) } : {}) },
    });
  }
  const missing = () => response({ requestId, code: "missing" }, 404);
  function peer(right: Right): Peer {
    const token = randomBytes(32).toString("base64url");
    return {
      token,
      validUntil: clock() + 365 * 86400000,
      async exchange(req) {
        const url = new URL(req.url);
        const path = url.pathname.slice(4);
        assert.equal(req.headers.get("authorization"), `Bearer ${token}`);
        assert.equal(req.headers.get("x-hodeconnect-expected-scope"), scope);
        const key = req.headers.get("idempotency-key");
        assert.equal(!!key, path === "messages");
        history.push(path);
        const raw = await req.text();
        const payload = raw ? JSON.parse(raw) : undefined;
        const now = stamp(clock());
        if (path === "capabilities") {
          const writer = right === "messages.write";
          return response({
            scope: fixture.wrongScope ? "other" : scope,
            apiVersion: 2,
            rights: [right],
            credentialExpiresAt: stamp(clock() + (fixture.invalidGrant ? -1 : 60000)),
            policyRevision: 1,
            senders: writer ? [{ ...sender, replyProfiles: [] }] : [],
            content: writer ? ["direct"] : [],
            copies: fixture.broad,
            assets: false,
            schedule: false,
            retentionDays: 32,
            quota: { revision: 0, mode: "off" },
          });
        }
        if (path === "events") {
          assert.equal(right, "events.read");
          assert.equal(url.searchParams.get("limit"), "50");
          if (fixture.expired) return response({ code: "cursor_expired", requestId }, 410);
          fixture.after = url.searchParams.get("after") ?? undefined;
          const nextCursor =
            (!fixture.items.length || fixture.stalled) && fixture.after
              ? fixture.after
              : randomBytes(16).toString("base64url");
          return response({ items: fixture.items, nextCursor });
        }
        if (path.startsWith("submissions/")) {
          assert.deepEqual(Object.keys(payload), ["key"]);
          const r = receipts.get(payload.key);
          if (path === "submissions/lookup") {
            assert.equal(right, "messages.read");
            if (barriers.has(payload.key)) return response({ cancelled: true });
            return r ? response(r) : missing();
          }
          assert.equal(right, "messages.cancel");
          if (fixture.failCancel) throw new Error("offline");
          if (!r) {
            barriers.add(payload.key);
            return response({ cancelled: true });
          }
          const m = messages.get(r.recipients[0].messageId);
          assert.ok(m);
          if (fixture.tooLate) return response({ requestId, code: "too_late" }, 409);
          if (["queued", "scheduled", "retry_wait"].includes(m.state)) {
            m.state = "cancelled";
            m.revision++;
          }
          return response({ id: r.id, recipientCount: 1, results: [m] });
        }
        if (right === "messages.read") {
          const m = messages.get(path.slice(9));
          if (fixture.malformed) return response({});
          return m ? response(m) : missing();
        }
        assert.equal(right, "messages.write");
        const selection = {
          mode: "direct" as const,
          senderProfile: sender.profile,
          policyRevision: 1,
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
            90,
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
      },
    };
  }
  const peers = () => ({
    "messages.write": peer("messages.write"),
    "messages.read": peer("messages.read"),
    "messages.cancel": peer("messages.cancel"),
    "events.read": peer("events.read"),
  });
  const rotate = () => rest(family, peers(), clock);
  return { ...{ fixture, rotate }, client: rotate() };
}
