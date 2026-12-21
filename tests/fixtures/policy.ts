import {
  type Choices,
  capacity,
  effectiveControls,
  mutation,
  notice,
} from "../../packages/contracts/src/permissions.ts";

export const owner = "owner-a";
export const now = "2026-12-19T14:00:00Z";
export class Policy {
  private readonly choices: Choices = {
    extra: false,
    fallback: false,
    monthly: null,
    daily: null,
    recharge: null,
    backup: null,
  };
  private readonly receipts = new Map<
    string,
    { intent: string; result: number | "denied" | "stale" }
  >();
  readonly events = [] as ReturnType<typeof notice.parse>[];
  revision = 1;
  sequence = 1;
  readonly daily = { committed: 7000000n, pending: 0n, reset: "2026-12-20T00:00:00Z" };
  readonly monthly = { committed: 2000000n, pending: 0n, reset: "2027-01-01T00:00:00Z" };
  readonly automatic = { committed: 0n, pending: 0n, reset: this.monthly.reset };
  private readonly outcomes = new Map<string, "sent" | "blocked" | "uncertain">();
  private hold: { operation: string; revision: number; amount: bigint } | undefined;
  reserveFallback(principal: string, operation: string, amount: bigint) {
    const current = this.read(principal);
    if (
      this.outcomes.has(operation) ||
      this.hold ||
      amount <= 0n ||
      !current.effective.fallback.enabled
    )
      return false;
    for (const period of [current.limits.daily, current.limits.monthly]) {
      if (period.remaining !== null && amount > BigInt(period.remaining)) return false;
    }
    this.sequence++;
    this.daily.pending += amount;
    this.monthly.pending += amount;
    this.hold = { operation, amount, revision: this.revision };
    return true;
  }
  private finish(operation: string, outcome: "sent" | "blocked") {
    if (this.hold?.operation !== operation) return "denied";
    // In this fixed-price example a confirmed send settles the full reservation.
    for (const period of [this.daily, this.monthly]) {
      period.pending -= this.hold.amount;
      if (outcome === "sent") period.committed += this.hold.amount;
    }
    this.sequence++;
    this.hold = undefined;
    this.outcomes.set(operation, outcome);
    return outcome;
  }
  lookup(principal: string, operation: string) {
    if (principal !== owner) return "denied";
    return this.outcomes.get(operation) ?? "denied";
  }
  reconcile(principal: string, operation: string, evidence: "settled" | "unused") {
    const status = this.lookup(principal, operation);
    if (status !== "uncertain") return status;
    return this.finish(operation, evidence === "settled" ? "sent" : "blocked");
  }
  dispatch(principal: string, operation: string, result: "settled" | "uncertain" = "settled") {
    if (principal !== owner) return "denied";
    const recorded = this.outcomes.get(operation);
    if (recorded) return recorded;
    if (this.hold?.operation !== operation) return "denied";
    const { revision } = this.hold;
    if (revision !== this.revision || !this.choices.extra || !this.choices.fallback) {
      // This simulator proves no send took place. Editing alone never releases a hold.
      return this.finish(operation, "blocked");
    }
    if (result === "settled") return this.finish(operation, "sent");
    this.outcomes.set(operation, "uncertain");
    return "uncertain";
  }
  read(principal: string) {
    if (principal !== owner) throw new Error("denied");
    const c = this.choices;
    const daily = capacity(c.daily, this.daily),
      monthly = capacity(c.monthly, this.monthly),
      automatic = capacity(c.recharge?.monthlyUSD ?? null, this.automatic);
    const limits = { daily, monthly, automatic };
    return {
      version: "pilot-2",
      owner,
      revision: this.revision,
      sequence: this.sequence,
      effectiveAt: now,
      saved: structuredClone(c),
      effective: effectiveControls(c, limits),
      limits,
    };
  }
  change(principal: string, input: unknown) {
    const m = mutation.parse(input);
    if (principal !== owner || m.owner !== owner) return "denied";
    const old = this.receipts.get(m.operation);
    const intent = JSON.stringify(m);
    if (old) return old.intent === intent ? old.result : "conflict";
    if (m.expected !== this.revision || !this.apply(m.change)) {
      const result = m.expected !== this.revision ? "stale" : "denied";
      this.receipts.set(m.operation, { intent, result });
      return result;
    }
    this.sequence++;
    this.revision++;
    this.receipts.set(m.operation, { intent, result: this.revision });
    this.events.push(
      notice.parse({
        version: m.version,
        owner,
        revision: this.revision,
        control: m.change.control,
      }),
    );
    return this.revision;
  }
  private apply(c: ReturnType<typeof mutation.parse>["change"]) {
    switch (c.control) {
      case "extra":
        this.choices.extra = c.enabled;
        break;
      case "fallback":
        if (c.enabled && !this.choices.monthly) return false;
        this.choices.fallback = c.enabled;
        break;
      case "monthly":
        if (!c.capUSD && !c.stopFallback) return false;
        if (c.stopFallback) this.choices.fallback = false;
        this.choices.monthly = c.capUSD;
        break;
      case "daily":
        this.choices.daily = c.capUSD;
        break;
      case "recharge":
        if (c.settings && c.settings.method !== "default-a") return false;
        this.choices.recharge = c.settings;
        break;
      case "backup":
        if (c.method && c.method !== "backup-a") return false;
        this.choices.backup = c.method;
        break;
    }
    return true;
  }
}
