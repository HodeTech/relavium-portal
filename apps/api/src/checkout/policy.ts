import { benefit } from "@portal/contracts/campaigns";
import {
  basis,
  billing,
  type CheckoutAction,
  caseState,
  charge,
  type PlanRelease,
  planRelease,
  profile,
  type Quote,
  quote,
  recharge,
  subscription,
} from "@portal/contracts/checkout";
import { z } from "zod";
import { type Book, current, day, exact, open, requireThat, time } from "../ledger/model.ts";
import { anniversary, valid } from "../ledger/windows.ts";

const id = z.uuid();
export const settings = z.strictObject({
  claims: z
    .record(
      id,
      z.strictObject({
        filed: time,
        state: caseState,
        sequence: z.int().positive(),
        amount: z.int().nonnegative(),
        term: z.string().optional(),
        frozen: time.optional(),
        basis: basis.optional(),
        decided: time.optional(),
        reference: id.optional(),
        posted: time.optional(),
        submitted: time.optional(),
      }),
    )
    .default({}),
  revision: z.int().positive(),
  effective: time,
  profile: profile.nullable(),
  primary: id.nullable(),
  methods: z.array(id).max(8),
  backup: id.nullable(),
  recharge: recharge.nullable(),
  armed: z.boolean(),
  reapprove: z.boolean().default(false),
  reservedCrossing: id.nullable().default(null),
  epoch: z.int().nonnegative().default(0),
  // Before tax confirmation was captured, no automatic mandate covered tax.
  approvedTax: quote.shape.taxBps.nullable().default(null),
  preview: quote.nullable(),
  paidTerm: z.strictObject({ id: z.string(), end: time }).nullable(),
  cancelled: z.string().nullable(),
  refunds: z.int().nonnegative(),
  mandate: z
    .strictObject({ order: id, epoch: z.int().nonnegative(), tax: quote.shape.taxBps })
    .nullable()
    .default(null),
  contract: z
    .strictObject({
      order: id,
      term: z.string(),
      item: subscription,
      release: planRelease.optional(),
      approvedEdition: z.int().nonnegative().optional(),
      next: subscription.nullable(),
      proposal: subscription.optional(),
      tax: quote.shape.taxBps.nullable(),
      epoch: z.int().nonnegative(),
      value: z.int().positive(),
      discount: benefit.optional(),
      eligible: z.boolean(),
      reminders: z.array(z.string()),
    })
    .nullable()
    .default(null),
});
export type Settings = z.infer<typeof settings>;
export function initial(now: number): Settings {
  return {
    revision: 1,
    effective: now,
    profile: null,
    primary: null,
    methods: [],
    backup: null,
    recharge: null,
    armed: false,
    reapprove: false,
    reservedCrossing: null,
    epoch: 0,
    approvedTax: null,
    preview: null,
    paidTerm: null,
    cancelled: null,
    refunds: 0,
    claims: {},
    contract: null,
    mandate: null,
  };
}
export const schedule = z.strictObject({
  rates: billing.shape.rates,
  taxBps: quote.shape.taxBps,
});
export type Schedule = z.infer<typeof schedule>;

export { charge };
export function ready(book: Book, now: number, item: Quote["item"], change = false) {
  const t = current(book);
  return (
    (!book.paused || item.kind === "manual") &&
    valid(t, now) &&
    !Array.from(book.attempts.values()).some(open) &&
    (item.kind !== "subscription" || (change ? t.plan !== "Free" : t.plan === "Free"))
  );
}
export function preview(
  s: Settings,
  book: Book,
  scope: string,
  now: number,
  item: Quote["item"],
  tax: number,
  release?: PlanRelease,
): Quote {
  requireThat(s.profile && s.primary && ready(book, now, item));
  return quote.parse({
    scope,
    id: crypto.randomUUID(),
    revision: s.revision + 1,
    policy: "individual-1",
    term: current(book).id,
    method: s.primary,
    item,
    profile: s.profile,
    created: now,
    expires: now + 300000,
    currency: "USD",
    ...(release ? { release } : {}),
    ...charge(item, tax, undefined, release),
  });
}
export function lifecycle(book: Book, s: Settings, now: number) {
  const t = current(book);
  const previousEnd = book.paused ? null : (s.paidTerm?.end ?? null);
  const renewal = t.plan === "Free" ? previousEnd : anniversary(t.anchor, t.months) + t.paused;
  const cancelled =
    s.cancelled !== null && s.cancelled === (t.plan === "Free" ? s.paidTerm?.id : t.id);
  const expired = renewal !== null && now >= renewal;
  const retryUntil = expired && !cancelled && now < renewal + 3 * day ? renewal + 3 * day : null;
  return { renewal: cancelled ? null : renewal, retryUntil, ended: expired && !retryUntil };
}
export function above(b: Book, s: Settings) {
  let settled = 0;
  for (const l of b.lots.values())
    if (l.source === "purchased" && !l.refunded && !l.claim)
      settled = exact(settled + l.amount + l.restored - l.spent);
  return !!s.recharge && settled > s.recharge.threshold * 100000;
}
export function edit(
  s: Settings,
  c: CheckoutAction["command"],
  book: Book,
  now: number,
  tax: number,
) {
  switch (c.kind) {
    case "profile":
      if (s.profile && JSON.stringify(s.profile) !== JSON.stringify(c.profile)) {
        s.mandate = null;
        s.recharge = null;
        s.reapprove = false;
        s.reservedCrossing = null;
        s.armed = false;
        s.approvedTax = null;
      }
      if (s.contract && JSON.stringify(s.profile) !== JSON.stringify(c.profile))
        s.contract.tax = null;
      s.profile = c.profile;
      break;
    case "save": {
      requireThat(s.methods.length < 8);
      const method = crypto.randomUUID();
      s.methods.push(method);
      s.primary ??= method;
      break;
    }
    case "default":
      requireThat(s.methods.includes(c.method));
      s.primary = c.method;
      if (s.primary === s.backup) s.backup = null;
      break;
    case "remove":
      requireThat(s.methods.includes(c.method));
      if (s.primary === c.method) {
        // A backup may never silently become the default.
        requireThat(s.methods.length === 1 && !s.recharge && !lifecycle(book, s, now).renewal);
        s.primary = null;
      }
      if (s.backup === c.method) s.backup = null;
      s.methods = s.methods.filter((x) => x !== c.method);
      break;
    case "backup":
      requireThat(!c.method || (s.primary !== c.method && s.methods.includes(c.method)));
      s.backup = c.method;
      break;
    case "recharge":
      return editRecharge(s, c, book, now, tax);
    default:
      requireThat(false);
  }
}

function editRecharge(
  s: Settings,
  c: Extract<CheckoutAction["command"], { kind: "recharge" }>,
  book: Book,
  now: number,
  tax: number,
) {
  requireThat(
    !c.rule || (s.primary && s.profile && !book.paused && !lifecycle(book, s, now).ended),
  );

  if (c.rule)
    requireThat(
      c.rule.cap >= charge({ kind: "automatic", cents: c.rule.cents }, tax).total &&
        c.taxBps === tax,
      "stale",
    );
  s.reapprove = false;
  s.approvedTax = c.rule ? tax : null;
  const crossing = !!c.rule && s.armed && s.recharge?.threshold === c.rule.threshold;
  if (!c.rule || s.recharge?.threshold !== c.rule.threshold) s.reservedCrossing = null;
  s.recharge = c.rule;
  s.armed = crossing || above(book, s);
}
