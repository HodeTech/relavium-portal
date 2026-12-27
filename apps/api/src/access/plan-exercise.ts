import { immediate, type Subscription, transfer } from "@portal/contracts/checkout";
import { type PlanRelease, type TermsReview, termsAt } from "@portal/contracts/staff";
import { anniversary, ceilings } from "../ledger/windows.ts";

// Local rendering only. The notice references the immutable approval, never the latest plan.
export function planNotice(release: PlanRelease, language: "en" | "tr") {
  const { terms, plan } = release;
  const date = new Date(release.effective).toISOString();
  const usd = new Intl.NumberFormat(language, {
    currency: "USD",
    style: "currency",
    currencyDisplay: "code",
  });
  const monthly = usd.format(terms.monthly / 100);
  const annual = usd.format(terms.annual / 100);
  const omitted = language === "tr" ? "yok" : "none";
  const share = (v: number | null) =>
    v === null ? omitted : new Intl.NumberFormat(language, { style: "percent" }).format(v / 100);
  const week = share(terms.week);
  const short = share(terms.short);
  return language === "tr"
    ? `${plan} için ${date} itibarıyla aylık ${monthly}, yıllık ${annual}. Aylık hakkın haftalık payı ${week}, haftalık hakkın beş saatlik payı ${short}. Eşzamanlı istek sayısı normalde ${terms.normal}, en fazla ${terms.peak}. Mevcut haklarınız dönem sonuna kadar korunur. Yeni koşullarla yenileme için onayınız gerekir.`
    : `${plan} from ${date} costs ${monthly} monthly or ${annual} annually. Weekly share of monthly allowance ${week}, five-hour share of weekly allowance ${short}. Concurrent requests ${terms.normal} normally, ${terms.peak} at peak. Your paid rights last through this term. Renewal on changed terms requires your confirmation.`;
}

function limits({ plan, terms }: PlanRelease) {
  const monthly = ceilings[plan][0];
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
  const limit = ceilings[prior.item.plan][0];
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
    usage: (limit - used) * (100000000 / limit),
  };
  const value = transfer(basis, annual, 0);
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
  function observe(order: string, cents: number) {
    const approved = submitted.get(order);
    if (!approved || cents !== approved.cents) throw new Error("Payment mismatch");
    if (!paid.has(order))
      paid.set(order, { ...approved, start: Math.floor(clock() / 1000) * 1000 });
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
  return { preview, confirm, observe, renewal };
}
