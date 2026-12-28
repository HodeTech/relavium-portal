import assert from "node:assert/strict";
import { campaign, discount } from "../tests/fixtures/campaigns.ts";

function offerFailure(page, tr) {
  return page
    .getByRole("alert")
    .filter({ hasText: tr ? "Bu seçimde kodlar" : "These codes are unavailable" });
}

export async function offersBeforeBilling(page, tr, root, scope, delivery) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const audience = { kind: "named", accounts: [scope] };
  const suffix = scope.slice(0, 8).toUpperCase();
  const code = `GIFT${suffix}`;
  const id = await campaign(root, code, { audience });
  const annual = `YEAR${suffix}`;
  await campaign(root, annual, { audience });
  const hidden = `SAVE${suffix}`;
  await campaign(root, hidden, { audience, distribution: "unlisted", benefit: discount });
  const repeat = `GIFT2${suffix}`;
  if (tr) await campaign(root, repeat, { audience, perAccount: null });
  await button(tr ? "Planları incele" : "Explore plans").click();
  await page
    .getByText(
      tr ? /Kullanım kredisi için ikisi de gerekmez/ : /redeem usage credit without either/,
    )
    .waitFor();
  await button(code).click();
  const description = await button(code).evaluate(
    (el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
  );
  assert.match(description, /5[.,]00/);
  assert.match(description, tr ? /Son kullanım/ : /Redeem by/);
  await button(tr ? "Plan almadan krediyi incele" : "Review credit without a plan").click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  // A failed read temporarily hides the sheet. Recovery must still recheck its terms.
  delivery.checkoutOffline = true;
  await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
  await page.getByText(tr ? /Son bilgiler gösteriliyor/ : /Showing the last details/).waitFor();
  delivery.checkoutOffline = false;
  // Editing the offer leaves the customer's checkout revision unchanged.
  await root`insert into campaigns.revision(id,revision,terms,state)
    select id,2,jsonb_set(terms,'{benefit,cents}','400'::jsonb),'live'
    from campaigns.revision where id=${id} and revision=1`;
  await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
  await offerFailure(page, tr).waitFor();
  await dialog.waitFor({ state: "hidden" });
  // Restore the deep link for the existing billing reload checks.
  await page.evaluate(() => {
    location.hash = "#billing";
  });
  return { code, id, annual, root, hidden, repeat };
}

export async function campaignJourney(
  page,
  tr,
  delivery,
  { code, id, root, hidden, repeat, annual },
  reload,
) {
  const text = (en, local) => (tr ? local : en);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const title = text("Offers", "Kampanyalar");
  const section = page.getByRole("region", { name: title, exact: true });
  await section.waitFor();
  const allow = button(text("Allow promotional emails", "Kampanya e-postalarına izin ver"));
  await allow.press("Enter");
  await button(text("Stop promotional emails", "Kampanya e-postalarını kapat")).tap();
  await allow.waitFor();
  const first = section.getByLabel(text("Offer code", "Kampanya kodu"), { exact: true });
  const second = section.locator("input").nth(1);
  const review = button(text("Review Plus", "Plus planını incele"));
  const dialog = page.getByRole("dialog");
  // The last benefit disappears between review and confirmation.
  await first.fill(code);
  await review.click();
  await dialog.waitFor();
  await root`insert into campaigns.revision(id,revision,terms,state)
    select id,3,terms,'closed' from campaigns.revision where id=${id} and revision=2`;
  await dialog.locator("button.primary").click();
  await offerFailure(page, tr).waitFor();
  await button(text("Clear codes", "Kodları temizle")).click();
  await offerFailure(page, tr).waitFor({ state: "hidden" });
  await first.fill("bad");
  assert(await review.isDisabled());
  assert.equal(await first.getAttribute("aria-invalid"), "false");
  assert.equal(await section.getByRole("alert").count(), 0);
  await first.press("Tab");
  assert.equal(await first.getAttribute("aria-invalid"), "true");
  assert.equal(await second.getAttribute("aria-invalid"), "false");
  assert.equal(await button(hidden).count(), 0);
  await first.fill(hidden);
  await button(text("Check offer code", "Kampanya kodunu kontrol et")).click();
  await section.getByText(text(/Select the monthly plan/, /aylık planı seçin/)).waitFor();
  assert(await review.isEnabled());
  await first.fill("plus4");
  await second.fill("PLUS4");
  await section
    .getByRole("alert")
    .filter({ hasText: text(/only once/, /yalnızca bir kez/) })
    .waitFor();
  assert(await review.isDisabled());
  await second.fill("CREDIT5");
  await first.fill(annual);
  await section
    .getByRole("alert")
    .filter({ hasText: text(/cannot be combined/, /birlikte kullanılamıyor/) })
    .waitFor();
  assert(await review.isDisabled());
  await first.fill("plus4");
  await second.fill("");
  await section.getByRole("button", { name: "CREDIT5" }).tap();
  await review.press("Enter");
  await dialog
    .getByText(text("First-month discount", "İlk ay indirimi"), { exact: true })
    .waitFor();
  await dialog
    .getByText(text("Usage credit after payment", "Ödeme sonrası kullanım kredisi"), {
      exact: true,
    })
    .waitFor();
  assert.match(await dialog.locator("button.primary").innerText(), /16[.,]00/);
  assert.match(await dialog.innerText(), /20[.,]00/);
  assert.match(await dialog.innerText(), /TRY/);
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.textContent?.includes("Plus"));
  // A single code can have different discounts and capacity checks by plan.
  assert.equal(await button("PLUS4").count(), 1);
  assert(await button(text("Review One", "One planını incele")).isDisabled());
  const pro = button(text("Review Pro", "Pro planını incele"));
  await pro.tap();
  await dialog.waitFor();
  assert.match(await dialog.locator("button.primary").innerText(), /40[.,]00/);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await button(text("Annual", "Yıllık")).click();
  assert(await pro.isDisabled());
  await button(text("Monthly", "Aylık")).click();
  await first.fill("");
  if (tr) await second.fill(repeat.replace("I", "İ"));
  await button(text("Review credit without a plan", "Plan almadan krediyi incele")).click();
  await dialog.getByText(text(/No charge\. Validity/, /Ücret alınmaz\. Süre/)).waitFor();
  assert.match(await dialog.innerText(), /5[.,]00/);
  // Recover a lost reply automatically. Also interrupt the status check, then
  // reload with a multi-use code to prove no replacement operation is sent.
  const attempts = [];
  const checks = [];
  const capture = (request) => {
    if (!request.url().endsWith("/private/v1/account")) return;
    const input = request.postDataJSON();
    if (input.command?.kind === "redeem") attempts.push(input);
    if (input.command?.kind === "creditStatus") checks.push(input.command.operation);
  };
  const path = "**/private/v1/account";
  let offline = tr;
  const intercept = (route) =>
    offline && route.request().postDataJSON()?.command?.kind === "creditStatus"
      ? route.fulfill({ status: 503, json: { error: "unavailable" } })
      : route.fallback();
  if (tr) await page.route(path, intercept);
  page.on("request", capture);
  try {
    delivery.dropCredit = true;
    const failedCheck = () =>
      page.waitForResponse(
        (r) =>
          r.status() === 503 &&
          r.url().endsWith("/private/v1/account") &&
          r.request().postDataJSON()?.command?.kind === "creditStatus",
      );
    const firstCheck = tr && failedCheck();
    await dialog
      .getByRole("button", { name: text("Redeem credit", "Krediyi kullan") })
      .press("Enter");
    const retry = button(text("Check credit status", "Kredi durumunu kontrol et"));
    if (tr) {
      await firstCheck;
      await retry.waitFor();
      assert.equal(checks[0], attempts[0].operation);
      assert.equal(
        await page.evaluate(
          (scope) => sessionStorage.getItem(`portal.credit.${scope}`),
          attempts[0].scope,
        ),
        attempts[0].operation,
      );
      // The remounted billing page must check the same operation before reload.
      await Promise.all([failedCheck(), button("Ödemeleri yönet").tap()]);
      await page.getByRole("heading", { name: "Faturalandırma", exact: true }).waitFor();
      await retry.waitFor();
      await page.evaluate(() => history.replaceState(null, "", "#subscription"));
      offline = false;
      await reload(page);
    }
    await page
      .getByText(text("Promotional credit added.", "Kampanya kredisi eklendi."), { exact: true })
      .waitFor();
    assert.equal(attempts.length, 1);
    assert(checks.length >= (tr ? 3 : 1));
    assert(checks.every((operation) => operation === attempts[0].operation));
    assert.equal(await retry.count(), 0);
    assert.equal(
      await page.evaluate(
        (scope) => sessionStorage.getItem(`portal.credit.${scope}`),
        attempts[0].scope,
      ),
      null,
    );
    const rows =
      await root`select id from campaigns.redemption where campaign=${attempts[0].command.expected.id} and scope=${attempts[0].scope} and state='paid'`;
    assert.equal(rows.length, 1);
    await section
      .getByText(text(/Latest promotional credit/, /Son eklenen kampanya kredisi/))
      .waitFor();
    assert.equal(await button(tr ? repeat : "CREDIT5").count(), tr ? 1 : 0);
    assert.equal(await offerFailure(page, tr).count(), 0);
  } finally {
    if (tr) await page.unroute(path, intercept);
    delivery.dropCredit = false;
    page.off("request", capture);
  }
  assert.equal(await first.inputValue(), "");
  assert(await section.evaluate((el) => el.scrollWidth <= el.clientWidth));
}
