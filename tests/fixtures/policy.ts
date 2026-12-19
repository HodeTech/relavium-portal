import {
  type Choices,
  capacity,
  mutation,
  notice,
} from "../../packages/contracts/src/permissions.ts";

export const owner = "owner-a";
export const now = "2026-12-19T14:00:00Z";
export class Policy {
  private choices: Choices = {
    extra: false,
    fallback: false,
    monthly: null,
    daily: null,
    recharge: null,
    backup: null,
  };
  private readonly receipts = new Map<string, { intent: string; revision: number }>();
  readonly events = [] as ReturnType<typeof notice.parse>[];
  revision = 1;
  sequence = 1;
  readonly daily = { committed: 7000000n, pending: 0n, reset: "2026-12-20T00:00:00Z" };
  readonly monthly = { committed: 2000000n, pending: 0n, reset: "2027-01-01T00:00:00Z" };
  readonly automatic = { committed: 0n, pending: 0n, reset: this.monthly.reset };
  private readonly outcomes = new Map<string, "sent" | "blocked">();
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
  dispatch(principal: string, operation: string) {
    if (principal !== owner) return "denied";
    const recorded = this.outcomes.get(operation);
    if (recorded) return recorded;
    if (!this.hold || this.hold.operation !== operation) return "denied";
    const { revision } = this.hold;
    if (revision !== this.revision || !this.choices.extra || !this.choices.fallback) {
      // This simulator proves no send took place. Editing alone never releases a hold.
      this.sequence++;
      this.daily.pending -= this.hold.amount;
      this.monthly.pending -= this.hold.amount;
      this.hold = undefined;
      this.outcomes.set(operation, "blocked");
      return "blocked";
    }
    this.outcomes.set(operation, "sent");
    this.hold = undefined;
    return "sent";
  }
  read(principal: string) {
    if (principal !== owner) throw Error("denied");
    const c = this.choices;
    const daily = capacity(c.daily, this.daily),
      monthly = capacity(c.monthly, this.monthly),
      automatic = capacity(c.recharge?.monthlyUSD ?? null, this.automatic);
    const effective = (enabled: boolean, blocked = false) => ({
      enabled: enabled && !blocked,
      reason: !enabled ? "disabled" : blocked ? "blocked" : "allowed",
    });
    return {
      version: "pilot-1",
      owner,
      revision: this.revision,
      sequence: this.sequence,
      effectiveAt: now,
      saved: structuredClone(c),
      effective: {
        extra: effective(c.extra, daily.remaining === "0"),
        fallback: effective(
          c.fallback,
          !c.extra || monthly.remaining === "0" || daily.remaining === "0",
        ),
        monthly: effective(c.monthly !== null),
        daily: effective(c.daily !== null),
        recharge: effective(!!c.recharge, automatic.remaining === "0"),
        backup: effective(!!c.backup),
      },
      limits: { daily, monthly, automatic },
    };
  }
  change(principal: string, input: unknown) {
    const m = mutation.parse(input);
    if (principal !== owner || m.owner !== owner) return "denied";
    const old = this.receipts.get(m.operation);
    const intent = JSON.stringify(m);
    if (old) return old.intent === intent ? old.revision : "conflict";
    if (m.expected !== this.revision) return "stale";
    const c = m.change;
    switch (c.control) {
      case "extra":
        this.choices.extra = c.enabled;
        break;
      case "fallback":
        if (c.enabled && !this.choices.monthly) return "denied";
        this.choices.fallback = c.enabled;
        break;
      case "monthly":
        if (!c.capUSD && !c.stopFallback) return "denied";
        if (c.stopFallback) this.choices.fallback = false;
        this.choices.monthly = c.capUSD;
        break;
      case "daily":
        this.choices.daily = c.capUSD;
        break;
      case "recharge":
        if (c.settings && c.settings.method !== "default-a") return "denied";
        this.choices.recharge = c.settings;
        break;
      case "backup":
        if (c.method && c.method !== "backup-a") return "denied";
        this.choices.backup = c.method;
        break;
    }
    this.sequence++;
    this.revision++;
    this.receipts.set(m.operation, { intent, revision: this.revision });
    this.events.push(
      notice.parse({ version: m.version, owner, revision: this.revision, control: c.control }),
    );
    return this.revision;
  }
}
