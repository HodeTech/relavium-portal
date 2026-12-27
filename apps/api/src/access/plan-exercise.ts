import { immediate, type Subscription } from "@portal/contracts/checkout";
import { type PlanRelease, planTransfer, type TermsReview, termsAt } from "@portal/contracts/staff";
import { anniversary } from "../ledger/windows.ts";

function limits({ terms }: PlanRelease) {
  // Decision 33 allocates half of the monthly list price, in provider micro-USD.
  const monthly = terms.monthly * 5000;
  const weekly = terms.week === null ? null : (monthly * terms.week) / 100;
  const five = weekly === null || terms.short === null ? null : (weekly * terms.short) / 100;
  return { monthly, weekly, five, normal: terms.normal, peak: terms.peak };
}

type Offer = Readonly<{
  order: string;
  item: Subscription;
  revision: PlanRelease;
  cents: number;
  expires: number;
  change: ReturnType<typeof upgrade> | undefined;
}>;
type Paid = Offer & { start: number };

// One monthly-to-annual change at zero fixture tax. The lab supplies settled
// monthly usage. Time, remaining value and price come from the paid and offered terms.
function upgrade(prior: Paid, item: Subscription, annual: number, now: number, used: number) {
  const end = anniversary(prior.start, 1);
  const limit = limits(prior.revision).monthly;
  if (
    !immediate(prior.item, item) ||
    prior.item.plan !== item.plan ||
    now < prior.start ||
    now >= end ||
    !Number.isSafeInteger(used) ||
    used < 0 ||
    used > limit
  )
    throw new Error("Invalid upgrade");
  const basis = {
    value: prior.cents,
    months: prior.item.months,
    future: 0,
    seconds: (end - now) / 1000,
    duration: (end - prior.start) / 1000,
    remaining: limit - used,
    limit,
  };
  const value = planTransfer(basis, annual);
  if (!value.total) throw new Error("Review transfer");
  return { source: prior.order, used, basis, ...value };
}

// Isolated SKU. Terms and clock come from a trusted approval snapshot and
// the lab. No route, customer identifier or processor is accepted.
export function planExercise(read: () => TermsReview, clock: () => number) {
  const submitted = new Map<string, Offer>();
  const paid = new Map<string, Paid>();
  const drafts = new Map<string, Offer>();
  const claimed = new Set<string>();
  const failed = new Set<string>();
  function source(order: string) {
    const prior = paid.get(order);
    if (!prior || claimed.has(order)) throw new Error("Purchase unavailable");
    return prior;
  }
  function preview(order: string, months: 1 | 12, from?: { order: string; used: number }) {
    if (drafts.has(order) || submitted.has(order)) throw new Error("Duplicate order");
    const at = clock();
    const revision = structuredClone(termsAt(read(), at));
    const item: Subscription = { kind: "subscription", months, plan: revision.plan };
    const price = months === 1 ? revision.terms.monthly : revision.terms.annual;
    const change =
      from && upgrade(source(from.order), item, price, Math.floor(at / 1000) * 1000, from.used);
    const offer = {
      order,
      revision,
      item,
      cents: change?.total ?? price,
      change,
      expires: at + 300000,
    };
    drafts.set(order, offer);
    return structuredClone(offer);
  }
  function confirm(order: string, expected: number, cents: number) {
    const offer = drafts.get(order);
    const at = clock();
    const current = termsAt(read(), at);
    if (
      !offer ||
      at >= offer.expires ||
      offer.revision.number !== expected ||
      current.number !== expected ||
      current.plan !== offer.item.plan ||
      offer.cents !== cents
    )
      throw new Error("Review terms again");
    if (offer.change) {
      const prior = source(offer.change.source);
      const fresh = upgrade(
        prior,
        offer.item,
        current.terms.annual,
        Math.floor(at / 1000) * 1000,
        offer.change.used,
      );
      if (fresh.total !== cents || fresh.credit !== offer.change.credit)
        throw new Error("Review transfer");
      claimed.add(prior.order);
    }
    drafts.delete(order);
    submitted.set(order, offer);
  }
  // Only a definitive processor refusal may release a reserved source.
  function decline(order: string) {
    const offer = submitted.get(order);
    if (!offer || paid.has(order)) throw new Error("Payment mismatch");
    if (failed.has(order)) return;
    failed.add(order);
    if (offer.change) claimed.delete(offer.change.source);
  }
  function observe(order: string, cents: number) {
    const approved = submitted.get(order);
    if (approved?.cents !== cents || failed.has(order)) throw new Error("Payment mismatch");
    if (!paid.has(order)) {
      const start = Math.floor(clock() / 1000) * 1000;
      if (approved.change) {
        const prior = paid.get(approved.change.source);
        if (!prior || start >= anniversary(prior.start, 1)) throw new Error("Review transfer");
      }
      paid.set(order, { ...approved, start });
    }
    return structuredClone(approved);
  }
  function renewal(order: string) {
    const prior = source(order);
    const current = termsAt(read(), clock());
    return {
      rights: structuredClone(prior),
      limits: limits(prior.revision),
      cents: prior.item.months === 1 ? current.terms.monthly : current.terms.annual,
      confirm: prior.revision.number !== current.number || prior.item.plan !== current.plan,
    };
  }
  return { preview, confirm, decline, observe, renewal };
}
