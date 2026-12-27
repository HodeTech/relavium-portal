import assert from "node:assert/strict";
import { campaign } from "../tests/fixtures/campaigns.ts";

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
  await button(tr ? "Planları incele" : "Explore plans").click();
  await page
    .getByText(
      tr ? /Kullanım kredisi için ikisi de gerekmez/ : /redeem usage credit without either/,
    )
    .waitFor();
  await button(code).click();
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
  return { code, id, annual, root };
}

export async function campaignJourney(page, tr, delivery, { code, id, root }) {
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
  await first.fill("bad");
  assert(await review.isDisabled());
  await first.fill("plus4");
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
  await button(text("Review credit without a plan", "Plan almadan krediyi incele")).click();
  await dialog.getByText(text(/No charge\. Validity/, /Ücret alınmaz\. Süre/)).waitFor();
  assert.match(await dialog.innerText(), /5[.,]00/);
  // A committed grant with a lost reply keeps its original operation across navigation.
  const attempts = [];
  const capture = (request) => {
    if (!request.url().endsWith("/private/v1/account")) return;
    const input = request.postDataJSON();
    if (input.command?.kind === "redeem") attempts.push(input);
  };
  page.on("request", capture);
  try {
    delivery.dropCredit = true;
    await dialog
      .getByRole("button", { name: text("Redeem credit", "Krediyi kullan") })
      .press("Enter");
    const retry = button(text("Retry credit request", "Kredi işlemini tekrar dene"));
    await retry.waitFor();
    await button(text("Manage billing", "Ödemeleri yönet")).click();
    await button(text("Explore plans", "Planları incele")).click();
    await retry.click();
    await page
      .getByText(text("Promotional credit added.", "Kampanya kredisi eklendi."), { exact: true })
      .waitFor();
    assert.equal(attempts.length, 2);
    assert.deepEqual(attempts[0], attempts[1]);
    await section
      .getByText(text(/Latest promotional credit/, /Son eklenen kampanya kredisi/))
      .waitFor();
    assert.equal(await button("CREDIT5").count(), 0);
  } finally {
    delivery.dropCredit = false;
    page.off("request", capture);
  }
  assert.equal(await first.inputValue(), "");
  assert(await section.evaluate((el) => el.scrollWidth <= el.clientWidth));
}
