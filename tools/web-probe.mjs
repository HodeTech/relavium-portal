import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { build } from "vite";
import { withChromium } from "./chromium.mjs";

const [result] = await build({
  configFile: false,
  envDir: false,
  logLevel: "error",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: { write: false, lib: { entry: "tests/button.tsx", formats: ["iife"], name: "test" } },
});
let scratch;
const probe = withChromium(async (browser, home) => {
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(3000);
  await page.addScriptTag({ content: result.output[0].code });

  await page.getByRole("button", { name: "Türkçe" }).waitFor({ timeout: 3000 });
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").textContent({ timeout: 1000 }), "Türkçe");
  scratch = home;
  await page.getByText("missing control").waitFor({ timeout: 50 });
});
await assert.rejects(probe, (error) => {
  // Only the deliberate missing-control timeout exercises cleanup on failure.
  if (scratch === undefined) throw error;
  return error.name === "TimeoutError";
});
assert.ok(!existsSync(scratch), "Browser scratch directory survived cleanup");
