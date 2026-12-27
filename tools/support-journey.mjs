import assert from "node:assert/strict";

async function retryOpen(page, button, t) {
  const path = "**/private/v1/account";
  const attempts = [];
  const drop = (route) => {
    const task = route.request().postDataJSON();
    if (task.action === "support" && task.task.kind === "open") {
      attempts.push(task.messageId);
      if (attempts.length === 1)
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
    }
    return route.fallback();
  };
  await page.route(path, drop);
  try {
    await button(t("Send request", "Talep gönder")).press("Enter");
    await button(t("Check message", "Mesajı kontrol et")).click();
    await page.locator(".support-thread").getByText("Example technical question").waitFor();
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0], attempts[1]);
  } finally {
    await page.unroute(path, drop);
  }
}
export async function supportJourney({ page, button, t, fits }) {
  const visit = async (name) => {
    const menu = button(t("Menu", "Menü"));
    if (await menu.isVisible()) await menu.click();
    await button(name).press("Enter");
    await page.getByRole("heading", { name, level: 1, exact: true }).waitFor();
  };
  await visit(t("Support", "Destek"));
  const area = page.locator(".support");
  const load = button(t("Load requests", "Talepleri yükle"));
  const thread = area.locator(".support-thread");
  await load.click();
  await area.locator(".support-cases").waitFor();
  await area.locator("select[name=topic]").selectOption("technical");
  await area.locator("select[name=link]").selectOption("payment");
  await area.locator("input[name=reference]").fill("incomplete");
  await area.locator("textarea[name=body]").fill("Example technical question");
  await button(t("Send request", "Talep gönder")).click();
  await area.getByRole("alert").waitFor();
  await area.locator("select[name=link]").selectOption("");
  await retryOpen(page, button, t);
  await thread.locator("textarea[name=reply]").fill("Follow-up from portal");
  await button(t("Send reply", "Yanıt gönder")).click();
  await thread.getByText("Follow-up from portal").waitFor();
  await load.click();
  await thread.waitFor({ state: "hidden" });
  await area.locator(".support-cases button").first().click();
  await thread.getByText("Follow-up from portal").waitFor();
  assert.equal(await thread.locator("article").count(), 2);
  await fits();
  await visit(t("Usage", "Kullanım"));
  assert.equal(await thread.count(), 0);
}

export async function inboxJourney({ page, button, fits }) {
  const inbox = page.locator(".inbox");
  const choose = inbox.locator("select[name=customer]");
  const cases = inbox.locator(".inbox-cases");
  await choose.selectOption({ label: "Billing example" });
  await button("Load inbox").press("Enter");
  await cases
    .getByRole("button", { name: /Billing and payments/ })
    .first()
    .click();
  await inbox.getByText("Example billing question").waitFor();
  const agent = inbox.locator("select[name=agent]");
  await agent.selectOption({ index: 1 });
  await button("Save assignment").click();
  await inbox.getByText("Request updated.").waitFor();
  assert.notEqual(await agent.inputValue(), "");
  await inbox.locator("textarea[name=note]").fill("Staff-only observation");
  await button("Add internal note").click();
  await inbox.locator("article.inbox-note").getByText("Staff-only observation").waitFor();
  assert.equal(await inbox.locator("textarea[name=reply]").inputValue(), "");
  assert.equal(await inbox.locator("input[name=refund]").count(), 0);
  await inbox.locator("textarea[name=reply]").fill("Example answer from support");
  await button("Send reply").click();
  await inbox.getByText("Example answer from support").waitFor();
  const status = inbox.locator("select[name=status]");
  assert.equal(await status.inputValue(), "waiting");
  await status.selectOption("resolved");
  await button("Update status").click();
  await inbox
    .locator("h3")
    .filter({ hasText: /Resolved/ })
    .waitFor();
  await page.setViewportSize({ width: 320, height: 850 });
  await button("Türkçe").click();
  await inbox
    .locator("h3")
    .filter({ hasText: /Çözüldü/ })
    .waitFor();
  await fits();
  await button("English").click();
  await choose.selectOption("");
  assert.equal(await inbox.locator("article").count(), 0);
  await page.setViewportSize({ width: 1180, height: 850 });
}
