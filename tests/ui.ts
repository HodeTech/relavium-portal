import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { z } from "zod";
import { cents } from "../apps/portal/src/checkout-ui.tsx";
import { money } from "../apps/portal/src/limits.tsx";
import { ReportChart } from "../apps/portal/src/report-chart.tsx";
import { account, windowState } from "../packages/contracts/src/index.ts";
import { asOf, plans, samples } from "../packages/ui/src/samples.ts";

const owner = { kind: "account", owner: "sample", term: "sample", revision: 1 };
assert.equal(samples.length, plans.length);
for (const [index, short] of samples.entries()) {
  if ("start" in short) assert.ok(short.start <= asOf(short) && asOf(short) < short.reset);
  windowState.parse(short);
  account.parse({ ...owner, plan: plans[index]?.toLowerCase(), short });
}
const active = samples[0];
assert.equal(active?.state, "active");
assert.throws(() => windowState.parse({ ...active, reset: active.start }), z.ZodError);
assert.throws(() => account.parse({ ...owner, plan: "ultra", short: active }), z.ZodError);
assert.throws(
  () => account.parse({ ...owner, plan: "plus", short: { state: "absent" } }),
  z.ZodError,
);
for (const lang of ["en", "tr"] as const) {
  const tr = lang === "tr";
  for (const [units, text] of [
    [0, "0.00"],
    [1, "0.0000001"],
    [24, "0.0000024"],
    [49950000, "4.995"],
  ] as const)
    assert.ok(money(units, tr).includes(tr ? text.replace(".", ",") : text));
  assert.equal(cents(tr ? "5,01" : "5.01", tr), 501);
  assert.equal(cents(tr ? "5.01" : "5,01", tr), -1);
  const empty = renderToStaticMarkup(
    createElement(ReportChart, {
      report: { lang, models: [], days: [], rows: [], model: -1 },
      asOf: 0,
      line: false,
      peakButton: null,
      inspect: () => assert.fail("An empty chart has no peak to inspect"),
    }),
  );
  assert.ok(empty.includes(lang === "tr" ? "Bu dönem için veri yok." : "No data for this period."));
  assert.doesNotMatch(empty, /slider|NaN|Infinity/);
}
console.log("Ten UI samples validated against account and window rules");
