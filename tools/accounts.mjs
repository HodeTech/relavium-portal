import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { deliverNotices } from "../apps/api/src/main.ts";
import { reference } from "../packages/contracts/src/access.ts";
import { Readiness } from "../packages/operations/src/health.ts";
import { environment } from "../tests/environment.ts";
import { admin, lab, portal } from "../tests/fixtures/identity.ts";
import { directory } from "../tests/fixtures/staff.ts";
import { validate } from "./artifacts.mjs";
import { withChromium } from "./chromium.mjs";

const { PLAYWRIGHT_BROWSERS_PATH, PORTAL_BROWSER, ...isolated } = process.env;
const { socket } = environment(isolated);
const connect = (username) =>
  postgres({ host: socket, username, database: "postgres", max: 3, onnotice() {} });
const db = connect("p_identity"),
  completion = connect("p_completion");
const staff = connect("p_staff"),
  signals = connect("p_signal");
const office = directory(staff);
const { api, offer, messages, request, services } = lab(db);
function contentType(file) {
  if (file.endsWith(".css")) return "text/css";
  if (file.endsWith(".js")) return "application/javascript";
  return "text/html";
}

async function privateRequest(route, service, delivery) {
  const req = route.request();
  const action = req.postDataJSON().action;
  if (action === "review" && delivery.unavailable)
    return route.fulfill({ status: 503, json: { error: "unavailable" } });
  if (action === "view" && delivery.view) {
    delivery.arrived.resolve();
    await delivery.view.promise;
  }
  if (action === "send") await delivery.readyToSend;
  if (action === "signout" && delivery.signout === "before") return route.abort();
  const res = await service.request(req.url(), {
    method: req.method(),
    headers: await req.allHeaders(),
    body: req.postDataBuffer(),
  });
  if (action === "signout" && delivery.signout === "after") return route.abort();
  if (action === "revoke" && delivery.revoke) return route.abort();
  if (action === "send" && delivery.drop) return route.abort();
  const headers = Object.fromEntries(res.headers);
  const [cookie] = res.headers.getSetCookie();
  if (cookie) headers["set-cookie"] = cookie;
  return route.fulfill({ status: res.status, headers, body: await res.text() });
}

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
  const delivery = { signout: "normal", readyToSend: Promise.resolve() };
  const service = name === "admin" ? office.api : api;
  await context.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) {
      if (url.pathname.startsWith("/private/v1/") && req.method() === "POST")
        return privateRequest(route, service, delivery);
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
          contentType: contentType(key),
        });
      }
    }
    faults.push("outside fixture");
    return route.abort();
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
  return { page, button, heading, fits, close, delivery };
}
async function fillProof(field, value) {
  try {
    await field.fill(value);
  } catch {
    throw new Error("Private proof input failed");
  }
}
await assert.rejects(
  fillProof(
    {
      fill() {
        throw new Error("sensitive");
      },
    },
    "",
  ),
  { message: "Private proof input failed" },
);
async function customer(browser, tr, width) {
  const { page, button, heading, fits, close, delivery } = await workspace(
    browser,
    "portal",
    width,
  );
  const login = new Readiness();
  const key = `${tr ? "tr" : "en"}${width}`;
  const email = `${key}@example.invalid`;
  const setup = tr ? "Başlangıç" : "Get started";
  const usage = tr ? "Kullanım" : "Usage";
  await page.goto(`${portal}/account${tr ? "?lang=tr" : ""}`);
  await heading(tr ? "Giriş yap veya kaydol" : "Sign in or register");
  assert.equal(await page.locator("header .wordmark").textContent(), "Relavium Access");
  assert.equal(await page.locator("header .portal-mark").count(), 1);
  assert.equal(
    await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter(
        (f) => f.status === "loaded" && f.family.startsWith("Portal "),
      ).length;
    }),
    4,
  );
  assert.ok(await login.refresh(() => page.getByRole("heading", { level: 1 }).isVisible()));
  const loginStatus = login.response().status;
  await fits();
  const input = page.getByLabel(tr ? "E-posta" : "Email", { exact: true });
  await input.fill(email);
  const pending = Promise.withResolvers();
  delivery.readyToSend = pending.promise;
  delivery.drop = tr;
  await input.press("Enter");
  await page.locator("input:disabled").waitFor();
  pending.resolve();
  await heading(tr ? "E-postanızı kontrol edin" : "Check your email");
  if (tr) await page.getByRole("alert").waitFor();
  const mail = messages.at(-1);
  assert.ok(mail?.code && mail.to === email && mail.language === (tr ? "tr" : "en"));
  assert.equal(mail.purpose, "sign-in");
  assert.equal(mail.locale, tr ? "tr-TR" : "en-US");
  assert.equal(mail.validMinutes, 5);
  const code = page.getByLabel(tr ? "E-posta giriş kodu" : "Email sign-in code");
  await fillProof(code, mail.code === "000000" ? "111111" : "000000");
  await code.press("Enter");
  await page.getByText(tr ? /Kod geçersiz veya/ : /That code is invalid/).waitFor();
  await fillProof(code, mail.code);
  await code.press("Enter");
  await heading(setup);
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), "H1");
  await page.keyboard.press("Tab");
  await fits();
  const openMenu = async (target) => {
    if (width === 1180) return;
    const control = target.getByRole("button", { name: tr ? "Menü" : "Menu", exact: true });
    await control.focus();
    await target.keyboard.press("Enter");
    await target.getByRole("dialog").waitFor();
  };
  if (width === 320) {
    await openMenu(page);
    await page.keyboard.press("Escape");
    assert.ok(await button(tr ? "Menü" : "Menu").evaluate((el) => el === document.activeElement));
  }
  // Check both clipboard outcomes without touching the system clipboard.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(command) {
          if (command !== "relavium login") throw new Error("Unavailable");
        },
      },
    });
  });
  await button(tr ? "Kopyala · npm install -g relavium" : "Copy · npm install -g relavium").tap();
  await page.getByText(tr ? "Elle kopyalayın." : "Copy manually.").waitFor();
  await button(tr ? "Kopyala · relavium login" : "Copy · relavium login").tap();
  await page.getByText(tr ? "Kopyalandı" : "Copied", { exact: true }).waitFor();
  await button(tr ? "Cihaz kodu gir" : "Enter device code").tap();
  await heading(tr ? "CLI cihazları" : "CLI devices");
  await page.getByLabel(tr ? "CLI cihaz kodu" : "CLI device code").waitFor();
  await openMenu(page);
  await button(setup).tap();
  await heading(setup);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await fits();
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  const theme = button(tr ? "Koyu tema" : "Dark theme");
  await theme.tap();
  await button(tr ? "Açık tema" : "Light theme").tap();
  await openMenu(page);
  await button(usage).tap();
  await heading(usage);
  assert.equal(await page.locator(".owner span").innerText(), email);
  assert.equal(
    await page.locator(".owner b").innerText(),
    tr ? "Bireysel · Free" : "Personal · Free",
  );
  await page.getByText(tr ? /Henüz başarılı istek yok/ : /No successful requests yet/).waitFor();
  await page
    .getByText(tr ? /sıfırlama zamanları mevcut değil/ : /reset times are unavailable/)
    .waitFor();
  await button(tr ? "Kuruluma git" : "Open setup").tap();
  await heading(setup);
  for (const name of tr
    ? ["Planlar", "Faturalandırma", "Gizlilik", "Destek", "Hesap"]
    : ["Plans", "Billing", "Privacy", "Support", "Account"]) {
    await openMenu(page);
    await button(name).focus();
    await page.keyboard.press("Enter");
    await heading(name);
    await fits();
  }
  await openMenu(page);
  const active = page.locator("nav:visible [aria-current]");
  const background = await active.evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.notEqual(
    background,
    await button(usage).evaluate((el) => getComputedStyle(el).backgroundColor),
  );
  await active.hover();
  assert.equal(await active.evaluate((el) => getComputedStyle(el).backgroundColor), background);
  if (width === 320) await page.keyboard.press("Escape");
  const select = page.getByRole("combobox");
  await select.selectOption("EUR");
  await page.getByText(tr ? "Tercihler kaydedildi." : "Preferences saved.").waitFor();
  offer(email, key);
  await button(tr ? "GitHub bağla" : "Link GitHub").tap();
  await page.getByText(tr ? "Hesap bağlandı." : "Account linked.").waitFor();
  const peer = await page.context().newPage();
  peer.setDefaultTimeout(3500);
  await peer.goto(`${portal}/account`);
  await openMenu(peer);
  await peer.getByRole("button", { name: tr ? "Hesap" : "Account", exact: true }).click();
  await button(tr ? "English" : "Türkçe").click();
  await heading(tr ? "Account" : "Hesap");
  assert.equal(await select.inputValue(), "EUR");
  const peerCurrency = peer.getByRole("combobox");
  await peerCurrency.selectOption("GBP");
  await peer.getByRole("alert").waitFor();
  await peer.getByRole("heading", { name: tr ? "Account" : "Hesap", exact: true }).waitFor();
  await peerCurrency.selectOption("GBP");
  await peer.getByText(tr ? "Preferences saved." : "Tercihler kaydedildi.").waitFor();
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
  await page
    .getByText(tr ? "İlk istek başarılı" : "First request succeeded", { exact: true })
    .waitFor();
  assert.equal(await page.getByRole("slider").count(), 0);
  await fits();
  await peer.reload();
  await peer.getByRole("heading", { name: usage, level: 1 }).waitFor();
  await openMenu(peer);
  await peer.getByRole("button", { name: usage, exact: true }).click();
  const exit = button(tr ? "Çıkış yap" : "Sign out");
  if (tr) {
    delivery.signout = "before";
    await exit.tap();
    await page.getByRole("alert").waitFor();
    await heading(usage);
    await peer.getByRole("heading", { name: usage, level: 1 }).waitFor();
    delivery.signout = "after";
  }
  await exit.tap();
  await heading(tr ? "Giriş yap veya kaydol" : "Sign in or register");
  assert.ok(!(await page.locator("body").innerText()).includes(email));
  await peer
    .getByRole("heading", { name: tr ? "Giriş yap veya kaydol" : "Sign in or register" })
    .waitFor();
  offer(`new${email}`, `new${key}`);
  await peer.getByRole("button", { name: /Google/ }).click();
  await peer.getByRole("heading", { name: setup, level: 1 }).waitFor();
  await heading(setup);
  await deviceBrowser(page, button, heading, fits, tr, `new${email}`, delivery, loginStatus);
  await page.context().clearCookies();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await heading(tr ? "Giriş yap veya kaydol" : "Sign in or register");
  assert.ok(!(await page.locator("body").innerText()).includes(email));
  await close();
}
async function holdRead(delivery, action) {
  delivery.view = Promise.withResolvers();
  delivery.arrived = Promise.withResolvers();
  await action();
  const timeout = AbortSignal.timeout(3500);
  await Promise.race([
    delivery.arrived.promise,
    new Promise((_, reject) =>
      timeout.addEventListener("abort", () => reject(new Error("Expected view request")), {
        once: true,
      }),
    ),
  ]);
  return () => {
    delivery.view.resolve();
    delivery.view = undefined;
  };
}
async function deviceBrowser(page, button, heading, fits, tr, email, delivery, loginStatus) {
  delivery.drop = false;
  const cli = (input) => request(input, "", portal, "cli");
  const client_id = "relavium-cli";
  const label = "Mobile workstation";
  const all = button(tr ? "Tüm bağlantıları kes" : "Disconnect all");
  const confirm = button(tr ? "Bağlantıyı kesmeyi onayla" : "Confirm disconnect");
  const cancel = button(tr ? "Vazgeç" : "Cancel");
  const approve = button(tr ? "Bağlantıyı onayla" : "Approve connection");
  const deny = button(tr ? "Reddet" : "Deny");
  const refresh = button(tr ? "Yenile" : "Refresh");
  const code = page.getByLabel(tr ? "CLI cihaz kodu" : "CLI device code");
  const ready = tr ? "CLI cihazları" : "CLI devices";
  const [{ scope }] =
    await db`select scope from identity.member join identity.principal on id=principal where email=${email}`;
  const report = () =>
    signals`select identity.report(${scope},${crypto.randomUUID()},clock_timestamp(),true,true)`;
  const focused = (locator) => locator.evaluate((el) => el === document.activeElement);
  const status = (pattern) => page.getByRole("status").filter({ hasText: pattern }).waitFor();
  await page.clock.install();
  async function grant(mode = "approve") {
    const start = await cli({ action: "start", client_id, label, version: "pilot-2" });
    assert.equal(start.status, 200);
    const { user_code, device_code, challenge, verification_uri } = await start.json();
    await page.goto(verification_uri);
    await heading(ready);
    if (mode === "delayed") {
      // The login UI is available even when the separate approval component fails.
      const approval = new Readiness();
      delivery.unavailable = true;
      await fillProof(code, user_code);
      await code.press("Enter");
      await page.getByRole("alert").waitFor();
      assert.ok(!(await approval.refresh(() => approve.isVisible())));
      assert.equal(loginStatus, 200);
      assert.deepEqual(await approval.response().json(), { ready: false });
      delivery.unavailable = false;
    }
    // Review the final seconds without also expiring the browser request deadline.
    if (mode === "delayed") await page.clock.setFixedTime(new Date(Date.now() + 597000));
    await fillProof(code, user_code);
    await code.press("Enter");
    await page.getByText(label, { exact: true }).waitFor();
    assert.ok(await focused(deny));
    await fits();
    for (const choice of [approve, deny]) {
      const description = await choice.evaluate(
        (el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
      );
      assert.ok(
        description?.includes(email) && description.includes(label) && description.includes("Free"),
      );
    }
    if (mode === "paused") {
      assert.ok(await approve.isDisabled());
      await deny.tap();
      await status(/denied|reddedildi/);
    } else if (mode === "lost") {
      delivery.revoke = true;
      await all.tap();
      await confirm.tap();
      await page.getByRole("alert").waitFor();
      assert.equal(await approve.count(), 0);
      delivery.revoke = false;
    } else if (mode === "expiry") {
      await page.clock.fastForward(610000);
      await page
        .getByRole("alert")
        .filter({ hasText: /expired|süresi doldu/ })
        .waitFor();
      assert.ok(await focused(code));
      await db`update identity."deviceCode" set "expiresAt"=now() where challenge=${challenge}`;
      await page.clock.setFixedTime(new Date());
    } else {
      if (mode === "delayed") {
        // Start from Deny. Exercise keyboard approval while the follow-up view is held.
        // The normal grant path below independently exercises touch.
        await page.keyboard.press("Tab");
        assert.ok(await focused(approve));
        const release = await holdRead(delivery, () => page.keyboard.press("Enter"));
        await page.clock.fastForward(4000);
        release();
        await page.clock.setFixedTime(new Date());
      } else await approve.tap();
      await status(/Approved|Onaylandı/);
      assert.equal(await page.getByRole("alert").count(), 0);
      assert.ok(await focused(code));
    }
    return async () => {
      await db`update identity."deviceCode" set next_poll=now() where challenge=${challenge}`;
      return cli({
        action: "poll",
        device_code,
        client_id,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      });
    };
  }
  async function disconnectAll() {
    await all.click();
    await fits();
    await confirm.click();
    await status(/Disconnected|Bağlantı kesildi/);
    await page.getByText(tr ? "Bağlı cihaz yok." : "No connected devices.").waitFor();
  }
  for (const mode of ["expiry", "lost"]) {
    const refused = await grant(mode);
    assert.equal((await refused()).status, 400);
  }
  const pending = await grant("delayed");
  await disconnectAll();
  assert.equal((await pending()).status, 400);
  const sessions = new Map();
  for (let i = 0; i < 2; i++) {
    const poll = await grant();
    if (i === 1) {
      await all.click();
      await confirm.waitFor();
    }
    const result = await poll();
    assert.equal(result.status, 200);
    const { access_token: token } = await result.json();
    const check = await cli({ action: "check", token });
    assert.equal(check.status, 200);
    const { device } = await check.json();
    sessions.set(reference(device), token);
  }
  // A new connection changes the revision while the previous confirmation is open.
  await button(tr ? "English" : "Türkçe").click();
  await page.getByRole("alert").waitFor();
  assert.equal(await confirm.count(), 0);
  const rows = page.locator("li").filter({ hasText: label });
  await rows.nth(1).waitFor();
  const first = rows.first();
  const description = await first.locator("strong").innerText();
  const selected = description.split(" · ").at(-1);
  assert.ok(sessions.has(selected));
  const cut = first.getByRole("button");
  await cut.focus();
  await page.keyboard.press("Enter");
  await cancel.waitFor();
  assert.ok(await focused(cancel));
  await page.getByRole("group", { name: description }).waitFor();
  await fits();
  await page.keyboard.press("Enter");
  await cancel.waitFor({ state: "hidden" });
  assert.ok(await focused(cut));
  await page.keyboard.press("Enter");
  await confirm.tap();
  await status(/Disconnected|Bağlantı kesildi/);
  assert.equal(await rows.count(), 1);
  for (const [id, token] of sessions)
    assert.equal((await cli({ action: "check", token })).status, id === selected ? 403 : 200);
  await disconnectAll();
  await deliverNotices(services);
  const notices = messages.filter((m) => m.to === email && m.body.includes(label));
  assert.equal(notices.length, 4);
  for (const id of sessions.keys()) {
    const pair = notices.filter((m) => m.body.includes(id) && m.language === (tr ? "tr" : "en"));
    assert.deepEqual(
      pair.map((m) => m.purpose),
      ["device-connected", "device-disconnected"],
    );
    assert.ok(pair.every((m) => !m.code && m.locale === (tr ? "tr-TR" : "en-US")));
    assert.deepEqual(
      pair.map((m) => m.subject),
      tr
        ? ["CLI cihazı bağlandı", "CLI bağlantısı kesildi"]
        : ["CLI device connected", "CLI device disconnected"],
    );
  }
  await report();
  await refresh.tap();
  await button(tr ? "Anladım" : "I understand").tap();
  await status(/Warning acknowledged|Uyarıyı gördüğünüz/);
  await report();
  await refresh.tap();
  await page.getByText(tr ? "Hesabınızı doğrulayın" : "Verify your account").waitFor();
  const paused = await grant("paused");
  assert.equal((await paused()).status, 400);
  await button(tr ? "Çıkış yap" : "Sign out").tap();
  await button(tr ? "Hesabı kurtar" : "Recover account").tap();
  await page.getByLabel(tr ? "E-posta" : "Email", { exact: true }).fill(email);
  await button(tr ? "Kod gönder" : "Send code").tap();
  const input = page.getByLabel(tr ? "Hesap kurtarma kodu" : "Account recovery code");
  await input.waitFor();
  const recovery = messages.at(-1);
  assert.ok(recovery.code && recovery.to === email);
  assert.equal(recovery.purpose, "recovery");
  assert.equal(recovery.locale, tr ? "tr-TR" : "en-US");
  assert.match(recovery.subject, tr ? /kurtarma/ : /recovery/);
  await fillProof(input, recovery.code);
  await input.press("Enter");
  await heading(ready);
  assert.equal(await page.getByRole("alert").count(), 0);
  await fits();
}
async function adminBrowser(browser) {
  const owner = await workspace(browser, "admin", 1180);
  const worker = await workspace(browser, "admin", 320);
  async function login(view, subject, tr) {
    await view.page.goto(`${admin}/staff${tr ? "?lang=tr" : ""}`);
    office.verify(subject);
    await view.button(tr ? "Geçiş anahtarı ile giriş yap" : "Sign in with passkey").tap();
    await view.heading(tr ? "Personel erişimi" : "Staff access");
    await view.fits();
  }
  await login(owner, "owner", false);
  await login(worker, "staff", true);
  const reason = owner.page.getByLabel("Reason for action");
  const pick = worker.page.getByLabel("İşlem gerekçesi");
  await pick.selectOption("case-review");
  assert.equal(await worker.button("İadeyi onayla").isEnabled(), false);
  assert.equal(await worker.button("Aboneliği düzenle").isEnabled(), false);
  await worker.button("Ödemeleri görüntüle").click();
  await worker.page.getByText("İzin doğrulandı. Gerçek işlem yapılmadı.").waitFor();
  await reason.selectOption("access-review");
  const role = owner.page.getByRole("combobox", { name: "Role", exact: true });
  await role.selectOption({ label: "Customer care" });
  await owner.page.getByLabel("Staff member").selectOption("staff");
  await owner.button("Remove assignment").click();
  await owner.page.getByText("Access updated.").waitFor();
  await worker.button("Ödemeleri görüntüle").tap();
  await worker.page.getByRole("alert").waitFor();
  await worker.page.getByText("Atanmış erişim yok.").waitFor();
  await reason.selectOption("access-review");
  await owner.page.getByLabel("Role name").fill("Reviewers");
  await owner.page.getByLabel("Review catalog").check();
  await owner.button("Save role").click();
  await owner.page.getByText("Access updated.").waitFor();
  await reason.selectOption("access-review");
  await role.selectOption({ label: "Reviewers" });
  await owner.page.getByLabel("Staff member").selectOption("staff");
  await owner.page.setViewportSize({ width: 320, height: 850 });
  await owner.page.getByLabel("Review catalog").uncheck();
  assert.ok(await owner.button("Assign role").isDisabled());
  await owner.page.getByText(/Saved permissions.*Review catalog/).waitFor();
  await owner.fits();
  const unpause = await holdRead(owner.delivery, () =>
    owner.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))),
  );
  await owner.page.locator("[hidden][aria-busy=true]").waitFor({ state: "attached" });
  unpause();
  await owner.button("Discard changes").waitFor();
  assert.ok(!(await owner.page.getByLabel("Review catalog").isChecked()));
  assert.equal(await reason.inputValue(), "access-review");
  await owner.button("Discard changes").tap();
  assert.ok(await owner.page.getByLabel("Review catalog").isChecked());
  await owner.button("Assign role").click();
  await owner.page.getByText("Access updated.").waitFor();
  await worker.button("Yenile").click();
  await worker.button("Kataloğu incele").waitFor();
  await pick.selectOption("training");
  assert.ok(await worker.button("Kataloğu incele").isEnabled());
  assert.ok(!(await worker.button("Kataloğu yayınla").isEnabled()));
  await worker.fits();
  await worker.close();
  await owner.close();
}
try {
  await withChromium(async (browser) => {
    await adminBrowser(browser);
    console.log("Staff access and live role changes passed");
    for (const width of [320, 1180]) {
      for (const tr of [true, false]) {
        await customer(browser, tr, width);
        console.log("Account and device journey passed", tr ? "tr" : "en", width);
      }
    }
  });
  console.log("Private Portal account and home transitions passed in English and Turkish");
} finally {
  await db.end();
  await completion.end();
  await staff.end();
  await signals.end();
}
