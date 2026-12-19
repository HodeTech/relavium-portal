import assert from "node:assert/strict";
import { chromium } from "playwright";
import { build } from "vite";

const [result] = await build({
  configFile: false,
  envFile: false,
  logLevel: "error",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: { write: false, lib: { entry: "tests/button.tsx", formats: ["iife"], name: "test" } },
});
const browser = await chromium.launch({
  env: { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR },
});
try {
  const page = await browser.newPage({ offline: true });
  await page.addScriptTag({ content: result.output[0].code });

  await page.getByRole("button", { name: "Türkçe" }).waitFor({ timeout: 3000 });
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").textContent({ timeout: 1000 }), "Türkçe");
} finally {
  await browser.close();
}
