import assert from "node:assert/strict";

export async function verifyCampaignDesk({ page, button, delivery, fits }) {
  const area = page.locator(".campaign-desk");
  const act = (name) => area.getByRole("button", { name, exact: true });
  await act("Kampanya oluştur").press("Enter");
  await area.getByLabel(/Kod \(4/).fill("SPRING50");
  await area.getByLabel("Plus · İndirim (USD)").fill("4,00");
  await area.getByLabel("Pro · İndirim (USD)").fill("25,00");
  await area.getByLabel("Toplam kullanım sayısı").fill("10");
  await area.getByLabel("Promosyon bütçesi (USD)").fill("100");
  const audience = area.getByLabel("Hedef kitle");
  await audience.selectOption("plans");
  await area.getByRole("checkbox", { name: "Plus", exact: true }).check();
  await act("Taslağı önizle").click();
  await area.getByRole("alert").waitFor();
  assert.equal(await act("Kampanya taslağını kaydet").count(), 0);
  await audience.selectOption("new");
  const times = {
    since: "2025-01-23T11:00:59.123",
    starts: "2026-01-01T02:03:04.456",
    ends: "2040-01-01T05:06:07.789",
  };
  for (const [key, value] of Object.entries(times))
    await area.locator(`input[name="${key}"]`).fill(value);
  await act("Taslağı önizle").press("Enter");
  await area.getByText(/Zarar bekleniyor/).waitFor();
  await fits();
  await act("Kampanya taslağını kaydet").tap();
  await area.getByText(/Kampanya işlemi kaydedildi/).waitFor();
  await button("English").tap();
  const inspect = async () => {
    await act("List campaigns").press("Enter");
    await act("Review offer · SPRING50").click();
  };
  await inspect();
  await area.getByText(/59\.123/).waitFor();
  await act("Revise offer").click();
  for (const [key, value] of Object.entries(times))
    assert.equal(await area.locator(`input[name="${key}"]`).inputValue(), value);
  await area.getByLabel("Promotion budget (USD)").fill("110");
  await act("Preview draft").click();
  const draft = page.waitForRequest(
    (r) => r.url().endsWith("/private/v1/staff") && r.postDataJSON()?.task?.kind === "draft",
  );
  await act("Save campaign draft").click();
  const { terms } = (await draft).postDataJSON().task;
  assert.equal(terms.audience.since, Date.parse(`${times.since}Z`));
  assert.equal(terms.starts, Date.parse(`${times.starts}Z`));
  assert.equal(terms.ends, Date.parse(`${times.ends}Z`));
  await area.getByText(/Campaign action recorded/).waitFor();
  await inspect();
  await area.getByText(/Loss expected/).waitFor();
  await area.getByText(/Plus · First month discount .*4\.00/).waitFor();
  await area.getByText(/Pro · First month discount .*25\.00/).waitFor();
  const publish = act("Publish in simulation");
  assert(await publish.isDisabled());
  await area.getByLabel(/I acknowledge the estimated loss/).press("Space");
  assert(await publish.isEnabled());
  delivery.dropOffer = true;
  await publish.press("Enter");
  const check = act("Check campaign action");
  await check.waitFor();
  const reason = page.getByLabel("Reason for action");
  await reason.selectOption("case-review");
  const attempts = [];
  const path = "**/private/v1/staff";
  const denyOnce = (route) => {
    const body = route.request().postDataJSON();
    if (body.task?.kind !== "publish") return route.fallback();
    attempts.push(body);
    return attempts.length === 1
      ? route.fulfill({ status: 403, json: { error: "denied" } })
      : route.fallback();
  };
  await page.route(path, denyOnce);
  try {
    delivery.readFailure = true;
    await check.click();
    await button("Check status").waitFor();
    delivery.readFailure = false;
    await button("Check status").click();
    await check.waitFor();
    delivery.readFailure = true;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await button("Check status").waitFor();
    delivery.readFailure = false;
    await button("Check status").click();
    await check.click();
    await area.getByText(/Campaign action recorded/).waitFor();
    assert.equal(attempts.length, 2);
    assert.deepEqual(attempts[0], attempts[1]);
  } finally {
    delivery.readFailure = false;
    await page.unroute(path, denyOnce);
  }
  await reason.selectOption("case-review");
  await act("List campaigns").tap();
  await act("Add expense · SPRING50").tap();
  await area.getByLabel("Expense (USD)").fill("500");
  await area.getByLabel("Expense reference (UUID)").fill(crypto.randomUUID());
  await act("Review expense").tap();
  await act("Confirm expense").tap();
  await area.getByText(/Campaign action recorded/).waitFor();
  await act("List campaigns").tap();
  await area.getByLabel("Report · SPRING50").check();
  await act("Run report · 1").tap();
  await area.getByText("Acquisition report").waitFor();
  await area.getByText("-$500.00", { exact: true }).waitFor();
  await fits();
  await inspect();
  await act("Close campaign").tap();
  await act("Confirm closure").tap();
  await area.getByText(/Campaign action recorded/).waitFor();
  await reason.selectOption("access-review");
  await button("Türkçe").tap();
}
