import assert from "node:assert/strict";
import { visitStaff } from "./staff-navigation.mjs";

function responseFor(page, action, kind) {
  return page.waitForResponse((response) => {
    if (!response.url().includes("/private/v1/") || response.request().method() !== "POST")
      return false;
    const request = response.request().postDataJSON();
    return request?.action === action && request.task?.kind === kind;
  });
}

// The first write does not reach the service. The next write is stored,
// but its response is lost. Both require a deliberate retry under the same ID.
async function interruptReply(page, action, send, retry, dropAcknowledgement) {
  const path = action === "support" ? "**/private/v1/account" : "**/private/v1/staff";
  const before = (route) => {
    const input = route.request().postDataJSON();
    if (input.action === action && input.task.kind === "reply")
      return route.fulfill({ status: 503, json: { error: "unavailable" } });
    return route.fallback();
  };
  await page.route(path, before);
  try {
    await send.click();
    await retry.waitFor();
  } finally {
    await page.unroute(path, before);
  }
  dropAcknowledgement();
  const [lost] = await Promise.all([responseFor(page, action, "reply"), retry.press("Enter")]);
  assert.equal(lost.status(), 503);
  await retry.waitFor();
}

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
      // Fail before the writer sees the first request. Then lose its first saved reply.
      if (attempts.length === 1)
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      if (attempts.length === 2) delivery.dropSupport = "open";
    }
    return route.fallback();
  };
  await page.route(path, drop);
  try {
    delivery.readFailure = true;
    await button(t("Send request", "Talep gönder")).press("Enter");
    const resend = button(t("Retry sending the same message", "Aynı mesajı yeniden gönder"));
    const summary = page.locator(".support-pending");
    await resend.waitFor();
    await summary.getByText(t(/may send/, /gönderebilir/)).waitFor();
    await summary.getByText(t(/Technical issue/, /Teknik sorun/)).waitFor();
    const retry = page.locator("[data-retry]");
    // Both a 503 and a malformed successful read must hide the pending message
    // without treating the interrupted account check as a sign-out.
    for (const malformed of [false, true]) {
      malformedView = malformed;
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await retry.waitFor();
      assert.equal(malformedView, false);
      assert.equal(await resend.count(), 0);
      assert.equal(await summary.count(), 0);
      if (!malformed) {
        await page.goBack();
        await retry.waitFor();
        assert.equal(await summary.count(), 0);
        assert.equal(attempts.length, 1);
        await page.goForward();
        await retry.waitFor();
        assert.equal(await summary.count(), 0);
        assert.equal(attempts.length, 1);
      }
      delivery.readFailure = false;
      await retry.click();
      await resend.waitFor();
      assert.equal(attempts.length, 1);
    }
    await visit(t("Usage", "Kullanım"));
    assert.equal(await summary.count(), 0);
    await visit(t("Support", "Destek"));
    await summary.getByText("Example technical question", { exact: true }).waitFor();
    assert.equal(await button(t("Send request", "Talep gönder")).count(), 0);
    await button(t("Türkçe", "English")).click();
    await button(t("Aynı mesajı yeniden gönder", "Retry sending the same message")).waitFor();
    await button(t("English", "Türkçe")).click();
    await resend.waitFor();
    assert.equal(attempts.length, 1);
    const [lost] = await Promise.all([responseFor(page, "support", "open"), resend.tap()]);
    assert.equal(lost.status(), 503);
    await resend.waitFor();
    assert.equal(attempts.length, 2);
    await advanceMembership(page);
    const stale = async () => {
      const conflict = page.waitForResponse(
        (r) =>
          r.url().endsWith("/private/v1/account") &&
          r.request().postDataJSON()?.action === "support" &&
          r.status() === 409,
      );
      await resend.click();
      await conflict;
      await resend.waitFor();
      assert.equal(await button(t("Send request", "Talep gönder")).count(), 0);
    };
    delivery.readFailure = true;
    await stale();
    delivery.readFailure = false;
    await stale();
    await resend.press("Enter");
    await page.locator(".support-thread").getByText("Example technical question").waitFor();
    assert.equal(await summary.count(), 0);
    assert.equal(await page.locator(".support-cases button[aria-pressed]").count(), 1);
    assert.equal(attempts.length, 5);
    assert(attempts[1].revision > attempts[0].revision);
    assert.deepEqual(attempts[2], attempts[1]);
    assert.deepEqual(attempts[3], attempts[1]);
    assert.equal(attempts[4].revision, attempts[1].revision + 1);
    for (const attempt of attempts.slice(1))
      assert.deepEqual(attempt, { ...attempts[0], revision: attempt.revision });
  } finally {
    delivery.readFailure = false;
    await page.unroute(path, drop);
  }
}
export async function supportJourney({ page, button, t, fits, delivery, reauthorize }) {
  const visit = async (name) => {
    const menu = button(t("Menu", "Menü"));
    if (await menu.isVisible()) await menu.click();
    await button(name).press("Enter");
    await page.getByRole("heading", { name, level: 1, exact: true }).waitFor();
  };
  await visit(t("Support", "Destek"));
  const area = page.locator(".support");
  const load = button(t("Load requests", "Talepleri yükle"));
  async function rejectAfterReturn(kind, send) {
    const path = "**/private/v1/account";
    const rejected = [];
    const loseThenReject = (route) => {
      const input = route.request().postDataJSON();
      if (input.action !== "support" || input.task.kind !== kind) return route.fallback();
      rejected.push(input);
      if (rejected.length === 1)
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      return route.fulfill({ status: 409, json: { error: "conflict" } });
    };
    await page.route(path, loseThenReject);
    try {
      await send.click();
      const retry = button(t("Retry sending the same message", "Aynı mesajı yeniden gönder"));
      await retry.waitFor();
      await visit(t("Usage", "Kullanım"));
      await visit(t("Support", "Destek"));
      await retry.press("Enter");
      await area
        .getByRole("alert")
        .filter({ hasText: t(/Reload requests and check/, /Göndermeden önce/) })
        .waitFor();
      assert.equal(rejected.length, 2);
      assert.deepEqual(rejected[1], rejected[0]);
      await page.locator('[data-unsaved="true"]').waitFor();
    } finally {
      await page.unroute(path, loseThenReject);
    }
  }
  const thread = area.locator(".support-thread");
  const draft = area.locator("textarea[name=body]");
  await draft.fill("Temporary question");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.goBack();
  await page.waitForFunction(() => history.state?.section === "support");
  assert.equal(await draft.inputValue(), "Temporary question");
  page.once("dialog", (dialog) => dialog.accept());
  await page.goBack();
  await page
    .getByRole("heading", { name: t("Usage", "Kullanım"), level: 1, exact: true })
    .waitFor();
  await page.goForward();
  await draft.waitFor();
  assert.equal(await draft.inputValue(), "");
  await load.click();
  await area.locator(".support-cases").waitFor();
  await area.locator("select[name=topic]").selectOption("technical");
  await area.locator("select[name=link]").selectOption("payment");
  await area.locator("input[name=reference]").fill("incomplete");
  await draft.fill("Example technical question");
  await button(t("Türkçe", "English")).click();
  await button(t("English", "Türkçe")).click();
  await load.waitFor();
  assert.equal(await draft.inputValue(), "Example technical question");
  await button(t("Send request", "Talep gönder")).click();
  await area.getByRole("alert").waitFor();
  await area.locator("input[name=reference][aria-invalid=true]:focus").waitFor();
  await button(t("Türkçe", "English")).click();
  await area.getByText(t(/Son siparişlerden/, /Choose a recent order/)).waitFor();
  await button(t("English", "Türkçe")).click();
  await area.locator("select[name=link]").selectOption("");
  for (const invalid of ["   ", "hidden\u200btext"]) {
    await draft.fill(invalid);
    await button(t("Send request", "Talep gönder")).click();
    await area.locator("textarea[name=body][aria-invalid=true]:focus").waitFor();
    assert.equal(await draft.inputValue(), invalid);
  }
  await draft.fill("ş".repeat(1200));
  await area.locator("#body-remaining").filter({ hasText: /1200/ }).waitFor();
  await draft.fill("Example technical question");
  await button(t("Go to common questions", "Sık sorulan sorulara git")).press("Enter");
  await page.locator("#common-questions:focus").waitFor();
  await page.locator(".faq summary").nth(1).click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await button(t("Manage devices", "Cihazları yönet")).click();
  assert.equal(await draft.inputValue(), "Example technical question");
  const link = area.locator("select[name=link]");
  const reference = area.locator("input[name=reference]");
  const order = crypto.randomUUID();
  await link.selectOption("payment");
  await reference.fill(order);
  await rejectAfterReturn("open", button(t("Send request", "Talep gönder")));
  assert.equal(await area.locator("select[name=topic]").inputValue(), "technical");
  assert.equal(await draft.inputValue(), "Example technical question");
  assert.equal(await link.inputValue(), "payment");
  assert.equal(await reference.inputValue(), order);
  await link.selectOption("");
  await retryOpen(page, button, t, delivery, visit);
  await button(t("Türkçe", "English")).click();
  await area.getByText(t("Mesaj kaydedildi.", "Message saved."), { exact: true }).waitFor();
  await button(t("English", "Türkçe")).click();
  await thread.locator("textarea[name=reply]").fill("Follow-up from portal");
  const path = "**/private/v1/account";
  const conflict = (route) =>
    route.request().postDataJSON()?.task?.kind === "reply"
      ? route.fulfill({ status: 409, json: { error: "conflict" } })
      : route.fallback();
  await rejectAfterReturn("reply", button(t("Send reply", "Yanıt gönder")));
  await load.click();
  await area.locator(".support-cases button").first().waitFor();
  const [current] = await Promise.all([
    responseFor(page, "support", "read"),
    area.locator(".support-cases button").first().click(),
  ]);
  const reply = thread.locator("textarea[name=reply]");
  assert.equal(await reply.inputValue(), "Follow-up from portal");
  // A later staff reply invalidates the draft's original ticket version.
  // Show it only in this tab, then return to the real service snapshot.
  const later = await current.json();
  later.selected.version++;
  later.tickets = later.tickets.map((ticket) =>
    ticket.id === later.selected.id ? later.selected : ticket,
  );
  later.messages.push({
    ...later.messages[0],
    ordinal: 2,
    source: "staff",
    body: "New information",
  });
  const update = (route) =>
    route.request().postDataJSON()?.task?.ticket === later.selected.id
      ? route.fulfill({ json: later })
      : route.fallback();
  const latest = button(t("Latest messages", "Son mesajlar"));
  await page.route(path, update);
  try {
    await latest.click();
    await thread.getByText("New information").waitFor();
    assert.equal(await reply.inputValue(), "Follow-up from portal");
    assert(await reply.isDisabled());
    assert(await button(t("Send reply", "Yanıt gönder")).isDisabled());
    await button(t("I reviewed the changes", "Değişiklikleri inceledim")).waitFor();
  } finally {
    await page.unroute(path, update);
  }
  await latest.click();
  await thread.getByText("New information").waitFor({ state: "hidden" });
  assert(await reply.isEnabled());
  const replies = [];
  const capture = (request) => {
    if (!request.url().endsWith("/private/v1/account")) return;
    const input = request.postDataJSON();
    if (input.action === "support" && input.task.kind === "reply") replies.push(input);
  };
  page.on("request", capture);
  const resend = button(t("Retry sending the same message", "Aynı mesajı yeniden gönder"));
  await interruptReply(page, "support", button(t("Send reply", "Yanıt gönder")), resend, () => {
    delivery.dropSupport = "reply";
  });
  const pending = area.locator(".support-pending");
  await pending.getByText(t(/Reply to request/, /Talebe yanıt/)).waitFor();
  await pending.getByText("Follow-up from portal").waitFor();
  await fits();
  await page.context().clearCookies();
  const conflictOnRetry = page.viewportSize().width === 320;
  if (conflictOnRetry) {
    // The write conflicts and the account read that would disambiguate it gets a 401.
    await page.route(path, conflict);
    try {
      const [failed] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith("/private/v1/account") && r.status() === 401),
        resend.click(),
      ]);
      assert.equal(failed.request().postDataJSON().action, "view");
    } finally {
      await page.unroute(path, conflict);
    }
  } else await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page
    .getByRole("heading", { name: t("Sign in or register", "Giriş yap veya kaydol"), level: 1 })
    .waitFor();
  assert.equal(await pending.count(), 0);
  assert.equal(await page.getByText("Follow-up from portal").count(), 0);
  reauthorize();
  await button(t("Continue with GitHub", "GitHub ile devam et")).tap();
  await button(t("Review message", "Mesajı incele")).press("Enter");
  await pending.getByText("Follow-up from portal").waitFor();
  assert.equal(await page.getByText("Follow-up from portal").count(), 1);
  assert.equal(replies.length, conflictOnRetry ? 3 : 2);
  await resend.press("Enter");
  await thread.locator("article").getByText("Follow-up from portal").waitFor();
  page.off("request", capture);
  assert.equal(replies.length, conflictOnRetry ? 4 : 3);
  for (const attempt of replies.slice(1))
    assert.deepEqual(attempt, { ...replies[0], revision: attempt.revision });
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

async function interruptInbox({ page, button, delivery, fits }, kind, action, retry, context) {
  const path = "**/private/v1/staff";
  const attempts = [];
  const drop = (route) => {
    const input = route.request().postDataJSON();
    if (input.action === "inbox" && input.task.kind === kind) {
      attempts.push(input);
      if (attempts.length === 1)
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      if (attempts.length === 2) delivery.dropInbox = true;
    }
    return route.fallback();
  };
  await page.route(path, drop);
  try {
    await button(action).click();
    const pending = page.locator(".inbox-pending");
    for (const count of [1, 2]) {
      await button(retry).waitFor();
      await pending.getByText(context).waitFor();
      await pending.getByText(/Billing example/).waitFor();
      assert.equal(attempts.length, count);
      await fits();
      const [result] = await Promise.all([
        responseFor(page, "inbox", kind),
        button(retry).press("Enter"),
      ]);
      assert.equal(result.status(), count === 1 ? 503 : 200);
    }
    await pending.waitFor({ state: "hidden" });
    await page.locator(".inbox-thread").waitFor();
    assert.equal(attempts.length, 3);
    assert.deepEqual(attempts[1], attempts[0]);
    assert.deepEqual(attempts[2], attempts[0]);
  } finally {
    delivery.dropInbox = false;
    await page.unroute(path, drop);
  }
}

async function checkLostReply({ page, button, delivery, fits, heading }, inbox, verify) {
  const attempts = [];
  const capture = (request) => {
    if (!request.url().endsWith("/private/v1/staff")) return;
    const input = request.postDataJSON();
    if (input.action === "inbox" && input.task.kind === "reply") attempts.push(input);
  };
  page.on("request", capture);
  try {
    const retry = button("Retry sending this reply");
    await interruptReply(page, "inbox", button("Send reply"), retry, () => {
      delivery.dropInbox = true;
    });
    const pending = inbox.locator(".inbox-pending");
    await retry.waitFor();
    await pending.getByText(/refund link/).waitFor();
    await pending.getByText(/Example answer from support/).waitFor();
    assert.equal(await pending.getByText(/Private follow-up/).count(), 0);
    await page.setViewportSize({ width: 320, height: 850 });
    await button("Türkçe").click();
    await button("Bu yanıtı yeniden gönder").waitFor();
    await fits();
    await button("English").click();
    await page.setViewportSize({ width: 1180, height: 850 });
    assert.equal(await inbox.locator(".inbox-thread").count(), 0);
    // Lose the session, then return as the same authorized operator.
    await page.context().clearCookies();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await heading("Staff sign-in");
    assert.equal(await pending.count(), 0);
    assert.equal(await page.getByText("Example answer from support").count(), 0);
    verify("owner");
    await button("Sign in with passkey").tap();
    await visitStaff(page, "inbox");
    await retry.waitFor();
    assert.equal(await pending.getByText("Example answer from support").count(), 1);
    const reason = page.getByLabel("Reason for action");
    await reason.selectOption("training");
    await retry.waitFor();
    assert(await retry.isDisabled());
    await pending.getByText(/Case review/).waitFor();
    assert.equal(await pending.getByText("Example answer from support").count(), 0);
    await changePolicy(page);
    await button("Refresh").click();
    await page.getByText(/Access changed. Unsent drafts/).waitFor();
    await reason.selectOption("case-review");
    assert.equal(attempts.length, 2);
    await retry.press("Enter");
    const answer = inbox.locator("article").filter({ hasText: "Example answer from support" });
    await answer.getByText("Email pending", { exact: true }).waitFor();
    await inbox
      .getByRole("status")
      .filter({ hasText: /No email was sent/ })
      .waitFor();
    assert.equal(await answer.count(), 1);
    assert.equal(attempts.length, 3);
    assert.deepEqual(attempts[0], attempts[1]);
    assert.deepEqual(attempts[0], attempts[2]);
    assert.equal(attempts[0].task.refund, true);
  } finally {
    delivery.dropInbox = false;
    page.off("request", capture);
  }
}

async function checkRestrictedReply({ page, button }, inbox, subscription) {
  const path = "**/private/v1/staff";
  const snapshot = await page.evaluate(async () =>
    (
      await fetch("/private/v1/staff", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "view" }),
      })
    ).json(),
  );
  // Simulate a later view retaining support on this account, without payment access.
  const resource = await inbox.locator("select[name=customer]").inputValue();
  const duplicate = crypto.randomUUID();
  const name = "Billing example";
  const restricted = {
    ...snapshot,
    revision: snapshot.revision + 1,
    owner: false,
    accounts: [...snapshot.accounts, duplicate],
    queue: [
      ...snapshot.queue.map((q) => (q.resource === resource ? { ...q, open: 1 } : q)),
      { resource: duplicate, open: 1, waiting: 0, assigned: 0, updated: Date.now() },
    ],
    resources: [
      ...snapshot.resources.map((r) =>
        r.id === resource ? { ...r, permissions: ["support"] } : r,
      ),
      { id: duplicate, label: name, permissions: ["support"] },
    ],
  };
  const attempts = [];
  let restrict = true;
  let otherOnly = false;
  const intercept = (route) => {
    const input = route.request().postDataJSON();
    if (input.action === "view" && otherOnly)
      return route.fulfill({
        json: {
          ...restricted,
          revision: restricted.revision + 1,
          resources: restricted.resources.filter((r) => r.id === duplicate),
          accounts: [duplicate],
          queue: restricted.queue.slice(-1),
        },
      });
    if (otherOnly && input.action === "inbox" && input.resource === duplicate)
      return route.fulfill({ status: 403, json: { error: "denied" } });
    if (input.action === "view" && restrict) return route.fulfill({ json: restricted });
    if (input.action === "inbox" && input.task.kind === "reply") {
      attempts.push(input);
      if (attempts.length === 1)
        return route.fulfill({ status: 503, json: { error: "unavailable" } });
      if (attempts.length === 2) return route.fulfill({ status: 403, json: { error: "denied" } });
    }
    return route.fallback();
  };
  await page.route(path, intercept);
  try {
    const text = "Interrupted refund link";
    await inbox.locator("textarea[name=reply]").fill(text);
    await inbox.locator("select[name=order]").selectOption(subscription);
    await button("Send reply").press("Enter");
    const pending = inbox.locator(".inbox-pending");
    await pending.getByText(text).waitFor();
    await button("Refresh").click();
    await pending.waitFor({ state: "detached" });
    await page.getByText(`Access revision ${restricted.revision}`, { exact: false }).waitFor();
    await inbox.getByRole("heading", { name: "Support inbox" }).waitFor();
    for (const id of [resource, duplicate]) {
      const label = `${name} · ${id.slice(0, 8)}`;
      assert.equal(await inbox.locator(`option[value="${id}"]`).innerText(), label);
      await inbox.locator(".inbox-queue").getByText(label, { exact: true }).waitFor();
    }
    // Losing all support access to A must not let reads for B consume A's reply.
    otherOnly = true;
    await button("Refresh").click();
    await page.getByLabel("Reason for action").selectOption("case-review");
    await inbox.locator("select[name=customer]").selectOption(duplicate);
    assert.equal(await inbox.getByText(text).count(), 0);
    await button("Load inbox").click();
    await inbox.getByText(/Review access and reload/).waitFor();
    otherOnly = false;
    await button("Refresh").click();
    await inbox.getByText(/This action is hidden/).waitFor();
    restrict = false;
    // A denied replay also leaves the original outcome unresolved. Both paths
    // mask the message, block new work and require a fresh authorized read.
    const retry = button("Retry sending this reply");
    for (const count of [1, 2]) {
      await inbox
        .getByRole("alert")
        .filter({ hasText: /This action is hidden/ })
        .waitFor();
      assert.equal(await inbox.getByText(text).count(), 0);
      assert.equal(await inbox.getByText(subscription).count(), 0);
      assert.equal(await retry.count(), 0);
      assert(await button("Load inbox").isDisabled());
      assert(await inbox.locator("select[name=customer]").isDisabled());
      await button("Refresh").click();
      await pending.getByText(text).waitFor();
      assert.equal(attempts.length, count);
      await retry.press("Enter");
    }
    await inbox.locator("article").getByText(text).waitFor();
    assert.equal(await inbox.locator("article").getByText(text).count(), 1);
    assert.equal(attempts.length, 3);
    assert.deepEqual(attempts[1], attempts[0]);
    assert.deepEqual(attempts[2], attempts[0]);
  } finally {
    await page.unroute(path, intercept);
  }
}

export async function inboxJourney(owner, subscription, verify) {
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
  await page.getByLabel("Reason for action").selectOption("case-review");
  await button("Refresh").click();
  await queue.getByText(/Open · 1/).waitFor();
  await button("Waiting for customer").click();
  assert.equal(await queue.count(), 0);
  await button("Assigned to me").press("Enter");
  assert.equal(await queue.count(), 0);
  await button("All unresolved").click();
  await queue.click();
  assert.equal(await choose.locator("option:checked").innerText(), "Billing example");
  await open();
  const agent = inbox.locator("select[name=agent]");
  const note = inbox.locator("textarea[name=note]");
  const reply = inbox.locator("textarea[name=reply]");
  await note.fill("Staff-only observation");
  await inbox
    .locator("#note-recipient")
    .getByText(/Billing example/)
    .waitFor();
  await inbox
    .locator("#reply-recipient")
    .getByText(/Billing example/)
    .waitFor();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.locator('nav:visible [data-destination="plans"]').click();
  await page.locator('main h1[data-area="inbox"]').waitFor();
  assert.equal(await note.inputValue(), "Staff-only observation");
  page.once("dialog", (dialog) => dialog.dismiss());
  await choose.selectOption("");
  assert.equal(await choose.locator("option:checked").innerText(), "Billing example");
  assert.equal(await note.inputValue(), "Staff-only observation");
  await reply.fill("Example answer from support");
  const [selectedAgent] = await agent.selectOption({ index: 1 });
  await interruptInbox(owner, "assign", "Save assignment", "Retry assignment", /Assignee/);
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
  await note.fill("Second internal note");
  await interruptInbox(owner, "note", "Add internal note", "Retry saving this note", /Staff only/);
  assert.equal(
    await inbox.locator("article.inbox-note").getByText("Second internal note").count(),
    1,
  );
  assert.equal(await reply.inputValue(), "Example answer from support");
  const order = inbox.locator("select[name=order]");
  await order.selectOption(subscription);
  const selected = await order.locator("option:checked").innerText();
  assert.match(selected, /Plus.*UTC.*USD.*Paid/);
  assert(selected.endsWith(subscription.slice(0, 8)));
  await note.fill("Private follow-up");
  await checkLostReply(owner, inbox, verify);
  assert.equal(await reply.inputValue(), "");
  assert.equal(await note.inputValue(), "");
  await note.fill("Private follow-up");
  const status = inbox.locator("select[name=status]");
  assert.equal(await status.inputValue(), "waiting");
  await status.selectOption("resolved");
  await interruptInbox(owner, "status", "Update status", "Retry status change", /Resolved/);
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
  page.once("dialog", (dialog) => dialog.accept());
  await choose.selectOption("");
  await choose.selectOption({ label: "Billing example" });
  await open();
  assert.equal(await note.inputValue(), "");
  await choose.selectOption("");
  assert.equal(await inbox.locator("article").count(), 0);
  await page.setViewportSize({ width: 1180, height: 850 });
  await choose.selectOption({ label: "Billing example" });
  await open();
  await checkRestrictedReply(owner, inbox, subscription);
}
