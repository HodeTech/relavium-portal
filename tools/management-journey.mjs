import assert from "node:assert/strict";

async function verifyPages(page, delivery) {
  const area = page.locator(".operations");
  const select = area.getByRole("button", { name: "Billing example" });
  const requests = [];
  delivery.timeline = requests;
  try {
    await select.click();
    await area.getByRole("button", { name: "Next page" }).click();
    await area.getByText(/Active · Page 2/).waitFor();
    await area.getByRole("button", { name: "Previous page" }).click();
    await area.getByText(/Active · Page 1/).waitFor();
    const [fresh, next, back] = requests;
    assert.equal(fresh.input.snapshot, undefined);
    assert.equal(next.input.snapshot, fresh.snapshot);
    assert.equal(back.input.snapshot, fresh.snapshot);
  } finally {
    delivery.timeline = undefined;
  }
}

async function reconcile(page, button, delivery, target) {
  const attempts = [];
  const capture = (request) => {
    if (!request.url().endsWith("/private/v1/staff")) return;
    const input = request.postDataJSON();
    if (input.action === "manage") attempts.push(input);
  };
  page.on("request", capture);
  try {
    delivery.dropManage = true;
    await button("Confirm action").click();
    await button("Check action").waitFor();
    await target.selectOption({ label: "Plan terms · simulation" });
    assert.equal(await button("Check action").count(), 0);
    const why = page.getByLabel("Reason for action");
    await why.selectOption("training");
    await target.selectOption({ label: "Billing example" });
    assert(await button("Check action").isDisabled());
    await why.selectOption("case-review");
    await button("Check action").click();
    await page
      .locator(".manage")
      .getByText(/Action recorded/)
      .waitFor();
    assert.equal(attempts.length, 2);
    assert.deepEqual(attempts[1], attempts[0]);
  } finally {
    delivery.dropManage = false;
    page.off("request", capture);
  }
}

export async function verifyManagement({ page, button, fits, delivery }) {
  await verifyPages(page, delivery);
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
  await button("Suspend access").waitFor();
  assert(await page.locator(".operations .ops-overview").isVisible());
  await button("Suspend access").click();
  await area.getByText(/Sign out all devices/).waitFor();
  await button("Go back").click();
  await button("Suspend access").press("Enter");
  await reconcile(page, button, delivery, target);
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
