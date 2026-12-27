import assert from "node:assert/strict";

const destination = "https://status.relavium.ai/";

// Replay the rendered public link in its own offline context. An unavailable
// destination must never replace the customer workspace or learn its location.
async function unreachable(browser, anchor) {
  const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
  try {
    context.setDefaultTimeout(5000);
    const page = await context.newPage();
    const origin = "https://portal.invalid/account?test=private";
    await context.route("**/*", (route) => {
      if (route.request().url() === origin)
        return route.fulfill({ contentType: "text/html", body: anchor });
      return route.abort("internetdisconnected");
    });
    await page.goto(origin);
    const attempt = context.waitForEvent(
      "requestfailed",
      (request) => request.url() === destination,
    );
    await page.getByRole("link").press("Enter");
    const request = await attempt;
    assert.equal(request.headers().referer, undefined);
    assert.equal(request.method(), "GET");
    assert.equal(page.url(), origin);
  } finally {
    await context.close();
  }
}

export async function checkStatusLink(page, tr) {
  const link = page
    .getByRole("link", {
      name: tr ? "Hizmet durumu (yeni sekme)" : "Service status (new tab)",
      exact: true,
    })
    .first();
  await link.waitFor();
  assert.equal(await link.getAttribute("href"), destination);
  assert.equal(await link.getAttribute("target"), "_blank");
  assert.equal(await link.getAttribute("referrerpolicy"), "no-referrer");
  assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
  if (page.viewportSize().width === 320)
    await unreachable(
      page.context().browser(),
      await link.evaluate((element) => element.outerHTML),
    );
}

export async function statusJourney(page, tr) {
  const panel = page.getByRole("region", {
    name: tr ? "Hizmet sağlığı" : "Service health",
    exact: true,
  });
  await panel.waitFor();
  assert.equal(await panel.getByRole("link").getAttribute("href"), destination);
  const open = panel.locator("summary");
  await open.press("Enter");
  await panel.getByText(tr ? "Yetersiz veri" : "Insufficient data", { exact: true }).waitFor();
  await panel
    .getByRole("heading", { name: tr ? "Planlı bakım" : "Scheduled maintenance", exact: true })
    .waitFor();
  const family = panel.getByRole("checkbox", {
    name: tr ? "Model ailesi A" : "Model family A",
    exact: true,
  });
  const other = panel.getByRole("checkbox", {
    name: tr ? "Model ailesi B" : "Model family B",
    exact: true,
  });
  assert.equal(await family.isChecked(), true);
  await panel
    .getByText(tr ? /Bu örnek.*e-posta göndermez/ : /This example.*sends no email/)
    .waitFor();
  assert.equal(
    await panel.locator("time").first().getAttribute("datetime"),
    "2026-12-01T10:02:00Z",
  );
  await family.press("Space");
  await open.press("Enter");
  await open.press("Space");
  assert.equal(await family.isChecked(), false);
  assert.equal(await other.isChecked(), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.doesNotMatch(
    await panel.innerText(),
    /@|[a-f0-9]{8}-[a-f0-9]{4}-|USD|supplier|payout|attemptId/i,
  );
  await open.press("Enter");
}
