import assert from "node:assert/strict";
import { visitStaff } from "./staff-navigation.mjs";

async function verifyDiscardPrompt(page, action, discard = false) {
  let prompt;
  const respond = (dialog) => {
    prompt = dialog.message();
    return discard ? dialog.accept() : dialog.dismiss();
  };
  page.once("dialog", respond);
  try {
    await action();
    assert.match(prompt, /Discard unsaved changes/);
  } finally {
    page.off("dialog", respond);
  }
}

async function verifyPages(page, delivery) {
  const area = page.locator(".operations");
  const select = area.getByRole("button", { name: "Billing example" });
  const requests = [];
  delivery.timeline = requests;
  try {
    const query = area.getByRole("searchbox");
    await query.fill("zz-no-matching-account");
    await area.getByText("No matching accounts.").waitFor();
    await area.getByRole("button", { name: "Clear search" }).click();
    assert(await query.evaluate((el) => el === document.activeElement));
    await select.click();
    await area.getByText("All activity by plan", { exact: true }).waitFor();
    const totals = await area.locator(".ops-totals:not(.current-page)").innerText();
    const advance = area.getByRole("button", { name: "Next page" });
    await advance.press("Enter");
    await area.getByText(/Active · Page 2/).waitFor();
    assert(await advance.isDisabled());
    assert.equal(await area.locator(".ops-totals:not(.current-page)").innerText(), totals);
    await area.getByText(/Models on page 2/).waitFor();
    assert(await area.locator("h3[tabindex]").evaluate((el) => el === document.activeElement));
    await area.getByText(requests[1].payments[0].order, { exact: false }).waitFor();
    assert.equal(await area.getByText(requests[0].payments[0].order, { exact: false }).count(), 0);
    await area.getByRole("button", { name: "Previous page" }).click();
    await area.getByText(/Active · Page 1/).waitFor();
    const [fresh, next, back] = requests;
    assert.equal(fresh.payments.length, 10);
    assert.equal(next.payments.length, 1);
    assert.deepEqual(fresh.payments, back.payments);
    assert.equal(new Set([...fresh.payments, ...next.payments].map((p) => p.order)).size, 11);
    assert.equal(fresh.input.snapshot, undefined);
    assert.equal(next.input.snapshot, fresh.snapshot);
    assert.equal(back.input.snapshot, fresh.snapshot);
    await area.getByRole("button", { name: "Close account history" }).click();
    assert(await select.evaluate((el) => el === document.activeElement));
    await select.click();
    await area.getByText(/Active · Page 1/).waitFor();
  } finally {
    delivery.timeline = undefined;
  }
}

async function reconcile(page, button, delivery, target, lost, rotate) {
  const attempts = [];
  const path = "**/private/v1/staff";
  const miss = (route) =>
    route.request().postDataJSON().action === "manage"
      ? route.fulfill({ status: 503, json: { error: "unavailable" } })
      : route.fallback();
  const capture = (request) => {
    if (!request.url().endsWith("/private/v1/staff")) return;
    const input = request.postDataJSON();
    if (input.action === "manage") attempts.push(input);
  };
  page.on("request", capture);
  try {
    delivery.dropManage = lost === "reply";
    if (lost === "request") await page.route(path, miss);
    await button("Confirm action").click();
    await button("Retry original action").waitFor();
    await page
      .locator(".manage")
      .getByText(/Retrying may apply this change now/)
      .waitFor();
    if (lost === "request") await page.unroute(path, miss);
    const plan = attempts[0].task.kind === "approve";
    await target.selectOption({ label: plan ? "Billing example" : "Plan terms · simulation" });
    assert.equal(await button("Retry original action").count(), 0);
    await page
      .locator(".manage")
      .getByText(/Select the original target/)
      .waitFor();
    const why = page.getByLabel("Reason for action");
    await why.selectOption("training");
    await target.selectOption({ label: plan ? "Plan terms · simulation" : "Billing example" });
    if (plan) await page.locator(".manage").getByText("Local notice preview").waitFor();
    assert(await button("Retry original action").isDisabled());
    await why.selectOption("case-review");
    assert.equal(attempts.length, 1);
    if (rotate) {
      await rotate();
      await button("Refresh").click();
      await page
        .locator(".manage")
        .getByText(/Select the original target/)
        .waitFor();
      await target.selectOption({ label: "Billing example" });
      await why.selectOption("case-review");
      await button("Recover original decision").click();
    } else await button("Retry original action").click();
    await page
      .locator(".manage")
      .getByText(rotate && lost === "request" ? /Action refused/ : /Action recorded/)
      .waitFor();
    assert.equal(await button("Recover original decision").count(), 0);
    assert.equal(attempts.length, 2);
    assert.deepEqual(attempts[1], attempts[0]);
  } finally {
    if (lost === "request") await page.unroute(path, miss);
    delivery.dropManage = false;
    page.off("request", capture);
  }
}

async function verifyCompetingDrafts(page, button, suggested) {
  const desk = page.locator(".finance");
  const correction = desk.locator("form").filter({ hasText: "Verified error ID" });
  const record = () => button("Record decision").press("Enter");
  const writes = [];
  const capture = (request) => {
    if (!request.url().endsWith("/private/v1/staff")) return;
    const input = request.postDataJSON();
    if (input.action === "finance") writes.push(input.task.kind);
  };
  page.on("request", capture);
  try {
    await desk.locator("summary").click();
    // This reference has no verified overcharge. Only the refusal can be recorded.
    await correction.getByLabel("Verified error ID").fill(crypto.randomUUID());
    await correction.getByLabel("USD").fill("1");
    await button("Review correction").click();
    await verifyDiscardPrompt(page, record);
    assert.equal(await suggested.inputValue(), "Pro");
    assert(await button("Record decision").isVisible());
    await desk.getByRole("button", { name: "Cancel", exact: true }).click();
    await suggested.selectOption("Plus");
    const gift = desk.getByLabel("Service recovery ID");
    const id = crypto.randomUUID();
    await gift.fill(id);
    await button("Review correction").click();
    await verifyDiscardPrompt(page, record);
    await desk.getByRole("button", { name: "Cancel", exact: true }).click();
    assert.equal(await gift.inputValue(), id);
    assert.equal(await correction.getByLabel("USD").inputValue(), "1");
    assert.deepEqual(writes, []);
    await button("Review correction").click();
    await verifyDiscardPrompt(page, record, true);
    await desk.getByRole("alert").filter({ hasText: "Action refused." }).waitFor();
    assert.deepEqual(writes, ["correction"]);
    assert.equal(await suggested.count(), 0);
  } finally {
    page.off("request", capture);
  }
}

async function exerciseSubscription(page, area, button, confirm, prepare) {
  const order = await prepare();
  await button("Review subscription").click();
  const propose = button("Review suggestion");
  await propose.waitFor();
  assert(await propose.isDisabled());
  const suggested = area.getByLabel("Suggested plan");
  const access = () => button("Review account access").click();
  await suggested.selectOption("Pro");
  await verifyDiscardPrompt(page, access);
  assert.equal(await suggested.inputValue(), "Pro");
  await verifyDiscardPrompt(page, access, true);
  await area.getByText("Access active").waitFor();
  assert.equal(await suggested.count(), 0);
  await button("Review subscription").click();
  assert.equal(await suggested.inputValue(), "Plus");
  await suggested.selectOption("Pro");
  await verifyCompetingDrafts(page, button, suggested);
  await button("Review subscription").click();
  await suggested.selectOption("Pro");
  await propose.click();
  await area.getByText(/Pro · Monthly · .*current price/).waitFor();
  await confirm();
  await button("Review subscription").click();
  await area.getByText(/Awaiting customer consent · Pro/).waitFor();
  await area.getByLabel("Billing cycle").selectOption("12");
  await button("Review cancellation").click();
  await verifyDiscardPrompt(page, () => button("Confirm action").click());
  await button("Go back").click();
  assert.equal(await area.getByLabel("Billing cycle").inputValue(), "12");
  await area.getByLabel("Billing cycle").selectOption("1");
  await button("Review cancellation").click();
  await confirm();
  await button("Review subscription").click();
  await area.getByText("Renewal cancelled.").waitFor();
  return order;
}
export async function verifyManagement({ page, button, fits, delivery }, prepare, rotate) {
  await verifyPages(page, delivery);
  const area = page.locator(".manage");
  const target = page.getByLabel("Change target");
  const inspect = button("Review account access");
  const confirm = async () => {
    await area.getByRole("button", { name: "Confirm action" }).click();
    await area.getByRole("status").filter({ hasText: "Action recorded." }).waitFor();
  };
  await target.selectOption({ label: "Billing example" });
  const path = "**/private/v1/staff";
  const failure = (route) =>
    route.request().postDataJSON()?.action === "manage"
      ? route.fulfill({ status: 503, json: { error: "unavailable" } })
      : route.fallback();
  await page.route(path, failure);
  try {
    await button("Review subscription").click();
    await button("Retry review").waitFor();
  } finally {
    await page.unroute(path, failure);
  }
  await button("Retry review").click();
  await area.getByText("No paid subscription.").waitFor();
  await inspect.click();
  await button("Suspend access").waitFor();
  assert(await page.locator(".operations .ops-overview").isVisible());
  const order = await exerciseSubscription(page, area, button, confirm, prepare);
  await inspect.click();
  await button("Suspend access").click();
  await area.getByText(/Sign out all devices/).waitFor();
  await button("Go back").click();
  assert(await button("Suspend access").evaluate((el) => el === document.activeElement));
  await button("Suspend access").press("Enter");
  await reconcile(page, button, delivery, target, "reply", rotate);
  await inspect.click();
  await page.locator(".operations .ops-overview").waitFor({ state: "hidden" });
  await button("Restore access").click();
  // An unreceived request cannot start new work after a policy change.
  await reconcile(page, button, delivery, target, "request", rotate);
  await inspect.click();
  await button("Restore access").click();
  await confirm();
  await inspect.click();
  await area.getByText("Access active").waitFor();
  await target.selectOption({ label: "Plan terms · simulation" });
  await button("Compare terms").click();
  const plan = area.getByLabel("Plan to review");
  const monthly = area.getByLabel("Monthly USD");
  const replacePlan = () => plan.selectOption("Pro");
  await monthly.fill("24");
  await verifyDiscardPrompt(page, replacePlan);
  assert.equal(await plan.inputValue(), "Plus");
  assert.equal(await monthly.inputValue(), "24");
  await verifyDiscardPrompt(page, () => button("Compare terms").click());
  assert.equal(await monthly.inputValue(), "24");
  await verifyDiscardPrompt(page, replacePlan, true);
  assert.equal(await plan.inputValue(), "Pro");
  assert.equal(await monthly.count(), 0);
  await plan.selectOption("Plus");
  await button("Compare terms").click();
  await monthly.fill("24");
  await area.getByLabel("Annual USD").fill("240");
  await area
    .getByLabel("Effective from (UTC)")
    .fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const annual = area.getByLabel("Annual USD");
  const preview = area.locator(".annual-preview");
  await preview.getByText(/12 monthly payments.*288.00/).waitFor();
  await preview.getByText(/Annual savings.*48.00.*16.67%/).waitFor();
  const short = area.getByLabel("5 hours (% of week)");
  await short.fill("2e");
  await button("Review draft").click();
  await area.locator("#terms-short[aria-invalid=true]").waitFor();
  await short.fill("20");
  await annual.fill("288.01");
  assert.equal(await preview.innerText(), "Check both prices to see savings.");
  await area.getByLabel("Week (% of month)").fill("");
  await area.getByLabel("5 hours (% of week)").fill("50");
  await area.getByLabel("Normal concurrency").fill("10");
  await area.getByLabel("Peak concurrency").fill("9");
  await area.getByLabel("Effective from (UTC)").fill("2000-01-01T00:00");
  await button("Review draft").click();
  await area.locator("input[name=annual][aria-invalid=true]").waitFor();
  assert(await annual.evaluate((el) => el === document.activeElement));
  await area.getByText(/Annual price.*288/).waitFor();
  assert.equal(await area.locator('[aria-invalid="true"]').count(), 4);
  await button("Türkçe").click();
  await area.getByText(/Yıllık fiyat.*288/).waitFor();
  await area.getByText(/Normal kapasite için en az 10/).waitFor();
  assert.equal(await area.locator('[aria-invalid="true"]').count(), 4);
  await button("English").click();
  await area.getByText(/Annual price.*288/).waitFor();
  assert.equal(await annual.inputValue(), "288.01");
  await annual.fill("23.99");
  assert.equal(await annual.getAttribute("aria-invalid"), "true");
  await annual.fill("24.00");
  assert.equal(await annual.getAttribute("aria-invalid"), "false");
  await annual.fill("288.00");
  await preview.getByText(/No annual discount/).waitFor();
  assert.equal(await area.locator('[aria-invalid="true"]').count(), 3);
  await area.getByLabel("Week (% of month)").fill("50");
  await area.getByLabel("Peak concurrency").fill("10");
  await area
    .getByLabel("Effective from (UTC)")
    .fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  await area.locator(".utc-value").waitFor();
  await annual.fill("240");
  await button("Review draft").click();
  await area.getByText("Proposed · Plus", { exact: true }).waitFor();
  await confirm();
  await button("Compare terms").click();
  await area.getByText(/Affected accounts/).waitFor();
  await button("Review activation").click();
  await area.getByText(/^Proposed · Plus · #[1-9]\d*$/).waitFor();
  await area.getByText("Local notice preview").waitFor();
  await area.getByText(/requires your confirmation/).waitFor();
  await page.setViewportSize({ width: 320, height: 850 });
  await fits();
  await reconcile(page, button, delivery, target, "request");
  await button("Compare terms").click();
  await area.getByText(/Scheduled · Plus/).waitFor();
  assert.equal(await area.getByRole("button", { name: "Review activation" }).count(), 0);
  await button("Türkçe").click();
  await area.getByText(/Planlandı · Plus/).waitFor();
  await fits();
  await button("English").click();
  await page.setViewportSize({ width: 1180, height: 850 });

  // The portfolio editor has its own destination, with no customer lookup.
  await visitStaff(page, "plans");
  assert.equal(await target.count(), 0);
  assert(await button("Compare terms").isDisabled());
  await page.getByLabel("Reason for action").selectOption("case-review");
  await button("Compare terms").click();
  await area.getByText(/Scheduled · Plus/).waitFor();
  await plan.selectOption("Pro");
  await button("Compare terms").click();
  await monthly.waitFor();
  await page.setViewportSize({ width: 320, height: 850 });
  await fits();
  await page.setViewportSize({ width: 1180, height: 850 });
  return order;
}
