import type { Subscription } from "@portal/contracts/checkout";
import { type PlanRelease, type TermsReview, termsAt } from "@portal/contracts/staff";

type Offer = Readonly<{ order: string; item: Subscription; revision: PlanRelease; cents: number }>;

// One isolated buyer and SKU. Terms and clock come from a trusted approval
// snapshot and the lab. No route, customer identifier or processor is accepted.
export function planExercise(read: () => TermsReview, clock: () => number) {
  const submitted = new Map<string, Offer>();
  const paid = new Map<string, Offer>();
  const drafts = new Map<string, Offer>();
  function preview(order: string, months: 1 | 12) {
    if (drafts.has(order) || submitted.has(order)) throw new Error("Duplicate order");
    const revision = termsAt(read(), clock());
    const item: Subscription = { kind: "subscription", months, plan: revision.plan };
    const cents = months === 1 ? revision.terms.monthly : revision.terms.annual;
    const offer = { order, revision, item, cents };
    drafts.set(order, offer);
    return structuredClone(offer);
  }
  function confirm(order: string, expected: number, cents: number) {
    const offer = drafts.get(order);
    const current = termsAt(read(), clock());
    if (
      !offer ||
      offer.revision.number !== expected ||
      current.number !== expected ||
      current.plan !== offer.item.plan ||
      offer.cents !== cents
    )
      throw new Error("Review terms again");
    drafts.delete(order);
    submitted.set(order, offer);
  }
  function observe(order: string, cents: number) {
    const approved = submitted.get(order);
    if (!approved || cents !== approved.cents) throw new Error("Payment mismatch");
    if (!paid.has(order)) paid.set(order, approved);
    return structuredClone(approved);
  }
  function renewal(order: string) {
    const prior = paid.get(order);
    const current = termsAt(read(), clock());
    if (!prior) throw new Error("Unknown purchase");
    return {
      rights: structuredClone(prior),
      confirm: prior.revision.number !== current.number || prior.item.plan !== current.plan,
    };
  }
  return { preview, confirm, observe, renewal };
}
