import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import { build } from "vite";
import { checkout } from "../apps/api/src/checkout/service.ts";
import { meter } from "../apps/api/src/ledger/store.ts";
import { deliverNotices, api as healthService } from "../apps/api/src/main.ts";
import {
  ingest,
  inspect,
  personalPlans,
  preflight,
  preview,
  recordReadback,
} from "../apps/api/src/publication/store.ts";
import { reference } from "../packages/contracts/src/access.ts";
import { Readiness } from "../packages/operations/src/health.ts";
import { environment } from "../tests/environment.ts";
import { priorView } from "../tests/fixtures/account-ca505b8.ts";
import { row } from "../tests/fixtures/catalog.ts";
import { DodoFixture } from "../tests/fixtures/dodo.ts";
import { admin, lab, portal } from "../tests/fixtures/identity.ts";
import { rehearsal } from "../tests/fixtures/lab.ts";
import { mirror } from "../tests/fixtures/mirror.ts";
import { reading } from "../tests/fixtures/observe.ts";
import { fixturePrices, Rail } from "../tests/fixtures/rail.ts";
import { directory } from "../tests/fixtures/staff.ts";
import { validate } from "./artifacts.mjs";
import { checkBrowser } from "./boundaries.mjs";
import { withChromium } from "./chromium.mjs";

const { PLAYWRIGHT_BROWSERS_PATH, PORTAL_BROWSER, ...isolated } = process.env;
const { socket } = environment(isolated);
// Build private workspaces only in memory. They never enter either release directory.
async function compile(name) {
  validate(name);
  const root = resolve("apps", name);
  const { output } = await build({
    root,
    configFile: false,
    envDir: false,
    envPrefix: [],
    publicDir: false,
    logLevel: "error",
    css: { postcss: { plugins: [] } },
    build: { write: false },
    plugins: [
      {
        name: "private-workspace",
        transformIndexHtml: {
          order: "pre",
          handler: (html) => html.replace("/src/main.tsx", "/src/private.tsx"),
        },
        moduleParsed({ id }) {
          checkBrowser(id, root);
        },
      },
    ],
  });
  return new Map(
    output.map((item) => [item.fileName, item.type === "chunk" ? item.code : item.source]),
  );
}
const assets = { admin: await compile("admin"), portal: await compile("portal") };
const connect = (username) =>
  postgres({ host: socket, username, database: "postgres", max: 3, onnotice() {} });
const db = connect("p_identity"),
  completion = connect("p_completion");
const staff = connect("p_staff"),
  signals = connect("p_signal");
const listeners = new Set();
async function signalChange() {
  await Promise.all(
    [...listeners]
      .filter((p) => !p.isClosed())
      .map((p) => p.evaluate(() => window.dispatchEvent(new Event("private-models")))),
  );
}
const office = directory(staff);
const { api, offer, messages, request, services } = lab(db);
services.ledger = true;
services.catalog = (signal) => personalPlans(staff, signal);
async function verifyInventory() {
  const active = await inspect(staff);
  assert(active?.candidate.active);
  // After restore the final three frozen rows cover the withdrawal, publication and rollback.
  assert.deepEqual(
    await recordReadback(staff, reading(active, active.candidate.active.release + 2)),
    [],
  );
}
async function renew() {
  assert.equal(await ingest(staff, row(16), "poll"), "duplicate");
  await verifyInventory();
}
function contentType(file) {
  if (file.endsWith(".css")) return "text/css";
  if (file.endsWith(".js")) return "application/javascript";
  return "text/html";
}

// Render otherwise unreachable states without fabricating journal writes.
function usageExample(view, example) {
  const u = view.usage;
  const until = u.asOf + 3600000;
  u.refreshAt = Math.min(u.refreshAt, until);
  if (example === "expired" || example === "review") {
    u.next = "review";
    u.actions = [example === "expired" ? "plan" : "support"];
    u.extraReason = example;
    if (example === "review") u.safety = "review";
    else {
      delete view.catalogEnabled;
      delete view.inventory;
      view.plan = u.plan = "Plus";
      u.active = false;
      u.windows = { monthly: null, weekly: null, five: null };
      u.fallbackReason = "plan";
    }
  } else if (example === "pending") {
    u.lookup = { operation: "probe", attempt: "pending-attempt", until };
    u.windows.five = {
      state: "uncertain",
      reset: null,
      usedBps: null,
      notice: null,
      pending: true,
    };
    u.next = "wait";
    u.actions = ["wait"];
  } else {
    const full = example === "full";
    u.windows.five = {
      state: full ? "exhausted" : "active",
      reset: until,
      usedBps: full ? 10000 : 8000,
      notice: full ? 100 : 80,
      pending: false,
    };
    if (full) {
      u.next = "stop";
      u.actions = ["wait", "review-spending", "plan"];
    }
  }
  return view;
}

async function privateRequest(route, service, delivery) {
  const req = route.request();
  const action = req.postDataJSON().action;
  if (delivery.checkoutOffline && (action === "view" || action === "checkout"))
    return route.fulfill({ status: 503, json: { error: "unavailable" } });
  if (delivery.incident && action === "resolve") {
    const { reason, scope, incident } = req.postDataJSON();
    assert.equal(scope, delivery.incident.scope);
    assert.equal(incident, delivery.incident.incident);
    if (reason === "loop-stopped")
      return route.fulfill({ status: 409, json: { error: "pending-work" } });
    assert.equal(reason, "false-positive");
    delivery.incident = undefined;
    return route.fulfill({ json: { resolved: true } });
  }
  if (delivery.readFailure && action === "exercise")
    return route.fulfill({ status: 409, json: { error: "conflict" } });
  if (delivery.readFailure && action === "view")
    return route.fulfill({ status: 503, json: { error: "unavailable" } });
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
  if (action === "view" && delivery.captured) {
    const pending = delivery.captured;
    delivery.captured = undefined;
    pending.ready.resolve();
    await pending.resume.promise;
    const stale = await res.json();
    delete stale.inventory;
    await route.fulfill({ status: 200, json: stale });
    pending.sent.resolve();
    return;
  }
  if (action === "catalog" && res.ok) {
    const staged = await preview(staff);
    await verifyInventory();
    if (staged)
      assert.deepEqual(
        await preflight(staff, reading(staged, staged.candidate.active.release + 2)),
        [],
      );
    await signalChange();
  }
  if (action === "signout" && delivery.signout === "after") return route.abort();
  if (action === "revoke" && delivery.revoke) return route.abort();
  if (action === "send" && delivery.drop) return route.abort();
  const headers = Object.fromEntries(res.headers);
  if (headers["content-type"] === "application/pdf") {
    assert.equal(headers["cache-control"], "private, no-store");
    assert.equal(headers["content-disposition"], "attachment; filename=invoice.pdf");
    assert.equal(headers["content-security-policy"], "sandbox");
    assert.equal(headers["x-content-type-options"], "nosniff");
    return route.fulfill({ headers, body: Buffer.from(await res.arrayBuffer()) });
  }
  const cookies = res.headers.getSetCookie();
  if (cookies.length) headers["set-cookie"] = cookies.join("\n");
  if (action === "view") delivery.views++;
  if (action === "view" && (delivery.clockOffset || delivery.extraChoice) && res.ok) {
    const view = await res.json();
    const report = view.catalog?.publication ?? view.inventory;
    assert(report);
    for (const field of ["checked", "observedAt", "validUntil"])
      report[field] += delivery.clockOffset ?? 0;
    if (view.catalog) view.catalog.checked += delivery.clockOffset ?? 0;
    if (delivery.extraChoice) report.economical.push("opus");
    return route.fulfill({ headers, json: view });
  }
  if (action === "preview-spending" && delivery.shortPreview && res.ok) {
    const preview = await res.json();
    preview.refreshAt = Math.min(preview.refreshAt, preview.asOf + 1500);
    return route.fulfill({ headers, json: preview });
  }
  if (action === "view" && delivery.example && res.ok)
    return route.fulfill({ headers, json: usageExample(await res.json(), delivery.example) });
  if (action === "view" && delivery.incident && res.ok) {
    const view = await res.json();
    view.budget.incidents = [delivery.incident];
    view.budget.previous = [{ month: "2025-01", parts: 9600000000 }];
    return route.fulfill({ headers, json: view });
  }
  if (action === "view" && delivery.paid && res.ok) {
    // A later paid term in a separate browser session. Keep the real journal unchanged.
    const view = await res.json();
    const { usage } = view;
    delete view.catalogEnabled;
    delete view.inventory;
    view.plan = "Max";
    view.usage = {
      ...usage,
      plan: "Max",
      term: "paid",
      sequence: usage.sequence + 1,
      windows: { ...usage.windows, five: null, weekly: null },
      fallbackReason: usage.fallback ? "plan" : null,
      fallbackState: usage.fallback ? "blocked" : "disabled",
    };
    return route.fulfill({ headers, json: view });
  }
  if (action === "view" && delivery.skew && res.ok) {
    const view = await res.json();
    return route.fulfill({ headers, json: { ...view, expires: Date.now() - 1000 } });
  }
  return route.fulfill({ status: res.status, headers, body: await res.text() });
}

async function workspace(browser, name, width) {
  const origin = `https://${name}.invalid`;
  const files = assets[name];
  const context = await browser.newContext({
    viewport: { width, height: 850 },
    offline: true,
    serviceWorkers: "block",
    hasTouch: true,
  });
  // Keep the context offline. Simulate reachability of the intercepted local service only.
  await context.addInitScript(() =>
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true }),
  );
  const faults = [];
  const delivery = { views: 0, signout: "normal", readyToSend: Promise.resolve() };
  const service = name === "admin" ? office.api : api;
  await context.routeWebSocket(/.*/, (ws) => {
    faults.push("unexpected websocket");
    void ws.close();
  });
  context.on("page", (page) => {
    page.setDefaultTimeout(5000);
    page.on("pageerror", () => faults.push("page error"));
    page.on("popup", () => faults.push("unexpected popup"));
    page.on("console", (message) => {
      if (message.type() !== "error" && message.type() !== "warning") return;
      if (
        message.location().url.startsWith(`${origin}/private/v1/`) &&
        /^Failed to load resource: (net::ERR_FAILED|the server responded with a status of (400|401|403|409|429|503)\b)/.test(
          message.text(),
        )
      )
        return;
      faults.push("unexpected browser diagnostic");
    });
  });
  await context.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin) {
      if (url.pathname.startsWith("/private/v1/") && req.method() === "POST")
        return privateRequest(route, service, delivery);
      const key = ["/account", "/device", "/staff"].includes(url.pathname)
        ? "index.html"
        : url.pathname.slice(1);
      if (files.has(key)) {
        return route.fulfill({
          body: files.get(key),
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
  if (name === "portal") {
    listeners.add(page);
    page.on("close", () => listeners.delete(page));
  }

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
async function readiness(probe, expected) {
  const response = await healthService(rehearsal, probe).request("/health/ready");
  assert.equal(response.status, expected ? 200 : 503);
  assert.equal(response.headers.has("set-cookie"), false);
  assert.deepEqual(await response.json(), { ready: expected });
}
const focused = (locator) => locator.evaluate((el) => el === document.activeElement);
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
  await readiness(login, true);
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
  assert.ok(await focused(code));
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
    await target.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    assert.ok(await focused(control));
    await control.press("Enter");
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
  await openMenu(page);
  const models = tr ? "Modeller" : "Models";
  delivery.clockOffset = tr ? 3600000 : -3600000;
  await button(models).tap();
  await heading(models);
  const search = page.getByLabel(tr ? "Model ara" : "Search models");
  await page.locator(".model-list summary").first().waitFor();
  delivery.clockOffset = 0;
  if (tr && width === 320) {
    const captured = {
      ready: Promise.withResolvers(),
      resume: Promise.withResolvers(),
      sent: Promise.withResolvers(),
    };
    delivery.captured = captured;
    await signalChange();
    await captured.ready.promise;
    await signalChange();
    await page.locator(".model-list summary").first().waitFor();
    captured.resume.resolve();
    await captured.sent.promise;
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert.equal(await page.locator(".model-list summary").count(), 5);
  }
  const resumeCatalog = await holdRead(delivery, signalChange);
  assert.equal(await page.locator(".model-list summary").count(), 0);
  resumeCatalog();
  await search.fill("opus");
  await page
    .getByText(tr ? "Ek Kullanım · Onay gerekir" : "Extra Usage · Confirmation required", {
      exact: true,
    })
    .waitFor();
  await page.locator(".model-list summary").press("Enter");
  await page.locator(".model-list summary").focus();
  const resumeRead = await holdRead(delivery, () =>
    page.evaluate(() => document.querySelector(".model-toolbar button").click()),
  );
  assert(await focused(page.locator(".model-list summary")));
  resumeRead();
  await page.locator('.model-list[aria-busy="false"]').waitFor();
  assert(await focused(page.locator(".model-list summary")));
  await search.focus();
  await signalChange();
  await page.locator(".model-list details[open]").waitFor();
  assert(await focused(search));
  await fits();
  delivery.readFailure = true;
  await button(tr ? "Yenile" : "Refresh").tap();
  await page.getByText(tr ? /Model listesi alınamadı/ : /Could not load models/).waitFor();
  assert.equal(await page.locator(".model-toolbar output").count(), 0);
  assert.equal(await search.inputValue(), "opus");
  delivery.readFailure = false;
  const finishRetry = await holdRead(delivery, () => button(tr ? "Yenile" : "Refresh").tap());
  assert.equal(await page.locator(".model-list summary").count(), 0);
  assert.equal(await page.locator(".model-toolbar output").count(), 0);
  finishRetry();
  await page.locator(".model-list summary").waitFor();
  assert.equal(await page.locator(".model-toolbar output").innerText(), "1 model");
  await button(tr ? "Yalnızca plana dahil" : "Included only").tap();
  await page.getByText(tr ? "Eşleşen model yok." : "No matching models.").waitFor();
  await button(tr ? "Yalnızca plana dahil" : "Included only").tap();
  await page.locator(".model-list summary").waitFor();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { get: () => false, configurable: true });
    window.dispatchEvent(new Event("offline"));
  });
  await page.getByText(tr ? /Çevrimdışısınız/ : /You’re offline/).waitFor();
  const reconnect = await holdRead(delivery, () =>
    page.evaluate(() => {
      Object.defineProperty(navigator, "onLine", { get: () => true, configurable: true });
      window.dispatchEvent(new Event("online"));
    }),
  );
  assert.equal(await page.locator(".model-list summary").count(), 0);
  reconnect();
  await page.locator(".model-list summary").waitFor();
  await button(tr ? "Şimdilik atla" : "Skip for now").tap();
  await heading(usage);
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
    .getByText(
      tr ? /İlk paket içi kullanımınızda başlayacak/ : /Starts with your first included request/,
    )
    .waitFor();
  await page.getByText(tr ? /İsteği küçültebilir/ : /Try a smaller request/).waitFor();
  await fits();
  const confirmSpend = () => button(tr ? "Değişikliği onayla" : "Confirm change").click();
  const allow = button(tr ? "Ek Kullanımı aç" : "Enable Extra Usage");
  await allow.focus();
  await page.keyboard.press("Enter");
  const cancelSpend = button(tr ? "Vazgeç" : "Cancel");
  await cancelSpend.waitFor();
  assert.ok(await focused(cancelSpend));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.closest(".spending fieldset"));
  assert.ok(await focused(allow));
  const confirmButton = button(tr ? "Değişikliği onayla" : "Confirm change");
  if (width === 320) {
    delivery.shortPreview = true;
    await allow.tap();
    await confirmButton.waitFor();
    assert.ok(await confirmButton.isEnabled());
    await page
      .getByText(tr ? /Önizleme artık geçerli değil/ : /preview is no longer valid/)
      .waitFor();
    assert.ok(await confirmButton.isDisabled());
    await cancelSpend.click();
    delivery.shortPreview = false;
  }
  await allow.tap();
  assert.ok(
    (
      await confirmButton.evaluate((el) =>
        el
          .getAttribute("aria-describedby")
          ?.split(" ")
          .map((id) => document.getElementById(id)?.textContent)
          .join(" "),
      )
    ).includes(email),
  );
  await confirmButton.press("Enter");
  await button(tr ? "Ek Kullanımı kapat" : "Disable Extra Usage").waitFor();
  const daily = page.getByLabel(tr ? "Günlük limit (USD)" : "Daily limit (USD)");
  await daily.fill(tr ? "1.000" : "1,000");
  await button(tr ? "Limiti düzenle" : "Set daily limit").tap();
  await page
    .getByRole("alert")
    .filter({ hasText: tr ? /virgül/ : /decimal point/ })
    .waitFor();
  await daily.fill(tr ? "2,75" : "2.75");
  await button(tr ? "Limiti düzenle" : "Set daily limit").tap();
  await confirmSpend();
  await button(tr ? "Günlük limiti kaldır" : "Remove daily limit").waitFor();
  await button(tr ? "Limitle etkinleştir" : "Enable with limit").click();
  await page.getByRole("alert").waitFor();
  await page
    .getByLabel(tr ? "Aylık otomatik geçiş limiti (USD)" : "Monthly fallback limit (USD)")
    .fill("4");
  await button(tr ? "Limitle etkinleştir" : "Enable with limit").click();
  await confirmSpend();
  await button(tr ? "Aylık limiti değiştir" : "Update monthly limit").waitFor();
  await fits();
  await openMenu(page);
  await button(setup).tap();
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
  await select.focus();
  await select.selectOption("EUR");
  await page.getByText(tr ? "Tercihler kaydedildi." : "Preferences saved.").waitFor();
  assert.ok(await focused(select));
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
    .getByText(tr ? "İlk istek tamamlandı" : "First request completed", { exact: true })
    .waitFor();
  assert.equal(await page.getByRole("slider").count(), 0);
  await button(tr ? "Aylık limiti değiştir" : "Update monthly limit").waitFor();
  assert.equal(await page.locator("meter").count(), 3);
  await fits();
  for (const [example, expected] of [
    ["near", tr ? /uyarı eşiğine/ : /warning threshold/],
    ["full", tr ? /kullanım hakkınız tükendi/ : /allowance exhausted/],
    ["pending", /probe \/ pending-attempt/],
    ["expired", tr ? /Plan süresi doldu/ : /Plan expired/],
    ["review", tr ? /Tekrarlanan istekler nedeniyle/ : /Access is paused/],
  ]) {
    delivery.example = example;
    await page.reload();
    await heading(usage);
    await page.getByText(expected).first().waitFor();
    await fits();
  }
  delivery.example = undefined;
  delivery.paid = true;
  await page.reload();
  await heading(usage);
  assert.equal(await page.locator("meter").count(), 1);
  await button(
    tr ? "Geçişi kapat ve limiti kaldır" : "Disable fallback and remove limit",
  ).waitFor();
  await fits();
  await button(tr ? "Planı incele" : "View plan").tap();
  await page.getByRole("heading", { name: tr ? "Max planı" : "Max plan" }).waitFor();
  await button(tr ? "Faturaları görüntüle" : "View invoices").tap();
  await heading(tr ? "Faturalandırma" : "Billing");
  assert.doesNotMatch(await page.locator("main").innerText(), /Free/);
  await fits();
  delivery.paid = false;
  await page.reload();
  await heading(usage);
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
  assert.ok(await focused(page.locator("main h1")));
  assert.equal(await page.getByRole("alert").count(), 0);
  await peer
    .getByRole("heading", { name: tr ? "Giriş yap veya kaydol" : "Sign in or register" })
    .waitFor();
  // A successful login changes the shared cookie even if only the initiating tab loses its view.
  const failedView = tr && width === 320;
  const accountPath = `${portal}/private/v1/account`;
  if (failedView)
    await peer.route(accountPath, (route) =>
      route.request().postDataJSON().action === "view"
        ? route.fulfill({ status: 503, json: { error: "unavailable" } })
        : route.fallback(),
    );
  offer(`new${email}`, `new${key}`);
  await peer.getByRole("button", { name: /Google/ }).click();
  if (failedView) {
    await peer
      .getByRole("alert")
      .filter({ hasText: /Sonucu doğrulayamadık/ })
      .waitFor();
    await heading(setup);
    await peer.unroute(accountPath);
    await peer.reload();
  }
  await peer.getByRole("heading", { name: setup, level: 1 }).waitFor();
  await heading(setup);
  // Device tests advance the clock for the entire browser context.
  await peer.close();
  await deviceBrowser(page, button, heading, fits, tr, `new${email}`, delivery, login);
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
async function deviceBrowser(page, button, heading, fits, tr, email, delivery, login) {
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
  const status = (pattern) => page.getByRole("status").filter({ hasText: pattern }).waitFor();
  await page.clock.install({ time: new Date(Date.now() - 1000) });
  await page.clock.pauseAt(new Date());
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
      // Exercise another signed-out page during the outage, independently of the approval view.
      const probe = await workspace(page.context().browser(), "portal", 320);
      try {
        await probe.page.goto(`${portal}/account`);
        await probe.heading("Sign in or register");
        assert.ok(
          await login.refresh(() => probe.page.getByRole("heading", { level: 1 }).isVisible()),
        );
      } finally {
        await probe.close();
      }
      await readiness(login, true);
      await readiness(approval, false);
      delivery.unavailable = false;
    }
    // Review the final seconds without also expiring the browser request deadline.
    if (mode === "delayed") {
      const [{ deadline }] =
        await db`select floor(extract(epoch from "expiresAt")*1000)::float8 as deadline from identity."deviceCode" where challenge=${challenge}`;
      // Keep the virtual wall clock fixed during keyboard interaction.
      await page.clock.setSystemTime(new Date(deadline - 6000));
    }
    await fillProof(code, user_code);
    await code.press("Enter");
    await page.getByText(label, { exact: true }).waitFor();
    assert.ok(await focused(deny));
    assert.ok((await page.locator("#request-details").innerText()).includes(reference(challenge)));
    await fits();
    for (const choice of [approve, deny]) {
      const description = await choice.evaluate(
        (el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
      );
      assert.ok(
        description?.includes(email) && description.includes(label) && description.includes("Free"),
      );
    }
    if (mode === "lost") {
      await button(tr ? "English" : "Türkçe").click();
      await heading(tr ? "CLI devices" : "CLI cihazları");
      await button(tr ? "Deny" : "Reddet").waitFor();
      await button(tr ? "Türkçe" : "English").click();
      await heading(ready);
      assert.ok(
        (await page.locator("#request-details").innerText()).includes(reference(challenge)),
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
      await page.clock.setSystemTime(new Date());
    } else {
      if (mode === "delayed") {
        // Start from Deny. Exercise keyboard approval while the follow-up view is held.
        // The normal grant path below independently exercises touch.
        await page.keyboard.press("Tab");
        assert.ok(await focused(approve));
        const release = await holdRead(delivery, () => page.keyboard.press("Enter"));
        await page.clock.fastForward(6500);
        release();
        await page.clock.setSystemTime(new Date());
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
    assert.deepEqual(await (await refused()).json(), {
      error: mode === "expiry" ? "expired_token" : "invalid_grant",
    });
  }
  const pending = await grant("delayed");
  await page.clock.resume();
  await disconnectAll();
  assert.deepEqual(await (await pending()).json(), { error: "invalid_grant" });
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
  const warning = page.getByRole("region", {
    name: tr ? "Cihazlarınızı kontrol edin" : "Review your devices",
  });
  await warning.waitFor();
  assert.ok(
    await page.evaluate(
      () =>
        document.querySelector("main h1,h2")?.tagName === "H1" &&
        !document.querySelector('[role="alert"] button'),
    ),
  );
  await button(tr ? "Anladım" : "I understand").tap();
  await status(/Warning acknowledged|Uyarıyı gördüğünüz/);
  assert.equal(await warning.getByRole("button").count(), 0);
  await report();
  await refresh.tap();
  await page.getByText(tr ? "Hesabınızı doğrulayın" : "Verify your account").waitFor();
  const paused = await grant("paused");
  assert.deepEqual(await (await paused()).json(), { error: "access_denied" });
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
  owner.delivery.incident = {
    scope: crypto.randomUUID(),
    incident: crypto.randomUUID(),
    label: "Sample account",
    evidence: ["a", "b", "c"],
    atRisk: 3000000,
    pending: 10000,
  };
  await login(owner, "owner", false);
  await login(worker, "staff", true);
  await owner.page.getByRole("heading", { name: "Model review" }).waitFor();
  await owner.page.getByText("64,000", { exact: true }).waitFor();
  await owner.page.getByText("Withdrawn · flash").waitFor();
  assert.equal(await worker.page.getByRole("heading", { name: "Model incelemesi" }).count(), 0);
  assert.equal(
    await worker.page.getByRole("heading", { name: "Sağlayıcı maliyetleri" }).count(),
    0,
  );
  await owner.page.getByText(/January 2025/).waitFor();
  await owner.page.getByText(/Repeated requests · Sample account/).waitFor();
  owner.page.once("dialog", (dialog) => dialog.accept());
  await owner.page.getByRole("button", { name: /Loop stopped/ }).click();
  await owner.page.getByText(/Cancel queued work/).waitFor();
  const reason = owner.page.getByLabel("Reason for action");
  await reason.selectOption("access-review");
  await owner.page.setViewportSize({ width: 320, height: 850 });
  await owner.button("Türkçe").click();
  await owner.page.getByRole("heading", { name: "Model incelemesi" }).waitFor();
  await owner.page.getByText("64.000", { exact: true }).waitFor();
  await owner.page.getByText(/Ocak 2025/).waitFor();
  await owner.fits();
  owner.page.once("dialog", (dialog) => dialog.accept());
  await owner.page.getByRole("button", { name: /Yanlış alarm/ }).click();
  await owner.page.getByText("İnceleme tamamlandı.").waitFor();
  await owner.page.getByText("16. sürümü onayla").waitFor();
  await owner.page.getByText("Geri çekilenler · flash").waitFor();
  await owner.page.getByText(/İşlem kapsamı · Model catalog/).waitFor();
  await owner.page.getByText(/Dağıtım incelemeleri/).click();
  await owner.fits();
  await owner.button("English").click();
  await owner.page.setViewportSize({ width: 1180, height: 850 });
  const approve = owner.button("Approve revision 16");
  await approve.press("Enter");
  await owner.page.getByText("Catalog decision recorded.").waitFor();
  await owner.page.reload();
  await owner.page.getByText(/Source 16 · Approved/).waitFor();
  await reason.selectOption("access-review");
  owner.delivery.clockOffset = 3600000;
  owner.delivery.extraChoice = true;
  await owner.button("Refresh").click();
  await owner.page.getByText("Edit recommendations", { exact: true }).click();
  const transient = owner.page.locator(".catalog-desk").getByRole("checkbox", { name: /Opus/ });
  await transient.check();
  owner.delivery.clockOffset = 0;
  owner.delivery.extraChoice = false;
  await owner.button("Refresh").click();
  await transient.waitFor({ state: "detached" });
  await owner.button("Stage release").click();
  await owner.button("Discard stage").click();
  await owner.button("Discard stage").waitFor({ state: "detached" });
  await owner.page.getByText("Edit recommendations", { exact: true }).click();
  await owner.button("Stage release").click();
  await owner.button("Activate private release").click();
  await owner.page.getByRole("heading", { name: "Private release · 4", exact: true }).waitFor();
  await owner.button("Stage previous choices").click();
  await owner.button("Activate private release").click();
  await owner.page.getByRole("heading", { name: "Private release · 5", exact: true }).waitFor();
  await owner.page.getByText("Previous choices restored as a new release.").waitFor();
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
  const name = owner.page.getByLabel("Role name");
  for (const [value, pattern] of [
    ["bad!", /Use letters/],
    ["customer care", /already in use/],
  ]) {
    await name.fill(value);
    await owner.button("Save role").click();
    await owner.page.getByRole("alert").filter({ hasText: pattern }).waitFor();
    assert.ok(await focused(name));
    assert.ok(await role.isDisabled());
  }
  await name.fill("Reviewers");
  const permission = owner.page.locator('input[name="catalog.review"]');
  for (const width of [1180, 320]) {
    if (width === 320) await owner.button("Türkçe").click();
    await owner.page.setViewportSize({ width, height: 850 });
    await permission.uncheck();
    await permission.focus();
    const size = await permission.evaluate((el) => {
      const style = getComputedStyle(el);
      return [
        el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        el.clientHeight,
        el.closest("label").offsetHeight,
      ];
    });
    assert.ok(size[0] >= 18 && size[1] >= 18 && size[2] >= 44);
    const before = await permission.screenshot();
    await permission.press("Space");
    assert.ok(await permission.isChecked());
    assert.ok(!before.equals(await permission.screenshot()));
  }
  await owner.button("English").click();
  await owner.page.setViewportSize({ width: 1180, height: 850 });
  await owner.button("Save role").click();
  await owner.page.getByText("Access updated.").waitFor();
  await reason.selectOption("access-review");
  await role.selectOption({ label: "Reviewers" });
  await owner.page.getByLabel("Staff member").selectOption("staff");
  await owner.page.setViewportSize({ width: 320, height: 850 });
  await permission.uncheck();
  assert.ok(await role.isDisabled());
  assert.equal(
    await owner.button("Assign role").getAttribute("aria-describedby"),
    "saved-permissions",
  );
  assert.ok(await owner.button("Assign role").isDisabled());
  await owner.page.getByText(/Saved permissions.*Review catalog/).waitFor();
  await owner.fits();
  await permission.focus();
  const unpause = await holdRead(owner.delivery, () =>
    owner.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))),
  );
  await owner.page.locator("[hidden][aria-busy=true]").waitFor({ state: "attached" });
  unpause();
  await owner.button("Discard changes").waitFor();
  assert.ok(!(await owner.page.getByLabel("Review catalog").isChecked()));
  assert.equal(await reason.inputValue(), "access-review");
  assert.ok(await focused(permission));
  await owner.button("Discard changes").tap();
  assert.ok(await focused(name));
  assert.ok(await owner.page.getByLabel("Review catalog").isChecked());
  await owner.button("Assign role").click();
  await owner.page.getByText("Access updated.").waitFor();
  await worker.button("Yenile").click();
  await worker.button("Kataloğu incele").waitFor();
  await pick.selectOption("training");
  assert.ok(await worker.button("Kataloğu incele").isEnabled());
  assert.ok(!(await worker.button("Kataloğu yayınla").isEnabled()));
  await worker.fits();
  worker.delivery.readFailure = true;
  await worker.button("Kataloğu incele").click();
  await worker.page
    .getByRole("alert")
    .filter({ hasText: /Sonucu doğrulayamadık/ })
    .waitFor();
  assert.equal(await worker.button("Kataloğu incele").count(), 0);
  worker.delivery.readFailure = false;
  await worker.button("Durumu kontrol et").click();
  await worker.heading("Personel erişimi");
  await worker.page.clock.install();
  worker.delivery.skew = true;
  const views = worker.delivery.views;
  await worker.button("Yenile").click();
  await worker.page.locator('[aria-busy="false"]').waitFor();
  await worker.page.clock.fastForward(1000);
  await worker.fits();
  assert.equal(worker.delivery.views, views + 1);
  await worker.page.context().addCookies([
    {
      url: admin,
      name: "__Secure-staff.session_data",
      value: "fixture",
      secure: true,
      httpOnly: true,
    },
  ]);
  await worker.button("Çıkış yap").click();
  await worker.heading("Personel girişi");
  assert.ok(await focused(worker.page.locator("main h1")));
  assert.equal((await worker.page.context().cookies(admin)).length, 0);
  await worker.button("English").click();
  await worker.heading("Staff sign-in");
  await worker.page.reload();
  await worker.heading("Staff sign-in");
  await worker.close();
  await owner.close();
}
try {
  await renew();
  await withChromium(async (browser) => {
    for (const width of [320, 1180]) {
      await checkoutBrowser(browser, width, false, true);
      await checkoutBrowser(browser, width, false, false);
      await checkoutBrowser(browser, width, true, width === 320);
    }
    await adminBrowser(browser);
    console.log("Staff access and live role changes passed");
    for (const width of [320, 1180]) {
      for (const tr of [true, false]) {
        await renew();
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
async function verifyPaidInventory(readAccount) {
  const current = await readAccount();
  const desk = services.checkout;
  delete services.checkout;
  try {
    const legacy = priorView.parse(await readAccount());
    assert.equal(legacy.usage.plan, "Plus");
    for (const key of ["checkoutEnabled", "followCountry", "inventory", "catalogEnabled"])
      assert.equal(key in legacy, false);
  } finally {
    services.checkout = desk;
  }
  assert.equal(priorView.safeParse(current).success, false);
  assert.equal(current.usage.plan, "Plus");
  assert.equal(current.inventory.plan, "plus");
  assert(
    current.inventory.offers.length &&
      current.inventory.offers.every((o) => o.access === "included"),
  );
}

async function checkoutBrowser(browser, width, routed, tr) {
  const t = (en, local) => (tr ? local : en);
  const { page, button, heading, fits, close, delivery } = await workspace(
    browser,
    "portal",
    width,
  );
  const name = `${routed ? "hosted" : "shop"}${width}${t("en", "tr")}`;
  const email = `checkout-${name}@example.invalid`;
  const root = connect("pilot");
  const account = connect(`${name}_account`),
    receipts = connect(`${name}_receipts`);
  const rail = new Rail(),
    rates = fixturePrices();
  try {
    await page.goto(`${portal}/account${tr ? "?lang=tr" : ""}`);
    const emailField = page.getByLabel(t("Email", "E-posta"), { exact: true });
    await emailField.fill(email);
    await emailField.press("Enter");
    const proof = page.getByLabel(t("Email sign-in code", "E-posta giriş kodu"));
    await proof.waitFor();
    await fillProof(proof, messages.at(-1).code);
    await proof.press("Enter");
    await heading(t("Get started", "Başlangıç"));
    const [{ scope }] =
      await root`select scope from identity.member m join identity.principal p on p.id=m.principal where p.email=${email}`;
    for (const purpose of ["account", "receipts"]) {
      const role = `${name}_${purpose}`,
        group = `p_${purpose}`;
      await root`create role ${root(role)} login in role ${root(group)}`;
      await root`insert into pilot.authority(principal,scope,purpose) values(${role},${scope},${group})`;
    }
    const fixture = new DodoFixture(scope, Date.now, true);
    fixture.config.recipient.name = "Sample Company";
    const service = checkout(
      account,
      receipts,
      routed ? { merchant: fixture.adapter(), capture: rail.capture.bind(rail) } : rail,
      () => rates,
    );
    const readAccount = () =>
      page.evaluate(async () =>
        (
          await fetch("/private/v1/account", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "view" }),
          })
        ).json(),
      );
    assert.equal(priorView.parse(await readAccount()).plan, "Free");
    services.checkout = (s) => (s === scope ? service : undefined);
    await page.reload();
    await heading(t("Get started", "Başlangıç"));
    assert.equal(priorView.safeParse(await readAccount()).success, false);
    await page.goto(`${portal}/account#billing`);
    await heading(t("Billing", "Faturalandırma"));
    if (!tr) await button("Dark theme").click();
    const commitSettings = async (target = page) => {
      const sheet = target.getByRole("dialog");
      await sheet.getByRole("button", { name: t("Confirm changes", "Değişikliği onayla") }).click();
      await sheet.waitFor({ state: "hidden" });
    };
    const saveProfile = async () => {
      await button(t("Save profile", "Profili kaydet")).click();
      await commitSettings();
    };
    const verifyRevocation = async () => {
      let secondDownload = false;
      page.on("download", () => {
        secondDownload = true;
      });
      await root`update identity.member set active=false where scope=${scope}`;
      await button(t("Download document", "Belgeyi indir")).click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal(secondDownload, false);
    };
    await page.locator("select[name=kind]").selectOption("business");
    await page.locator("input[name=recipient]").fill("Sample Company");
    await page.locator("select[name=country]").selectOption("DE");
    await saveProfile();
    await page.waitForFunction(() => document.activeElement?.id === "billing-profile");
    const info = button(t("Exchange rate information", "Kur bilgisi"));
    await page.locator(".estimate").filter({ hasText: "EUR" }).waitFor();
    await info.hover();
    await page.getByRole("tooltip").hover();
    assert.equal(await info.getAttribute("aria-expanded"), "true");
    await info.focus();
    await page.getByRole("tooltip").waitFor();
    await page.keyboard.press("Escape");
    await info.tap();
    await page.getByRole("tooltip").waitFor();
    await fits();
    await info.tap();
    await page.getByRole("tooltip").waitFor({ state: "hidden" });
    await button(t("Add test method", "Deneme yöntemi ekle")).click();
    await page.getByText(t("Default", "Varsayılan"), { exact: true }).waitFor();
    await button(t("Add test method", "Deneme yöntemi ekle")).click();
    if (routed) {
      await page
        .getByText(
          t(
            "Select a saved method for auto-recharge.",
            "Otomatik yükleme için kayıtlı bir yöntem seçin.",
          ),
        )
        .waitFor();
      await page
        .getByText(t("No more test methods available.", "Eklenebilecek başka deneme yöntemi yok."))
        .waitFor();
      assert(await button(t("Add test method", "Deneme yöntemi ekle")).isDisabled());
      const topUp = button(t("Review top-up", "Yüklemeyi incele"));
      await page.locator("input[name=recipient]").fill("Different Company");
      await saveProfile();
      await page.getByText(t(/Recipient details differ/, /Alıcı bilgileri ödeme/)).waitFor();
      assert(await topUp.isDisabled());
      await page.locator("input[name=recipient]").fill("Sample Company");
      await saveProfile();
      // A fast client clock must not suppress an unexpired server quote.
      await page.clock.setFixedTime(Date.now() + 600000);
      await button(t("Review top-up", "Yüklemeyi incele")).click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("button.primary").press("Enter");
      const link = page.getByRole("link", {
        name: t("Continue to test checkout", "Deneme ödemesine devam et"),
      });
      await link.waitFor();
      assert.equal(await link.getAttribute("href"), `https://checkout.invalid/${fixture.session}`);
      await fits();
      await page.reload();
      await link.waitFor();
      assert.equal(fixture.creates, 1);
      assert.equal(await service.routed.ingest(fixture.event(), Date.now()), "paid");
      await button(t("Check payment status", "Ödeme durumunu kontrol et")).click();
      await button(t("Open receipt", "Makbuzu aç")).click();
      await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
      await dialog.waitFor();
      const transfer = page.waitForEvent("download");
      await button(t("Download document", "Belgeyi indir")).click();
      const pdf = await transfer;
      assert(pdf.suggestedFilename().endsWith(".pdf"));
      const contents = readFileSync(await pdf.path(), "utf8");
      assert(
        contents.startsWith("%PDF-") &&
          contents.includes(fixture.id) &&
          contents.includes("Sample Company") &&
          contents.includes("USD cents 1000"),
      );
      const audit =
        await root`select format,target from checkout.document_access where scope=${scope} and allowed order by position`;
      assert.deepEqual(
        audit.map((r) => r.format),
        ["record", "pdf"],
      );
      assert.equal(audit[0].target, audit[1].target);
      await verifyRevocation();
      await close();
      console.log("Hosted checkout continuation and scoped issuer PDF passed", width);
      return;
    }
    const backup = button(t("Authorize renewal backup", "Yenileme yedeği yap"));
    await backup.waitFor();
    const methodLabel = await backup.evaluate(
      (el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
    );
    assert.match(methodLabel, /^(Test|Deneme) · [A-F0-9]{6}$/);
    await backup.tap();
    await commitSettings();
    await button(t("Revoke backup", "Yedek iznini kaldır")).waitFor();
    const peer = await page.context().newPage();
    await peer.goto(`${portal}/account#billing`);
    const enable = t("Authorize auto-recharge", "Otomatik yüklemeye izin ver");
    await peer.getByRole("button", { name: enable }).waitFor();
    const draft = async () => {
      await page.locator("input[name=threshold]").fill("2");
      await page.locator("input[name=cents]").fill("5");
      await page.locator("input[name=cap]").fill("10");
      await button(enable).tap();
      await page.getByRole("dialog").waitFor();
    };
    const discarded = async () => {
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal(await page.locator("input[name=threshold]").inputValue(), "");
      assert(await button(enable).isVisible());
    };
    await draft();
    await peer.getByRole("button", { name: t("Make default", "Varsayılan yap") }).click();
    await commitSettings(peer);
    await discarded();
    await draft();
    rates.taxBps = 2000;
    await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
    await discarded();
    rates.taxBps = 0;
    const nextRead = () =>
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/private/v1/account") &&
          r.request().postDataJSON()?.command?.kind === "read",
      );
    const read = nextRead();
    await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
    await read;
    await page.locator(".commerce select:enabled").first().waitFor();
    await draft();
    await commitSettings();
    await peer
      .getByRole("button", { name: t("Disable auto-recharge", "Otomatik yüklemeyi kapat") })
      .waitFor();
    await button(t("Disable auto-recharge", "Otomatik yüklemeyi kapat")).click();
    await peer.getByRole("button", { name: enable }).waitFor();
    await page.waitForFunction(() => document.activeElement?.id === "billing-auto");
    await peer.close();
    // Re-verification blocks new consent and purchases. Recovery preserves the billing view.
    await root`update identity.member set sharing='verify',revision=revision+1 where scope=${scope}`;
    await page.reload();
    await page
      .getByText(t(/Verify your account before changing/, /Ödeme ayarlarını değiştirmek/))
      .waitFor();
    const topUp = button(t("Review top-up", "Yüklemeyi incele"));
    assert((await button(enable).isDisabled()) && (await topUp.isDisabled()));
    await root`update identity.member set sharing='clear',revision=revision+1 where scope=${scope}`;
    await page.reload();
    await topUp.waitFor();
    delivery.checkoutOffline = true;
    await topUp.click();
    await page.getByText(t(/Showing the last details/, /Son bilgiler gösteriliyor/)).waitFor();
    assert((await topUp.isDisabled()) && (await page.locator("#billing-history").isVisible()));
    delivery.checkoutOffline = false;
    await button(t("Refresh status", "Durumu yenile")).click();
    await page
      .getByText(t(/Showing the last details/, /Son bilgiler gösteriliyor/))
      .waitFor({ state: "hidden" });
    const display = page.locator(".commerce > .row select").first();
    const choose = async (code) => {
      const updated = nextRead();
      await display.selectOption(code);
      await updated;
      await page.waitForFunction(
        (wanted) => document.querySelector(".commerce > .row select:enabled")?.value === wanted,
        code,
      );
    };
    await choose("USD");
    await page.locator("select[name=country]").selectOption("TR");
    await saveProfile();
    rates.rates.TRY = 370000;
    await button(t("Türkçe", "English")).click();
    await button(t("English", "Türkçe")).waitFor();
    assert.equal(await display.inputValue(), "USD");
    assert.equal(await page.locator(".estimate").count(), 0);
    const localized = nextRead();
    await button(t("English", "Türkçe")).click();
    await localized;
    await choose("");
    await page
      .locator(".estimate")
      .filter({ hasText: /TRY.*370|370.*TRY/ })
      .waitFor();
    await page.locator("select[name=country]").selectOption("DE");
    await saveProfile();
    await page.locator(".estimate").filter({ hasText: "EUR" }).waitFor();
    rates.rates.TRY = 350000;
    await choose("TRY");
    await page
      .locator(".estimate")
      .filter({ hasText: /TRY.*350|350.*TRY/ })
      .waitFor();
    rates.rates.TRY = 360000;
    await button(t("Türkçe", "English")).click();
    await page
      .locator(".estimate")
      .filter({ hasText: /TRY.*360|360.*TRY/ })
      .waitFor();
    await button(t("English", "Türkçe")).click();
    await button(t("Review top-up", "Yüklemeyi incele")).waitFor();
    await button(t("Review top-up", "Yüklemeyi incele")).click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await dialog.locator("button.primary").click();
    await page
      .getByRole("heading", { name: t("Payment pending", "Ödeme kontrol ediliyor") })
      .waitFor();
    await page
      .getByRole("status")
      .filter({ hasText: t("Wait for confirmation", "Sonuç kesinleşene kadar") })
      .waitFor();
    await page.reload();
    await button(t("Check payment status", "Ödeme durumunu kontrol et")).waitFor();
    assert.equal(rail.sent.size, 1);
    const id = [...rail.sent.keys()][0];
    rail.event(id, "paid", Date.now());

    await button(t("Check payment status", "Ödeme durumunu kontrol et")).tap();
    const receiptButton = button(t("Open receipt", "Makbuzu aç"));
    await receiptButton.waitFor();
    const description = await receiptButton.evaluate(
      (el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
    );
    assert(description?.includes(id.slice(-6)) && description.includes("USD"));
    await service.deliver(scope);
    const notice = rail.notices.get(`${scope}/${id}`);
    assert.equal(rail.sent.get(id).total, 1000);
    await page.locator("input[name=recipient]").fill("New Example");
    await saveProfile();
    await page.getByText(t("Profile saved.", "Profil kaydedildi."), { exact: true }).waitFor();
    assert.equal(notice.language, t("en", "tr"));
    await page.goto(`${portal}/account#receipt=invalid`);
    await page.getByText(t(/Could not open the document/, /Belge açılamadı/)).waitFor();
    assert.equal(new URL(page.url()).hash, "#billing");
    await page.goto(notice.link);
    await dialog.getByText("Sample Company", { exact: false }).waitFor();
    const transfer = page.waitForEvent("download");
    await button(t("Download document", "Belgeyi indir")).click();
    const receipt = await transfer;
    assert.equal(receipt.suggestedFilename(), `relavium-${id}.txt`);
    const downloaded = readFileSync(await receipt.path(), "utf8");
    assert(
      downloaded.includes(id) &&
        downloaded.includes("Sample Company") &&
        !downloaded.includes("New Example") &&
        downloaded.includes("USD"),
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(new URL(page.url()).hash, "#billing");
    // Same document, same locator. A navigation or reload would mask stale link state.
    await page.evaluate((hash) => {
      location.hash = hash;
    }, new URL(notice.link).hash);
    await dialog.getByText("Sample Company", { exact: false }).waitFor();
    assert.equal(new URL(page.url()).hash, "#billing");
    await dialog.getByRole("button", { name: t("Close", "Kapat"), exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await heading(t("Billing", "Faturalandırma"));
    const opener = button(t("Open receipt", "Makbuzu aç"));
    await page.waitForFunction((order) => document.activeElement?.id === `receipt-${order}`, id);
    assert(await focused(opener));
    await opener.press("Enter");
    await dialog.waitFor();
    await page.keyboard.press("Escape");
    await page.waitForFunction((order) => document.activeElement?.id === `receipt-${order}`, id);
    assert(await focused(opener));
    await button(t("Explore plans", "Planları incele")).click();
    await button(t("Annual", "Yıllık")).tap();
    await fits();
    const review = button(t("Review Plus", "Plus planını incele"));
    await review.focus();
    await review.press("Enter");
    await dialog.waitFor();
    await dialog
      .getByRole("button", { name: t("Exchange rate information", "Kur bilgisi") })
      .focus();
    await dialog.getByRole("tooltip").waitFor();
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await page.keyboard.press("Escape");
    assert(await dialog.isVisible());
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.textContent?.includes("Plus"));
    await review.tap();
    await dialog.locator("button.primary").press("Enter");
    const pending = button(t("Check payment status", "Ödeme durumunu kontrol et"));
    await pending.waitFor();
    await page
      .getByRole("status")
      .filter({ hasText: t("Wait for confirmation", "Sonuç kesinleşene kadar") })
      .waitFor();
    const declined = [...rail.sent.keys()][1];
    rail.event(declined, "declined", Date.now());
    await pending.click();
    await page.getByText(t(/Payment declined/, /Ödeme reddedildi/)).waitFor();
    await review.tap();
    await dialog.locator("button.primary").press("Enter");
    await pending.waitFor();
    const order = [...rail.sent.keys()][2];
    assert.equal(rail.sent.get(order).total, 20000);
    rail.event(order, "paid", Date.now());
    await verifyInventory();
    // The worker can finish without a browser status request.
    await service.poll(scope, order);
    await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
    await page.locator(".owner").getByText(/Plus/).waitFor();
    await button(t("Manage billing", "Ödemeleri yönet")).click();
    await button(t("Open invoice", "Faturayı aç")).waitFor();
    await verifyPaidInventory(readAccount);
    await service.deliver(scope);
    await page.goto(rail.notices.get(`${scope}/${order}`).link);
    await dialog.getByText("New Example", { exact: false }).waitFor();
    const invoiceFile = page.waitForEvent("download");
    await button(t("Download document", "Belgeyi indir")).click();
    const invoice = readFileSync(await (await invoiceFile).path(), "utf8");
    assert(
      invoice.includes(order) &&
        invoice.includes("New Example") &&
        invoice.includes("200") &&
        invoice.includes("USD"),
    );
    await fits();
    if (width === 320) {
      const cache = await mirror();
      try {
        await meter(account, cache).record(scope, "hold-term", {
          type: "pause",
          term: `paid-${order}`,
          free: "under-review",
        });
      } finally {
        await cache.close();
      }
      await page.goto(`${portal}/account#billing`);
      await page
        .getByText(t(/Plan purchases and auto-recharge/, /Aboneliğiniz incelenirken/))
        .waitFor();
      assert(await button(enable).isDisabled());
      assert(await button(t("Review top-up", "Yüklemeyi incele")).isEnabled());
      await button(t("Explore plans", "Planları incele")).click();
      await review.waitFor();
      assert(await review.isDisabled());
      await page.goto(rail.notices.get(`${scope}/${order}`).link);
      await dialog.waitFor();
    }
    // A document already displayed must still require a fresh download check.
    await verifyRevocation();
    await close();
    console.log("Private checkout and authorized document passed", t("en", "tr"), width);
  } finally {
    delete services.checkout;
    await Promise.all([root.end(), account.end(), receipts.end()]);
  }
}
