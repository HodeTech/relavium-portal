import assert from "node:assert/strict";

export async function visitStaff(page, key) {
  const active = page.locator(`main h1[data-area="${key}"]`);
  if (await active.count()) return;
  const trigger = page.locator("[data-staff-menu]");
  await page.locator("main h1[data-area]").waitFor();
  if (await trigger.isVisible()) await trigger.click();
  await page.locator(`nav:visible [data-destination="${key}"]`).click();
  await active.waitFor();
  assert.equal(await page.evaluate(() => history.state?.section), key);
}
