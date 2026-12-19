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
  readonly daily = { committed: 7000000n, pending: 1000000n, reset: "2026-12-20T00:00:00Z" };
  readonly monthly = { committed: 2000000n, pending: 1000000n, reset: "2027-01-01T00:00:00Z" };
  readonly automatic = { committed: 0n, pending: 0n, reset: this.monthly.reset };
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
    this.revision++;
    this.receipts.set(m.operation, { intent, revision: this.revision });
    this.events.push(
      notice.parse({ version: m.version, owner, revision: this.revision, control: c.control }),
    );
    return this.revision;
  }
}
