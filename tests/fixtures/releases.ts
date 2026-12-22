import assert from "node:assert/strict";
import { correct, publish } from "../../apps/api/src/publication/release.ts";
import { receive, review, type State } from "../../apps/api/src/publication/review.ts";
import { verifiedSource } from "../../apps/api/src/publication/source.ts";
import { row } from "./catalog.ts";
import { deployments, instant, selection } from "./deployments.ts";
export function candidate(n: number) {
  const item = verifiedSource(row(n));
  assert(item);
  return item.source;
}
export function approve(s: State) {
  const decision = review(s, { kind: "approve" }, "reviewer", 1, instant);
  assert(decision);
  return decision;
}
export function promote(s: State, restore = false) {
  const staged = publish(
    s,
    restore ? { kind: "restore" } : { kind: "stage", selection },
    1,
    instant,
    instant,
  );
  assert(staged);
  const released = publish(staged, { kind: "promote" }, 1, instant, instant);
  assert(released);
  return released;
}
export function rehearsalReleases() {
  const initial = promote(
    approve({ ...receive(undefined, candidate(11), 1), rules: deployments() }),
  );
  const pending = receive(initial, candidate(13), 1);
  const larger = promote(approve(pending));
  const corrected = correct(larger, receive(larger, candidate(14), 1), 1, instant);
  const reduced = receive(corrected, candidate(15), 1);
  const withdrawn = receive(reduced, candidate(16), 1);
  const fixed = promote(approve(withdrawn));
  const rollback = promote(fixed, true);
  return { initial, pending, larger, corrected, reduced, withdrawn, fixed, rollback };
}
