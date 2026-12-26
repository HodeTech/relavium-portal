import {
  type Attempt,
  type Book,
  current,
  Denied,
  day,
  exact,
  type Input,
  type Lot,
  once,
  open,
  type Part,
  requireThat,
  units,
} from "./model.ts";
import { periods, windows } from "./windows.ts";

export function held(b: Book, lot: string, except?: Attempt) {
  let sum = 0;
  for (const a of b.attempts.values())
    if (a !== except && open(a)) sum += a.parts.find((p) => p.lot === lot)?.amount ?? 0;
  return exact(sum);
}
export function ordered(b: Book, now: number, except?: Attempt) {
  return (
    Array.from(b.lots.values())
      // replay() validates contiguous journal sequence. A lot enters this map
      // once, at its original posting. A duplicate never moves it.
      .map((lot, posting) => ({ ...lot, posting: b.individual ? posting : 0 }))
      .filter(
        (l) =>
          !l.refunded && !l.claim && l.issued <= now && (l.expires === null || now < l.expires),
      )
      .map((l) => ({ ...l, free: exact(l.amount + l.restored - l.spent - held(b, l.id, except)) }))
      .filter((l) => l.free > 0)
      .sort(
        (a, d) =>
          (a.expires ?? Infinity) - (d.expires ?? Infinity) ||
          a.issued - d.issued ||
          a.posting - d.posting,
      )
  );
}
function issue(b: Book, c: Input<"purchase" | "grant">, now: number) {
  const purchase = c.type === "purchase";
  const issued = purchase ? c.issued : now;
  requireThat(!b.lots.has(c.lot) && issued <= now);
  once(b.origins, `${c.type}/${c.origin}`);
  b.lots.set(c.lot, {
    id: c.lot,
    issued,
    source: purchase ? "purchased" : c.source,
    amount: units(c.amountUSD),
    spent: 0,
    restored: 0,
    expires: purchase ? null : issued + c.validDays * day,
  });
}
export function funds(
  b: Book,
  c: Input<"purchase" | "grant" | "file" | "refund" | "correct">,
  now: number,
) {
  if (c.type === "purchase" || c.type === "grant") return issue(b, c, now);
  const l = b.lots.get(c.lot);
  requireThat(l?.source === "purchased" && !l.refunded, "lot");
  if (c.type === "correct") {
    const charge = b.attempts.get(c.attempt)?.actual?.parts.find((p) => p.lot === l.id);
    const key = `${c.attempt}/${c.lot}`,
      limit = units(c.verifiedOvercharge),
      amount = units(c.amountUSD);
    const prev = b.corrections.get(key);
    const total = (prev?.total ?? 0) + amount;
    requireThat(charge && limit <= charge.amount && !prev && total <= limit);
    b.corrections.set(key, { limit, total });
    l.restored += amount;
    return;
  }
  requireThat(!l.spent, "consumed");
  if (c.type === "file") {
    requireThat(!l.claim && now < l.issued + 7 * day);
    once(b.origins, `claim/${c.claim}`);
    l.claim = c.claim;
    return;
  }
  if (c.release) {
    requireThat(l.claim === c.claim);
    delete l.claim;
    return;
  }
  requireThat(l.claim === c.claim && held(b, l.id) === 0, "pending");
  once(b.origins, `refund/${c.reference}`);
  l.refunded = c.reference;
}

export function allocate(lots: (Lot & { free: number; posting: number })[], amount: number) {
  const parts: Part[] = [];
  for (const [i, l] of lots.entries()) {
    const next = lots[i + 1];
    if (next?.expires === l.expires && l.issued === next.issued)
      requireThat(l.posting < next.posting, "tie");
    const take = Math.min(l.free, amount);
    parts.push({ lot: l.id, amount: take });
    amount -= take;
    if (!amount) return parts;
  }
  throw new Denied("insufficient");
}

export function select(
  b: Book,
  r: Input<"reserve">,
  provider: number,
  now: number,
  except?: Attempt,
): Part[] {
  const w = windows(b, now, except);
  const { mode, freeUnavailable } = r.route;
  const fallback = mode === "fallback";
  requireThat(mode === "manual" || !w.uncertain, "pending");
  if (mode === "eligible" && !w.exhausted) {
    requireThat(w.available >= provider, "smaller");
    return [];
  }
  if (mode !== "eligible") requireThat(current(b).plan === "Free", "route");
  if (fallback)
    requireThat(
      w.available > 0 && freeUnavailable && b.policy.fallback && b.policy.monthly,
      "fallback",
    );
  const amount = exact(provider * 24);
  requireThat(r.maxUSD && amount <= units(r.maxUSD), "budget");
  const candidates = ordered(b, now, except).filter(
    (l) => mode === "eligible" || l.source === "purchased",
  );
  const parts = allocate(candidates, amount);
  const spending = parts.reduce(
    (sum, p) => sum + (b.lots.get(p.lot)?.source === "purchased" ? p.amount : 0),
    0,
  );
  if (spending) {
    const { daily, monthly } = periods(b, now, except);
    requireThat(b.policy.extra, "consent");
    requireThat(
      (daily.remaining ?? Infinity) >= spending &&
        (!fallback || (monthly.remaining ?? 0) >= spending),
      "cap",
    );
  }
  return parts;
}
export function consume(b: Book, a: Attempt, provider: number) {
  let rest = a.parts.length ? exact(provider * 24) : 0;
  const parts: Part[] = [];
  for (const p of a.parts) {
    if (!rest) break;
    const l = b.lots.get(p.lot),
      amount = Math.min(p.amount, rest);
    requireThat(l && !l.refunded && l.amount + l.restored - l.spent >= amount);
    l.spent = exact(l.spent + amount);
    rest -= amount;
    parts.push({ lot: p.lot, amount });
    if (l.claim) delete l.claim;
  }
  requireThat(rest === 0);
  return parts;
}
