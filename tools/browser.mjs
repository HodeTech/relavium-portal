import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const browser = await chromium.launch({
  env: { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR },
});
try {
  for (const name of ["portal", "admin", "prior"]) {
    const base = name === "prior" ? `${process.env.HOME}/current/` : `apps/${name}/dist/`;
    const manifest = JSON.parse(readFileSync(`${base}artifact.json`, "utf8"));
    const page = await browser.newPage({
      viewport: { width: 320, height: 640 },
      hasTouch: true,
      serviceWorkers: "block",
    });
    const errors = [];
    page.on("pageerror", () => errors.push("script"));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      const file = url.pathname.slice(1) || "index.html";
      if (url.origin !== "https://sample.invalid" || !Object.hasOwn(manifest.files, file)) {
        errors.push("unmapped");
        return route.abort();
      }
      return route.fulfill({ path: base + file });
    });
    await page.goto("https://sample.invalid");
    await page.getByRole("heading", { level: 1 }).waitFor();
    if (name === "prior") {
      assert.match(await page.locator("output").innerText(), /first included/);
      assert.deepEqual(errors, []);
      await page.close();
      continue;
    }
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").innerText(), "Türkçe");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "English" }).waitFor();
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").evaluate((el) => el.tagName), "SELECT");
    for (const lang of ["tr", "en"]) {
      for (let index = 0; index < 6; index++) {
        await page.getByRole("combobox").selectOption({ index });
        const status = page.getByRole("status");
        assert.equal(await status.locator("meter").count(), index >= 4 ? 0 : 1);
        assert.equal((await status.innerText()).includes("UTC"), index === 0 || index === 3);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await page.getByRole("button").tap();
      assert.notEqual(await page.locator("html").getAttribute("lang"), lang);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Browser previews passed in EN and TR");
} finally {
  await browser.close();
}
