import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { withChromium } from "./chromium.mjs";

// This review consumes only the single generated file. Test the separate
// authenticated journey with tools/accounts.mjs after a full build.
export async function checkCustomerPreview(file, measure = false) {
  const entries = [];
  await withChromium(async (browser) => {
    const page = await browser.newPage({
      offline: true,
      colorScheme: "light",
      timezoneId: "Europe/Istanbul",
      serviceWorkers: "block",
      hasTouch: true,
      viewport: { width: 1180, height: 850 },
    });
    page.setDefaultTimeout(3500);
    const url = pathToFileURL(file).href;
    const faults = [];
    page.on("request", (r) => {
      if (r.url() !== url) faults.push("external request");
    });
    page.on("pageerror", () => faults.push("page error"));
    page.on("console", (m) => {
      if (m.type() === "error") faults.push("console error");
    });
    await page.clock.setFixedTime(new Date("2026-12-22T13:35:00+03:00"));
    if (measure) await page.coverage.startJSCoverage();
    await page.goto(url);
    const click = (name) => page.getByRole("button", { name, exact: true }).click();
    await page.locator(".overview").waitFor();
    for (const tr of [true, false]) {
      const copy = (english, turkish) => (tr ? turkish : english);

      if (!tr) await click("English");
      await page.waitForFunction(
        (locale) => document.documentElement.lang === locale,
        copy("en", "tr"),
      );
      await page
        .getByRole("heading", { name: copy("Dashboard", "Genel bakış"), level: 1 })
        .waitFor();
      await click(copy("Get started", "Başlangıç"));
      await checkCommandColors(page);
      await click(copy("Dark theme", "Koyu tema"));
      await page.locator(".surface.dark").waitFor();
      await checkCommandColors(page);
      await click(copy("Light theme", "Açık tema"));
      await click(copy("Dashboard", "Genel bakış"));
      await click(copy("Open usage report", "Kullanım raporunu aç"));
      await page.getByRole("slider").waitFor();
      await checkDailyReport(page, tr);
      await click(copy("View plan", "Planı incele"));
      assert.equal(await page.locator(".personal-plan .row").count(), 3);
      await click(copy("View invoices", "Faturaları görüntüle"));
      await page
        .getByRole("heading", { name: copy("No invoices yet", "Henüz fatura yok") })
        .waitFor();
      await click(copy("Plans", "Planlar"));
      await click(copy("Manage devices", "Cihazları yönet"));
      assert.ok(await page.locator('input[name="code"]').isDisabled());
      await click(copy("Disconnect all", "Tüm bağlantıları kes"));
      await click(copy("Cancel", "Vazgeç"));
      assert.equal(await page.locator(".device-list li").count(), 3);
      await click(copy("Disconnect all", "Tüm bağlantıları kes"));
      await click(copy("Confirm disconnect", "Bağlantıyı kesmeyi onayla"));
      assert.equal(await page.locator(".device-list li").count(), 0);
      await click(copy("Sign out", "Çıkış yap"));
      assert.ok(await page.locator('input[type="email"]').isDisabled());
      await click(copy("Return to sample account", "Örnek hesaba dön"));
      assert.equal(await page.locator(".connections li").count(), 3);
    }
    if (measure) entries.push(...(await page.coverage.stopJSCoverage()));
    await page.close();
    assert.deepEqual(faults, []);
    await checkLocalHours(browser, url);
  });
  return entries;
}

async function checkCommandColors(page) {
  const commands = page.locator(".setup-guide .command");
  await commands.first().waitFor();
  const expected = await page.evaluate(() => ({
    background: getComputedStyle(document.querySelector(".surface")).backgroundColor,
    text: getComputedStyle(document.querySelector("main h1")).color,
    icon: getComputedStyle(document.querySelector("nav [aria-current]")).color,
  }));
  const skip = page.locator(".skip-work");
  await skip.focus();
  assert.equal(await skip.evaluate((button) => getComputedStyle(button).color), expected.icon);
  const rendered = await commands.evaluateAll((rows) =>
    rows.map((row) => ({
      background: getComputedStyle(row).backgroundColor,
      text: getComputedStyle(row.querySelector("code")).color,
      icon: getComputedStyle(row.querySelector("button svg")).color,
    })),
  );
  assert.deepEqual(rendered, [expected, expected]);
}

async function checkLocalHours(browser, url) {
  for (const [snapshot, date, hours, timezoneId = "America/New_York"] of [
    ["2026-03-09T12:00:00-04:00", "2026-03-08", 23],
    ["2026-11-02T12:00:00-05:00", "2026-11-01", 25],
    ["2026-11-01T00:00:00-04:00", "2026-11-01", 1],
    ["2026-09-07T12:00:00-03:00", "2026-09-06", 23, "America/Santiago"],
  ]) {
    const page = await browser.newPage({ offline: true, timezoneId });
    page.setDefaultTimeout(3500);
    await page.clock.setFixedTime(new Date(snapshot));
    await page.goto(url);
    await page.locator('nav:visible [data-area="usage"]').click();
    await page.locator(".filters > button[aria-haspopup]").click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("input").first().fill(date);
    await dialog.locator("input").last().fill(date);
    await dialog.locator("button.primary").click();
    assert.equal(await page.locator(".plot g").count(), hours);
    const slider = page.getByRole("slider");
    await slider.press("Home");
    const labels = new Set();
    let requests = 0;
    for (let i = 0; i < hours; i++) {
      const [label, amount] = (await slider.getAttribute("aria-valuetext")).split(" · ");
      labels.add(label);
      requests += Number.parseInt(amount, 10);
      await slider.press("ArrowRight");
    }
    assert.equal(labels.size, hours);
    assert.equal(requests, Number(await page.locator(".totals b").first().innerText()));
    await page.close();
  }
}

async function checkDailyReport(page, tr) {
  const copy = (english, turkish) => (tr ? turkish : english);

  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  const slider = page.getByRole("slider");
  const calendar = page.locator(".filters > button[aria-haspopup]");
  const total = async () =>
    Number((await page.locator(".totals b").first().innerText()).replace(/\D/g, ""));
  const limits = page.locator(".limits");
  const original = await limits.innerText();
  assert.equal(
    await page.locator(".owner b").innerText(),
    copy("Personal · Free", "Bireysel · Free"),
  );
  assert.match(original, copy(/Resets in 2h/, /2 saat sonra sıfırlanır/));
  assert.match(original, /15:35/);
  const daily = copy("Daily breakdown", "Günlük döküm");
  const history = copy("Request history", "İstek geçmişi");
  const next = copy("Next page", "Sonraki sayfa");
  const dialog = page.getByRole("dialog");
  for (const width of [320, 1180]) {
    await page.setViewportSize({ width, height: 850 });
    const sizes = await limits.locator("svg").evaluateAll((es) => es.map((el) => el.clientWidth));
    assert.equal(sizes.length, 3);
    assert.ok(sizes.every((n) => n > 0 && n === sizes[0]));
    for (const [n, expected] of [
      [7, 482],
      [14, 801],
      [30, 1504],
    ]) {
      await calendar.click();
      await dialog
        .getByRole("button", { name: tr ? `Son ${n} gün` : `Last ${n} days`, exact: true })
        .click();
      assert.equal(await total(), expected);
      assert.equal(await page.locator(".plot g").count(), n);
      await slider.press("Home");
      assert.equal(await slider.inputValue(), "0");
      await slider.press("End");
      assert.equal(await slider.inputValue(), String(n - 1));
      await slider.scrollIntoViewIfNeeded();
      const box = await slider.boundingBox();
      assert.ok(box);
      const i = Math.floor(n / 2);
      await page.touchscreen.tap(box.x + ((i + 0.5) * box.width) / n, box.y + box.height / 2);
      assert.equal(await slider.inputValue(), String(i));
      await click(daily);
      const amounts = await page
        .locator("tbody tr")
        .evaluateAll((es) =>
          es.map((row) =>
            Array.from(row.querySelectorAll("td"), (cell) => Number(cell.textContent)),
          ),
        );
      assert.equal(amounts.length, n);
      assert.equal(
        amounts.reduce((sum, row) => sum + row.at(-1), 0),
        expected,
      );
      const parts = await page.locator(".breakdown button b").allTextContents();
      assert.deepEqual(
        parts.map(Number),
        [0, 1, 2, 3].map((i) => amounts.reduce((sum, row) => sum + row[i], 0)),
      );
      const max = Number(await page.locator(".axis span").first().innerText());
      const plot = await page.locator(".plot g").evaluateAll(
        (es, max) =>
          es.map((group) =>
            Array.from({ length: 4 }, (_, i) => {
              const rect = group.querySelector(`.series-${i}`);
              return rect
                ? Math.round((Number.parseFloat(rect.getAttribute("height")) * max) / 100)
                : 0;
            }),
          ),
        max,
      );
      assert.deepEqual(
        plot,
        amounts.toReversed().map((row) => row.slice(0, 4)),
      );
      await click(copy("Line chart", "Çizgi grafiği"));
      assert.equal(await page.locator(".plot polyline").count(), 1);
      const points = await page
        .locator(".plot circle")
        .evaluateAll(
          (nodes, max) =>
            nodes.map((node) =>
              Math.round(((100 - Number.parseFloat(node.getAttribute("cy"))) * max) / 100),
            ),
          max,
        );
      assert.deepEqual(
        points,
        amounts.toReversed().map((row) => row.at(-1)),
      );
      await slider.press("Home");
      assert.match(
        await slider.getAttribute("aria-valuetext"),
        new RegExp(`· ${amounts.at(-1).at(-1)} `),
      );
      const peak = page.locator(".peak-day");
      await peak.press("Enter");
      const back = page.getByRole("button", {
        name: copy("Back to period", "Döneme dön"),
        exact: true,
      });
      assert.ok(await back.evaluate((el) => el === document.activeElement));
      assert.equal(await total(), 88);
      assert.equal(await page.locator(".plot circle").count(), 14);
      await back.press("Enter");
      assert.ok(await peak.evaluate((el) => el === document.activeElement));
      assert.equal(await total(), expected);
      assert.equal(await page.locator(".plot circle").count(), n);
      await click(copy("Bar chart", "Sütun grafiği"));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await click(history);
    }
    const first = page.locator(".history button").first();
    assert.doesNotMatch(await page.locator("main").innerText(), /token/i);
    await first.press("Enter");
    assert.match(await dialog.innerText(), /rv_30088/);
    assert.match(await dialog.innerText(), copy(/Input tokens/, /Girdi token/));
    await page.keyboard.press("Escape");
    assert.ok(await first.evaluate((el) => el === document.activeElement));
    await click(next);
    await page.locator(".history button").nth(3).click();
    assert.match(await dialog.innerText(), copy(/Unavailable/, /Mevcut değil/));
    await page.keyboard.press("Escape");
    await click(daily);
    const row = page.locator("tbody button").nth(1);
    await row.click();
    assert.match(await page.locator(".report-details h3").innerText(), /66/);
    await click(copy("Back to daily breakdown", "Günlük döküme dön"));
    assert.ok(await row.evaluate((el) => el === document.activeElement));
    await page.locator(".breakdown button").first().click();
    assert.equal(await total(), 631);
    assert.deepEqual(await page.locator(".totals b").allTextContents(), ["631", "21", "38"]);
    assert.deepEqual(await page.locator(".breakdown dd").allTextContents(), [
      copy("2.62 s", "2,62 sn"),
      "30 / 30",
      copy("4.74 s", "4,74 sn"),
    ]);
    assert.equal(await page.locator("tbody tr").count(), 30);
    await page.locator(".peak-day").tap();
    assert.equal(await total(), 38);
    await click(copy("Back to period", "Döneme dön"));
    assert.equal(await total(), 631);
    await click(history);
    assert.match(await page.locator(".pagination").innerText(), /^1–6/);
    await click(copy("Funding source", "Kullanım kaynağı"));
    assert.match(await page.locator(".funding").innerText(), /631/);
    assert.equal(await page.locator(".funding dd").count(), 4);
    await calendar.click();
    const from = dialog.locator("input").first();
    const to = dialog.locator("input").last();
    const low = await from.inputValue();
    const high = await to.inputValue();
    await from.fill(high);
    await to.fill(low);
    assert.ok(await dialog.locator("button.primary").isDisabled());
    await to.fill(high);
    await dialog.locator("button.primary").click();
    assert.equal(await page.locator(".plot g").count(), 14);
    assert.equal(
      await slider.getAttribute("aria-label"),
      copy("Hourly requests", "Saatlik istekler"),
    );
    assert.match(await slider.getAttribute("aria-valuetext"), /^13:00/);
    assert.equal(await total(), 38);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.locator(".filters > button[title]").click(),
    ]);
    const stream = await download.createReadStream();
    let csv = "";
    for await (const chunk of stream) csv += chunk;
    assert.equal(csv, `local_date,model,included_requests\r\n${high},Atlas Code,${await total()}`);
    await download.delete();
    await calendar.click();
    await from.fill(low);
    await to.fill(low);
    await dialog.locator("button.primary").click();
    await page.getByRole("combobox").selectOption("3");
    assert.equal(await total(), 0);
    assert.ok(await page.locator(".empty").isVisible());
    assert.ok(await page.locator(".filters > button[title]").isDisabled());
    await page.locator(".empty button").click();
    assert.equal(await total(), 34);
    assert.equal(await page.locator(".plot g").count(), 24);
    await calendar.click();
    await dialog.getByRole("button", { name: copy("Yesterday", "Dün"), exact: true }).click();
    assert.equal(await total(), 66);
    assert.equal(await page.locator(".plot g").count(), 24);
    await calendar.click();
    await dialog.locator(".presets button").first().click();
    assert.equal(await total(), 88);
    const max = Number(await page.locator(".axis span").first().innerText());
    const requests = await page
      .locator(".plot rect")
      .evaluateAll(
        (bars, max) =>
          bars.reduce(
            (sum, bar) =>
              sum + Math.round((Number.parseFloat(bar.getAttribute("height")) * max) / 100),
            0,
          ),
        max,
      );
    assert.equal(requests, 88);
    await calendar.click();
    await dialog.locator(".presets button").last().click();
    await click(history);
    assert.equal(await total(), 1504);
    assert.equal(await limits.innerText(), original);
  }
}
