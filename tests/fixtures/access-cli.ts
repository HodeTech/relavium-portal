// Supplemental Portal host only. No installed Relavium binary or personal credentials.
import assert from "node:assert/strict";
import { z } from "zod";
import { environment } from "../environment.ts";

environment();
const { locale, profile, results, confirm } = z
  .strictObject({
    confirm: z.boolean(),
    locale: z.enum(["en", "tr"]),
    profile: z.enum(["new", "personal"]),
    results: z.array(z.enum(["success", "denied", "lookup", "sent"])).max(5),
  })
  .parse(JSON.parse(await Bun.stdin.text()));
const personal = profile === "personal";
const steps = ["agent", "workflow", "refuse", "interrupt", "check", "local"] as const;
const expectations = ["success", "success", "denied", "lookup", "sent"];
assert.deepEqual(results, expectations.slice(0, results.length));
const next = steps[results.length];
assert(next);
const pending = results.includes("lookup");
const text =
  locale === "en" ? "Check status. Do not resend." : "Durumu kontrol edin. Tekrar göndermeyin.";
// A switch is explicit. The local adapter has no gateway call or spending authority.
const selection = next === "local" && confirm ? "byok" : "access";
const local =
  selection === "byok"
    ? { confirmed: confirm, profile: personal ? "existing" : "temporary", output: 2 + 3 }
    : null;
console.log(JSON.stringify({ next, selection, local, notice: pending ? text : "" }));
