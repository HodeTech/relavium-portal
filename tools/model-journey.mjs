import assert from "node:assert/strict";
import { project } from "../apps/api/src/ledger/projection.ts";
import { dispatch, enable, purchase, request, settle } from "../tests/fixtures/ledger.ts";
import { simulation } from "../tests/money.ts";

// Exercise the real limits reader with a separate journal. No merchant or inference request.
export async function modelSpending({
  page,
  button,
  heading,
  copy,
  openMenu,
  fits,
  delivery,
  holdRead,
  reload,
}) {
  const now = Date.now();
  const ledger = simulation("Free", now);
  const models = copy("Models", "Modeller");
  const open = async () => {
    await openMenu(page);
    await button(models).click();
    await heading(models);
  };
  const hint = page
    .locator(".model-list summary small")
    .filter({ hasText: /Extra Usage|Ek Kullanım/ });
  const label = (en, tr) => copy(`Extra Usage · ${en}`, `Ek Kullanım · ${tr}`);
  const disabled = label(
    "Enable to use your prepaid balance",
    "Ön ödemeli bakiyenizi kullanmak için açın",
  );
  const allowed = label(
    "Uses prepaid balance without another prompt if funds and limits allow",
    "Bakiye ve limitler yeterliyse ön ödemeli bakiyeniz ek onay olmadan kullanılır",
  );
  const unavailable = label(
    "Check spending settings before use",
    "Kullanmadan önce harcama ayarlarını kontrol edin",
  );
  const usage = copy("Usage", "Kullanım");
  const viewUsage = async () => {
    await button(copy("Go to Usage", "Kullanıma git")).click();
    await heading(usage);
    await button(copy("Spending settings", "Harcama ayarları")).click();
  };
  const refresh = page.locator(".limits").getByRole("button", {
    name: copy("Refresh spending details", "Harcama bilgilerini yenile"),
  });
  async function unverified() {
    await refresh.waitFor();
    assert.equal(
      await page.locator(".limits strong, .spending legend, .spending input").count(),
      0,
    );
    assert.equal(await page.locator(".spend-review").count(), 0);
    await fits();
  }
  async function expectHint(text) {
    await hint.first().waitFor();
    assert.deepEqual(await hint.allTextContents(), [text, text]);
    assert.equal(
      await page
        .locator(".model-list summary")
        .getByText(copy("Included", "Plana dahil"), { exact: true })
        .count(),
      3,
    );
    await fits();
  }
  const notify = () =>
    page.evaluate(() => {
      const channel = new BroadcastChannel("account");
      channel.postMessage("usage");
      channel.close();
    });
  async function update(text) {
    await notify();
    await page.getByText(text, { exact: true }).first().waitFor();
    await expectHint(text);
  }
  // A legacy view has inventory but no indication of spending authority.
  delivery.modelUsage = () => undefined;
  await reload(page);
  await heading(copy("Get started", "Başlangıç"));
  await open();
  await expectHint(unavailable);
  delivery.modelUsage = (scope) => project(ledger.book(), scope, now);
  await update(disabled);
  ledger.write(enable);
  await update(
    label(
      "There is too little available purchased balance.",
      "Kullanılabilir satın alınmış bakiye yetersiz.",
    ),
  );
  ledger.write(purchase("cash", "12.000000", now));
  await update(allowed);
  await viewUsage();
  await open();
  await expectHint(allowed);
  const change = (expected, input) => ledger.write({ type: "policy", expected, change: input });
  change(2, { control: "daily", capUSD: "0.000001" });
  await update(label("The remaining daily limit is too low.", "Kalan günlük limit yetersiz."));
  change(3, { control: "daily", capUSD: null });
  const current = delivery.modelUsage;
  delivery.modelUsage = (scope) => {
    const u = current(scope);
    return { ...u, refreshAt: Math.min(u.refreshAt, u.asOf + 1500) };
  };
  await update(allowed);
  // The scheduled read itself may stall after the policy snapshot expires.
  const resumeExpiry = await holdRead(delivery, async () => {});
  try {
    await page.getByText(unavailable, { exact: true }).first().waitFor();
    await expectHint(unavailable);
    await viewUsage();
    await unverified();
    await open();
    change(4, { control: "daily", capUSD: "10.000000" });
    delivery.modelUsage = current;
  } finally {
    resumeExpiry();
  }
  await page.getByText(allowed, { exact: true }).first().waitFor();
  // A failed first request can use up the included window. The next source
  // must disappear immediately when a peer withdraws permission.
  const first = request(crypto.randomUUID(), "metered", 18750, now, "eligible", 5);
  ledger.write(first);
  ledger.write(dispatch(first));
  ledger.write({ ...settle(first), outcome: "failure" });
  await viewUsage();
  await notify();
  const source = page
    .locator(".limits")
    .getByText(copy("Purchased balance", "Satın alınan bakiye"), { exact: true });
  await source.waitFor();
  change(5, { control: "extra", enabled: false });
  const resume = await holdRead(delivery, notify);
  try {
    await unverified();
    await page
      .locator(".spending")
      .getByRole("button", {
        name: copy("Review disabling Extra Usage", "Ek Kullanımı kapatmayı incele"),
      })
      .waitFor();
    await open();
    // A newly mounted model list rechecks the catalog before offering spending advice.
    await page
      .getByText(copy("Checking availability…", "Model erişimi kontrol ediliyor…"), { exact: true })
      .waitFor();
    assert.equal(await hint.count(), 0);
  } finally {
    resume();
  }
  await page.getByText(disabled, { exact: true }).first().waitFor();
  await expectHint(disabled);
  change(6, { control: "extra", enabled: true });
  await update(allowed);
  await viewUsage();
  await source.waitFor();
  // A read already in flight at the next invalidation cannot re-authorize a hint.
  const earlier = await holdRead(delivery, notify);
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("private-usage")));
    await unverified();
  } finally {
    await page.evaluate(() => {
      window.addEventListener(
        "private-checkout",
        () => document.body.setAttribute("data-synced", ""),
        { once: true },
      );
    });
    earlier();
    await page.locator("body[data-synced]").waitFor();
  }
  await unverified();
  await notify();
  await source.waitFor();
  change(7, { control: "extra", enabled: false });
  delivery.readFailure = true;
  try {
    await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/private/v1/account") &&
          r.request().postDataJSON()?.action === "view" &&
          r.status() === 503,
      ),
      notify(),
    ]);
    await unverified();
    await refresh.click();
    await page
      .locator(".limits")
      .getByText(copy(/Refresh failed/, /Güncelleme başarısız/))
      .waitFor();
    await unverified();
  } finally {
    delivery.readFailure = false;
  }
  await refresh.click();
  await page
    .locator(".limits")
    .getByText(copy(/No eligible funds/, /Uygun bakiye yok/))
    .waitFor();
  await button(copy("Enable Extra Usage", "Ek Kullanımı aç")).waitFor();
  await open();
  await expectHint(disabled);
  delivery.modelUsage = undefined;
  await openMenu(page);
  await button(copy("Get started", "Başlangıç")).click();
  await reload(page);
  await heading(copy("Get started", "Başlangıç"));
}
