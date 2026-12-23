import { Minute } from "@portal/operations";
import type { Sample } from "./dispatch.ts";

// Only the agreed stream series reaches the pilot-1 receiver. Image acceptance,
// completion and generation rates are independent private populations.
export function observations(start: number, primary: (id: Sample) => boolean) {
  const minute = new Minute(start);
  const accepted = new Set<string>(),
    completed = new Set<string>();
  let rate = 0,
    n = 0;
  return {
    observe(s: Sample) {
      if (s.ended < start || s.ended >= start + 60000) return;
      const { kind, model: _, result, tokensPerSecond, scope, ...timing } = s;
      if (kind === "image") {
        const id = `${scope}/${s.attempt}`;
        if (result === "accepted") accepted.add(id);
        if (result === "completed") completed.add(id);
        return;
      }
      if (kind !== "stream" || result === "accepted" || result === "completed" || !primary(s))
        return;
      if (
        minute.observe({ ...timing, scope: `s-${scope}`, result }) &&
        tokensPerSecond !== undefined
      ) {
        rate += tokensPerSecond;
        n++;
      }
    },
    close(now: number) {
      const { internal, observation } = minute.close(now, undefined);
      return {
        observation,
        internal: {
          ...internal,
          accepted: accepted.size,
          completed: completed.size,
          generation: { samples: n, meanTokensPerSecond: n ? rate / n : null },
        },
      };
    },
  };
}
