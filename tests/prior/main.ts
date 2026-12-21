// Fixed reader v0 for the first private rollback. Keep independent of the candidate package.
import { z } from "zod";

const prior = z.strictObject({
  version: z.literal("pilot-1"),
  asOf: z.iso.datetime({ precision: 0 }),
  expires: z.iso.datetime({ precision: 0 }),
  body: z.strictObject({
    kind: z.literal("account"),
    owner: z.literal("owner-a"),
    revision: z.literal(1),
    term: z.literal("term-a"),
    plan: z.literal("plus"),
    short: z.strictObject({
      state: z.literal("unopened"),
      usedBps: z.literal(0),
      next: z.literal("first"),
    }),
  }),
});
const output = document.querySelector("output");
const sample = prior.safeParse(await (await fetch("/snapshot")).json());
const now = "2026-12-19T14:00:00Z";
if (output && sample.success && sample.data.asOf <= now && now < sample.data.expires) {
  output.value = "Starts with your first included request";
}
