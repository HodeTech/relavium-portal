import { z } from "zod";
import { instant } from "./service.ts";

const count = z.int().min(0).max(1000000);
export const counts = z.strictObject({
  ok: count,
  supplier: count,
  service: count,
  throttle: count,
  timeout: count,
  interrupted: count,
  uncertain: count,
  limit: count,
  balance: count,
  invalid: count,
  cancel: count,
});
export type Counts = z.infer<typeof counts>;
export function empty(): Counts {
  return {
    ok: 0,
    supplier: 0,
    service: 0,
    throttle: 0,
    timeout: 0,
    interrupted: 0,
    uncertain: 0,
    limit: 0,
    balance: 0,
    invalid: 0,
    cancel: 0,
  };
}
export function eligible(c: Counts) {
  return c.ok + c.supplier + c.service + c.throttle + c.timeout + c.interrupted + c.uncertain;
}
export function stamp(ms: number) {
  if (!Number.isSafeInteger(ms) || ms % 1000 !== 0) throw new RangeError("Whole seconds required");
  return instant.parse(new Date(ms).toISOString().replace(".000Z", "Z"));
}
export const traffic = z
  .strictObject({
    schema: z.literal("1.0"),
    id: z.string().regex(/^evt-\d{10,13}$/),
    producer: z.literal("aggregate"),
    series: z.literal("route-a-stream"),
    map: z.literal("map-seven"),
    release: z.literal("build-nine"),
    start: instant,
    observed: instant,
    revision: z.literal(1),
    kind: z.literal("traffic"),
    region: z.literal("all"),
    complete: z.boolean(),
    counts,
  })
  .refine(
    (x) =>
      Date.parse(x.start) % 60000 === 0 &&
      Date.parse(x.observed) === Date.parse(x.start) + 60000 &&
      x.id === `evt-${Date.parse(x.start)}` &&
      (x.complete || Object.values(x.counts).every((n) => n === 0)),
  );
export type Traffic = z.infer<typeof traffic>;
export function bucket(start: number, c: Counts, complete = true) {
  return traffic.parse({
    schema: "1.0",
    id: `evt-${start}`,
    producer: "aggregate",
    series: "route-a-stream",
    map: "map-seven",
    release: "build-nine",
    start: stamp(start),
    observed: stamp(start + 60000),
    revision: 1,
    kind: "traffic",
    region: "all",
    complete,
    counts: c,
  });
}
