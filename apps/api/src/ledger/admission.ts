import {
  type Address,
  type Authority,
  address,
  type Intent,
  intent,
  report,
  type View,
} from "@portal/contracts/gateway";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import { z } from "zod";
import { activeDevice } from "../access/devices.ts";
import type { Route } from "../publication/qualification.ts";
import { fresh, live } from "../publication/release.ts";
import type { State } from "../publication/review.ts";
import { history } from "./desks.ts";
import {
  type Attempt,
  type Book,
  current,
  type Input,
  open,
  requireThat,
  transferOf,
} from "./model.ts";
import type { meter } from "./store.ts";

type Writer = ReturnType<typeof meter>;
export type Profile = {
  state: State;
  checked: number;
  readbackUntil: number;
  readbackRelease: number;
  readbackVersion: number;
  series: (operation: string) => string;
  country: string;
  data: "eu" | "general" | "regulated" | "unknown";
  allowed: (country: string, route: Route) => boolean;
  available: (route: Route) => boolean;
  media: (route: Route) => boolean;
  cache: (route: Route) => boolean;
  stopped: boolean;
  restriction: (scope: string, series: string, host: string) => "allowed" | "review" | "suspended";
};
function modeFor(included: boolean, manual: boolean) {
  if (included) return "eligible";
  return manual ? "manual" : "fallback";
}
function choose(r: Intent, p: Profile, now: number, input: number, previous?: string) {
  const s = p.state;
  requireThat(
    !p.stopped &&
      p.series(r.operation) === r.series &&
      p.readbackRelease === r.release &&
      p.readbackVersion === r.version &&
      p.data !== "unknown" &&
      fresh(p.checked, now) &&
      now < p.readbackUntil &&
      s.active?.release === r.release &&
      s.version === r.version,
    "stale",
  );
  const free = s.active.selection.included;
  const included = (id: string) => r.plan !== "Free" || free.includes(id);
  requireThat(included(r.offer) === (r.access === "included"), "access");
  const all = live(s, now, p.data);
  function allowed(id: string) {
    const candidate = all.find((b) => b.model.id === id);
    if (!candidate) return;
    const { route, model } = candidate;
    if (p.restriction(r.scope, r.series, route.host) !== "allowed") return;
    if (
      route.region !== r.region ||
      !p.allowed(p.country, route) ||
      r.output + r.reasoning > model.output ||
      input + r.output + r.reasoning + r.tool > model.context ||
      (r.reasoning && !model.reasoning) ||
      (r.tool && !model.tools)
    )
      return;
    if (r.format === "image" && (!model.media || !p.media(route))) return;
    if (r.cache === "5m" && (!model.cache || !route.checks.cacheMeasured || !p.cache(route)))
      return;
    return candidate;
  }
  const primary = allowed(r.offer);
  requireThat(primary, "selection");
  const options = [primary, ...r.alternatives.map(allowed)].filter((b) => b !== undefined);
  const available = options.filter((b) => b.model.id !== previous && p.available(b.route));
  const preferred = available.find((b) => included(b.model.id));
  const selected = available.find((b) => b.model.id === r.offer) ?? preferred ?? available[0];
  requireThat(selected, "unavailable");
  const manual = r.access === "extra" && selected.model.id === r.offer;
  const mode = modeFor(included(selected.model.id), manual);
  // A restricted host list cannot authorize spending by omitting an available Free offer.
  if (mode === "fallback") {
    const freeAvailable = free.some((id) => {
      const candidate = allowed(id);
      return id !== previous && candidate && p.available(candidate.route);
    });
    requireThat(!freeAvailable, "free");
  }
  const { model, route, rate } = selected;
  return {
    host: route.host,
    quota: route.checks.quota,
    data: p.data,
    country: p.country,
    route: {
      model: model.id,
      deployment: route.id,
      region: route.region,
      release: r.release,
      rates: [rate],
      mode,
      freeUnavailable: mode === "fallback",
      cacheAllowed: r.cache === "5m",
    } as const,
  };
}
function view(a: Attempt, id: Address): View {
  const g = a.request.gateway;
  requireThat(g && a.request.operation === id.operation);
  const delivery = transferOf(a);
  return {
    ...id,
    model: a.request.route.model,
    format: g.request.format,
    pending: open(a),
    included: a.parts.length === 0,
    customerTenths: a.actual?.customer ?? (open(a) && a.parts.length ? a.maximum * 24 : 0),
    ...(a.settlement ? { usage: a.settlement.actual } : {}),
    ...(delivery ? { delivery } : {}),
    state: a.status === "settled" ? (a.settlement?.outcome ?? "failure") : a.status,
  };
}
function lookup(b: Book, id: Address) {
  const a = b.attempts.get(id.attempt);
  requireThat(
    a?.request.gateway &&
      a.request.operation === id.operation &&
      a.request.gateway.request.scope === id.scope,
  );
  return a;
}
export function gatewayAuthority(
  identity: postgres.Sql,
  writer: Writer,
  clock: () => number,
  profile: (scope: string) => Profile,
): Authority {
  const db = drizzle(identity);

  function read(token: string, scope: string, act?: (owner: string, book: Book) => void) {
    return db.transaction(async (tx) => {
      await tx.execute(sql`set local lock_timeout='2s'`);
      await tx.execute(sql`set local statement_timeout='3s'`);
      const active = await activeDevice(tx, z.string().min(20).max(128).parse(token));
      requireThat(active?.owner.scope === scope, "owner");
      const owner = z.uuid().parse(active.link.device);
      const { book } = await history(tx, scope, z.string().parse(active.link.session_id));
      // activeDevice and metering.entries hold the member, device and session
      // through the synchronous handoff. Never await the transport here.
      act?.(owner, book);
      return { owner, book };
    });
  }
  async function authorized(token: string, scope: string) {
    const state = await read(token, scope);
    if (
      !Array.from(state.book.attempts.values()).some(
        (a) => a.status === "reserved" && a.request.expires <= clock(),
      )
    )
      return state;
    await writer.repair(scope, true);
    return read(token, scope);
  }
  const record = (scope: string, value: unknown) =>
    writer.record(scope, `g-${crypto.randomUUID()}`, value);
  return {
    async status(token, raw) {
      const id = address.parse(raw);
      const { owner, book } = await authorized(token, id.scope);
      const a = lookup(book, id);
      requireThat(a.request.device === owner);
      return view(a, id);
    },
    async recover(token, raw) {
      const { scope, operation } = address.omit({ attempt: true }).parse(raw);
      const { owner, book } = await authorized(token, scope);
      const a = book.operations.get(operation);
      requireThat(a?.request.device === owner && a.request.gateway?.request.scope === scope);
      return view(a, { scope, operation, attempt: a.request.attempt });
    },
    async withStatus(token, raw, act) {
      const id = address.parse(raw);
      await read(token, id.scope, (owner, book) => {
        const a = lookup(book, id);
        requireThat(a.request.device === owner);
        act(view(a, id));
      });
    },
    async mediaDelivered(raw, mediaReceipt) {
      const { scope, operation, attempt } = address.parse(raw);
      requireThat(mediaReceipt, "delivery");
      await record(scope, { type: "sent", operation, attempt, mediaReceipt });
    },
    async record(raw, evidence, delivery) {
      const id = address.parse(raw);
      const a = lookup(await writer.inspect(id.scope), id);
      const result = report.parse(evidence);
      const { operation, attempt } = id;
      if (result.state === "void") {
        if (a.status === "void") requireThat(a.proof === result.proof, "proof");
        else await record(id.scope, { type: "void", operation, attempt, proof: result.proof });
      } else {
        requireThat(
          delivery !== "delivered" || a.request.gateway?.request.format !== "image",
          "delivery",
        );
        const { state: _, ...receipt } = result;
        await record(id.scope, { type: "settle", operation, attempt, ...receipt, delivery });
      }
    },
    async prepare(token, request, input, attempt, until, previous) {
      const r = intent.parse(request);
      const { scope, operation, policy, series, maxUSD } = r;
      const { owner, book } = await authorized(token, scope);
      const prior = book.operations.get(operation);
      requireThat(
        (prior?.request.attempt ?? null) === previous &&
          current(book).plan === r.plan &&
          book.policy.revision === policy &&
          !book.incident,
      );
      const binding = () => choose(r, profile(scope), clock(), input, prior?.request.route.model);
      const chosen = structuredClone(binding());
      const { host, quota, route, data, country } = chosen;
      const term = current(book).id;
      const terms = current(book).release?.terms;
      const cached = r.cache === "5m" ? input : 0;
      const target = { operation, attempt };
      const cmd: Input<"reserve"> = {
        type: "reserve",
        ...target,
        series,
        device: owner,
        expires: until,
        policy,
        maxUSD,
        replaces: previous,
        gateway: { request: r, term, input, until, country, data },
        route: { ...route, rates: [...route.rates] },
        cache: cached ? "on" : "off",
        maximum: {
          input,
          cacheRead: cached,
          cacheWrite: cached,
          reasoning: r.reasoning,
          output: r.format === "image" ? 0 : r.output,
          media: r.format === "image" ? r.output : 0,
          tool: r.tool,
        },
      };
      let held = false,
        armed = false,
        started = false;
      async function check() {
        requireThat(
          (await read(token, scope)).owner === owner &&
            clock() < until &&
            JSON.stringify(chosen) === JSON.stringify(binding()),
          "stale",
        );
      }
      return {
        ticket: {
          ...(terms ? { capacity: [terms.normal, terms.peak] as [number, number] } : {}),
          scope,
          ...target,
          host,
          quota,
          region: r.region,
          model: route.model,
          deployment: route.deployment,
          until,
        },
        async hold() {
          await check();
          held = (await record(scope, cmd)).fresh;
          requireThat(held);
        },
        async arm() {
          await check();
          requireThat(held && !armed && !started, "permit");
          armed = (await record(scope, { type: "dispatch", ...target, device: owner, route })).send;
          return armed;
        },
        async start(launch) {
          await read(token, scope, (acting, b) => {
            const a = b.attempts.get(attempt);
            requireThat(
              held &&
                armed &&
                !started &&
                acting === owner &&
                a?.status === "unknown" &&
                a.candidate === clock() &&
                current(b).id === term &&
                current(b).release?.number === current(book).release?.number &&
                !b.incident &&
                b.policy.revision === policy &&
                JSON.stringify(chosen) === JSON.stringify(binding()),
              "stale",
            );
            armed = false;
            started = launch(a.candidate);
            requireThat(started, "start");
          });
        },
        async abandon() {
          requireThat(!started, "submitted");
          if (!held) return;
          armed = false;
          const a = (await writer.inspect(scope)).attempts.get(attempt);
          if (a?.status === "reserved") await record(scope, { type: "cancel", ...target });
          if (a?.status === "unknown")
            await record(scope, { type: "void", ...target, proof: `local-${crypto.randomUUID()}` });
        },
        async sent() {
          await record(scope, { type: "sent", ...target });
        },
      };
    },
  };
}
