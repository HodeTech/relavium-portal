// Frozen synthetic reader, deliberately independent of current contract code.
import { z } from "zod";

const id = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const time = z.iso.datetime({ precision: 0 });
const timed = {
  start: time,
  reset: time,
  interval: id,
  pausedSeconds: z.int().positive().optional(),
};
const prior = z.strictObject({
  version: z.literal("pilot-1"),
  asOf: time,
  expires: time,
  body: z.strictObject({
    kind: z.literal("account"),
    owner: id,
    revision: z.int().positive(),
    term: id,
    plan: z.enum(["free", "one", "plus", "pro", "ultra", "max"]),
    short: z.discriminatedUnion("state", [
      z.strictObject({
        state: z.literal("unopened"),
        usedBps: z.literal(0),
        next: z.enum(["first", "next"]),
      }),
      z.strictObject({ state: z.literal("absent") }),
      z.strictObject({
        state: z.literal("uncertain"),
        operation: id,
        attempt: id,
        candidate: time,
      }),
      z.strictObject({ state: z.literal("active"), usedBps: z.int().min(0).max(9999), ...timed }),
      z.strictObject({ state: z.literal("exhausted"), usedBps: z.literal(10000), ...timed }),
    ]),
  }),
});
const output = document.querySelector("output");
const samples: unknown = await (await fetch("/snapshot")).json();
const now = "2026-12-19T14:00:00Z";
if (output && Array.isArray(samples)) {
  output.value = samples
    .map((value) => {
      const item = prior.safeParse(value);
      if (
        !item.success ||
        item.data.body.owner !== "owner-a" ||
        item.data.asOf > now ||
        now >= item.data.expires
      )
        return "Unavailable";
      const w = item.data.body.short;
      return w.state === "unopened" ? w.next : w.state;
    })
    .join(",");
  output.dataset.loaded = "true";
}
