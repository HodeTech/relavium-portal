import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { lab, portal } from "../tests/fixtures/identity.ts";
import { validate } from "./artifacts.mjs";
import { withChromium } from "./chromium.mjs";

const connect = (username) =>
  postgres({ host: process.env.HOME, username, database: "postgres", max: 3, onnotice() {} });
const db = connect("p_identity"),
  completion = connect("p_completion");
const { api, offer, messages } = lab(db);
async function workspace(browser, name, width) {
  const origin = `https://${name}.invalid`;
  const manifest = validate(name);
  const context = await browser.newContext({
    viewport: { width, height: 850 },
    offline: true,
    serviceWorkers: "block",
    hasTouch: true,
  });
  const faults = [];
  await context.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) {
      if (url.pathname.startsWith("/private/v1/") && req.method() === "POST") {
        const res = await api.request(req.url(), {
          method: req.method(),
          headers: await req.allHeaders(),
          body: req.postDataBuffer(),
        });
        const headers = Object.fromEntries(res.headers);
        const [cookie] = res.headers.getSetCookie();
        if (cookie) headers["set-cookie"] = cookie;
        return route.fulfill({ status: res.status, headers, body: await res.text() });
      }
      const key = ["/account", "/device", "/staff"].includes(url.pathname)
        ? "index.html"
        : url.pathname.slice(1);
      if (Object.hasOwn(manifest.files, key)) {
        return route.fulfill({
          body: readFileSync(`apps/${name}/dist/${key}`),
          headers: {
            "cache-control": "no-store",
            "content-security-policy":
              "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
          },
          contentType: key.endsWith(".css")
            ? "text/css"
            : key.endsWith(".js")
              ? "application/javascript"
              : "text/html",
        });
      }
    }
    faults.push("outside fixture");
    await route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(3500);
  page.on("pageerror", () => faults.push("page error"));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true, level: 1 }).waitFor();
  const fits = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const close = async () => {
    await context.close();
    assert.deepEqual(faults, []);
  };
  return { page, button, heading, fits, close };
}
async function customer(browser, tr) {
  const { page, button, heading, fits, close } = await workspace(
    browser,
    "portal",
    tr ? 320 : 1180,
  );
  const email = tr ? "tr@example.invalid" : "en@example.invalid";
  const setup = tr ? "Başlangıç" : "Get started";
  const usage = tr ? "Kullanım" : "Usage";
  await page.goto(`${portal}/account${tr ? "?lang=tr" : ""}`);
  await heading(tr ? "Giriş yap veya kaydol" : "Sign in or register");
  await fits();
  const input = page.getByLabel(tr ? "E-posta" : "Email", { exact: true });
  await input.fill(email);
  await input.press("Enter");
  await heading(tr ? "E-postanızı kontrol edin" : "Check your email");
  const mail = messages.at(-1);
  assert.ok(mail?.code && mail.to === email && mail.language === (tr ? "tr" : "en"));
  const code = page.getByLabel(tr ? "E-posta giriş kodu" : "Email sign-in code");
  await code.fill(mail.code);
  await code.press("Enter");
  await heading(setup);
  await fits();
  for (const name of tr
    ? ["Planlar", "Faturalandırma", "Gizlilik", "Destek", "Hesap"]
    : ["Plans", "Billing", "Privacy", "Support", "Account"]) {
    await button(name).focus();
    await page.keyboard.press("Enter");
    await heading(name);
    await fits();
  }
  const select = page.getByRole("combobox");
  await select.selectOption("EUR");
  await page.getByText(tr ? "Tercihler kaydedildi." : "Preferences saved.").waitFor();
  offer(email, tr ? "customer-tr" : "customer-en");
  await button(tr ? "GitHub bağla" : "Link GitHub").tap();
  await page.getByText(tr ? "Hesap bağlandı." : "Account linked.").waitFor();
  await button(tr ? "English" : "Türkçe").click();
  await heading(tr ? "Account" : "Hesap");
  assert.equal(await select.inputValue(), "EUR");
  await page.reload();
  await heading(tr ? "Get started" : "Başlangıç");
  await button(tr ? "Türkçe" : "English").click();
  await heading(setup);
  const [{ scope }] =
    await db`select scope from identity.member join identity.principal on id=principal where email=${email}`;
  await assert.rejects(db`select identity.confirm_success(${scope})`, { code: "42501" });
  for (const expected of [true, false])
    assert.equal(
      (await completion`select identity.confirm_success(${scope}) as ok`)[0].ok,
      expected,
    );
  await page.reload();
  await heading(usage);
  await button(tr ? "Çıkış yap" : "Sign out").tap();
  await heading(tr ? "Giriş yap veya kaydol" : "Sign in or register");
  assert.ok(!(await page.locator("body").innerText()).includes(email));
  await close();
}
try {
  await withChromium(async (browser) => {
    await customer(browser, false);
    await customer(browser, true);
  });
  console.log("Private Portal account and home transitions passed in English and Turkish");
} finally {
  await db.end();
  await completion.end();
}
