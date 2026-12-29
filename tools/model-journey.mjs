import assert from "node:assert/strict";
import { project } from "../apps/api/src/ledger/projection.ts";
import { enable, purchase } from "../tests/fixtures/ledger.ts";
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
  await button(copy("Skip for now", "Şimdilik atla")).click();
  await heading(copy("Usage", "Kullanım"));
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
    change(4, { control: "daily", capUSD: "10.000000" });
    delivery.modelUsage = current;
  } finally {
    resumeExpiry();
  }
  await page.getByText(allowed, { exact: true }).first().waitFor();
  change(5, { control: "extra", enabled: false });
  const resume = await holdRead(delivery, notify);
  try {
    await page.getByText(unavailable, { exact: true }).first().waitFor();
    await expectHint(unavailable);
  } finally {
    resume();
  }
  await page.getByText(disabled, { exact: true }).first().waitFor();
  await expectHint(disabled);
  delivery.modelUsage = undefined;
  await reload(page);
  await heading(copy("Get started", "Başlangıç"));
}
