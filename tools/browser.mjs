import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

const browser = await chromium.launch({
  env: { HOME: process.env.HOME, TMPDIR: process.env.TMPDIR },
});
try {
  const apps = process.argv[2] === "preview" ? ["portal", "admin"] : ["portal", "admin", "prior"];
  for (const name of apps) {
    const base = name === "prior" ? `${process.env.HOME}/current/` : `apps/${name}/dist/`;
    const manifest = JSON.parse(readFileSync(`${base}artifact.json`, "utf8"));
    const page = await browser.newPage({
      viewport: { width: 320, height: 640 },
      hasTouch: true,
      serviceWorkers: "block",
    });
    const errors = [];
    const loaded = new Set();
    page.on("pageerror", () => errors.push("script"));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (name === "prior" && url.href === "https://sample.invalid/snapshot")
        return route.fulfill({
          contentType: "application/json",
          path: `${process.env.HOME}/snapshot`,
        });
      const file = url.pathname.slice(1) || "index.html";
      if (url.origin !== "https://sample.invalid" || !Object.hasOwn(manifest.files, file)) {
        errors.push("unmapped");
        return route.abort();
      }
      loaded.add(file);
      return route.fulfill({ path: base + file });
    });
    await page.goto("https://sample.invalid");
    if (name !== "prior") {
      assert.deepEqual([...loaded].sort(), Object.keys(manifest.files).sort());
      for (const [selector, attribute, suffix] of [
        ["script[type=module][src]", "src", ".js"],
        ["link[rel=stylesheet][href]", "href", ".css"],
      ]) {
        const asset = Object.keys(manifest.files).find((path) => path.endsWith(suffix));
        assert.equal(await page.locator(selector).getAttribute(attribute), `/${asset}`);
      }
    }
    await page.getByRole("heading", { level: 1 }).waitFor();
    if (name === "prior") {
      assert.equal(
        await page.locator("output[data-loaded]").innerText(),
        "absent,first,next,active,active,exhausted,uncertain,Unavailable",
      );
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
    assert.notEqual(
      await page.locator(":focus").evaluate((x) => getComputedStyle(x).outlineStyle),
      "none",
    );
    await page.keyboard.press("e");
    assert.equal(await page.getByRole("combobox").inputValue(), "6");
    for (const lang of ["tr", "en"]) {
      for (let index = 0; index < 8; index++) {
        await page.getByRole("combobox").selectOption({ index });
        const status = page.getByRole("status");
        assert.equal(await status.locator("meter").count(), index === 4 || index === 5 ? 0 : 1);
        assert.equal((await status.innerText()).includes("UTC"), [0, 3, 6, 7].includes(index));
        const text = await status.innerText();
        const expected =
          lang === "en"
            ? [
                "38%",
                "first included",
                "next included",
                "100%",
                "Wait for confirmation",
                "Ultra",
                "0%",
                "99.99%",
              ]
            : [
                "%38",
                "İlk paket",
                "Sonraki paket",
                "%100",
                "sonucu bekleyin",
                "Ultra",
                "%0",
                "%99,99",
              ];
        assert.ok(text.includes(expected[index]), text);
        assert.equal(await status.locator("h2").count(), index === 5 ? 0 : 1);
        if (index === 7) assert.ok(text.includes("02:10:30"));
        assert.ok((await page.title()).includes(await page.locator("h1").innerText()));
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
