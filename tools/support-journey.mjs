import assert from "node:assert/strict";

// Save preferences outside the component so its first check uses a stale revision.
async function advanceMembership(page) {
  const status = await page.evaluate(async () => {
    const send = (body) =>
      fetch("/private/v1/account", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const { scope, revision, currency, language } = await (await send({ action: "view" })).json();
    return (await send({ action: "preferences", scope, revision, currency, language })).status;
  });
  assert.equal(status, 200);
}
async function retryOpen(page, button, t, delivery, visit) {
  const path = "**/private/v1/account";
  const attempts = [];
  let malformedView = false;
  const drop = (route) => {
    const task = route.request().postDataJSON();
    if (malformedView && task.action === "view") {
      malformedView = false;
      return route.fulfill({ status: 200, json: {} });
    }
    if (task.action === "support" && task.task.kind === "open") {
      attempts.push(task);
      if (attempts.length === 1) delivery.dropSupport = "open";
    }
    return route.fallback();
  };
  await page.route(path, drop);
  try {
    delivery.readFailure = true;
    await button(t("Send request", "Talep gönder")).press("Enter");
    const check = button(t("Check message", "Mesajı kontrol et"));
    await check.waitFor();
    const retry = page.locator("[data-retry]");
    // Both a 503 and a malformed successful read must hide the pending message
    // without treating the interrupted account check as a sign-out.
    for (const malformed of [false, true]) {
      malformedView = malformed;
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await retry.waitFor();
      assert.equal(malformedView, false);
      assert.equal(await check.count(), 0);
      delivery.readFailure = false;
      await retry.click();
      await check.waitFor();
      assert.equal(attempts.length, 1);
    }
    await visit(t("Usage", "Kullanım"));
    await visit(t("Support", "Destek"));
    assert(await button(t("Send request", "Talep gönder")).isDisabled());
    await button(t("Türkçe", "English")).click();
    await button(t("Mesajı kontrol et", "Check message")).waitFor();
    await button(t("English", "Türkçe")).click();
    await check.waitFor();
    await advanceMembership(page);
    const stale = async () => {
      const conflict = page.waitForResponse(
        (r) =>
          r.url().endsWith("/private/v1/account") &&
          r.request().postDataJSON()?.action === "support" &&
          r.status() === 409,
      );
      await check.click();
      await conflict;
      await check.waitFor();
      assert(await button(t("Send request", "Talep gönder")).isDisabled());
    };
    delivery.readFailure = true;
    await stale();
    delivery.readFailure = false;
    await stale();
    await check.click();
    await page.locator(".support-thread").getByText("Example technical question").waitFor();
    assert.equal(attempts.length, 4);
    assert(attempts[1].revision > attempts[0].revision);
    assert.deepEqual(attempts[2], attempts[1]);
    assert.equal(attempts[3].revision, attempts[1].revision + 1);
    for (const attempt of attempts.slice(1))
      assert.deepEqual(attempt, { ...attempts[0], revision: attempt.revision });
  } finally {
    delivery.readFailure = false;
    await page.unroute(path, drop);
  }
}
export async function supportJourney({ page, button, t, fits, delivery }) {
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
  const draft = area.locator("textarea[name=body]");
  await draft.fill("Example technical question");
  await button(t("Türkçe", "English")).click();
  await button(t("English", "Türkçe")).click();
  await load.waitFor();
  assert.equal(await draft.inputValue(), "Example technical question");
  await button(t("Send request", "Talep gönder")).click();
  await area.getByRole("alert").waitFor();
  await area.locator("select[name=link]").selectOption("");
  await retryOpen(page, button, t, delivery, visit);
  await thread.locator("textarea[name=reply]").fill("Follow-up from portal");
  const path = "**/private/v1/account";
  const conflict = (route) =>
    route.request().postDataJSON()?.task?.kind === "reply"
      ? route.fulfill({ status: 409, json: { error: "conflict" } })
      : route.fallback();
  await page.route(path, conflict);
  try {
    await button(t("Send reply", "Yanıt gönder")).click();
    await thread.waitFor({ state: "hidden" });
  } finally {
    await page.unroute(path, conflict);
  }
  await load.click();
  await area.locator(".support-cases button").first().click();
  assert.equal(await thread.locator("textarea[name=reply]").inputValue(), "Follow-up from portal");
  await button(t("Send reply", "Yanıt gönder")).click();
  await thread.locator("article").getByText("Follow-up from portal").waitFor();
  delivery.dropSupport = "read";
  await load.click();
  const retry = button(t("Retry loading", "Yeniden yükle"));
  await retry.waitFor();
  assert.equal(await thread.locator("article").count(), 2);
  await retry.click();
  await thread.waitFor({ state: "hidden" });
  await area.locator(".support-cases button").first().click();
  await thread.locator("article").getByText("Follow-up from portal").waitFor();
  assert.equal(await thread.locator("article").count(), 2);
  await fits();
  await visit(t("Usage", "Kullanım"));
  assert.equal(await thread.count(), 0);
}

async function checkStaleNote(page, button, inbox, reopen) {
  const path = "**/private/v1/staff";
  const outdated = (route) => {
    const input = route.request().postDataJSON();
    if (input.action === "inbox" && input.task.kind === "note")
      return route.fulfill({ status: 409, json: { error: "conflict" } });
    return route.fallback();
  };
  await page.route(path, outdated);
  try {
    await button("Add internal note").click();
    await inbox.getByText(/Review access and reload/).waitFor();
    assert(await inbox.getByRole("alert").evaluate((el) => el === document.activeElement));
    assert.equal(await inbox.locator(".inbox-thread").count(), 0);
  } finally {
    await page.unroute(path, outdated);
  }
  await reopen();
}

async function changePolicy(page) {
  const result = await page.evaluate(async () => {
    const send = (body) =>
      fetch("/private/v1/staff", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const { actor, revision } = await (await send({ action: "view" })).json();
    return (
      await send({
        action: "save",
        actor,
        revision,
        operation: crypto.randomUUID(),
        reason: "training",
        role: { id: crypto.randomUUID(), label: "Inbox recovery", permissions: ["support"] },
      })
    ).status;
  });
  assert.equal(result, 200);
}

async function checkLostReply({ page, button, delivery }, inbox) {
  const attempts = [];
  const capture = (request) => {
    if (!request.url().endsWith("/private/v1/staff")) return;
    const input = request.postDataJSON();
    if (input.action === "inbox" && input.task.kind === "reply") attempts.push(input);
  };
  page.on("request", capture);
  try {
    // Discard a successful response only after the service saved the reply.
    delivery.dropInbox = true;
    await button("Send reply").click();
    await button("Check inbox action").waitFor();
    assert.equal(await inbox.locator(".inbox-thread").count(), 0);
    const reason = page.getByLabel("Reason for action");
    await reason.selectOption("training");
    await button("Check inbox action").waitFor();
    assert(await button("Check inbox action").isDisabled());
    await changePolicy(page);
    await button("Refresh").click();
    await page.getByText(/Access changed. Unsent drafts/).waitFor();
    await reason.selectOption("case-review");
    await button("Check inbox action").press("Enter");
    const answer = inbox.locator("article").filter({ hasText: "Example answer from support" });
    await answer.getByText("Email pending", { exact: true }).waitFor();
    await inbox
      .getByRole("status")
      .filter({ hasText: /No email was sent/ })
      .waitFor();
    assert.equal(await answer.count(), 1);
    assert.equal(attempts.length, 2);
    assert.deepEqual(attempts[0], attempts[1]);
    assert.equal(attempts[0].task.refund, true);
  } finally {
    delivery.dropInbox = false;
    page.off("request", capture);
  }
}

export async function inboxJourney(owner, subscription) {
  const { page, button, fits } = owner;
  const inbox = page.locator(".inbox");
  const choose = inbox.locator("select[name=customer]");
  const cases = inbox.locator(".inbox-cases");
  const open = async () => {
    await button("Load inbox").press("Enter");
    await cases
      .getByRole("button", { name: /Billing and payments/ })
      .first()
      .click();
    await inbox.getByText("Example billing question").waitFor();
  };
  const queue = inbox.locator(".inbox-queue").getByRole("button", { name: /Billing example/ });
  await button("Refresh").click();
  await queue.getByText(/Open · 1/).waitFor();
  await queue.click();
  assert.equal(await choose.locator("option:checked").innerText(), "Billing example");
  await open();
  const agent = inbox.locator("select[name=agent]");
  const note = inbox.locator("textarea[name=note]");
  const reply = inbox.locator("textarea[name=reply]");
  await note.fill("Staff-only observation");
  await button("Compare terms").click();
  await page
    .locator(".manage")
    .getByText(/Scheduled · Plus/)
    .waitFor();
  assert.equal(await note.inputValue(), "Staff-only observation");
  await reply.fill("Example answer from support");
  const [selectedAgent] = await agent.selectOption({ index: 1 });
  await button("Save assignment").click();
  await inbox.getByText("Request updated.").waitFor();
  assert.equal(await agent.inputValue(), selectedAgent);
  assert.equal(await note.inputValue(), "Staff-only observation");
  assert.equal(await reply.inputValue(), "Example answer from support");
  await checkStaleNote(page, button, inbox, open);
  assert.equal(await note.inputValue(), "Staff-only observation");
  await button("Add internal note").press("Enter");
  await inbox.locator("article.inbox-note").getByText("Staff-only observation").waitFor();
  assert.equal(await note.inputValue(), "");
  assert(await button("Add internal note").evaluate((el) => el === document.activeElement));
  assert.equal(await reply.inputValue(), "Example answer from support");
  const order = inbox.locator("select[name=order]");
  await order.selectOption(subscription);
  const selected = await order.locator("option:checked").innerText();
  assert.match(selected, /Plus.*UTC.*USD.*Paid/);
  assert(selected.endsWith(subscription.slice(0, 8)));
  await note.fill("Private follow-up");
  await checkLostReply(owner, inbox);
  assert.equal(await reply.inputValue(), "");
  assert.equal(await note.inputValue(), "");
  await note.fill("Private follow-up");
  const status = inbox.locator("select[name=status]");
  assert.equal(await status.inputValue(), "waiting");
  await status.selectOption("resolved");
  await button("Update status").click();
  await inbox
    .locator("h3")
    .filter({ hasText: /Resolved/ })
    .waitFor();
  assert.equal(await note.inputValue(), "Private follow-up");
  await page.setViewportSize({ width: 320, height: 850 });
  await button("Türkçe").click();
  await inbox
    .locator("h3")
    .filter({ hasText: /Çözüldü/ })
    .waitFor();
  await fits();
  await button("English").click();
  await button("Refresh queue").click();
  await queue.waitFor({ state: "hidden" });
  assert.equal(await inbox.locator(".inbox-thread").count(), 0);
  await choose.selectOption("");
  await choose.selectOption({ label: "Billing example" });
  await open();
  assert.equal(await note.inputValue(), "");
  await choose.selectOption("");
  assert.equal(await inbox.locator("article").count(), 0);
  await page.setViewportSize({ width: 1180, height: 850 });
}
