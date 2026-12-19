import { type Traffic, traffic } from "../../packages/contracts/src/index.ts";

// Test double for validated JSON objects only. No HTTP, identity, storage or publication.
export const authority = Object.freeze({
  environment: "staging-rehearsal",
  audience: "test-ingest",
  producer: "aggregate",
  active: true as boolean,
});
type RecordEntry = { value: Traffic; received: number };
export class Receiver {
  private readonly rows = new Map<string, RecordEntry>();
  private activeMap = true;
  withdraw() {
    this.activeMap = false;
  }
  constructor(private readonly clock: () => number) {}
  receive(
    grant: { environment: string; audience: string; producer: string; active: boolean },
    key: string,
    input: unknown,
  ) {
    const now = this.clock();
    if (
      grant.active !== true ||
      grant.environment !== authority.environment ||
      grant.audience !== authority.audience ||
      grant.producer !== authority.producer
    )
      return { status: 403 };
    if (!Number.isSafeInteger(now)) return { status: 503 };
    if (new TextEncoder().encode(JSON.stringify(input)).length > 8192) return { status: 413 };
    const parsed = traffic.safeParse(input);
    if (!parsed.success || key !== parsed.data.id) return { status: 422 };
    const value = parsed.data;
    const id = value.id;
    for (const [k, v] of this.rows) if (now - v.received >= 7 * 86400000) this.rows.delete(k);
    const previous = this.rows.get(id);
    if (previous)
      return JSON.stringify(value) === JSON.stringify(previous.value)
        ? { id, state: "duplicate" }
        : { status: 409 };
    if (
      !this.activeMap ||
      Date.parse(value.observed) > now ||
      now - Date.parse(value.start) > 86400000
    )
      return { status: 422 };
    this.rows.set(id, { value, received: now });
    return { id, state: "stored" };
  }
  // Read exactly the most recently finalized slot, never substitute older evidence for a gap.
  current() {
    const now = this.clock();
    const start = Math.floor(now / 60000) * 60000 - 120000;
    const row = this.rows.get(`evt-${start}`);
    return this.activeMap && row && row.received <= start + 120000 && row.value.complete
      ? structuredClone(row.value.counts)
      : null;
  }
}
