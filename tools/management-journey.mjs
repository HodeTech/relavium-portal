import assert from "node:assert/strict";

export async function verifyManagement({ page, button, fits }) {
  const area = page.locator(".manage");
  const target = area.getByLabel("Change target");
  const inspect = button("Review account access");
  const confirm = async () => {
    await area.getByRole("button", { name: "Confirm action" }).click();
    await area.getByRole("status").filter({ hasText: "Action recorded." }).waitFor();
  };
  await target.selectOption({ label: "Billing example" });
  await button("Review subscription").click();
  await area.getByText("No paid subscription.").waitFor();
  await inspect.click();
  await button("Suspend access").click();
  await area.getByText(/Sign out all devices/).waitFor();
  await button("Go back").click();
  await button("Suspend access").press("Enter");
  await confirm();
  await inspect.click();
  await page.locator(".operations .ops-overview").waitFor({ state: "hidden" });
  await button("Restore access").click();
  await confirm();
  await inspect.click();
  await area.getByText("Access active").waitFor();
  await target.selectOption({ label: "Plan terms · simulation" });
  await button("Compare terms").click();
  await area.getByLabel("Monthly USD").fill("24");
  await area.getByLabel("Annual USD").fill("240");
  await area
    .getByLabel("Effective from (UTC)")
    .fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  await button("Review draft").click();
  await confirm();
  await button("Compare terms").click();
  await area.getByText(/Affected accounts/).waitFor();
  await button("Review activation").click();
  await page.setViewportSize({ width: 320, height: 850 });
  await fits();
  await confirm();
  await button("Compare terms").click();
  await area.getByText(/Scheduled · Plus/).waitFor();
  assert.equal(await area.getByRole("button", { name: "Review activation" }).count(), 0);
  await button("Türkçe").click();
  await area.getByText(/Planlandı · Plus/).waitFor();
  await fits();
  await button("English").click();
  await page.setViewportSize({ width: 1180, height: 850 });
}
