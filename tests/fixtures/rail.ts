import type { Intent, Notice, Outcome } from "../../apps/api/src/checkout/outcomes.ts";
import type { LocalRail } from "../../apps/api/src/checkout/service.ts";

export const fixturePrices = () => ({
  taxBps: 0,
  rates: { USD: 10000 as const, EUR: 9500, TRY: 350000, GBP: 8000 },
});
export class Rail implements LocalRail {
  sent = new Map<string, Intent>();
  records = new Map<string, unknown>();
  notices = new Map<string, Notice>();
  interrupted = false;
  handoff(intent: Intent) {
    if (this.sent.has(intent.order)) throw new Error("duplicate");
    this.sent.set(intent.order, intent);
    if (this.interrupted) throw new Error("lost acknowledgement");
  }
  event(id: string, state: Outcome["state"], at: number, serial = 1) {
    const intent = this.sent.get(id);
    if (!intent) throw new Error("missing order");
    const record = {
      intent,
      state,
      event: crypto.randomUUID(),
      captured: state === "paid" ? at : null,
      serial,
    };
    this.records.set(id, record);
    return record;
  }
  lookup(_scope: string, id: string) {
    return this.records.get(id);
  }
  capture(n: Notice) {
    if (!this.notices.has(n.key)) this.notices.set(n.key, n);
    if (this.interrupted) throw new Error("lost acknowledgement");
  }
}
// Only the reviewed manual outcome may be published in this fixture.
export function billingImpact(
  observation: "declined" | "delayed" | "disrupted",
  reviewed: boolean,
  at: number,
) {
  return observation === "disrupted" && reviewed
    ? { component: "billing", state: "disrupted", updated: at }
    : null;
}
