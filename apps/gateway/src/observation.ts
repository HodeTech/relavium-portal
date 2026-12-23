import { modelId } from "@portal/contracts/catalog";
import { address, intent } from "@portal/contracts/gateway";
import { Minute } from "@portal/operations";
import { z } from "zod";

const ms = z.int().nonnegative().max(86400000);
const sample = address
  .extend({
    model: modelId,
    ended: z.int().positive(),
    queueMs: ms,
    durationMs: ms,
    firstMs: ms.optional(),
    tokensPerSecond: z.number().nonnegative().max(1e10).optional(),
    kind: intent.shape.format,
    result: z.enum([
      "ok",
      "supplier",
      "throttle",
      "timeout",
      "interrupted",
      "uncertain",
      "cancel",
      "accepted",
      "completed",
    ]),
  })
  .refine((s) => s.firstMs === undefined || s.firstMs <= s.durationMs);
export type Sample = z.infer<typeof sample>;

// Only the agreed stream series reaches the pilot-1 receiver. Image acceptance,
// completion and generation rates are independent private populations.
export function observations(start: number, primary: (id: Sample) => boolean) {
  const minute = new Minute(start);
  const seen = new Map<string, string>();
  let rate = 0,
    n = 0,
    accepted = 0,
    completed = 0,
    closed = false;
  function collect(s: Sample) {
    const { kind, model: _, result, tokensPerSecond, scope, ...timing } = s;
    const media = result === "accepted" || result === "completed";
    if (media && kind !== "image") return minute.invalidate();
    if (kind === "image") {
      if (result === "accepted") accepted++;
      if (result === "completed") completed++;
      return;
    }
    if (kind !== "stream" || result === "accepted" || result === "completed" || !primary(s)) return;
    if (
      minute.observe({ ...timing, scope: `s-${scope}`, result }) &&
      tokensPerSecond !== undefined
    ) {
      rate += tokensPerSecond;
      n++;
    }
  }
  return {
    observe(input: Sample) {
      if (closed) return;
      const s = sample.safeParse(input).data;
      if (!s || s.ended < start || s.ended >= start + 60000) return minute.invalidate();
      const id = `${s.scope}/${s.attempt}/${s.result === "completed" ? "completion" : "attempt"}`;
      const prior = seen.get(id);
      const body = JSON.stringify(s);
      if (prior === body) return;
      if (prior || seen.size >= 10000) return minute.invalidate();
      seen.set(id, body);
      collect(s);
    },
    close(now: number) {
      const { internal, observation } = minute.close(now, undefined);
      closed = true;
      seen.clear();
      return {
        observation,
        internal: {
          ...internal,
          accepted,
          completed,
          generation: { samples: n, meanTokensPerSecond: n ? rate / n : null },
        },
      };
    },
  };
}
