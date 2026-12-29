import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import { build } from "vite";
import { checkout } from "../apps/api/src/checkout/service.ts";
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
import { fixture as billingLab } from "../tests/checkout.ts";
import { environment } from "../tests/environment.ts";
import { priorView } from "../tests/fixtures/account-ca505b8.ts";
import { row } from "../tests/fixtures/catalog.ts";
import { DodoFixture } from "../tests/fixtures/dodo.ts";
import { admin, lab, portal, sessionCookie } from "../tests/fixtures/identity.ts";
import { rehearsal } from "../tests/fixtures/lab.ts";
import {
  dispatch,
  enable,
  request as reserveUse,
  seedMember,
  settle,
} from "../tests/fixtures/ledger.ts";
import { mirror } from "../tests/fixtures/mirror.ts";
import { reading } from "../tests/fixtures/observe.ts";
import { fixturePrices, Rail } from "../tests/fixtures/rail.ts";
import { directory } from "../tests/fixtures/staff.ts";
import { validate } from "./artifacts.mjs";
import { checkBrowser } from "./boundaries.mjs";
import { verifyCampaignDesk } from "./campaign-desk.mjs";
import { campaignJourney, offersBeforeBilling } from "./campaign-journey.mjs";
import { withChromium } from "./chromium.mjs";
import { browserLines, writeReport } from "./lines.mjs";
import { verifyManagement } from "./management-journey.mjs";
import { modelSpending } from "./model-journey.mjs";
import { visitStaff } from "./staff-navigation.mjs";
import { checkStatusLink, statusJourney } from "./status-journey.mjs";
import { inboxJourney, supportJourney } from "./support-journey.mjs";
import { usageJourney } from "./usage-journey.mjs";

const { PLAYWRIGHT_BROWSERS_PATH, PORTAL_BROWSER, NODE_V8_COVERAGE, ...isolated } = process.env;
const { socket } = environment(isolated);
// Build private workspaces only in memory. They never enter either release directory.
const reports = process.argv[2] === "--measure";
assert.equal(NODE_V8_COVERAGE, reports ? resolve(socket, "node") : undefined);
const chunks = new Map();
const covered = new Map();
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
    build: { write: false, sourcemap: reports ? "hidden" : false },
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
  if (reports) {
    for (const item of output) {
      if (item.type === "chunk")
        chunks.set(`https://${name}.invalid/${item.fileName}`, { item, root });
    }
  }
  return new Map(
    output
      .filter((item) => !item.fileName.endsWith(".map"))
      .map((item) => [item.fileName, item.type === "chunk" ? item.code : item.source]),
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
let decide, financeResource, readDecision;
const office = directory(
  staff,
  undefined,
  true,
  (scope, input) => decide?.(scope, input),
  () => financeResource,
  (scope, input) => readDecision(scope, input),
);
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
function setUsageThreshold(u, until, full) {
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
    setUsageThreshold(u, until, example === "full");
  }
  return view;
}

function simulateFailure(route, req, action, delivery) {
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
}
async function privateRequest(route, service, delivery) {
  const req = route.request();
  const action = req.postDataJSON().action;
  const simulated = simulateFailure(route, req, action, delivery);
  if (simulated) return simulated;
  if (action === "view" && delivery.view) {
    delivery.arrived.resolve();
    await delivery.view.promise;
  }
  if (action === "campaign" && delivery.listGate && req.postDataJSON().task.kind === "list")
    await delivery.listGate.promise;
  if (action === "checkout" && delivery.waitPreview) await delivery.waitPreview.promise;
  if (action === "send") await delivery.readyToSend;
  if (action === "signout" && delivery.signout === "before") return route.abort();
  let body = req.postDataBuffer();
  // A filing can arrive with an earlier usage sequence than the locked ledger.
  if (delivery.priorUsage && action === "checkout" && req.postDataJSON().command.kind === "file") {
    const input = req.postDataJSON();
    assert(input.command.sequence > 1);
    input.command.sequence--;
    body = JSON.stringify(input);
    delivery.priorUsage = false;
  }
  const dropCampaign =
    action === "campaign" &&
    delivery.dropOffer &&
    req.postDataJSON().task.kind === delivery.dropOffer;
  if (dropCampaign) {
    delivery.dropOffer = undefined;
    delivery.lostDecision = req.postDataJSON();
  }
  const res = await service.request(req.url(), {
    method: req.method(),
    headers: await req.allHeaders(),
    body,
  });
  if (
    delivery.dropCredit &&
    action === "checkout" &&
    req.postDataJSON().command.kind === "redeem"
  ) {
    delivery.dropCredit = false;
    assert(res.ok);
    return route.abort();
  }
  if (dropCampaign) {
    assert(res.ok);
    return route.abort();
  }
  return replyToRequest(route, action, delivery, res);
}
async function replyToRequest(route, action, delivery, res) {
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
  return finishReply(route, action, delivery, res);
}
async function finishReply(route, action, delivery, res) {
  if (action === "finance" && delivery.dropFinance && res.ok) {
    delivery.dropFinance = false;
    return route.abort();
  }
  if (action === "manage" && delivery.dropManage && res.ok) {
    delivery.dropManage = false;
    return route.abort();
  }
  if (action === "timeline" && delivery.timeline && res.ok) {
    const input = route.request().postDataJSON();
    const value = await res.json();
    delivery.timeline.push({ input, ...value });
    return route.fulfill({ json: value });
  }
  if (
    action === "support" &&
    res.ok &&
    delivery.dropSupport === route.request().postDataJSON().task.kind
  ) {
    delivery.dropSupport = false;
    return route.fulfill({ status: 503, body: "<html></html>" });
  }
  if (action === "inbox" && delivery.dropInbox && res.ok) {
    delivery.dropInbox = false;
    return route.fulfill({ status: 503, json: { error: "unavailable" } });
  }
  return deliverResponse(route, action, delivery, res);
}
async function deliverResponse(route, action, delivery, res) {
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
  if (action === "preview-spending" && delivery.shortPreview && res.ok) {
    const preview = await res.json();
    preview.refreshAt = Math.min(preview.refreshAt, preview.asOf + 1500);
    return route.fulfill({ headers, json: preview });
  }
  if (action === "view" && res.ok) return deliverView(route, delivery, res, headers);
  return route.fulfill({ status: res.status, headers, body: await res.text() });
}

async function deliverView(route, delivery, res, headers) {
  if (delivery.clockOffset || delivery.extraChoice) {
    const view = await res.json();
    const report = view.catalog?.publication ?? view.inventory;
    assert(report);
    for (const field of ["checked", "observedAt", "validUntil"])
      report[field] += delivery.clockOffset ?? 0;
    if (view.catalog) view.catalog.checked += delivery.clockOffset ?? 0;
    if (delivery.extraChoice) report.economical.push("opus");
    return route.fulfill({ headers, json: view });
  }
  if (delivery.verificationHold)
    return route.fulfill({ headers, json: { ...(await res.json()), sharing: "verify" } });
  if (delivery.modelUsage) {
    const view = await res.json();
    view.usage = delivery.modelUsage(view.scope);
    return route.fulfill({ headers, json: view });
  }
  if (delivery.example)
    return route.fulfill({ headers, json: usageExample(await res.json(), delivery.example) });
  if (delivery.incident) {
    const view = await res.json();
    view.budget.incidents = [delivery.incident];
    view.budget.previous = [{ month: "2025-01", parts: 9600000000 }];
    return route.fulfill({ headers, json: view });
  }
  if (delivery.paid) {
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
  if (delivery.skew) {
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
  if (reports) await page.coverage.startJSCoverage();
  if (name === "portal") {
    listeners.add(page);
    page.on("close", () => listeners.delete(page));
  }

  const button = (name) => page.getByRole("button", { name, exact: true });
  const heading = (name) => page.getByRole("heading", { name, exact: true, level: 1 }).waitFor();
  const fits = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const close = async () => {
    if (reports) await collect(page);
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
  () =>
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
async function verifyMailReadback(page, button, t, staff = false) {
  const path = staff ? "**/private/v1/staff" : "**/private/v1/account";
  const area = page.getByRole("region", { name: t("Email activity", "E-posta etkinliği") });
  const inspect = button(t("Check email status", "E-posta durumunu kontrol et"));
  const rows = [
    { family: "device", state: "delivered", count: 4, cancelling: false },
    { family: "billing", state: "pending", count: 2, cancelling: true },
  ];
  if (staff) rows.push({ family: "identity", state: "unknown", count: 1, cancelling: false });
  let offline = true;
  const render = (route) => {
    const body = route.request().postDataJSON();
    if (body.action !== (staff ? "mail-summary" : "notices")) return route.fallback();
    if (offline) return route.fulfill({ status: 503, json: { error: "unavailable" } });
    return route.fulfill({
      json: staff ? { actor: body.actor, rows } : { scope: body.scope, rows },
    });
  };
  await page.route(path, render);
  try {
    await inspect.click();
    await area
      .getByText(t("Could not load email activity.", "E-posta etkinliği yüklenemedi."))
      .waitFor();
    offline = false;
    await inspect.click();
    await area.getByText(t(/Cancellation requested · 2/, /İptal istendi · 2/)).waitFor();
    assert.deepEqual(
      await area.locator("strong").allTextContents(),
      rows.map((r) => String(r.count)),
    );
    assert.doesNotMatch(await area.innerText(), /@|[a-f0-9]{8}-[a-f0-9]{4}-|\d{6}/i);
  } finally {
    await page.unroute(path, render);
  }
}

async function checkAccountMessages(name, page, button, copy) {
  if (name === copy("Account", "Hesap")) {
    await button(copy("Check email status", "E-posta durumunu kontrol et")).click();
    await page.getByText(copy("No messages to show.", "Gösterilecek ileti yok.")).waitFor();
    await verifyMailReadback(page, button, copy);
  }
}
async function signOutBoth({ page, peer, button, heading, copy, email, tr, dashboard, delivery }) {
  const exit = button(copy("Sign out", "Çıkış yap"));
  if (tr) {
    delivery.signout = "before";
    await exit.tap();
    await page.getByRole("alert").waitFor();
    // Both tabs clear the selected task before re-reading the still valid account.
    await heading(dashboard);
    await peer.getByRole("heading", { name: dashboard, level: 1 }).waitFor();
    delivery.signout = "after";
  }
  for (const tab of [page, peer])
    await tab.evaluate(() =>
      sessionStorage.setItem("portal.credit.synthetic", crypto.randomUUID()),
    );
  await exit.tap();
  await heading(copy("Sign in or register", "Giriş yap veya kaydol"));
  assert.ok(!(await page.locator("body").innerText()).includes(email));
  assert.ok(await focused(page.locator("main h1")));
  assert.equal(await page.getByRole("alert").count(), 0);
  await peer
    .getByRole("heading", { name: copy("Sign in or register", "Giriş yap veya kaydol") })
    .waitFor();
  for (const tab of [page, peer])
    assert.equal(await tab.evaluate(() => sessionStorage.getItem("portal.credit.synthetic")), null);
}
async function customer(browser, tr, width) {
  const { page, button, heading, fits, close, delivery } = await workspace(
    browser,
    "portal",
    width,
  );
  const copy = (english, turkish) => (tr ? turkish : english);
  const login = new Readiness();
  const key = `${copy("en", "tr")}${width}`;
  const email = `${key}@example.invalid`;
  const setup = copy("Get started", "Başlangıç");
  const usage = copy("Usage", "Kullanım");
  const dashboard = copy("Dashboard", "Genel bakış");
  const openReport = button(copy("Open usage report", "Kullanım raporunu aç"));
  const settings = button(copy("Spending settings", "Harcama ayarları"));
  await page.goto(`${portal}/account${copy("", "?lang=tr")}`);
  await heading(copy("Sign in or register", "Giriş yap veya kaydol"));
  await checkStatusLink(page, tr);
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
  const input = page.getByLabel(copy("Email", "E-posta"), { exact: true });
  await input.fill(email);
  const pending = Promise.withResolvers();
  delivery.readyToSend = pending.promise;
  delivery.drop = tr;
  await input.press("Enter");
  await page.locator("input:disabled").waitFor();
  pending.resolve();
  await heading(copy("Check your email", "E-postanızı kontrol edin"));
  if (tr) await page.getByRole("alert").waitFor();
  const resend = button(copy("Resend code", "Yeni kod gönder"));
  assert(await resend.isDisabled());
  assert(await button(copy("Back", "Geri dön")).isEnabled());
  await page.locator("#resend-wait").waitFor();
  // Virtualize this document's display clock only. A real second request
  // remains subject to the writer's independent timer.
  await page.evaluate(() => {
    const original = Date.now;
    Date.now = () => original() + 31000;
    document.dispatchEvent(new Event("visibilitychange"));
    Date.now = original;
  });
  await page
    .getByText(copy("You can request another code now.", "Şimdi yeniden kod isteyebilirsiniz."))
    .waitFor();
  assert(await resend.isEnabled());
  const mail = messages.at(-1);
  assert.ok(mail?.code && mail.to === email && mail.language === copy("en", "tr"));
  assert.equal(mail.purpose, "sign-in");
  assert.equal(mail.locale, copy("en-US", "tr-TR"));
  assert.equal(mail.validMinutes, 5);
  const code = page.getByLabel(copy("Email sign-in code", "E-posta giriş kodu"));
  // The second tab has no local timer. Both tabs must honor the writer's
  // refusal without replacing the original challenge or erasing typed input.
  delivery.drop = false;
  const another = await page.context().newPage();
  const refused = copy(/No new code was sent/, /Yeni kod gönderilmedi/);
  try {
    await another.goto(page.url());
    const address = another.getByLabel(copy("Email", "E-posta"), { exact: true });
    await address.fill(email);
    await address.press("Enter");
    await another.getByText(refused).waitFor();
    await another.locator("#resend-wait").waitFor();
    assert(
      await another
        .getByRole("button", { name: copy("Resend code", "Yeni kod gönder") })
        .isDisabled(),
    );
    assert(await another.getByLabel(copy("Email sign-in code", "E-posta giriş kodu")).isEnabled());
  } finally {
    await another.close();
  }
  await fillProof(code, mail.code);
  await resend.press("Enter");
  await page.getByText(refused).waitFor();
  await page.locator("#resend-wait").waitFor();
  assert(await resend.isDisabled());
  assert(await button(copy("Back", "Geri dön")).isEnabled());
  assert.ok((await code.inputValue()) === mail.code);
  assert.ok(messages.at(-1) === mail);
  await fillProof(code, mail.code === "000000" ? "111111" : "000000");
  await code.press("Enter");
  await page.getByText(copy(/That code is invalid/, /Kod geçersiz veya/)).waitFor();
  assert.ok(await focused(code));
  await fillProof(code, mail.code);
  await code.press("Enter");
  await heading(setup);
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), "H1");
  await page.keyboard.press("Tab");
  await fits();
  const openMenu = async (target) => {
    if (width === 1180) return;
    const control = target.getByRole("button", { name: copy("Menu", "Menü"), exact: true });
    await control.focus();
    await target.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    assert.ok(await focused(control));
    await control.press("Enter");
    await target.getByRole("dialog").waitFor();
  };
  if (width === 320) {
    await openMenu(page);
    await page.keyboard.press("Escape");
    assert.ok(await button(copy("Menu", "Menü")).evaluate((el) => el === document.activeElement));
  }
  assert(
    await page
      .locator(".intro")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().bottom <=
          document.querySelector(".command").getBoundingClientRect().top,
      ),
  );
  await page
    .locator(".intro")
    .filter({ hasText: copy(/Local rehearsal only/, /Yalnızca yerel deneme/) })
    .waitFor();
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
  await button(copy("Copy · npm install -g relavium", "Kopyala · npm install -g relavium")).tap();
  await page.getByText(copy("Copy manually.", "Elle kopyalayın.")).waitFor();
  await button(copy("Copy · relavium login", "Kopyala · relavium login")).tap();
  await page.getByText(copy("Copied", "Kopyalandı"), { exact: true }).waitFor();
  await button(copy("Enter device code", "Cihaz kodu gir")).tap();
  await heading(copy("Connected devices", "Bağlı cihazlar"));
  const deviceInput = page.getByLabel(copy("CLI device code", "CLI cihaz kodu"));
  await deviceInput.waitFor();
  await fillProof(deviceInput, "00000000");
  await deviceInput.press("Enter");
  await page.locator("#cli-device-code[aria-invalid=true]:focus").waitFor();
  assert((await deviceInput.getAttribute("aria-describedby")).includes("account-error"));
  await openMenu(page);
  await button(setup).tap();
  await heading(setup);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await fits();
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  await button(copy("Browse included models", "Plana dahil modellere göz at")).tap();
  await page.locator(".model-list summary").first().waitFor();
  assert.equal(
    await button(copy("Included only", "Yalnızca plana dahil")).getAttribute("aria-pressed"),
    "true",
  );
  const catalogSearch = page.getByLabel(copy("Search models", "Model ara"));
  await catalogSearch.fill("test filter");
  await settings.click();
  await page.locator("#spending:focus").waitFor();
  await page.goBack();
  await heading(copy("Models", "Modeller"));
  assert.equal(await catalogSearch.inputValue(), "test filter");
  assert.equal(
    await button(copy("Included only", "Yalnızca plana dahil")).getAttribute("aria-pressed"),
    "true",
  );
  await page.goBack();
  await heading(setup);
  await page.goForward();
  await heading(copy("Models", "Modeller"));
  await page.goBack();
  await heading(setup);
  await modelSpending({ page, button, heading, copy, openMenu, fits, delivery, holdRead, reload });
  await openMenu(page);
  const models = copy("Models", "Modeller");
  delivery.clockOffset = tr ? 3600000 : -3600000;
  await button(models).tap();
  await heading(models);
  const search = page.getByLabel(copy("Search models", "Model ara"));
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
    .getByText(
      copy(
        "Extra Usage · Enable to use your prepaid balance",
        "Ek Kullanım · Ön ödemeli bakiyenizi kullanmak için açın",
      ),
      {
        exact: true,
      },
    )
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
  await button(copy("Refresh", "Yenile")).tap();
  await page.getByText(copy(/Could not load models/, /Model listesi alınamadı/)).waitFor();
  assert.equal(await page.locator(".model-toolbar output").count(), 0);
  assert.equal(await search.inputValue(), "opus");
  delivery.readFailure = false;
  const finishRetry = await holdRead(delivery, () => button(copy("Refresh", "Yenile")).tap());
  assert.equal(await page.locator(".model-list summary").count(), 0);
  assert.equal(await page.locator(".model-toolbar output").count(), 0);
  finishRetry();
  await page.locator(".model-list summary").waitFor();
  assert.equal(await page.locator(".model-toolbar output").innerText(), "1 model");
  await button(copy("Included only", "Yalnızca plana dahil")).tap();
  await page.getByText(copy("No matching models.", "Eşleşen model yok.")).waitFor();
  await button(copy("Clear filters", "Filtreleri temizle")).press("Enter");
  assert(await focused(search));
  assert.equal(await search.inputValue(), "");
  assert.equal(
    await button(copy("Included only", "Yalnızca plana dahil")).getAttribute("aria-pressed"),
    "false",
  );
  const capability = page.getByRole("combobox", {
    name: copy("Capability", "Özellik"),
    exact: true,
  });
  await capability.selectOption("media");
  await page.getByText(copy("No matching models.", "Eşleşen model yok.")).waitFor();
  await button(copy("Clear filters", "Filtreleri temizle")).press("Enter");
  assert(await focused(search));
  assert.equal(await capability.inputValue(), "");
  await search.fill("   OpUs   ");
  await page.locator(".model-list summary").waitFor();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { get: () => false, configurable: true });
    window.dispatchEvent(new Event("offline"));
  });
  await page.getByText(copy(/You’re offline/, /Çevrimdışısınız/)).waitFor();
  const reconnect = await holdRead(delivery, () =>
    page.evaluate(() => {
      Object.defineProperty(navigator, "onLine", { get: () => true, configurable: true });
      window.dispatchEvent(new Event("online"));
    }),
  );
  assert.equal(await page.locator(".model-list summary").count(), 0);
  reconnect();
  await page.locator(".model-list summary").waitFor();
  await button(copy("Go to Usage", "Kullanıma git")).tap();
  await heading(usage);
  const theme = button(copy("Dark theme", "Koyu tema"));
  await theme.tap();
  await button(copy("Light theme", "Açık tema")).tap();
  await openMenu(page);
  await button(usage).tap();
  await heading(usage);
  assert.equal(await page.locator(".owner span").innerText(), email);
  assert.equal(
    await page.locator(".owner b").innerText(),
    copy("Personal · Free", "Bireysel · Free"),
  );
  await page.getByText(copy(/No successful requests yet/, /Henüz başarılı istek yok/)).waitFor();
  await page
    .getByText(
      copy(/Starts with your first included request/, /İlk paket içi kullanımınızda başlayacak/),
    )
    .waitFor();
  await page.getByText(copy(/Try a smaller request/, /İsteği küçültebilir/)).waitFor();
  await fits();
  await settings.click();
  await page.locator("#spending:focus").waitFor();
  const confirmSpend = () => button(copy("Confirm change", "Değişikliği onayla")).click();
  const allow = button(copy("Enable Extra Usage", "Ek Kullanımı aç"));
  await allow.focus();
  await page.keyboard.press("Enter");
  const cancelSpend = button(copy("Cancel", "Vazgeç"));
  await cancelSpend.waitFor();
  assert.ok(await focused(cancelSpend));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.closest(".spending fieldset"));
  assert.ok(await focused(allow));
  const confirmButton = button(copy("Confirm change", "Değişikliği onayla"));
  if (width === 320) {
    delivery.shortPreview = true;
    await allow.tap();
    await confirmButton.waitFor();
    assert.ok(await confirmButton.isEnabled());
    await page
      .getByText(copy(/preview is no longer valid/, /Önizleme artık geçerli değil/))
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
  await button(copy("Disable Extra Usage", "Ek Kullanımı kapat")).waitFor();
  const daily = page.getByLabel(copy("Daily limit (USD)", "Günlük limit (USD)"));
  await daily.fill(copy("1,000", "1.000"));
  await button(copy("Set daily limit", "Limiti düzenle")).tap();
  await page
    .getByRole("alert")
    .filter({ hasText: copy(/decimal point/, /virgül/) })
    .waitFor();
  await daily.fill(copy("2.75", "2,75"));
  await button(copy("Set daily limit", "Limiti düzenle")).tap();
  await confirmSpend();
  await button(copy("Remove daily limit", "Günlük limiti kaldır")).waitFor();
  await button(copy("Enable with limit", "Limitle etkinleştir")).click();
  await page.getByRole("alert").waitFor();
  await page
    .getByLabel(copy("Monthly fallback limit (USD)", "Aylık otomatik geçiş limiti (USD)"))
    .fill("4");
  await button(copy("Enable with limit", "Limitle etkinleştir")).click();
  await confirmSpend();
  await button(copy("Update monthly limit", "Aylık limiti değiştir")).waitFor();
  await fits();
  await openMenu(page);
  await button(setup).tap();
  await heading(setup);
  for (const name of copy(
    ["Plans", "Billing", "Privacy", "Support", "Account"],
    ["Planlar", "Faturalandırma", "Gizlilik", "Destek", "Hesap"],
  )) {
    await openMenu(page);
    await button(name).focus();
    await page.keyboard.press("Enter");
    await heading(name);
    await checkAccountMessages(name, page, button, copy);
    await fits();
  }
  await page.goBack();
  await heading(copy("Support", "Destek"));
  assert(await focused(page.locator("main h1")));
  await page.goForward();
  await heading(copy("Account", "Hesap"));
  assert.deepEqual(await page.evaluate(() => history.state), { section: "account" });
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
  const saved = page.getByText(copy("Preferences saved.", "Tercihler kaydedildi."));
  await saved.waitFor();
  assert.ok(
    await saved.evaluate(
      (el) =>
        el.getBoundingClientRect().bottom <= el.nextElementSibling.getBoundingClientRect().top,
    ),
  );
  assert.ok(await focused(select));
  offer(email, key);
  await button(copy("Link GitHub", "GitHub bağla")).tap();
  await page.getByText(copy("Account linked.", "Hesap bağlandı.")).waitFor();
  const peer = await page.context().newPage();
  peer.setDefaultTimeout(3500);
  await peer.goto(`${portal}/account`);
  await openMenu(peer);
  await peer.getByRole("button", { name: copy("Account", "Hesap"), exact: true }).click();
  await button(copy("Türkçe", "English")).click();
  await heading(copy("Hesap", "Account"));
  assert.equal(await select.inputValue(), "EUR");
  const peerCurrency = peer.getByRole("combobox");
  await peerCurrency.selectOption("GBP");
  await peer.getByRole("alert").waitFor();
  await peer.getByRole("heading", { name: copy("Hesap", "Account"), exact: true }).waitFor();
  await peerCurrency.selectOption("GBP");
  await peer.getByText(copy("Tercihler kaydedildi.", "Preferences saved.")).waitFor();
  await reload(page);
  await heading(copy("Hesap", "Account"));
  await button(copy("English", "Türkçe")).click();
  await heading(copy("Account", "Hesap"));
  await navigate(page, `${portal}/account`);
  await heading(setup);
  const [{ scope }] =
    await db`select scope from identity.member join identity.principal on id=principal where email=${email}`;
  await assert.rejects(db`select identity.confirm_success(${scope})`, { code: "42501" });
  for (const expected of [true, false])
    assert.equal(
      (await completion`select identity.confirm_success(${scope}) as ok`)[0].ok,
      expected,
    );
  await navigate(page, `${portal}/account`);
  await heading(dashboard);
  assert.equal(await page.locator(".funds dd").count(), 3);
  assert.equal(await page.locator("meter").count(), 3);
  assert.equal(await page.locator(".activity, .spending").count(), 0);
  await fits();
  await statusJourney(page, tr);
  await settings.press("Enter");
  await page.locator("#spending:focus").waitFor();
  await page.goBack();
  await heading(dashboard);
  await openReport.click();
  await heading(usage);
  await page.locator("#report-title:focus").waitFor();
  assert(
    await page
      .locator("#report-title")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight,
      ),
  );
  await usageJourney({ page, button, t: copy, fits, openMenu });
  await supportJourney({
    page,
    button,
    t: copy,
    fits,
    delivery,
    reauthorize: () => offer(email, key),
  });
  await page
    .getByText(copy("First request completed", "İlk istek tamamlandı"), { exact: true })
    .waitFor();
  assert.equal(await page.getByRole("slider").count(), 0);
  await settings.click();
  await button(copy("Update monthly limit", "Aylık limiti değiştir")).waitFor();
  assert.equal(await page.locator("meter").count(), 3);
  await fits();
  await button(copy("Reports", "Raporlar")).click();
  await checkUsageStates();
  async function checkUsageStates() {
    for (const [example, expected] of [
      ["near", copy(/warning threshold/, /uyarı eşiğine/)],
      ["full", copy(/allowance exhausted/, /kullanım hakkınız tükendi/)],
      ["pending", /probe \/ pending-attempt/],
      ["expired", copy(/Plan expired/, /Plan süresi doldu/)],
      ["review", copy(/Access is paused/, /Tekrarlanan istekler nedeniyle/)],
    ]) {
      delivery.example = example;
      await reload(page);
      await heading(usage);
      await page.getByText(expected).first().waitFor();
      if (example === "pending" || example === "review") {
        await openMenu(page);
        await button(setup).click();
        await heading(setup);
        assert.equal(
          await page
            .getByRole("heading", { name: copy("Make your first request", "İlk isteği gönderin") })
            .count(),
          0,
        );
        await page.goBack();
        await heading(usage);
      }
      if (example === "full") {
        const shortcut = page.getByRole("link", {
          name: copy("Review spending settings", "Harcama ayarlarını incele"),
        });
        if (width === 320) await shortcut.tap();
        else await shortcut.press("Enter");
        await page.locator("#spending:focus").waitFor();
        await heading(usage);
        await page.goBack();
        assert.equal(new URL(page.url()).hash, "#reports");
        await navigate(page, `${portal}/device#spending`);
        await heading(usage);
        await page.locator("#spending:focus").waitFor();
        await openMenu(page);
        await button(copy("Connected devices", "Bağlı cihazlar")).click();
        await heading(copy("Connected devices", "Bağlı cihazlar"));
        await navigate(page, `${portal}/account`);
        await heading(dashboard);
        await openReport.click();
        await heading(usage);
      }
      await fits();
    }
    delivery.example = undefined;
    delivery.paid = true;
    await reload(page);
    await heading(usage);
    assert.equal(await page.locator("meter").count(), 1);
    await settings.click();
    await button(
      copy("Disable fallback and remove limit", "Geçişi kapat ve limiti kaldır"),
    ).waitFor();
    await fits();
    await button(copy("View plan", "Planı incele")).tap();
    await page.getByRole("heading", { name: copy("Max plan", "Max planı") }).waitFor();
    await button(copy("View invoices", "Faturaları görüntüle")).tap();
    await heading(copy("Billing", "Faturalandırma"));
    assert.doesNotMatch(await page.locator("main").innerText(), /Free/);
    await fits();
    delivery.paid = false;
    await navigate(page, `${portal}/account`);
    await heading(dashboard);
    await openReport.click();
    await heading(usage);
  }
  await peer.goto(`${portal}/account`);
  await peer.getByRole("heading", { name: dashboard, level: 1 }).waitFor();
  await openMenu(peer);
  await peer.getByRole("button", { name: usage, exact: true }).click();
  await signOutBoth({ page, peer, button, heading, copy, email, tr, dashboard, delivery });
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
  await deviceBrowser({ page, button, heading, fits, delivery }, tr, `new${email}`, login);
  await page.context().clearCookies();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await heading(copy("Sign in or register", "Giriş yap veya kaydol"));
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
async function deviceBrowser({ page, button, heading, fits, delivery }, tr, email, login) {
  const copy = (english, turkish) => (tr ? turkish : english);

  delivery.drop = false;
  const cli = (input) => request(input, "", portal, "cli");
  const client_id = "relavium-cli";
  const label = "Mobile workstation";
  const all = button(copy("Disconnect all", "Tüm bağlantıları kes"));
  const confirm = button(copy("Confirm disconnect", "Bağlantıyı kesmeyi onayla"));
  const cancel = button(copy("Cancel", "Vazgeç"));
  const approve = button(copy("Approve connection", "Bağlantıyı onayla"));
  const deny = button(copy("Deny", "Reddet"));
  const refresh = button(copy("Refresh", "Yenile"));
  const code = page.getByLabel(copy("CLI device code", "CLI cihaz kodu"));
  const ready = copy("Connected devices", "Bağlı cihazlar");
  const [{ scope }] =
    await db`select scope from identity.member join identity.principal on id=principal where email=${email}`;
  const report = () =>
    signals`select identity.report(${scope},${crypto.randomUUID()},clock_timestamp(),true,true)`;
  const status = (pattern) => page.getByRole("status").filter({ hasText: pattern }).waitFor();
  await page.clock.install({ time: new Date(Date.now() - 1000) });
  await page.clock.pauseAt(new Date());
  async function checkLoginDuringOutage(user_code) {
    // The login UI is available even when the separate approval component fails.
    const approval = new Readiness();
    delivery.unavailable = true;
    await fillProof(code, user_code);
    await code.press("Enter");
    await page.getByRole("alert").waitFor();
    await page.locator("#cli-device-code:focus").waitFor();
    assert((await code.getAttribute("aria-describedby")).includes("account-error"));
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
  async function switchDuringGrant(challenge) {
    await button(copy("Türkçe", "English")).click();
    await heading(copy("Bağlı cihazlar", "Connected devices"));
    await button(copy("Reddet", "Deny")).waitFor();
    await button(copy("English", "Türkçe")).click();
    await heading(ready);
    assert.ok((await page.locator("#request-details").innerText()).includes(reference(challenge)));
  }
  async function grant(mode = "approve") {
    const start = await cli({ action: "start", client_id, label, version: "pilot-2" });
    assert.equal(start.status, 200);
    const { user_code, device_code, challenge, verification_uri } = await start.json();
    await navigate(page, verification_uri);
    await heading(ready);
    if (mode === "delayed") {
      await checkLoginDuringOutage(user_code);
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
    if (mode === "lost") await switchDuringGrant(challenge);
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
    await page.getByText(copy("No connected devices.", "Bağlı cihaz yok.")).waitFor();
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
  await button(copy("Türkçe", "English")).click();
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
    const pair = notices.filter((m) => m.body.includes(id) && m.language === copy("en", "tr"));
    assert.deepEqual(
      pair.map((m) => m.purpose),
      ["device-connected", "device-disconnected"],
    );
    assert.ok(pair.every((m) => !m.code && m.locale === copy("en-US", "tr-TR")));
    assert.deepEqual(
      pair.map((m) => m.subject),
      tr
        ? ["CLI cihazı bağlandı", "CLI bağlantısı kesildi"]
        : ["CLI device connected", "CLI device disconnected"],
    );
  }
  // Exercise recovery with zero or multiple connected devices in each language.
  const tokens = [];
  if (page.viewportSize().width > 320) {
    for (let i = 0; i < 2; i++) {
      const connected = await (await grant())();
      assert.equal(connected.status, 200);
      const { access_token } = await connected.json();
      tokens.push(access_token);
    }
  }
  const unclaimed = await grant();
  const requested = await cli({
    action: "start",
    client_id,
    label,
    version: "pilot-2",
    target: scope,
  });
  assert.equal(requested.status, 200);
  const { challenge: pendingChallenge } = await requested.json();
  const outstanding = async () => {
    const [row] = await db`select
      (select count(*)::int from identity.connection where principal=m.principal and session_id is not null) as active,
      (select count(*)::int from identity."deviceCode" where "userId"=m.principal and status='approved') as approved,
      exists(select 1 from identity."deviceCode" where challenge=${pendingChallenge}) as pending
      from identity.member m where scope=${scope}`;
    return { active: row.active, approved: row.approved, pending: row.pending };
  };
  const original = { active: tokens.length, approved: 1, pending: true };
  await report();
  await refresh.tap();
  const warning = page.getByRole("region", {
    name: copy("Review your devices", "Cihazlarınızı kontrol edin"),
  });
  await warning.waitFor();
  assert.ok(
    await page.evaluate(
      () =>
        document.querySelector("main h1,h2")?.tagName === "H1" &&
        !document.querySelector('[role="alert"] button'),
    ),
  );
  const reviewDevices = button(copy("Review connected devices", "Bağlı cihazları incele"));
  await reviewDevices.press("Enter");
  await page.locator("#connected-devices:focus").waitFor();
  await button(copy("I understand", "Anladım")).tap();
  await status(/Warning acknowledged|Uyarıyı gördüğünüz/);
  assert.equal(await warning.getByRole("button").count(), 1);
  assert.equal(await button(copy("I understand", "Anladım")).count(), 0);
  await report();
  await refresh.tap();
  await page.getByText(copy("Verify your account", "Hesabınızı doğrulayın")).waitFor();
  const paused = await grant("paused");
  assert.deepEqual(await (await paused()).json(), { error: "access_denied" });
  await button(copy("Sign out", "Çıkış yap")).tap();
  await button(copy("Recover account", "Hesabı kurtar")).tap();
  const effects = page.locator("#recovery-effects");
  await effects.getByText(copy(/pending device approvals/, /bekleyen cihaz onaylarını/)).waitFor();
  await button(copy("Back to sign-in", "Girişe dön")).press("Enter");
  assert.deepEqual(await outstanding(), original);
  await button(copy("Recover account", "Hesabı kurtar")).tap();
  await page.getByLabel(copy("Email", "E-posta"), { exact: true }).fill(email);
  await button(copy("Send code", "Kod gönder")).tap();
  const input = page.getByLabel(copy("Account recovery code", "Hesap kurtarma kodu"));
  await input.waitFor();
  const recovery = messages.at(-1);
  assert.ok(recovery.code && recovery.to === email);
  assert.equal(recovery.purpose, "recovery");
  assert.equal(recovery.locale, copy("en-US", "tr-TR"));
  assert.match(recovery.subject, copy(/recovery/, /kurtarma/));
  const confirmRecovery = button(copy("Recover account", "Hesabı kurtar"));
  assert.deepEqual(await outstanding(), original);
  assert.equal(await confirmRecovery.getAttribute("aria-describedby"), "recovery-effects");
  await effects.getByText(copy(/personal keys/, /kişisel anahtarlar/)).waitFor();
  await fillProof(input, recovery.code === "000000" ? "111111" : "000000");
  await confirmRecovery.tap();
  await page.getByText(copy(/That code is invalid/, /Kod geçersiz veya/)).waitFor();
  assert.deepEqual(await outstanding(), original);
  await fillProof(input, recovery.code);
  // The recovery acknowledgement survives even when both account reads fail.
  const failures = tr ? 1 : 2;
  const accountPath = "**/private/v1/account";
  let reads = 0;
  const interrupt = (route) => {
    if (route.request().postDataJSON().action === "view" && ++reads <= failures)
      return route.fulfill({ status: 503, json: { error: "unavailable" } });
    return route.fallback();
  };
  if (tokens.length) await page.route(accountPath, interrupt);
  try {
    await input.press("Enter");
    if (tokens.length && failures === 2)
      await button(copy("Check status", "Durumu kontrol et")).click();
    await heading(ready);
    if (tokens.length) assert.equal(reads, failures + 1);
  } finally {
    if (tokens.length) await page.unroute(accountPath, interrupt);
  }
  await button(copy("Reconnect CLI", "CLI bağlantısını yeniden kur")).waitFor();
  await button(copy("Review sign-in methods", "Giriş yöntemlerini incele")).waitFor();
  assert.deepEqual(await outstanding(), { active: 0, approved: 0, pending: false });
  for (const token of tokens) assert.equal((await cli({ action: "check", token })).status, 403);
  assert.deepEqual(await (await unclaimed()).json(), { error: "invalid_grant" });
  await button(copy("Reconnect CLI", "CLI bağlantısını yeniden kur")).press("Enter");
  await page.getByText(copy("No connected devices.", "Bağlı cihaz yok.")).waitFor();
  await page.locator("#cli-device-code:focus").waitFor();
  await reload(page);
  await heading(ready);
  await page.getByText(copy("No connected devices.", "Bağlı cihaz yok.")).waitFor();
  assert.equal(await page.getByRole("alert").count(), 0);
  await fits();
}
async function verifyFinance(owner) {
  const root = connect("pilot"),
    cache = await mirror();
  const lab = await billingLab(
    { root, cache, connect, seed: (name) => seedMember(root, name) },
    "browserlab",
  );
  const { scope, clock, plans, usage } = lab;
  const correct = connect("browserlab_correct"),
    worker = connect("browserlab_worker");
  try {
    const first = await lab.pay({ kind: "manual", cents: 2000 });
    const q = await lab.pay({ kind: "manual", cents: 500 });
    const [{ device }] =
      await root`select device from identity.connection where principal='browserlab' limit 1`;
    await plans.record(scope, "enable", enable);
    await usage.repair(scope);
    const r = reserveUse(device, "sample", 1000000, clock(), "manual", 2);
    await usage.record(scope, "reserve", r);
    await usage.record(scope, "dispatch", dispatch(r));
    await usage.record(scope, "settle", settle(r));
    const item = (await lab.submit({ kind: "return", order: q.id })).request;
    await lab.submit({
      kind: "file",
      order: q.id,
      amount: item.amount,
      sequence: item.sequence,
      consent: "request-return",
    });
    const reference = crypto.randomUUID(),
      gift = crypto.randomUUID();
    financeResource = crypto.randomUUID();
    await root`insert into workforce.resource(id,scope,label) values(${financeResource},${scope},'Billing example')`;
    readDecision = lab.service.financeStatus;
    decide = (target, c) =>
      target === scope &&
      lab.service.finance(scope, c, {
        correct,
        worker,
        verified: (s, key) =>
          s === scope && key === reference
            ? { lot: `paid-${first.id}`, attempt: r.attempt, verifiedOvercharge: "2.000000" }
            : undefined,
      });
    const { page, button } = owner;
    const requests = [];
    const capture = (request) => {
      if (!request.url().endsWith("/private/v1/staff")) return;
      const data = request.postDataJSON();
      if (data.action === "finance" || data.action === "finance-status") requests.push(data);
    };
    page.on("request", capture);
    const target = page.getByLabel("Change target");
    const why = page.getByLabel("Reason for action");
    const desk = page.locator(".finance");
    const open = () => desk.locator("summary", { hasText: "Billing example" }).click();
    const select = async () => target.selectOption({ label: "Billing example" });
    const check = desk.getByRole("button", { name: "Check decision status", disabled: false });
    const retry = button("Retry original decision");
    const record = button("Record decision");
    const recorded = desk.getByText("Decision recorded.", { exact: true });
    const markers = () =>
      page.evaluate(() =>
        Object.entries(sessionStorage).filter(([key]) => key.startsWith("portal.finance.")),
      );
    const viewResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith("/private/v1/staff") &&
        response.request().postDataJSON().action === "view",
    );
    await button("Refresh").click();
    const staffView = await (await viewResponse).json();
    await select();
    await why.selectOption("");
    await open();
    assert(await button("Inspect request").isDisabled());
    await why.selectOption("case-review");
    const history = page.locator(".operations");
    await history.getByRole("button", { name: "Billing example" }).click();
    await button("Inspect refund request").click();
    const orderInput = desk.getByLabel("Order ID", { exact: true });
    assert.equal(await orderInput.inputValue(), q.id);
    assert(await focused(orderInput));
    const adjustment = desk.locator("form").filter({ hasText: "Service recovery ID" });
    await adjustment.getByLabel("Service recovery ID").fill("missing");
    await adjustment.getByLabel("USD").fill("0");
    await button("Review goodwill").click();
    assert(await focused(adjustment.getByLabel("Service recovery ID")));
    assert.equal(await adjustment.locator('[aria-invalid="true"]').count(), 2);
    await adjustment.getByLabel("Service recovery ID").fill(gift);
    assert.equal(await adjustment.locator('[aria-invalid="true"]').count(), 1);
    await adjustment.getByLabel("USD").fill("5.0000001");
    await button("Review goodwill").click();
    assert(await focused(adjustment.getByLabel("USD")));
    assert.equal(requests.length, 0);
    await adjustment.getByLabel("USD").fill("5");
    await button("Review goodwill").click();
    await record.waitFor();
    const reads = [];
    const listen = (req) => {
      if (req.method() === "POST" && req.postDataJSON()?.action === "timeline")
        reads.push(req.postDataJSON().resource);
    };
    page.on("request", listen);
    page.once("dialog", (d) => d.dismiss());
    await history.locator("button[aria-pressed=false]").first().click();
    assert.equal(await target.inputValue(), financeResource);
    assert(await button("Inspect refund request").isVisible());
    assert(await record.isVisible());
    assert.deepEqual(reads, []);
    page.off("request", listen);
    page.once("dialog", (d) => d.dismiss());
    await button("Inspect refund request").click();
    assert(await record.isVisible());
    page.once("dialog", (d) => d.accept());
    await button("Inspect refund request").click();
    assert.equal(await record.count(), 0);
    assert(await focused(orderInput));
    assert.equal(requests.length, 0);
    await button("Inspect request").click();
    await desk
      .getByRole("status")
      .getByText(/Current plan · Free/)
      .waitFor();
    await desk.getByText(q.id, { exact: true }).waitFor();
    await page.setViewportSize({ width: 320, height: 850 });
    await button("Approve eligible request").press("Enter");
    await desk.getByText(/original payment method/).waitFor();
    assert(await focused(desk.getByRole("heading", { name: "Confirm decision" })));
    await page.keyboard.press("Enter");
    assert.equal(requests.length, 1);
    await page.keyboard.press("Tab");
    assert(await focused(desk.getByRole("button", { name: "Cancel", exact: true })));
    await owner.fits();
    // No writer received this request. A receipt read cannot grant the refund.
    const path = "**/private/v1/staff";
    const drop = (route) =>
      route.request().postDataJSON().action === "finance"
        ? route.fulfill({ status: 503, json: { error: "unavailable" } })
        : route.fallback();
    await page.route(path, drop);
    try {
      await record.click();
      await check.waitFor();
    } finally {
      await page.unroute(path, drop);
    }
    assert.equal(await record.count(), 0);
    await desk.getByRole("heading", { name: "Original decision" }).waitFor();
    await history.getByRole("searchbox").fill("Billing example");
    await history.getByRole("button", { name: "Billing example" }).click();
    await button("Inspect refund request").click();
    assert(await focused(desk.locator(".finance-outcome")));
    assert.equal(await orderInput.count(), 0);
    await target.selectOption({ label: "Plan terms · simulation" });
    await desk.getByText(/Select the original account/).waitFor();
    assert.equal(await check.count(), 0);
    await select();
    await why.selectOption("training");
    await check.click();
    await retry.waitFor();
    assert(await retry.isDisabled());
    assert.equal((await lab.read()).history[0].claim.state, "pending");
    assert.equal(requests[2].action, "finance-status");
    assert.equal(requests[2].decisionId, requests[1].decisionId);
    // A view refresh cannot discard a submitted command if tab storage was cleared.
    await page.evaluate((key) => sessionStorage.removeItem(key), (await markers())[0][0]);
    await button("Refresh").click();
    await why.selectOption("case-review");
    await check.click();
    await desk.getByText(/Approve refund.*5\.00/).waitFor();
    owner.delivery.dropFinance = true;
    await retry.click();
    await check.click();
    await recorded.waitFor();
    const receipt = desk.locator(".finance-receipt");
    await receipt.getByText(requests[1].decisionId).waitFor();
    await receipt.getByText(/Approve refund.*5\.00/).waitFor();
    await receipt.getByText(financeResource).waitFor();
    assert.deepEqual(requests[4], requests[1]);
    assert.equal((await lab.read()).history[0].claim.state, "approved");
    assert.deepEqual(await markers(), []);
    await page.setViewportSize({ width: 1180, height: 850 });
    for (const [label, id, amount, action] of [
      ["Verified error ID", reference, "2", "Review correction"],
      ["Service recovery ID", gift, "5", "Review goodwill"],
    ]) {
      const form = desk.locator("form").filter({ hasText: label });
      await open();
      if (id === reference) {
        // Only a confirmed refusal retires this ID.
        await form.getByLabel(label).fill(crypto.randomUUID());
        await form.getByLabel("USD").fill("0.0000001");
        await button(action).click();
        await desk.getByRole("button", { name: "Cancel", exact: true }).click();
        await form.getByLabel("USD").fill("1.00000001");
        await button(action).click();
        assert(await focused(form.getByLabel("USD")));
        await form.getByLabel("USD").fill(amount);
        await button(action).click();
        await record.click();
        await desk.getByRole("alert").filter({ hasText: "Action refused." }).waitFor();
        assert.equal(await record.count(), 0);
        assert.deepEqual(await markers(), []);
        await open();
      }
      await form.getByLabel(label).fill(id);
      await form.getByLabel("USD").fill(amount);
      await button(action).click();
      // First lose the request, then lose the reply after the one committed retry.
      await page.route(path, drop);
      try {
        await record.click();
        await check.waitFor();
      } finally {
        await page.unroute(path, drop);
      }
      const original = requests.at(-1);
      await check.click();
      await retry.waitFor();
      owner.delivery.dropFinance = true;
      await retry.click();
      await check.waitFor();
      assert.deepEqual(requests.at(-1), original);
      const issued = requests.at(-1);
      assert.equal(issued.task.reference, id);
      const entries = await markers();
      assert.equal(entries.length, 1);
      assert.match(entries[0][0], /^portal\.finance\.[a-f0-9]{64}\.[a-f0-9]{64}$/);
      assert.equal(entries[0][1], issued.decisionId);
      if (id === reference) {
        const narrowed = structuredClone(staffView);
        const row = narrowed.resources.find((item) => item.id === financeResource);
        row.permissions = row.permissions.filter((value) => value !== "correction");
        const restricted = (route) => {
          const { action, actor, resource, kind } = route.request().postDataJSON();
          if (action === "view") return route.fulfill({ json: narrowed });
          if (action !== "finance-status") return route.fallback();
          return route.fulfill({
            json: { actor, resource, kind, decisionId: crypto.randomUUID(), state: "recorded" },
          });
        };
        await page.route(path, restricted);
        try {
          await check.click();
          await desk.getByText(/Receipt unavailable/).waitFor();
          assert.deepEqual(await markers(), entries);
          assert.equal(await retry.count(), 0);
          await desk.getByText(reference, { exact: true }).waitFor();
          // A narrower view must hide the amount and reference even at the same revision.
          await button("Refresh").click();
          await desk.getByText(reference, { exact: true }).waitFor({ state: "detached" });
          assert.equal(await desk.getByText(issued.decisionId, { exact: true }).count(), 0);
        } finally {
          await page.unroute(path, restricted);
        }
        await button("Refresh").click();
        await desk.getByText(/Only a receipt check is available/).waitFor();
        assert.equal(await desk.getByText(reference, { exact: true }).count(), 0);
      }
      const before = requests.length;
      if (id === gift) {
        await reload(page);
        await select();
        await desk.getByText(/Only a receipt check is available/).waitFor();
        assert.equal(await desk.getByText(gift, { exact: true }).count(), 0);
        assert.equal(await retry.count(), 0);
        await why.selectOption("case-review");
      }
      await check.click();
      await recorded.waitFor();
      await receipt.getByText(issued.decisionId).waitFor();
      assert.equal(await receipt.getByText(/USD/).count(), 0);
      assert.equal(requests.length, before + 1);
      assert.equal(requests.at(-1).action, "finance-status");
      assert.equal(requests.at(-1).decisionId, issued.decisionId);
      assert.deepEqual(await markers(), []);
    }
    const book = await usage.inspect(scope);
    assert.equal(book.lots.get(`paid-${first.id}`).restored, 20000000);
    assert.equal(book.lots.get(`case-${gift}`).amount, 50000000);
    await owner.fits();
    const operations = page.locator(".operations");
    await operations.getByRole("searchbox").fill("Billing example");
    const activity = operations.getByRole("button", { name: "Billing example" });
    const timeline = page.waitForResponse(
      (response) =>
        response.url().endsWith("/private/v1/staff") &&
        response.request().postDataJSON().action === "timeline",
    );
    await activity.click();
    await operations.getByText("Payments and refunds").waitFor();
    await operations.getByText("Unspent prepaid funds").waitFor();
    assert.equal(await operations.getByText("Provider cost").filter({ visible: true }).count(), 2);
    // The approved $5 refund retired its lot. Goodwill is not prepaid.
    assert.equal(book.lots.get(`paid-${q.id}`).refunded, `return-${q.id}`);
    assert.equal(
      (await operations.locator(".ops-overview strong").nth(1).innerText()).replaceAll(/\s/g, ""),
      "USD19.60",
    );
    await owner.fits();
    await operations.getByText(/Active · Page/).waitFor();
    const pending = await (await timeline).json();
    assert.equal(pending.report.open, 0);
    assert.equal(await operations.getByText(/Totals are provisional/).count(), 0);
    // Render a dispatch that has no settlement yet, without changing the journal.
    const [call] = pending.report.calls;
    assert(call);
    Object.assign(pending.report, {
      open: 1,
      calls: [{ ...call, outcome: "pending" }],
      models: [],
      plans: [],
    });
    const unsettled = (route) =>
      route.request().postDataJSON().action === "timeline"
        ? route.fulfill({ json: pending })
        : route.fallback();
    await page.route(path, unsettled);
    try {
      await activity.click();
      await operations.getByText(/Totals are provisional.*exclude open attempts/).waitFor();
      await operations.getByText(/No settled model totals on this page/).waitFor();
      await operations.locator("li").filter({ hasText: call.operation }).waitFor();
      assert.equal(await operations.getByText("Provider cost", { exact: true }).count(), 0);
      await owner.fits();
    } finally {
      await page.unroute(path, unsettled);
    }
    const denial = await lab.pay({ kind: "manual", cents: 500 });
    const denied = (await lab.submit({ kind: "return", order: denial.id })).request;
    await lab.submit({
      kind: "file",
      order: denied.order,
      amount: denied.amount,
      sequence: denied.sequence,
      consent: "request-return",
    });
    await button("Türkçe").click();
    await operations.getByText(/Toplamlar henüz kesinleşmedi.*Açık denemeler/).waitFor();
    await operations.getByText(/Bu sayfada kesinleşmiş model toplamı yok/).waitFor();
    await activity.click();
    await operations
      .getByText("Sağlayıcı maliyeti", { exact: true })
      .filter({ visible: true })
      .first()
      .waitFor();
    assert.equal(await operations.getByText(/Toplamlar henüz kesinleşmedi/).count(), 0);
    await open();
    await desk.getByLabel("Ödeme kaydı kimliği").fill(denial.id);
    await button("Talebi incele").click();
    await button("Uygun değil, reddet").click();
    const statusTR = desk.getByRole("button", {
      name: "Karar durumunu kontrol et",
      disabled: false,
    });
    await page.route(path, drop);
    try {
      await button("Kararı kaydet").click();
      await statusTR.waitFor();
    } finally {
      await page.unroute(path, drop);
    }
    const original = requests.at(-1);
    assert.equal(original.task.kind, "refund");
    assert.equal((await lab.read()).history[0].claim.state, "pending");
    await statusTR.click();
    owner.delivery.dropFinance = true;
    await button("İlk kararı yeniden dene").click();
    await statusTR.waitFor();
    assert.deepEqual(requests.at(-1), original);
    await statusTR.click();
    await desk.getByText("Karar kaydedildi.", { exact: true }).waitFor();
    await receipt.getByText(original.decisionId).waitFor();
    assert.equal((await lab.read()).history[0].claim.state, "denied");
    assert.deepEqual(await markers(), []);
    await button("English").click();
    page.off("request", capture);
    for (let i = 1; i < 7; i++) await lab.pay({ kind: "manual", cents: 500 + i });
    // A customer withdraws a pending claim while the reviewer still has the old approval.
    for (const stale of [true, false]) {
      const contested = await lab.pay({ kind: "manual", cents: stale ? 507 : 508 });
      const { order, amount, sequence } = (
        await lab.submit({ kind: "return", order: contested.id })
      ).request;
      await lab.submit({ kind: "file", order, amount, sequence, consent: "request-return" });
      await open();
      await orderInput.fill(order);
      await button("Inspect request").click();
      await button("Approve eligible request").click();
      await lab.submit({ kind: "withdraw", order, amount, consent: "close-request" });
      const unavailable = (route) =>
        route.request().postDataJSON().task?.includeClosed
          ? route.fulfill({ status: 503, json: { error: "unavailable" } })
          : route.fallback();
      if (stale) await page.route(path, unavailable);
      try {
        await record.click();
        await receipt
          .getByText(
            stale
              ? /Current request status unavailable/
              : /Refund request withdrawn by the customer/,
          )
          .waitFor();
      } finally {
        if (stale) await page.unroute(path, unavailable);
      }
      await desk.getByText(/Action refused/).waitFor();
      assert.equal(await record.count(), 0);
      assert.equal((await lab.read()).history[0].claim.state, "withdrawn");
      assert.deepEqual(await markers(), []);
    }
    const subscription = await verifyManagement(
      owner,
      async () => {
        const [row] =
          await root`select floor(extract(epoch from clock_timestamp())*1000)::float8 as now`;
        lab.advance(Math.max(0, Number(row.now) - lab.clock() - 60000));
        return lab.pay({ kind: "subscription", plan: "Plus", months: 1 });
      },
      () => root`update workforce.policy set revision=revision+1`,
    );
    await root`select helpdesk.append(${scope},'browserlab','portal',${root.json({
      messageId: crypto.randomUUID(),
      task: { kind: "open", topic: "billing", body: "Example billing question" },
    })}::jsonb)`;
    await visitStaff(page, "reports");
    await owner.button("Check email status").click();
    await owner.page.getByText("No messages to show.").waitFor();
    await verifyMailReadback(owner.page, owner.button, (en) => en, true);
    await visitStaff(page, "inbox");
    await inboxJourney(owner, subscription.id, office.verify);
  } finally {
    decide = undefined;
    readDecision = undefined;
    financeResource = undefined;
    await Promise.all([root.end(), worker.end(), correct.end(), lab.close(), cache.close()]);
  }
}

async function verifyStageVisibility({ page, button }) {
  const stage = page.locator(".publication-state");
  await stage.getByText("Staged changes · None").waitFor();
  const readback = page.waitForResponse(
    (response) =>
      response.url().endsWith("/private/v1/staff") &&
      response.request().postDataJSON().action === "view",
  );
  await button("Stage release").click();
  const { actor, revision, expires, catalog } = await (await readback).json();
  assert(catalog.review && catalog.publish && catalog.publication.staged);
  await stage.getByText("Staged changes · Ready for activation").waitFor();
  // A reviewer sees the active release. The writer withholds the staged selection.
  const reviewer = {
    actor,
    revision,
    expires,
    owner: false,
    roles: [],
    staff: [],
    assignments: [],
    resources: [{ id: catalog.resource, label: "Model catalog", permissions: ["catalog.review"] }],
    catalog: {
      ...catalog,
      publish: false,
      publication: {
        ...catalog.publication,
        staged: null,
        stagedPaid: [],
        preflight: [],
        canPromote: false,
      },
    },
  };
  const path = "**/private/v1/staff";
  const reviewOnly = (route) =>
    route.request().postDataJSON().action === "view"
      ? route.fulfill({ json: reviewer })
      : route.fallback();
  await page.route(path, reviewOnly);
  try {
    await button("Refresh").click();
    await page.getByText(/Publishing and access changes require publish permission/).waitFor();
    await stage.getByText(`Active release · ${catalog.publication.release}`).waitFor();
    assert.equal(await stage.getByText(/Staged changes/).count(), 0);
    assert.equal(await button("Discard stage").count(), 0);
    assert.equal(await button("Activate private release").count(), 0);
    await button("Türkçe").click();
    await stage.getByText(/Etkin yayın/).waitFor();
    assert.equal(await stage.getByText(/Hazırlanan değişiklikler/).count(), 0);
    await button("English").click();
  } finally {
    await page.unroute(path, reviewOnly);
  }
  await button("Refresh").click();
  await stage.getByText("Staged changes · Ready for activation").waitFor();
}

async function adminBrowser(browser) {
  const owner = await workspace(browser, "admin", 1180);
  const worker = await workspace(browser, "admin", 320);
  async function login(view, subject, tr) {
    await view.page.goto(`${admin}/staff${tr ? "?lang=tr" : ""}`);
    office.verify(subject);
    await view.button(tr ? "Geçiş anahtarı ile giriş yap" : "Sign in with passkey").tap();
    await view.page.locator("h1[data-area]").waitFor();
    if (!tr) await view.heading("My work");
    assert.equal(await view.page.locator("header").getByText("Admin", { exact: true }).count(), 1);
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
  await visitStaff(owner.page, "catalog");
  assert(await focused(owner.page.locator("h1")));
  await owner.page.goBack();
  await owner.heading("My work");
  await owner.page.goForward();
  await owner.heading("Model catalog");
  assert.deepEqual(await owner.page.evaluate(() => history.state), { section: "catalog" });
  await owner.page.getByRole("heading", { name: "Model review" }).waitFor();
  await owner.page.getByText("64,000", { exact: true }).waitFor();
  await owner.page.getByText("Withdrawn · flash").waitFor();
  assert.equal(await worker.page.getByRole("heading", { name: "Model incelemesi" }).count(), 0);
  assert.equal(
    await worker.page.getByRole("heading", { name: "Sağlayıcı maliyetleri" }).count(),
    0,
  );
  await visitStaff(owner.page, "reports");
  await owner.page.getByText(/January 2025/).waitFor();
  await owner.page.getByText(/Repeated requests · Sample account/).waitFor();
  owner.page.once("dialog", (dialog) => dialog.accept());
  await owner.page.getByRole("button", { name: /Loop stopped/ }).click();
  await owner.page
    .locator(".incident")
    .getByRole("alert")
    .filter({ hasText: /Cancel queued work/ })
    .waitFor();
  await owner.button("Refresh").click();
  await owner.page.locator(".incident [role=alert]").waitFor({ state: "detached" });
  assert(await focused(owner.button("Refresh")));
  const reason = owner.page.getByLabel("Reason for action");
  await owner.page.setViewportSize({ width: 320, height: 850 });
  await owner.button("Türkçe").click();
  const trigger = owner.page.locator("[data-staff-menu]");
  await trigger.click();
  await owner.page.keyboard.press("Escape");
  assert(await focused(trigger));
  await owner.page.getByText(/Ocak 2025/).waitFor();
  await owner.fits();
  owner.page.once("dialog", (dialog) => dialog.accept());
  await owner.page.getByRole("button", { name: /Yanlış alarm/ }).click();
  await owner.page.getByText("İnceleme tamamlandı.").waitFor();
  await visitStaff(owner.page, "catalog");
  await owner.page.getByRole("heading", { name: "Model incelemesi" }).waitFor();
  await owner.page.getByText("64.000", { exact: true }).waitFor();
  await owner.page.getByLabel("İşlem gerekçesi").selectOption("access-review");
  await owner.page.getByText("16. sürümü onayla").waitFor();
  await owner.page.getByText("Geri çekilenler · flash").waitFor();
  await owner.page.getByText(/İşlem kapsamı · Model catalog/).waitFor();
  await visitStaff(owner.page, "campaigns");
  await verifyCampaignDesk(owner, office.verify);
  await visitStaff(owner.page, "catalog");
  await owner.page.getByLabel("İşlem gerekçesi").selectOption("access-review");
  await owner.page.getByText(/Dağıtım incelemeleri/).click();
  const model = owner.page.getByRole("combobox", { name: "Dağıtım modeli", exact: true });
  const deployment = owner.page.getByRole("combobox", { name: "Dağıtım durumu", exact: true });
  await model.selectOption({ index: 1 });
  await deployment.selectOption({ index: 1 });
  assert(await deployment.inputValue());
  await model.selectOption("");
  await deployment.selectOption("");
  await owner.fits();
  await owner.button("English").click();
  await owner.page.setViewportSize({ width: 1180, height: 850 });
  const accessPanel = owner.page.locator(".model-access");
  await accessPanel.locator("summary").click();
  const suspend = accessPanel.getByRole("button", { name: /^Suspend / }).first();
  await suspend.click();
  const cancelAccess = owner.button("Cancel access change");
  assert(await focused(cancelAccess));
  await cancelAccess.click();
  assert(await focused(suspend));
  await suspend.click();
  owner.page.once("dialog", (d) => d.dismiss());
  await reason.selectOption("training");
  assert(await cancelAccess.isVisible());
  assert.equal(await reason.inputValue(), "access-review");
  owner.page.once("dialog", (d) => d.accept());
  await reason.selectOption("training");
  await cancelAccess.waitFor({ state: "detached" });
  await reason.selectOption("access-review");
  const approve = owner.button("Approve revision 16");
  await approve.press("Enter");
  await owner.page.getByText("Catalog decision recorded.").waitFor();
  await reload(owner.page);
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
  owner.page.once("dialog", (d) => d.accept());
  await owner.button("Refresh").click();
  await transient.waitFor({ state: "detached" });
  await owner.page.getByText("Edit recommendations", { exact: true }).click();
  await verifyStageVisibility(owner);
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
  await visitStaff(worker.page, "checks");
  const pick = worker.page.getByLabel("İşlem gerekçesi");
  await pick.selectOption("case-review");
  const capability = worker.page.getByLabel("Sınanacak izin");
  const check = worker.button("İzni kontrol et");
  for (const key of ["refund", "subscription.edit"])
    assert(await capability.locator(`option[value="${key}"]`).isDisabled());
  assert(await check.isDisabled());
  await capability.selectOption("payment.read");
  await check.click();
  await worker.page.getByText("İzin doğrulandı. Gerçek işlem yapılmadı.").waitFor();
  await visitStaff(owner.page, "roles");
  await reason.selectOption("access-review");
  const role = owner.page.getByRole("combobox", { name: "Role", exact: true });
  await role.selectOption({ label: "Customer care" });
  await owner.page.getByLabel("Staff member").selectOption("staff");
  const reviewAccess = owner.page.getByRole("dialog");
  const confirmAccess = reviewAccess.getByRole("button", { name: "Confirm access change" });
  await owner.button("Remove assignment").press("Enter");
  await reviewAccess.getByText(/Removed from this role or assignment.*Read payments/).waitFor();
  assert(await focused(reviewAccess.getByRole("button", { name: "Go back" })));
  await owner.page.keyboard.press("Escape");
  await reviewAccess.waitFor({ state: "hidden" });
  assert(await focused(owner.button("Remove assignment")));
  await owner.button("Remove assignment").click();
  await confirmAccess.click();
  await owner.page.getByText("Access updated.").waitFor();
  await check.tap();
  await worker.heading("Atanmış erişim yok.");
  assert.equal(await pick.count(), 0);
  assert(await focused(worker.page.locator("h1")));
  assert.equal(await worker.page.locator("[data-staff-menu]").count(), 0);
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
        el.clientWidth -
          Number.parseFloat(style.paddingLeft) -
          Number.parseFloat(style.paddingRight),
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
  await reviewAccess.getByText(/Added to this role or assignment.*Review catalog/).waitFor();
  await confirmAccess.click();
  await owner.page.getByText("Access updated.").waitFor();
  await reason.selectOption("access-review");
  await role.selectOption({ label: "Reviewers" });
  await owner.page.getByLabel("Staff member").selectOption("staff");
  await owner.page.setViewportSize({ width: 320, height: 850 });
  await permission.uncheck();
  assert.ok(await role.isDisabled());
  await reason.selectOption("training");
  assert.equal(await permission.isChecked(), false);
  await reason.selectOption("access-review");
  assert.equal(await permission.isChecked(), false);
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
  assert.ok(!(await permission.isChecked()));
  assert.equal(await reason.inputValue(), "access-review");
  assert.ok(await focused(permission));
  await owner.button("Discard changes").tap();
  assert.ok(await focused(name));
  assert.ok(await permission.isChecked());
  await owner.button("Assign role").click();
  await reviewAccess.getByText(/staff · /).waitFor();
  await confirmAccess.click();
  await owner.page.getByText("Access updated.").waitFor();
  await worker.button("Yenile").click();
  await worker.page.locator("h1[data-area]:not([data-area=empty])").waitFor();
  await visitStaff(worker.page, "checks");
  await capability.waitFor();
  await pick.selectOption("training");
  await worker.page.getByText(/Eğitim bir denetim gerekçesidir/).waitFor();
  await capability.selectOption("catalog.review");
  assert(await check.isEnabled());
  assert(await capability.locator('option[value="catalog.publish"]').isDisabled());
  await worker.fits();
  worker.delivery.readFailure = true;
  await check.click();
  await worker.page
    .getByRole("alert")
    .filter({ hasText: /Sonucu doğrulayamadık/ })
    .waitFor();
  assert.equal(await check.count(), 0);
  worker.delivery.readFailure = false;
  await worker.button("Durumu kontrol et").click();
  await worker.heading("İzin kontrolü");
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
  await reload(worker.page);
  await worker.heading("Staff sign-in");
  await worker.close();
  await visitStaff(owner.page, "accounts");
  await verifyFinance(owner);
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

// Follow one real private staff reply back to the exact P07 payment preview.
async function reviewFromSupport({ page, button, t, width, root, scope, order, fits }) {
  if (width === 320) await button(t("Menu", "Menü")).click();
  await button(t("Support", "Destek")).click();
  await page.evaluate(() => history.replaceState(null, "", `/device${location.search}`));
  const form = page.locator(".support");
  await form.locator("select[name=topic]").selectOption("subscription");
  await form.locator("select[name=link]").selectOption("payment");
  await button(t("Find recent records", "Son kayıtları bul")).click();
  await form.locator("select[name=recent]").selectOption(order);
  assert.equal(await form.locator("input[name=reference]").inputValue(), order);
  await form
    .locator("textarea[name=body]")
    .fill(t("Review my subscription", "Aboneliğimi inceleyin"));
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/private/v1/account") && r.request().postDataJSON()?.task?.kind === "open",
  );
  await button(t("Send request", "Talep gönder")).click();
  const opened = await (await saved).json();
  assert.equal(opened.selected?.payment, order);
  await fits();
  const [{ id: resource }] =
    await root`select id from workforce.resource where scope=${scope} limit 1`;
  office.verify("owner");
  const cookie = sessionCookie(await office.request({ action: "signin" }), "staff");
  const { revision } = await (await office.request({ action: "view" }, cookie)).json();
  const answer = await office.request(
    {
      action: "inbox",
      reason: "case-review",
      actor: "owner",
      messageId: crypto.randomUUID(),
      revision,
      resource,
      task: {
        kind: "reply",
        ticket: opened.selected.id,
        expected: 1,
        refund: true,
        body: t("Review your options", "Seçeneklerinizi inceleyin"),
      },
    },
    cookie,
  );
  assert.equal(answer.status, 200);
  await button(t("Load requests", "Talepleri yükle")).click();
  await form.locator(".support-cases button").first().click();
  const review = form.getByRole("button", { name: t("Review refund", "İadeyi incele") });
  const reply = form.locator('textarea[name="reply"]');
  await reply.fill("Unsent");
  const entries = () =>
    page.evaluate(() => window.navigation.entries().map((e) => [e.url, e.getState()]));
  const before = await entries();
  page.once("dialog", (dialog) => dialog.dismiss());
  await review.press("Enter");
  assert.equal(await reply.inputValue(), "Unsent");
  assert.deepEqual(await entries(), before);
  await fits();
  page.once("dialog", (dialog) => dialog.accept());
  await review.press("Enter");
  await page.waitForFunction(() => history.state?.section === "billing");
  assert.equal(JSON.stringify(await entries()).includes(order), false);
}
async function signInForCheckout(page, email, heading, t) {
  await page.goto(`${portal}/account${t("", "?lang=tr")}`);
  const emailField = page.getByLabel(t("Email", "E-posta"), { exact: true });
  await emailField.fill(email);
  await emailField.press("Enter");
  const proof = page.getByLabel(t("Email sign-in code", "E-posta giriş kodu"));
  await proof.waitFor();
  await fillProof(proof, messages.at(-1).code);
  await proof.press("Enter");
  await heading(t("Get started", "Başlangıç"));
}
async function verifyRenewalLabels({ page, button, t, width, refreshBilling, waitForBillingRead }) {
  // Read-only projections. Real cancellation and recovery commands use the unmodified service.
  const active = await waitForBillingRead(refreshBilling);
  assert(active.subscription?.active && active.renewal);
  let projection = {
    ...active,
    subscription: undefined,
    lifecycle: false,
    hosted: [active.primary],
  };
  const path = "**/private/v1/account";
  const hold = Promise.withResolvers();
  const render = (route) => {
    const input = route.request().postDataJSON();
    return input.action === "checkout" && input.command.kind === "read"
      ? hold.promise.then(() => route.fulfill({ json: projection }))
      : route.fallback();
  };
  const ends = t(/Access ends.*Automatic renewal is off/, /Erişim sonu.*Otomatik yenileme kapalı/);
  await page.route(path, render);
  try {
    await refreshBilling();
    await page.getByText(t("Renewal status unverified", "Yenileme durumu doğrulanamadı")).waitFor();
    assert.equal(await page.getByText(t(/Next renewal ·/, /Sonraki yenileme ·/)).count(), 0);
    hold.resolve();
    await page.getByText(ends).waitFor();
    assert.equal(await button(t("Cancel renewal", "Yenilemeyi kapat")).count(), 0);
    await button(t("Manage billing", "Ödemeleri yönet")).click();
    await page.getByText(ends).waitFor();
    if (width === 320) await button(t("Menu", "Menü")).click();
    await button(t("Usage", "Kullanım")).click();
    await page.locator(".plan-overview").getByText(ends).waitFor();
    await button(t("Spending settings", "Harcama ayarları")).click();
    await button(t("Enable Extra Usage", "Ek Kullanımı aç")).click();
    const confirm = button(t("Confirm change", "Değişikliği onayla"));
    await confirm.waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event("private-usage")));
    await confirm.waitFor({ state: "detached" });
    await page
      .locator(".plan-overview")
      .getByText(t(/unverified. Last checked/, /doğrulanamadı. Son kontrol/))
      .waitFor();
    await button(t("Manage auto-recharge", "Otomatik yüklemeyi yönet")).click();
    await page.getByRole("heading", { name: t("Unverified", "Doğrulanamadı") }).waitFor();
    await page.getByText(t("Renewal status unverified", "Yenileme durumu doğrulanamadı")).waitFor();
    assert.equal(await page.getByText(ends).count(), 0);
    assert(await button(t("Review top-up", "Yüklemeyi incele")).isDisabled());
    await button(t("Refresh spending details", "Harcama bilgilerini yenile")).click();
    await page.getByRole("heading", { name: t("Unverified", "Doğrulanamadı") }).waitFor({
      state: "hidden",
    });
    await button(t("Explore plans", "Planları incele")).click();
    await page.getByText(ends).waitFor();
    const end = Date.now() - 86400000;
    const retryUntil = end + 3 * 86400000;
    projection = {
      ...active,
      renewal: end,
      retryUntil,
      subscription: { ...active.subscription, end },
    };
    await waitForBillingRead(refreshBilling);
    const dates = await page.evaluate(
      ({ instants, locale }) =>
        instants.map((ms) =>
          new Date(ms).toLocaleString(locale, { dateStyle: "medium", timeStyle: "long" }),
        ),
      { instants: [end, retryUntil], locale: t("en-US", "tr-TR") },
    );
    const interval = `${t("Paid term ended", "Ücretli dönem sona erdi")} · ${dates[0]}. ${t("Retry until", "Yenileme için son tarih")} · ${dates[1]}`;
    await page.getByText(interval, { exact: true }).waitFor();
    await button(t("Stop renewal retries", "Yenileme denemelerini durdur")).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText(interval, { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    const retryWindow = projection;
    projection = { ...retryWindow, retryUntil: Date.now() - 1 };
    await waitForBillingRead(refreshBilling);
    await page.getByText(t("Renewal status unverified", "Yenileme durumu doğrulanamadı")).waitFor();
    assert.equal(await page.getByText(interval, { exact: true }).count(), 0);
    if (width === 320) await button(t("Menu", "Menü")).click();
    await button(t("Usage", "Kullanım")).click();
    await button(t("Retry billing check", "Ödeme kontrolünü tekrarla")).waitFor();
    projection = retryWindow;
    await button(t("Retry billing check", "Ödeme kontrolünü tekrarla")).click();
    await page
      .locator(".plan-overview")
      .getByText(t(/Retry until/, /Yenileme için son tarih/))
      .waitFor();
    if (width === 320) await button(t("Menu", "Menü")).click();
    await button(t("Plans", "Planlar")).click();
    await page.getByText(interval, { exact: true }).waitFor();
    const next = page.getByText(t(/Next renewal ·/, /Sonraki yenileme ·/));
    const ended = Date.now() - 4 * 86400000;
    const paid = active.history.find((r) => r.item.kind === "subscription" && r.status === "paid");
    const topUp = active.history.find((r) => r.item.kind === "manual" && r.status === "paid");
    assert(paid && topUp);
    projection = {
      ...active,
      renewal: ended,
      subscription: { ...active.subscription, end: ended },
      inFlight: {
        order: crypto.randomUUID(),
        item: paid.item,
        total: paid.total,
        created: ended,
        captured: null,
        status: "pending",
        refunded: false,
      },
    };
    await waitForBillingRead(refreshBilling);
    await page
      .getByText(t(/Subscription payment unresolved/, /Abonelik ödemesi sonuçlanmadı/))
      .waitFor();
    assert.equal(await next.count(), 0);
    assert(await button(t("Check payment status", "Ödeme durumunu kontrol et")).isEnabled());
    projection = {
      ...active,
      termPaused: true,
      renewal: null,
      inFlight: { ...projection.inFlight, item: topUp.item, total: topUp.total },
    };
    await waitForBillingRead(refreshBilling);
    await page
      .getByText(t(/Plan purchases and auto-recharge/, /Aboneliğiniz incelenirken/))
      .waitFor();
    assert.equal(
      await page
        .getByText(t(/Manual top-ups remain available/, /Manuel yükleme yapabilirsiniz/))
        .count(),
      0,
    );
    assert.equal(await button(t("Check payment status", "Ödeme durumunu kontrol et")).count(), 1);
    for (const line of [paid, topUp]) {
      projection = {
        ...active,
        pendingCase: {
          order: line.order,
          item: line.item,
          state: "filed",
          filed: Date.now(),
          deadline: Date.now() + 86400000,
          sequence: active.sequence,
          amount: line.total,
          waiting: true,
        },
      };
      await waitForBillingRead(refreshBilling);
      if (line === topUp) await next.waitFor();
      else {
        await page
          .getByText(t(/Renewal on hold during refund/, /İade incelemesi sırasında yenileme/))
          .waitFor();
        assert.equal(await next.count(), 0);
      }
    }
  } finally {
    hold.resolve();
    await page.unroute(path, render);
  }
  await waitForBillingRead(refreshBilling);
  await page.getByText(t(/Next renewal ·/, /Sonraki yenileme ·/)).waitFor();
}
async function verifySpendingErrors(page, button, t) {
  await navigate(page, `${portal}/account#spending`);
  const daily = page.locator("#daily"),
    fallback = page.locator("#fallback");
  const update = button(t("Set daily limit", "Limiti düzenle"));
  for (const value of ["", "0", t("1,000", "1.000"), t("2.1234567", "2,1234567")]) {
    await daily.fill(value);
    await update.click();
    assert(await focused(daily));
    assert.equal(await daily.getAttribute("aria-invalid"), "true");
  }
  await fallback.fill("05");
  await button(t("Enable with limit", "Limitle etkinleştir")).click();
  assert(await focused(fallback));
  assert.match(await page.locator("#fallback-error").innerText(), /05/);
  for (const field of [daily, fallback]) {
    assert(
      await field.evaluate((input) => {
        const alert = document.getElementById(input.getAttribute("aria-describedby"));
        return alert.getBoundingClientRect().top >= input.getBoundingClientRect().bottom + 6;
      }),
    );
  }
  await daily.fill(t("2.123456", "2,123456"));
  assert.equal(await fallback.getAttribute("aria-invalid"), "true");
  await update.press("Enter");
  await page.locator(".spend-review").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".spend-review").waitFor({ state: "hidden" });
}
async function verifyPresetLayout(page, width) {
  const viewport = page.viewportSize();
  const presets = page.locator(".options button");
  assert.equal(await presets.count(), 6);
  for (const size of width === 320 ? [320, 390, 600] : [width]) {
    await page.setViewportSize({ ...viewport, width: size });
    for (const scale of ["", "200%"]) {
      await page.evaluate((value) => {
        document.documentElement.style.fontSize = value;
      }, scale);
      assert(
        await presets.evaluateAll((buttons) =>
          buttons.every((button) => {
            const range = document.createRange();
            range.selectNodeContents(button.querySelector("span"));
            return range.getClientRects().length === 1 && button.scrollWidth <= button.clientWidth;
          }),
        ),
      );
    }
    await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  }
  await page.setViewportSize(viewport);
  await presets.last().click();
  assert.equal(await presets.last().getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".options + .row input").inputValue(), "200");
  await presets.nth(1).click();
}
async function verifyRechargeErrors(page, button, t, enable) {
  const threshold = page.locator("input[name=threshold]"),
    cap = page.locator("input[name=cap]"),
    amount = page.locator("input[name=cents]");
  const grouped = t("10,000", "10.000");
  await threshold.fill(grouped);
  await amount.fill("5");
  await cap.fill(grouped);
  await button(enable).press("Enter");
  assert(await focused(threshold));
  await amount.fill("10");
  for (const input of [threshold, cap])
    assert.equal(await input.getAttribute("aria-invalid"), "true");
  await threshold.fill("10000");
  await cap.fill("10");
  await button(enable).press("Enter");
  assert(await focused(cap));
  assert.match(await page.locator("#auto-cap-help").innerText(), /12[.,]00/);
  await threshold.fill("0");
  await amount.fill("200");
  await cap.fill("10000");
  await button(enable).press("Enter");
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
}
async function verifyDetailRetry(page, button, t, order, kind) {
  const path = "**/private/v1/account";
  let failRead = false;
  const commands = [];
  const outage = (route) => {
    const command = route.request().postDataJSON()?.command;
    if (!command || (!commands.length && command.kind !== kind)) return route.fallback();
    commands.push(command);
    if (commands.length === 1 || (failRead && commands.length === 2 && command.kind === "read"))
      return route.fulfill({ status: 503, json: { error: "unavailable" } });
    return route.fallback();
  };
  await page.route(path, outage);
  try {
    const id = kind === "document" ? "receipt" : "return";
    const name =
      kind === "document"
        ? t("Try opening the document again", "Belgeyi yeniden açmayı dene")
        : t("Try opening the refund again", "İadeyi yeniden açmayı dene");
    for (const doubleFailure of [false, true]) {
      commands.length = 0;
      failRead = doubleFailure;
      await page.locator(`#${id}-${order}`).click();
      if (failRead) {
        await page.getByText(t(/Showing the last details/, /Son bilgiler gösteriliyor/)).waitFor();
        assert.equal(await button(t("Refresh status", "Durumu yenile")).count(), 0);
      }
      await button(name).click();
      await page.getByRole("dialog").waitFor();
      assert.deepEqual(commands, [{ kind, order }, { kind: "read" }, { kind, order }]);
      await page.keyboard.press("Escape");
      await page.waitForFunction((key) => document.activeElement?.id === key, `${id}-${order}`);
    }
  } finally {
    await page.unroute(path, outage);
  }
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
    await signInForCheckout(page, email, heading, t);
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
    // Start the account lifetime on the fast clock. The quote itself uses server time.
    if (routed) await page.clock.setFixedTime(Date.now() + 600000);
    await reload(page);
    await heading(t("Get started", "Başlangıç"));
    assert.equal(priorView.safeParse(await readAccount()).success, false);
    if (!routed) await verifySpendingErrors(page, button, t);
    await navigate(page, `${portal}/account#billing`);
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
    const waitForBillingRead = async (trigger) => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) =>
            r.url().endsWith("/private/v1/account") &&
            r.request().postDataJSON()?.command?.kind === "read",
        ),
        trigger(),
      ]);
      assert.equal(response.status(), 200);
      await page.locator(".commerce > .row select:enabled").first().waitFor();
      return response.json();
    };
    const refreshBilling = () =>
      page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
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
    const offers = routed ? undefined : await offersBeforeBilling(page, tr, root, scope, delivery);
    const methodFirst = !routed && width === 320;
    const topUpInput = page.getByLabel(t(/Top-up amount/, /Yükleme tutarı/));
    const draftAmount = tr ? "50" : "27.35";
    if (tr) await page.locator(".options button").nth(3).click();
    else await topUpInput.fill(draftAmount);
    const addDefault = async () => {
      await button(t("Choose a payment method", "Ödeme yöntemi seç")).click();
      assert(await focused(page.locator("#billing-methods")));
      await button(t("Add test method", "Deneme yöntemi ekle")).click();
      await page.getByText(t("Default", "Varsayılan"), { exact: true }).waitFor();
      assert.equal(await topUpInput.inputValue(), draftAmount);
    };
    if (methodFirst) {
      await addDefault();
      await button(t("Complete billing profile", "Fatura profilini tamamla")).click();
    }
    await page.locator("select[name=kind]").selectOption("business");
    await page.locator("input[name=recipient]").fill("Sample Company");
    await page.locator("select[name=country]").selectOption("DE");
    await saveProfile();
    await page.waitForFunction(() => document.activeElement?.id === "billing-profile");
    assert.equal(
      await button(t("Complete billing profile", "Fatura profilini tamamla")).count(),
      0,
    );
    assert.equal(await topUpInput.inputValue(), draftAmount);
    assert.match(await page.locator(".commerce select option").first().innerText(), /^EUR ·/);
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
    // The help is already open when text is resized, without a window resize.
    for (const size of ["200%", ""]) {
      await page.evaluate((value) => {
        document.documentElement.style.fontSize = value;
      }, size);
      await page.waitForFunction(() => {
        const tip = document.querySelector('[role="tooltip"]:not([hidden])');
        if (!tip) return false;
        const bounds = tip.getBoundingClientRect();
        return (
          bounds.left >= 0 &&
          bounds.right <= innerWidth &&
          document.documentElement.scrollWidth <= innerWidth
        );
      });
    }
    await fits();
    await info.tap();
    await page.getByRole("tooltip").waitFor({ state: "hidden" });
    if (!methodFirst) await addDefault();
    assert.equal(await topUpInput.inputValue(), draftAmount);
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.equal(rail.sent.size, 0);
    await verifyPresetLayout(page, width);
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
      await button(t("Explore plans", "Planları incele")).click();
      await button(t("Review One", "One planını incele")).click();
      const hostedPlan = page.getByRole("dialog");
      await hostedPlan.getByText(t(/Estimated access end/, /tahmini erişim sonu/)).waitFor();
      assert.doesNotMatch(await hostedPlan.innerText(), t(/Estimated renewal/, /tahmini yenileme/));
      const pay = hostedPlan.locator("button.primary");
      assert(await pay.isEnabled());
      await page.evaluate(() => window.dispatchEvent(new Event("private-usage")));
      await hostedPlan
        .getByText(t(/Payment details unverified/, /Ödeme bilgileri doğrulanamadı/))
        .waitFor();
      assert(await pay.isDisabled());
      await page.keyboard.press("Escape");
      await waitForBillingRead(() =>
        button(t("Refresh spending details", "Harcama bilgilerini yenile")).click(),
      );
      await navigate(page, `${portal}/account#billing`);
      await topUp.waitFor();
      assert.equal(fixture.creates, 0);
      // A fast client clock must not suppress an unexpired server quote.
      await button(t("Review top-up", "Yüklemeyi incele")).click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("button.primary").press("Enter");
      const link = page.getByRole("link", {
        name: t("Continue to test checkout", "Deneme ödemesine devam et"),
      });
      await link.waitFor();
      assert.equal(await link.getAttribute("href"), `https://checkout.invalid/${fixture.session}`);
      await page.evaluate(() => window.dispatchEvent(new Event("private-usage")));
      await page.getByRole("heading", { name: t("Unverified", "Doğrulanamadı") }).waitFor();
      assert(await link.isVisible());
      assert(await button(t("Check payment status", "Ödeme durumunu kontrol et")).isEnabled());
      await fits();
      await reload(page);
      await link.waitFor();
      assert.equal(fixture.creates, 1);
      assert.equal(await service.routed.ingest(fixture.event(), Date.now()), "paid");
      // The paid usage sequence triggers a billing read that can disable the receipt button.
      await waitForBillingRead(() =>
        button(t("Check payment status", "Ödeme durumunu kontrol et")).click(),
      );
      await button(t("Open receipt", "Makbuzu aç")).click();
      await waitForBillingRead(refreshBilling);
      await dialog.waitFor();
      const [pdf] = await Promise.all([
        page.waitForEvent("download"),
        button(t("Download document", "Belgeyi indir")).click(),
      ]);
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
    const recipientDraft = page.locator(".profile-fields input[name=recipient]");
    const priorName = await recipientDraft.inputValue();
    await recipientDraft.fill("Example Draft");
    page.once("dialog", (dialog) => dialog.dismiss());
    await button(t("Explore plans", "Planları incele")).click();
    assert.equal(await recipientDraft.inputValue(), "Example Draft");
    await recipientDraft.fill(priorName);
    assert.equal(await page.locator('[data-unsaved="true"]').count(), 0);
    const rechargeAmount = page.locator("#auto-cents");
    await rechargeAmount.fill(t("10.07", "10,07"));
    await waitForBillingRead(() => button(t("Türkçe", "English")).click());
    assert.equal(await rechargeAmount.inputValue(), t("10,07", "10.07"));
    await waitForBillingRead(() => button(t("English", "Türkçe")).click());
    assert.equal(await rechargeAmount.inputValue(), t("10.07", "10,07"));
    await rechargeAmount.fill("");
    assert.equal(await page.locator('[data-unsaved="true"]').count(), 0);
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
    await verifyRechargeErrors(page, button, t, enable);
    rates.taxBps = 0;
    await waitForBillingRead(refreshBilling);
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
    await reload(page);
    await page
      .getByText(t(/Verify your account before changing/, /Ödeme ayarlarını değiştirmek/))
      .waitFor();
    const topUp = button(t("Review top-up", "Yüklemeyi incele"));
    assert((await button(enable).isDisabled()) && (await topUp.isDisabled()));
    await root`update identity.member set sharing='clear',revision=revision+1 where scope=${scope}`;
    await reload(page);
    await topUp.waitFor();
    delivery.checkoutOffline = true;
    await topUp.click();
    await page.getByText(t(/Showing the last details/, /Son bilgiler gösteriliyor/)).waitFor();
    await page.getByText(t(/Auto-recharge unverified/, /Otomatik yükleme doğrulanamadı/)).waitFor();
    assert((await topUp.isDisabled()) && (await page.locator("#billing-history").isVisible()));
    delivery.checkoutOffline = false;
    await button(t("Refresh status", "Durumu yenile")).click();
    await page
      .getByText(t(/Showing the last details/, /Son bilgiler gösteriliyor/))
      .waitFor({ state: "hidden" });
    const display = page.locator(".commerce > .row select").first();
    const choose = async (code) => {
      await waitForBillingRead(() => display.selectOption(code));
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
    await waitForBillingRead(() => button(t("English", "Türkçe")).click());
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
    await page.getByRole("heading", { name: t("Payment pending", "Ödeme beklemede") }).waitFor();
    await page
      .getByRole("status")
      .filter({ hasText: t("Wait for confirmation", "Sonuç kesinleşene kadar") })
      .waitFor();
    await reload(page);
    await button(t("Check payment status", "Ödeme durumunu kontrol et")).waitFor();
    assert.equal(rail.sent.size, 1);
    const id = [...rail.sent.keys()][0];
    assert(typeof id === "string" && id.length > 0);
    rail.event(id, "paid", Date.now());

    await button(t("Check payment status", "Ödeme durumunu kontrol et")).tap();
    const receiptButton = button(t("Open receipt", "Makbuzu aç"));
    await receiptButton.waitFor();
    const description = await receiptButton.evaluate(
      (el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
    );
    assert(description?.includes(id.slice(-6)) && description.includes("USD"));
    assert.equal(
      await page.locator(".order-actions").filter({ has: receiptButton }).locator("button").count(),
      2,
    );
    await verifyDetailRetry(page, button, t, id, "document");
    await verifyDetailRetry(page, button, t, id, "return");
    await service.deliver(scope);
    const notice = rail.notices.get(`${scope}/${id}`);
    assert.equal(rail.sent.get(id).total, 1000);
    // An unavailable deep link followed by an unavailable fallback read has
    // no cached data. Retrying the detail and loading history are distinct.
    const accountPath = "**/private/v1/account";
    for (const kind of ["document", "return"]) {
      const commands = [];
      let offline = true;
      const outage = (route) => {
        const command = route.request().postDataJSON()?.command;
        if (!command || (!commands.length && command.kind !== kind)) return route.fallback();
        commands.push(command);
        if (offline) return route.fulfill({ status: 503, json: { error: "unavailable" } });
        return route.fallback();
      };
      await page.route(accountPath, outage);
      try {
        const url = kind === "document" ? notice.link : `${portal}/account#refund=${id}`;
        await navigate(page, url);
        const retry = button(
          kind === "document"
            ? t("Try opening the document again", "Belgeyi yeniden açmayı dene")
            : t("Try opening the refund again", "İadeyi yeniden açmayı dene"),
        );
        await retry.waitFor();
        const history = button(t("Load payment history", "Ödeme geçmişini yükle"));
        await history.waitFor();
        assert.equal(
          await button(t("Check payment status", "Ödeme durumunu kontrol et")).count(),
          0,
        );
        assert.equal(
          await page.getByText(t(/Showing the last details/, /Son bilgiler gösteriliyor/)).count(),
          0,
        );
        assert.deepEqual(commands, [{ kind, order: id }, { kind: "read" }]);
        offline = false;
        // A successful background refresh restores the rows, not the requested detail.
        if (width === 320) {
          await waitForBillingRead(refreshBilling);
          assert.deepEqual(commands[2], { kind: "read" });
          assert(await retry.isVisible());
          assert(await button(t("Go to payment history", "Ödeme geçmişine git")).isVisible());
        }
        if (tr === (kind === "document")) {
          await retry.press("Enter");
          await dialog.waitFor();
          assert.deepEqual(commands.at(-1), { kind, order: id });
          await page.keyboard.press("Escape");
          await dialog.waitFor({ state: "hidden" });
        } else {
          const go = button(t("Go to payment history", "Ödeme geçmişine git"));
          await (width === 320 ? go : history).press("Enter");
          await page.waitForFunction(() => document.activeElement?.id === "billing-history");
          assert.deepEqual(commands.at(-1), { kind: "read" });
          assert.equal(await dialog.count(), 0);
        }
        assert.equal(await retry.count(), 0);
        assert.equal(commands.length, width === 320 && tr === (kind === "document") ? 4 : 3);
      } finally {
        await page.unroute(accountPath, outage);
      }
    }
    // Put the real order behind a full first page. Detail replies carry the
    // newest rows but reopening or refreshing the request must retain its page.
    {
      const prior = await waitForBillingRead(refreshBilling);
      const row = prior.history.find((item) => item.order === id);
      assert(row?.claim);
      const recent = {
        ...prior,
        history: Array.from({ length: 8 }, () => ({
          ...row,
          order: crypto.randomUUID(),
          claim: undefined,
        })),
        next: 9,
      };
      const reads = [];
      const pages = (route) => {
        const command = route.request().postDataJSON()?.command;
        if (command?.kind === "read") {
          reads.push(command.before);
          return route.fulfill({ json: command.before === 9 ? prior : recent });
        }
        if (command?.kind === "return" && command.order === id)
          return route.fulfill({ json: { ...recent, request: row.claim } });
        return route.fallback();
      };
      await page.route(accountPath, pages);
      try {
        await waitForBillingRead(refreshBilling);
        const filter = page.locator("#billing-history-filter");
        const payments = page.locator(".billing-history li.checkout-row");
        await filter.selectOption("subscription");
        assert.equal(await payments.count(), 0);
        await filter.selectOption("manual");
        assert.equal(await payments.count(), 8);
        await waitForBillingRead(() => button(t("Older payments", "Önceki işlemler")).click());
        assert.equal(reads.at(-1), 9);
        const target = page.locator(`#return-${id}`);
        await target.press("Enter");
        await dialog.waitFor();
        await Promise.all([
          page.waitForResponse(
            (r) =>
              r.url().endsWith("/private/v1/account") &&
              r.request().postDataJSON()?.command?.kind === "return",
          ),
          refreshBilling(),
        ]);
        await dialog.getByRole("button", { name: t("Close", "Kapat"), exact: true }).click();
        await page.waitForFunction((id) => document.activeElement?.id === `return-${id}`, id);
        await waitForBillingRead(refreshBilling);
        assert.equal(reads.at(-1), 9);
        await waitForBillingRead(() => button(t("Latest payments", "En yeni işlemler")).click());
        assert.equal(reads.at(-1), undefined);
        assert.equal(await target.count(), 0);
      } finally {
        await page.unroute(accountPath, pages);
      }
      await waitForBillingRead(refreshBilling);
    }
    await page.locator("input[name=recipient]").fill("New Example");
    await saveProfile();
    await page.getByText(t("Profile saved.", "Profil kaydedildi."), { exact: true }).waitFor();
    assert.equal(notice.language, t("en", "tr"));
    await navigate(page, `${portal}/account#receipt=invalid`);
    await page.getByText(t(/Could not open the document/, /Belge açılamadı/)).waitFor();
    assert.equal(await button(t("Refresh status", "Durumu yenile")).count(), 0);
    await button(t("Go to payment history", "Ödeme geçmişine git")).press("Enter");
    assert(await focused(page.locator("#billing-history")));
    assert.equal(new URL(page.url()).hash, "#billing");
    await navigate(page, notice.link);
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
    const refundHelp = t(
      "Refund amounts are calculated in USD. The local amount is an estimate and may vary with your bank’s exchange rate.",
      "İade tutarı USD olarak hesaplanır. Yerel para birimindeki tutar yaklaşıktır ve bankanızın uyguladığı döviz kuruna göre değişebilir.",
    );
    const purchaseHelp = t(
      "You’ll be charged in USD. The local amount is an estimate and may vary with your bank’s exchange rate.",
      "Ödeme USD olarak alınır. Yerel para birimindeki tutar yaklaşıktır ve bankanızın uyguladığı döviz kuruna göre değişebilir.",
    );
    const checkRateHelp = async (price, expected, interaction) => {
      const control = price.getByRole("button", {
        name: t("Exchange rate information", "Kur bilgisi"),
      });
      if (interaction === "tap") await control.tap();
      else if (interaction === "hover") await control.hover();
      else await control.focus();
      const tip = price.getByRole("tooltip");
      await tip.waitFor();
      assert.equal(await tip.innerText(), expected);
      assert.equal(await control.getAttribute("aria-describedby"), await tip.getAttribute("id"));
      assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
      await page.keyboard.press("Escape");
      await tip.waitFor({ state: "hidden" });
      assert(await dialog.isVisible());
    };
    const amount = dialog.locator(".money").first();
    await page.locator(`#return-${id}`).click();
    await dialog.getByText(t("Refund preview", "İade önizlemesi")).waitFor();
    await checkRateHelp(amount, refundHelp, width === 320 ? "tap" : "hover");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await button(t("Explore plans", "Planları incele")).click();
    await campaignJourney(page, tr, delivery, offers, reload, rates, id);
    await button(t("Annual", "Yıllık")).tap();
    await button(offers.annual).click();
    const plusTier = page
      .locator(".comparison article")
      .filter({ has: page.locator("#option-Plus") });
    assert.match(await plusTier.locator(".annual-saving").innerText(), /16[,.]67/);
    assert.match(await plusTier.locator(".annual-total").innerText(), /40[,.]00/);
    assert.match(await plusTier.locator(".annual-price s").innerText(), /240[,.]00/);
    const windowFilter = page.locator("#plan-window-filter");
    const options = page.locator(".comparison [id^='option-']");
    await windowFilter.selectOption("week");
    assert.deepEqual(await options.allTextContents(), ["Max"]);
    const annual = button(t("Annual", "Yıllık"));
    const offerCode = page.getByLabel(t("Offer code", "Kampanya kodu"), { exact: true });
    await choose("USD");
    assert.equal(await annual.getAttribute("aria-pressed"), "true");
    assert.equal(await offerCode.inputValue(), offers.annual);
    await waitForBillingRead(() => button(t("Türkçe", "English")).click());
    assert.equal(await button(t("Yıllık", "Annual")).getAttribute("aria-pressed"), "true");
    await waitForBillingRead(() => button(t("English", "Türkçe")).click());
    await choose("TRY");
    assert.equal(await annual.getAttribute("aria-pressed"), "true");
    assert.equal(await offerCode.inputValue(), offers.annual);
    assert.equal(await windowFilter.inputValue(), "week");
    assert.deepEqual(await options.allTextContents(), ["Max"]);
    await windowFilter.selectOption("all");
    await fits();
    const review = button(t("Review Plus", "Plus planını incele"));
    await review.focus();
    await review.press("Enter");
    await dialog.waitFor();
    await checkRateHelp(amount, purchaseHelp, "focus");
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
    assert.equal(await offerCode.inputValue(), offers.annual);
    await review.tap();
    await dialog.locator("button.primary").press("Enter");
    await pending.waitFor();
    const order = [...rail.sent.keys()][2];
    assert(typeof order === "string" && order.length > 0);
    assert.equal(rail.sent.get(order).total, 20000);
    rail.event(order, "paid", Date.now());
    await verifyInventory();
    // The worker can finish without a browser status request.
    await service.poll(scope, order);
    await page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
    await page.locator(".owner").getByText(/Plus/).waitFor();
    assert.equal(await offerCode.inputValue(), "");
    await page.getByText(t(/Next renewal ·/, /Sonraki yenileme ·/)).waitFor();
    assert.equal(await annual.getAttribute("aria-pressed"), "false");
    await windowFilter.selectOption("five");
    assert.deepEqual(await options.allTextContents(), ["Ultra", "Max"]);
    await windowFilter.selectOption("week");
    assert.deepEqual(await options.allTextContents(), ["Max"]);
    await windowFilter.selectOption("all");
    assert.equal(await options.count(), 5);
    const upgrade = button(t("Review upgrade · Pro · Annual", "Yükseltmeyi incele · Pro · Yıllık"));
    await button(t("Annual", "Yıllık")).tap();
    const waitPreview = Promise.withResolvers();
    delivery.waitPreview = waitPreview;
    try {
      await upgrade.click();
      await page
        .locator("button[aria-pressed=true]:disabled")
        .filter({ hasText: t("Annual", "Yıllık") })
        .waitFor();
      assert(await button(t("Monthly", "Aylık")).isDisabled());
    } finally {
      waitPreview.resolve();
      delivery.waitPreview = undefined;
    }
    await dialog.getByText(t("Transfer credit", "Aktarılan değer")).waitFor();
    await dialog
      .getByText(t("Pay the annual price upfront.", "Yıllık tutar peşin ödenir."), { exact: false })
      .waitFor();
    await dialog.getByText(t("List price", "Liste fiyatı")).waitFor();
    await dialog
      .getByText(t(/Next monthly reset if paid now/, /Şimdi ödenirse sonraki aylık/))
      .waitFor();
    await fits();
    await dialog.getByRole("button", { name: t("Close", "Kapat"), exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    delivery.verificationHold = true;
    const held = t(
      /Renewal on hold until account verification/,
      /Hesap doğrulanana kadar yenileme beklemede/,
    );
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.getByText(held).waitFor();
    assert(await button(t("Cancel renewal", "Yenilemeyi kapat")).isEnabled());
    for (const name of [
      t("Billing", "Faturalandırma"),
      t("Usage", "Kullanım"),
      t("Plans", "Planlar"),
    ]) {
      if (width === 320) await button(t("Menu", "Menü")).click();
      await button(name).click();
      await page.getByText(held).waitFor();
      assert.equal(await page.getByText(t(/Next renewal ·/, /Sonraki yenileme ·/)).count(), 0);
    }
    delivery.verificationHold = false;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.getByText(t(/Next renewal ·/, /Sonraki yenileme ·/)).waitFor();
    await verifyRenewalLabels({ page, button, t, width, refreshBilling, waitForBillingRead });
    await button(t("Cancel renewal", "Yenilemeyi kapat")).click();
    await button(t("Confirm cancellation", "İptali onayla")).click();
    await page
      .getByText(t(/Renewal cancelled.*Access ends/, /Yenileme iptal edildi.*Erişim sonu/))
      .waitFor();
    await button(t("Resume renewal", "İptali geri al")).tap();
    await button(t("Confirm renewal", "Yenilemeyi onayla")).click();
    await button(t("Cancel renewal", "Yenilemeyi kapat")).waitFor();
    await button(t("Manage billing", "Ödemeleri yönet")).click();
    await button(t("Open invoice", "Faturayı aç")).waitFor();
    await verifyPaidInventory(readAccount);
    await service.deliver(scope);
    await navigate(page, rail.notices.get(`${scope}/${order}`).link);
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
    {
      await navigate(page, `${portal}/account#refund=invalid`);
      await page.getByText(t(/Could not open this refund/, /Bu iade talebi açılamadı/)).waitFor();
      await button(t("Go to payment history", "Ödeme geçmişine git")).click();
      assert(await focused(page.locator("#billing-history")));
      await reviewFromSupport({ page, button, t, width, root, scope, order, fits });
      await dialog.getByText(t("Refund preview", "İade önizlemesi")).waitFor();
      await dialog.getByText(email, { exact: false }).waitFor();
      await dialog.getByText(t(/Current plan · Plus/, /Mevcut plan · Plus/)).waitFor();
      const dates = dialog.locator("#refund-dates small");
      const deadline = (await dates.innerText()).split(" · ")[1];
      assert(deadline);
      await checkRateHelp(amount, refundHelp, "focus");
      assert.equal(await page.locator("#language-description").count(), 1);
      await fits();
      await dialog.getByRole("button", { name: t("Close", "Kapat"), exact: true }).click();
      await page.waitForFunction((id) => document.activeElement?.id === `return-${id}`, order);
      await page.locator(`#return-${order}`).click();
      assert((await dates.innerText()).endsWith(deadline));
      await checkRateHelp(amount, refundHelp, "focus");
      if (width === 1180) {
        delivery.priorUsage = true;
        await button(t("Confirm refund request", "İade talebini onayla")).click();
        await dialog
          .getByRole("heading", { name: t("Filing date protected", "Başvuru tarihi korundu") })
          .waitFor();
        assert.equal(
          await page.getByText(t("Refund requested.", "İade talebiniz alındı.")).count(),
          0,
        );
      }
      await dialog
        .getByRole("button", { name: t("Confirm refund request", "İade talebini onayla") })
        .click();
      await button(t("Manage request", "Talebi yönet")).click();
      assert.match(await dates.first().innerText(), t(/^Filed · /, /^Başvuru tarihi · /));
      assert.equal(
        await dates.last().innerText(),
        `${t("Original filing deadline", "İlk başvuru için son tarih")} · ${deadline}`,
      );
      assert.equal(await dialog.locator("details[open]").count(), 0);
      await dialog.locator("details summary").press("Enter");
      await dialog
        .locator("details[open] .row")
        .filter({ hasText: /Pro · .*USD/ })
        .first()
        .waitFor();
      await fits();
      await dialog
        .getByRole("button", { name: t("Keep refund request", "İade talebimi koru") })
        .click();
      await page
        .getByText(t(/Plan purchases and auto-recharge/, /Aboneliğiniz incelenirken/))
        .waitFor();
      assert(await button(enable).isDisabled());
      assert(await button(t("Review top-up", "Yüklemeyi incele")).isEnabled());
      await button(t("Explore plans", "Planları incele")).click();
      const scheduled = button(
        t(
          "Review change at renewal · Pro · Monthly",
          "Dönem sonu değişikliğini incele · Pro · Aylık",
        ),
      );
      await scheduled.waitFor();
      assert(await scheduled.isDisabled());
      await button(t("Annual", "Yıllık")).tap();
      assert(await upgrade.isDisabled());
      const sent = rail.sent.size;
      await button(
        t("Compare upgrades · Pro · Annual", "Yükseltmeleri karşılaştır · Pro · Yıllık"),
      ).click();
      await dialog
        .getByRole("heading", { name: t("Refund under review", "İade talebi inceleniyor") })
        .waitFor();
      assert.equal(rail.sent.size, sent);
      await checkRateHelp(amount, refundHelp, width === 320 ? "tap" : "focus");
      await dialog.locator("details summary").click();
      await checkRateHelp(dialog.locator("details .money").first(), purchaseHelp, "focus");
      let withdrawals = 0;
      page.on("request", (request) => {
        if (
          request.url().endsWith("/private/v1/account") &&
          request.postDataJSON()?.command?.kind === "withdraw"
        )
          withdrawals++;
      });
      await dialog
        .getByRole("button", { name: t("Withdraw refund request", "İade talebimi geri çek") })
        .press("Enter");
      const withdraw = button(t("Confirm withdrawal", "Geri çekmeyi onayla"));
      await withdraw.waitFor();
      const consequence = dialog.locator("#withdraw-consequence");
      assert(await focused(consequence));
      await page.keyboard.press("Enter");
      assert(await focused(consequence));
      assert.equal(withdrawals, 0);
      assert((await dates.last().innerText()).endsWith(deadline));
      assert.match(
        await consequence.innerText(),
        t(/cannot reopen it here/, /Bu ekrandan yeniden açamazsınız/),
      );
      await dialog.getByText(t(/No new payment will be made/, /Yeni bir ödeme yapılmaz/)).waitFor();
      await checkRateHelp(amount, refundHelp, width === 320 ? "tap" : "focus");
      await withdraw.press("Enter");
      await page.locator(".owner").getByText(/Plus/).waitFor();
      assert.equal(withdrawals, 1);
      assert.equal(rail.sent.size, sent);
      await navigate(page, rail.notices.get(`${scope}/${order}`).link);
      await dialog.waitFor();
    }
    // A document already displayed must still require a fresh download check.
    await verifyRevocation();
    console.log("Private checkout and authorized document passed", t("en", "tr"), width);
  } finally {
    delete services.checkout;
    await Promise.all([close(), root.end(), account.end(), receipts.end()]);
  }
}

// Save measured lines before navigation. Let Chromium reset the script list for
// each new document so an unloaded version cannot be mapped onto its successor.
async function checkpoint(page) {
  if (!reports) return;
  await collect(page);
  await page.coverage.startJSCoverage();
}
// A receipt link can drop the language query and load a fresh document.
async function navigate(page, url) {
  await checkpoint(page);
  await page.goto(url);
}
async function reload(page) {
  await checkpoint(page);
  await page.reload();
}
async function collect(page) {
  let matched = false;
  for (const entry of await page.coverage.stopJSCoverage()) {
    const script = chunks.get(entry.url);
    if (!script || entry.source === undefined) continue;
    browserLines(covered, entry, script.item, script.root);
    matched = true;
  }
  assert.ok(matched, "No private application script available for coverage");
}
if (reports) {
  writeReport("browser", covered);
}
