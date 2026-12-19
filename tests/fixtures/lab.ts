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
export function laboratory(input: unknown, receipts = new Set<string>()) {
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
    attempts: () => attempts,
    provider(value: unknown) {
      const { parts, result } = request.parse(value);
      if (pending.size >= 64 || result === "throttle") return new Response(null, { status: 429 });
      const id = ++attempts;
      let index = 0;
      pending.add(id);
      return new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (index < parts) {
              controller.enqueue(new Uint8Array([++index]));
              return;
            }
            pending.delete(id);
            if (result === "interrupt") controller.error(Error("unknown"));
            else controller.close();
          },
          cancel() {
            pending.delete(id);
          },
        }),
      );
    },
  };
}
