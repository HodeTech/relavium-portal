import assert from "node:assert/strict";
import { visitStaff } from "./staff-navigation.mjs";

const focused = (locator) => locator.evaluate((el) => document.activeElement === el);
const path = "**/private/v1/staff";

async function verifyRetryReason(page, area, retry, tr = false) {
  const why = page.getByLabel(tr ? "İşlem gerekçesi" : "Reason for action");
  const original = area.getByText(
    tr ? "İlk gerekçe · Vaka incelemesi" : "Original reason · Case review",
  );
  await original.waitFor();
  assert(await retry.isEnabled());
  await why.selectOption("training");
  await original.waitFor();
  await area
    .getByText(tr ? /yukarıdan ilk gerekçeyi seçin/ : /Select the original reason above/)
    .waitFor();
  assert(await retry.isDisabled());
  await why.selectOption("case-review");
  await original.waitFor();
  assert(await retry.isEnabled());
}

async function verifyGrantDraft({ button, fits }, area, act) {
  await act("Kampanya oluştur").press("Enter");
  const input = (name) => area.locator(`[name="${name}"]`);
  const preview = act("Taslağı önizle");
  await preview.click();
  assert(await focused(input("code")));
  for (const field of ["code", "count", "budget"]) {
    assert.equal(await input(field).getAttribute("aria-invalid"), "true");
    assert.equal(await input(field).getAttribute("aria-describedby"), `draft-error-${field}`);
  }
  await preview.press("Enter");
  assert(await focused(input("code")));
  await area.locator("#draft-error-budget").click();
  assert(await focused(input("budget")));
  await input("code").fill("DAYPASS");
  assert.equal(await input("code").getAttribute("aria-invalid"), null);
  assert.equal(await input("count").getAttribute("aria-invalid"), "true");
  assert.equal(await input("budget").getAttribute("aria-invalid"), "true");
  await input("kind").selectOption("grant");
  assert.equal(await input("days").inputValue(), "30");
  await input("budget").fill("8000");
  await input("amount").fill("4,50");
  await input("audience").selectOption("named");
  await input("accounts").fill(crypto.randomUUID());
  const invalid = async (name, bad, good) => {
    await input(name).fill(bad);
    await act("Taslağı önizle").click();
    assert(await focused(input(name)));
    assert.equal(await input(name).getAttribute("aria-invalid"), "true");
    assert.equal(await input(name).getAttribute("aria-describedby"), `draft-error-${name}`);
    await input(name).fill(good);
  };
  await invalid("count", "0", "1250");
  await invalid("per", "1.5", "1");
  await invalid("days", "3651", "1");
  await input("format").selectOption("personal");
  await input("distribution").selectOption("unlisted");
  await act("Taslağı önizle").click();
  assert(await focused(input("distribution")));
  await input("format").selectOption("shared");
  await area.getByLabel("Hesap başına sınırsız").check();
  await act("Taslağı önizle").click();
  await area.getByText(/Toplam sınır 1\.250 · Hesap başına Sınırsız/).waitFor();
  await fits();
  await button("English").click();
  await area.getByText(/valid for 1 day from issue/).waitFor();
  await area.getByText(/Total limit 1,250 · Per account Unlimited/).waitFor();
  await act("Discard draft").click();
  await button("Türkçe").click();
}

async function currentView(page, button) {
  const reply = page.waitForResponse(
    (r) => r.url().endsWith("/private/v1/staff") && r.request().postDataJSON().action === "view",
  );
  await button("Refresh").click();
  return (await reply).json();
}

async function temporarilyRemoveAccess(page, button, area, check, id) {
  const view = await currentView(page, button);
  const limited = structuredClone(view);
  limited.resources.find((row) => row.id === limited.campaignResource).permissions = ["report"];
  await page.route(path, (route) => route.fulfill({ json: limited }), { times: 1 });
  await button("Refresh").click();
  await area.getByText(/permissions do not allow a retry/).waitFor();
  assert(await check.isDisabled());
  assert.equal(await area.getByText(/Original reason|Publish ·/).count(), 0);
  assert.equal(await page.getByLabel("Reason for action").inputValue(), "");
  await page.getByLabel("Reason for action").selectOption("training");
  // Present the report-only list for the known campaign. The first row in
  // UUID order may instead be the deliberately over-cap ledger fixture.
  await page.route(
    path,
    (route) => {
      const { actor, resource, decisionId, task } = route.request().postDataJSON();
      assert.equal(task.kind, "list");
      return route.fulfill({
        json: {
          actor,
          resource,
          decisionId,
          result: {
            kind: "list",
            items: [{ id, revision: 3, state: "live" }],
            next: null,
          },
        },
      });
    },
    { times: 1 },
  );
  await area.getByRole("button", { name: "List campaigns" }).click();
  await area.getByRole("checkbox", { name: `Report · Campaign · ${id}` }).check();
  assert.equal(
    await area.getByRole("button", { name: /Review offer|Create campaign|Add expense/ }).count(),
    0,
  );
  await area.getByRole("button", { name: "Run report · 1" }).click();
  await area.getByText("Acquisition report").waitFor();
  assert(await check.isDisabled());
  assert.equal(await area.getByText(/Original reason|Publish ·/).count(), 0);
  delete view.campaignResource;
  view.revision++;
  await page.route(path, (route) => route.fulfill({ json: view }), { times: 1 });
  await button("Refresh").click();
  await page.locator('nav [data-destination="campaigns"]').first().waitFor({ state: "detached" });
  assert.equal(await check.count(), 0);
  assert.equal(await area.getByText(/Publish ·/).count(), 0);
  assert.equal(await page.getByText(/Original reason · Case review/).count(), 0);
  await button("Refresh").click();
  await page.locator('nav [data-destination="campaigns"]').first().waitFor({ state: "attached" });
  await visitStaff(page, "campaigns");
  await area.getByText(/Publish ·/).waitFor();
  assert(await check.isEnabled());
}

async function verifyLiveEdit({ page, button, fits }, area, act, inspect, signin) {
  await inspect();
  await area.getByText("Published · Revision 3").waitFor();
  const view = await currentView(page, button);
  await area.getByText("Published · Revision 3").waitFor({ state: "detached" });
  await inspect();
  await area.getByText("Published · Revision 3").waitFor();
  const resource = view.resources.find((r) => r.id === view.campaignResource);
  // Simulate a partial grant loss, even if a stale view repeats the policy version.
  resource.permissions = ["campaign.edit"];
  for (const action of ["Revise offer", "Close campaign"]) {
    await act(action).click();
    if (action === "Close campaign") page.once("dialog", (d) => d.accept());
    await page.route(path, (route) => route.fulfill({ json: view }), { times: 1 });
    await button("Refresh").click();
    await area.getByText(/Published · Revision 3/).waitFor({ state: "detached" });
    assert.equal(await area.locator("#campaign-draft, #campaign-close").count(), 0);
    await button("Refresh").click();
    const reason = page.getByLabel("Reason for action");
    await reason.selectOption("case-review");
    await inspect();
    await area.getByText("Published · Revision 3").waitFor();
  }
  await act("Revise offer").click();
  await act("Preview draft").click();
  const save = act("Pause offer and save draft");
  const ack = area.getByLabel(/take this offer offline immediately/);
  assert(await save.isDisabled());
  await ack.press("Space");
  assert(await save.isEnabled());
  await area.getByLabel("Promotion budget (USD)").fill("120");
  await act("Preview draft").click();
  assert(await save.isDisabled());
  await ack.check();
  await fits();
  // First attempt gets a real 401, without an earlier lost response.
  const draft = () =>
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/private/v1/staff") && r.request().postDataJSON().task?.kind === "draft",
    );
  await page.context().clearCookies();
  const first = draft();
  await save.click();
  const refused = await first;
  assert.equal(refused.status(), 401);
  await page.getByText(/Your session ended/).waitFor();
  await signin("owner");
  await area.getByText(/SPRING50 · \$120\.00/).waitFor();
  await area.getByText(/retrying will save it and pause this live offer/).waitFor();
  const action = act("Retry campaign action");
  await verifyRetryReason(page, area, action);
  const retry = draft();
  await action.click();
  const recorded = await retry;
  assert.deepEqual(recorded.request().postDataJSON(), refused.request().postDataJSON());
  assert.equal(recorded.status(), 200);
  await area.getByText(/Campaign action recorded/).waitFor();
  await page.getByLabel("Reason for action").selectOption("case-review");
  await inspect();
  await area.getByText("Draft · Revision 4").waitFor();
}

// The isolated buyers and staff create more than one page. Campaign UUIDs
// determine ordering, so SPRING50 can appear on either page.
async function findOffer(area, act, verifyPaging = false) {
  const rows = area.getByRole("listitem");
  const more = act("More campaigns");
  const offer = act("Review offer · SPRING50");
  await rows.first().waitFor();
  if (verifyPaging) {
    assert.equal(await rows.count(), 20);
    const firstPage = await rows.locator("strong").allTextContents();
    const choices = rows.getByRole("checkbox");
    for (let i = 0; i < 19; i++) await choices.nth(i).check();
    await more.click();
    await rows.first().waitFor();
    const nextPage = await rows.locator("strong").allTextContents();
    assert(nextPage.length > 0 && nextPage.every((code) => !firstPage.includes(code)));
    await choices.first().check();
    await area.getByText("Selected campaigns · 20 / 20").waitFor();
    await act("Previous campaigns").click();
    await rows.first().waitFor();
    assert.deepEqual(await rows.locator("strong").allTextContents(), firstPage);
    assert(await choices.nth(19).isDisabled());
    await choices.first().uncheck();
    assert(await choices.nth(19).isEnabled());
    await act("Clear selection").click();
    await more.click();
    await rows.first().waitFor();
    if (firstPage.includes("SPRING50")) {
      await act("List campaigns").click();
      await offer.waitFor();
    }
  }
  const seen = new Set();
  while (!(await offer.count())) {
    const first = await rows.first().locator("strong").innerText();
    assert(!seen.has(first), "Campaign pagination did not advance");
    seen.add(first);
    assert(await more.isVisible(), "Missing SPRING50 in campaign list");
    await more.click();
    await rows.first().waitFor();
  }
}

async function verifyReport({ page, button, fits, delivery }, area, act) {
  const select = async () => {
    await area.getByLabel("Report · SPRING50").check();
    await act("Run report · 1").tap();
  };
  const reply = page.waitForResponse(
    (r) =>
      r.url().endsWith("/private/v1/staff") && r.request().postDataJSON().task?.kind === "report",
  );
  await select();
  await area.getByText("Acquisition report").waitFor();
  await area.getByText("-$500.00", { exact: true }).waitFor();
  await fits();
  await button("Türkçe").tap();
  await area.getByText("Müşteri kazanım raporu").waitFor();
  await area.getByText("Tekil hesap sayısı").waitFor();
  await fits();
  await button("English").tap();
  await area.getByRole("button", { name: /Return to list/ }).click();
  await area.getByText("Selected campaigns · 1 / 20").waitFor();
  assert(await area.getByLabel("Report · SPRING50").isChecked());
  assert(await focused(act("Run report · 1")));
  await select();
  await area.getByText("Contribution and expenses").waitFor();
  const gate = Promise.withResolvers();
  delivery.listGate = gate;
  try {
    await act("List campaigns").click();
    await area.getByText("Updating campaigns…").waitFor();
    assert.equal(await area.getByText("Acquisition report").count(), 0);
  } finally {
    delivery.listGate = undefined;
    gate.resolve();
  }
  await findOffer(area, act);
  const unrelated = await (await reply).json();
  const provisional = structuredClone(unrelated);
  Object.assign(provisional.result.report, {
    uncertain: true,
    reasons: ["dispatch"],
    costParts: 1,
    beforeParts: -1,
    afterParts: provisional.result.report.afterParts - 1,
  });
  await page.route(
    path,
    (route) => {
      provisional.decisionId = route.request().postDataJSON().decisionId;
      return route.fulfill({ json: provisional });
    },
    { times: 1 },
  );
  await select();
  await area
    .getByRole("alert")
    .filter({ hasText: /provisional/ })
    .waitFor();
  await area.getByText("$0.00000004", { exact: true }).waitFor();
  await act("List campaigns").click();
  await findOffer(area, act);
  unrelated.result.ids = [crypto.randomUUID()];
  await page.route(
    path,
    (route) => {
      unrelated.decisionId = route.request().postDataJSON().decisionId;
      return route.fulfill({ json: unrelated });
    },
    { times: 1 },
  );
  await select();
  await area.getByText("Unavailable. Retry the read.").waitFor();
  assert.equal(await area.getByText("Acquisition report").count(), 0);
  await act("Reload list").click();
  await findOffer(area, act);
}

export async function verifyCampaignDesk({ page, button, delivery, fits, heading }, verify) {
  const area = page.locator(".campaign-desk");
  const act = (name) => area.getByRole("button", { name, exact: true });
  const check = act("Retry campaign action");
  const signin = async (subject) => {
    await heading("Staff sign-in");
    assert.equal(await area.count(), 0);
    verify(subject);
    await button("Sign in with passkey").tap();
    await page.locator("main h1[data-area]").waitFor();
    if (subject === "owner") await visitStaff(page, "campaigns");
  };
  const expire = async (subject) => {
    // The next real view gets a 401. Keep the page and its submitted decision alive.
    await page.locator('[aria-busy="false"]').waitFor();
    await page.context().clearCookies();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await signin(subject);
  };
  await page.getByLabel("İşlem gerekçesi").selectOption("case-review");
  await page.route(
    path,
    (route) => {
      const { actor, resource, decisionId } = route.request().postDataJSON();
      return route.fulfill({
        json: { actor, resource, decisionId, result: { kind: "list", items: [], next: null } },
      });
    },
    { times: 1 },
  );
  await act("Kampanyaları listele").click();
  await area.getByText("Kampanya bulunamadı.").waitFor();
  await verifyGrantDraft({ button, fits }, area, act);
  await act("Kampanya oluştur").press("Enter");
  const code = area.getByLabel(/Kod \(4/);
  assert(await focused(code));
  await code.fill("SPRİNG50");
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
  assert.equal(await area.getByLabel("Free", { exact: true }).getAttribute("aria-invalid"), "true");
  await audience.selectOption("all");
  await audience.selectOption("plans");
  assert(await area.getByRole("checkbox", { name: "Plus", exact: true }).isChecked());
  await audience.selectOption("new");
  const starts = area.locator("input[name=starts]");
  await starts.fill("2025-12-31T23:59");
  await area.getByText("2025-12-31 23:59 UTC", { exact: true }).waitFor();
  await starts.fill("2026-01-01T00:00");
  await area.getByText("2026-01-01 00:00 UTC", { exact: true }).waitFor();
  await fits();
  const times = {
    since: "2025-01-23T11:00:59.123",
    starts: "2026-01-01T02:03:04.456",
    ends: "2040-01-01T05:06:07.789",
  };
  for (const [key, value] of Object.entries(times))
    await area.locator(`input[name="${key}"]`).fill(value);
  for (const value of Object.values(times))
    await area.getByText(`${value.replace("T", " ")} UTC`, { exact: true }).waitFor();
  await act("Taslağı önizle").press("Enter");
  await area.getByText(/Zarar bekleniyor/).waitFor();
  await area.getByText(/En düşük ilk ay katkısı · Pro/).waitFor();
  assert(await focused(area.getByRole("heading", { name: "Taslak önizlemesi" })));
  await fits();
  delivery.dropOffer = "draft";
  await act("Kampanya taslağını kaydet").tap();
  await area.getByText(/Onay alınamadı/).waitFor();
  await area.getByText(/SPRING50/).waitFor();
  const retryDraft = act("Kampanya işlemini yeniden dene");
  await verifyRetryReason(page, area, retryDraft, true);
  await retryDraft.tap();
  await area.getByText(/Kampanya işlemi kaydedildi/).waitFor();
  await button("English").tap();
  const inspect = async (verifyPaging = false) => {
    await act("List campaigns").click();
    await findOffer(area, act, verifyPaging);
    await act("Review offer · SPRING50").click();
  };
  await inspect(true);
  await area.getByText(/59\.123/).waitFor();
  await act("Revise offer").click();
  for (const [key, value] of Object.entries(times))
    assert.equal(await area.locator(`input[name="${key}"]`).inputValue(), value);
  await area.getByLabel("Promotion budget (USD)").fill("110");
  await act("Preview draft").click();
  await area.getByText("Changes from revision 1").waitFor();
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
  await area.getByText("Changes from revision 1").waitFor();
  await area.getByText(/Loss expected/).waitFor();
  await area.getByText(/Plus · First month discount .*4\.00/).waitFor();
  await area.getByText(/Pro · First month discount .*25\.00/).waitFor();
  const publish = act("Publish in simulation");
  assert(await publish.isDisabled());
  await area.getByLabel(/I acknowledge the estimated loss.*Pro -\$0\.50/).press("Space");
  assert(await publish.isEnabled());
  delivery.dropOffer = "publish";
  await publish.press("Enter");
  await area.getByText(/No confirmation received/).waitFor();
  await check.waitFor();
  await temporarilyRemoveAccess(page, button, area, check, delivery.lostDecision.task.id);
  const reason = page.getByLabel("Reason for action");
  await reason.selectOption("case-review");
  const attempts = [];
  const denyOnce = (route) => {
    const body = route.request().postDataJSON();
    if (body.task?.kind !== "publish") return route.fallback();
    attempts.push(body);
    if (attempts.length === 1) return route.fulfill({ status: 403, json: { error: "denied" } });
    if (attempts.length === 2)
      return route.fulfill({ status: 503, json: { error: "unavailable" } });
    return route.fallback();
  };
  await page.route(path, denyOnce);
  try {
    delivery.readFailure = true;
    await check.click();
    await button("Check status").waitFor();
    delivery.readFailure = false;
    await button("Check status").click();
    await visitStaff(page, "campaigns");
    await check.waitFor();
    await check.click();
    await area.getByText(/No confirmation received/).waitFor();
    delivery.readFailure = true;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await button("Check status").waitFor();
    await button("Sign out").waitFor();
    delivery.readFailure = false;
    await button("Check status").click();
    await visitStaff(page, "campaigns");
    await check.waitFor();
    await expire("owner");
    await check.click();
    await area.getByText(/Campaign action recorded/).waitFor();
    assert.equal(attempts.length, 3);
    for (const attempt of attempts) assert.deepEqual(attempt, delivery.lostDecision);
  } finally {
    delivery.readFailure = false;
    await page.unroute(path, denyOnce);
  }
  await reason.selectOption("case-review");
  await act("List campaigns").tap();
  await findOffer(area, act);
  await act("Add expense · SPRING50").tap();
  const amount = area.getByLabel("Expense (USD)");
  assert(await focused(area.getByLabel("Expense category")));
  await amount.fill("0");
  const referenceField = area.getByLabel("Expense reference (UUID)");
  await act("Review expense").click();
  assert(await focused(amount));
  assert.equal(await referenceField.getAttribute("aria-invalid"), "true");
  await act("Generate reference").click();
  assert.equal(await referenceField.getAttribute("aria-invalid"), "false");
  assert.equal(await amount.getAttribute("aria-invalid"), "true");
  const reference = await area.getByLabel("Expense reference (UUID)").inputValue();
  await act("Review expense").tap();
  assert(await focused(amount));
  assert.equal(await amount.getAttribute("aria-invalid"), "true");
  await amount.fill("500");
  await act("Review expense").tap();
  await area.getByText(`Campaign ID · ${delivery.lostDecision.task.id}`).waitFor();
  delivery.dropOffer = "expense";
  await act("Confirm expense").tap();
  await area.getByText(/No confirmation received/).waitFor();
  await area.getByText(reference, { exact: false }).waitFor();
  await expire("staff");
  assert.equal(await page.getByText(reference, { exact: false }).count(), 0);
  await expire("owner");
  assert.equal(await check.count(), 0);
  await reason.selectOption("case-review");
  await act("List campaigns").tap();
  await findOffer(area, act);
  await verifyReport({ page, button, fits, delivery }, area, act);
  await verifyLiveEdit({ page, button, fits }, area, act, inspect, signin);
  await page.setViewportSize({ width: 1180, height: 850 });
  await act("Close campaign").tap();
  assert(await focused(area.getByText(/Close permanently/)));
  await act("Keep open").press("Enter");
  assert(await focused(act("Close campaign")));
  await act("Close campaign").tap();
  delivery.dropOffer = "close";
  await act("Confirm closure").tap();
  await area.getByText(/No confirmation received/).waitFor();
  await button("Sign out").tap();
  await signin("owner");
  assert.equal(await check.count(), 0);
  await reason.selectOption("access-review");
  await inspect();
  await area.getByText(/Closed · Revision 5/).waitFor();
  await fits();
  await page.setViewportSize({ width: 320, height: 850 });
  await button("Türkçe").tap();
  await area.getByText("Kapandı · Sürüm 5").waitFor();
  await fits();
}
