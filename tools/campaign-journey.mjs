import assert from "node:assert/strict";
import { campaign, discount } from "../tests/fixtures/campaigns.ts";

function offerFailure(page, tr) {
  return page
    .getByRole("alert")
    .filter({ hasText: tr ? "Bu seçimde kodlar" : "These codes are unavailable" });
}

function changedOffer(page, tr) {
  return page
    .getByRole("alert")
    .filter({ hasText: tr ? /Kampanya koşulları veya/ : /Offer terms or availability/ });
}

async function openOffers(page, tr) {
  const button = page.getByRole("button", {
    name: tr ? "Kampanyalar ve kodlar" : "Offers and codes",
    exact: true,
  });
  await button.waitFor();
  if ((await button.getAttribute("aria-expanded")) === "false") await button.press("Enter");
  await page.locator("#offer-picker").waitFor();
}
async function storageFailure(page, tr, scope, code) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const key = `portal.credit.${scope}`;
  // A valid reference with no successful write is fenced, announced and cleared.
  await page.evaluate((name) => sessionStorage.setItem(name, crypto.randomUUID()), key);
  await button(tr ? "Planları incele" : "Explore plans").click();
  await page
    .getByRole("alert")
    .filter({ hasText: tr ? /Kredi işlemi tamamlanmadı/ : /credit request did not complete/ })
    .waitFor();
  assert.equal(await page.evaluate((name) => sessionStorage.getItem(name), key), null);
  await button(tr ? "Fatura profilini tamamla" : "Complete billing profile").click();
  await page.waitForFunction(() => document.activeElement?.id === "billing-profile");
  await button(tr ? "Planları incele" : "Explore plans").waitFor();
  await page.evaluate((name) => sessionStorage.setItem(name, "broken"), key);
  await button(tr ? "Planları incele" : "Explore plans").click();
  await page.getByText(tr ? /işlem bilgisi bozuk/ : /reference was damaged/).waitFor();
  await page.waitForFunction((name) => sessionStorage.getItem(name) === null, key);
  await openOffers(page, tr);
  await button(code).click();
  await button(tr ? "Fatura profilini tamamla" : "Complete billing profile").click();
  await page.waitForFunction(() => document.activeElement?.id === "billing-profile");
  await page.evaluate(
    (method) => {
      const original = Storage.prototype[method];
      window.restoreStorage = () => {
        Storage.prototype[method] = original;
      };
      Storage.prototype[method] = function (name, ...args) {
        if (name.startsWith("portal.credit.")) throw new DOMException("unavailable");
        return original.call(this, name, ...args);
      };
    },
    tr ? "setItem" : "getItem",
  );
  const requests = [];
  const track = (req) => {
    if (req.url().endsWith("/private/v1/account") && req.postDataJSON()?.command?.kind === "redeem")
      requests.push(req);
  };
  page.on("request", track);
  try {
    await button(tr ? "Planları incele" : "Explore plans").click();
    const review = button(tr ? "Plan almadan krediyi incele" : "Review credit without a plan");
    await review.click();
    await page.getByRole("dialog").locator("button.primary").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.getByText(tr ? /Krediyi güvenle eklemek/ : /To add credit safely/).waitFor();
    assert.equal(requests.length, 0);
  } finally {
    await page.evaluate(() => {
      window.restoreStorage();
      delete window.restoreStorage;
    });
    page.off("request", track);
  }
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
  const hiddenId = await campaign(root, hidden, {
    audience,
    distribution: "unlisted",
    benefit: { ...discount, alternatives: [{ plan: "Pro", cents: 1000 }] },
  });
  const repeat = `GIFT2${suffix}`;
  if (tr) await campaign(root, repeat, { audience, perAccount: null });
  await storageFailure(page, tr, scope, code);
  await page
    .getByText(
      tr ? /Kullanım kredisi için ikisi de gerekmez/ : /redeem usage credit without either/,
    )
    .waitFor();
  assert.equal(await button(code).getAttribute("aria-pressed"), "true");
  const description = await button(code).evaluate(
    (el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
  );
  assert.match(description, /5[.,]00/);
  assert.match(description, tr ? /Son kullanım/ : /Redeem by/);
  await button(tr ? "Plan almadan krediyi incele" : "Review credit without a plan").click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  assert((await dialog.innerText()).includes(code));
  assert.match(await dialog.innerText(), /Free/);
  assert.match(await dialog.innerText(), tr ? /kullanılmayan kısım/ : /unused credit expires/);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.waitForFunction(() =>
    document.activeElement?.closest('[aria-labelledby="offers-title"]'),
  );
  await button(tr ? "Plan almadan krediyi incele" : "Review credit without a plan").click();
  await dialog.waitFor();
  // A failed read disables the review until its terms can be checked.
  delivery.checkoutOffline = true;
  await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
  await dialog.getByText(tr ? /Son bilgiler gösteriliyor/ : /Showing the last details/).waitFor();
  assert(await dialog.locator("button.primary").isDisabled());
  delivery.checkoutOffline = false;
  // Editing the offer leaves the customer's checkout revision unchanged.
  await root`insert into campaigns.revision(id,revision,terms,state)
    select id,2,jsonb_set(terms,'{benefit,cents}','400'::jsonb),'live'
    from campaigns.revision where id=${id} and revision=1`;
  await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
  await changedOffer(page, tr).waitFor();
  await dialog.waitFor({ state: "hidden" });
  // Restore the deep link for the existing billing reload checks.
  await page.evaluate(() => {
    location.hash = "#billing";
  });
  return { code, id, annual, root, hidden, hiddenId, repeat, scope };
}

export async function campaignJourney(
  page,
  tr,
  delivery,
  { code, id, root, hidden, hiddenId, repeat, annual, scope },
  reload,
  rates,
  receipt,
) {
  const text = (en, local) => (tr ? local : en);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const title = text("Offers and codes", "Kampanyalar ve kodlar");
  const section = page.getByRole("region", { name: title, exact: true });
  await section.waitFor();
  assert(
    await page
      .locator("#compare-plans")
      .evaluate(
        (heading) =>
          !!(
            heading.compareDocumentPosition(document.getElementById("offers-title")) &
            Node.DOCUMENT_POSITION_FOLLOWING
          ),
      ),
  );
  assert(
    await page
      .locator("#option-Max")
      .evaluate(
        (heading) =>
          !!(
            heading.compareDocumentPosition(document.getElementById("offer-email")) &
            Node.DOCUMENT_POSITION_FOLLOWING
          ),
      ),
  );
  await openOffers(page, tr);
  const allow = button(text("Allow promotional emails", "Kampanya e-postalarına izin ver"));
  const dialog = page.getByRole("dialog");
  await allow.press("Enter");
  await dialog.getByText(text(/stop them at any time/, /İstediğiniz zaman/)).waitFor();
  assert.match(await dialog.innerText(), /Free/);
  await page.keyboard.press("Escape");
  await allow.press("Enter");
  await dialog.locator("button.primary").click();
  await button(text("Stop promotional emails", "Kampanya e-postalarını kapat")).tap();
  await allow.waitFor();
  const first = section.getByLabel(text("Offer code", "Kampanya kodu"), { exact: true });
  const second = section.locator("input").nth(1);
  const review = button(text("Review Plus", "Plus planını incele"));
  // Changing tax invalidates the quote without invalidating the code.
  await first.fill(code);
  await review.click();
  await dialog.waitFor();
  rates.taxBps = 2000;
  try {
    await dialog.locator("button.primary").click();
    await page
      .getByRole("alert")
      .filter({ hasText: text(/quote expired or/, /Teklifin süresi doldu veya/) })
      .waitFor();
    await page
      .getByRole("alert")
      .filter({ hasText: text(/Billing details changed/, /Ödeme bilgileri değişti/) })
      .waitFor();
    assert.equal(await offerFailure(page, tr).count(), 0);
    assert.equal(await first.inputValue(), code);
  } finally {
    rates.taxBps = 0;
  }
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
  assert(await button(text("Review Pro", "Pro planını incele")).isEnabled());
  assert(await button(text("Review One", "One planını incele")).isDisabled());
  await button(text("Annual", "Yıllık")).click();
  assert(await review.isDisabled());
  await button(text("Monthly", "Aylık")).click();
  await second.fill("CREDIT5");
  await review.click();
  await dialog.waitFor();
  assert.match(await dialog.innerText(), text(/does not reserve an offer/, /sizin için ayırmaz/));
  await root`insert into campaigns.revision(id,revision,terms,state)
    select id,2,terms,'closed' from campaigns.revision where id=${hiddenId} and revision=1`;
  await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
  await changedOffer(page, tr).waitFor();
  await dialog.waitFor({ state: "hidden" });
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
  await button(text("Back to plan comparison", "Plan karşılaştırmasına dön")).click();
  assert.equal(await button(title).getAttribute("aria-expanded"), "false");
  await section
    .locator(".offer-selection")
    .getByText(/CREDIT5/)
    .waitFor();
  const plus = page.locator(".checkout-row").filter({ has: page.locator("#option-Plus") });
  assert.match(await plus.locator(".plan-saving").innerText(), /16[.,]00/);
  assert.match(await plus.locator(".plan-credit").innerText(), /5[.,]00/);
  assert.match(await plus.innerText(), /20[.,]00/);
  await openOffers(page, tr);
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
  const pause = Promise.withResolvers();
  const intercept = async (route) => {
    const kind = route.request().postDataJSON()?.command?.kind;
    if (kind === "redeem") await pause.promise;
    if (offline && kind === "creditStatus")
      return route.fulfill({ status: 503, json: { error: "unavailable" } });
    return route.fallback();
  };
  await page.route(path, intercept);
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
    const redeem = dialog.getByRole("button", {
      name: text("Redeem credit", "Krediyi hesabıma ekle"),
    });
    await redeem.press("Enter");
    await dialog.locator("button.primary:disabled").waitFor();
    await page.keyboard.press("Escape");
    assert(await dialog.isVisible());
    pause.resolve();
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
      await page.locator(`#receipt-${receipt}`).waitFor();
      await page.evaluate((order) => history.replaceState(null, "", `#receipt=${order}`), receipt);
      await Promise.all([failedCheck(), reload(page)]);
      // A failed background status read must leave the authorized invoice open.
      await dialog.getByRole("button", { name: "Kapat", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      offline = false;
      await page.evaluate((order) => history.replaceState(null, "", `#receipt=${order}`), receipt);
      await reload(page);
      await page.waitForFunction(
        (owner) => sessionStorage.getItem(`portal.credit.${owner}`) === null,
        scope,
      );
      await dialog.getByRole("button", { name: "Kapat", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
    }
    await page
      .getByText(text("Usage credit added.", "Kullanım kredisi eklendi."), { exact: true })
      .waitFor();
    assert.equal(attempts.length, 1);
    assert(checks.length >= (tr ? 4 : 1));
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
    if (tr) await button("Planları incele").click();
    await openOffers(page, tr);
    await section
      .getByText(text(/Latest usage credit added/, /Son eklenen kullanım kredisi/))
      .waitFor();
    assert.equal(await button(tr ? repeat : "CREDIT5").count(), tr ? 1 : 0);
    assert.equal(await offerFailure(page, tr).count(), 0);
  } finally {
    pause.resolve();
    await page.unroute(path, intercept);
    delivery.dropCredit = false;
    page.off("request", capture);
  }
  assert.equal(await first.inputValue(), "");
  assert(await section.evaluate((el) => el.scrollWidth <= el.clientWidth));
}
