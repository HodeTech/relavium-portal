import { z } from "zod";
import { scope } from "../../packages/config/src/index.ts";

const request = z.strictObject({
  parts: z.int().min(1).max(16),
  result: z.enum(["complete", "interrupt", "throttle"]),
});
export const rehearsal = {
  environment: "staging-rehearsal",
  mail: "memory",
  provider: "memory",
  payment: "memory",
  identity: "memory",
  status: "memory",
};

// A closed set of in-process substitutes. There is no network transport or user-supplied callback.
export function laboratory(
  input: unknown,
  receipts = new Set<string>(),
  monitor?: {
    clock: () => number;
    terminal: (event: unknown) => boolean;
    capacityRefusal: (ended: number, delay: number) => boolean;
  },
) {
  const { namespace } = scope(input, "gateway");
  const pending = new Set<number>();
  const key = (order: string) => `${scope(input, "api").namespace}/${order}`;
  let attempts = 0;
  return {
    namespace,
    capture(order: string) {
      receipts.add(key(order));
    },
    confirmed(order: string) {
      return receipts.has(key(order));
    },
    active: () => pending.size,
    available: () => pending.size < 64,
    attempts: () => attempts,
    provider(value: unknown) {
      const queued = monitor?.clock() ?? 0;
      const { parts, result } = request.parse(value);
      if (pending.size >= 64) {
        const ended = monitor?.clock() ?? 0;
        monitor?.capacityRefusal(ended, ended - queued);
        return new Response(null, { status: 429 });
      }
      const id = ++attempts;
      const dispatched = monitor?.clock() ?? 0;
      let first: number | undefined;
      function finish(outcome: string) {
        if (!monitor) return;
        const ended = monitor.clock();
        monitor.terminal({
          scope: "synthetic-a",
          operation: `op-${id}`,
          attempt: `first-${id}`,
          ended,
          durationMs: ended - dispatched,
          result: outcome,
          queueMs: dispatched - queued,
          ...(first === undefined ? {} : { firstMs: first - dispatched }),
        });
      }
      if (result === "throttle") {
        finish("throttle");
        return new Response(null, { status: 429 });
      }
      let index = 0;
      pending.add(id);
      return new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (index < parts) {
              first ??= monitor?.clock();
              controller.enqueue(new Uint8Array([++index]));
              return;
            }
            pending.delete(id);
            finish(result === "interrupt" ? "uncertain" : "ok");
            if (result === "interrupt") controller.error(new Error("unknown"));
            else controller.close();
          },
          cancel() {
            if (pending.delete(id)) finish("cancel");
          },
        }),
      );
    },
  };
}
