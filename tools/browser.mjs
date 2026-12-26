import assert from "node:assert/strict";
import { lstatSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";
import { build } from "vite";
import { checkBrowser } from "./boundaries.mjs";
import { withChromium } from "./chromium.mjs";
import { browserLines, writeReport } from "./lines.mjs";

function policyFrom(caddy) {
  for (const [port, app] of [
    [18788, "portal"],
    [18789, "admin"],
  ]) {
    const block = `http://:${port} { import preview ${app} }`;
    assert.ok(caddy.replaceAll(/\s+/g, " ").includes(block), "Missing preview import");
  }
  const snippet = caddy.split("(preview) {")[1]?.split("\n}")[0];
  assert.ok(snippet?.includes("Content-Security-Policy"), "Policy outside preview");
  const headers = [...caddy.matchAll(/^[ \t]*Content-Security-Policy "([^"]+)"\s*$/gm)];
  assert.equal(headers.length, 1, "Expected exactly one preview policy");
  const policy = headers[0][1];
  assert.deepEqual(
    policy
      .split(";")
      .map((item) => item.trim())
      .sort(),
    [
      "base-uri 'none'",
      "connect-src 'none'",
      "default-src 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
      "img-src 'self' data:",
      "script-src 'self'",
      "style-src 'self'",
    ],
    "Unexpected preview policy",
  );
  return policy;
}
const caddy = readFileSync("infra/hetzner/Caddyfile", "utf8");
const policy = policyFrom(caddy);
assert.throws(
  () => policyFrom(caddy.replace("import preview admin", "")),
  /Missing preview import/,
);
const loose = caddy.replace("script-src 'self'", "script-src * 'unsafe-inline'");
assert.throws(() => policyFrom(loose), /Unexpected preview policy/);

const languages = {
  en: {
    portal: ["Included usage", "Personal workspace"],
    admin: ["Usage display review", "Staff preview"],
    preview: "Offline sample",
    switch: ["Türkçe", "tr", "Türkçeye geç"],
    label: "Sample account state",
    options: [
      "In progress",
      "Before the first request",
      "Next window not started",
      "Exhausted",
      "Checking a request",
      "No five-hour limit",
      "Active, no usage",
      "Almost exhausted",
      "80% warning",
      "No five-hour limit (Max)",
    ],
    heading: "Five-hour window",
    percent: ["38%", "0%", "0%", "100%", null, null, "0%", "99.99%", "80%", null],
    used: "used",
    absent: "This plan has no five-hour limit. Other plan limits still apply.",
    warning: "You’ve used at least 80% of this window’s allowance.",
    stopped:
      "The limit has been reached. No other funds are available in this sample. Wait for the window to reset.",
    first: "Starts with your first included request",
    next: "Starts with your next included request",
    pending: "Checking the request status. Wait for confirmation before trying again.",
    reset: "Resets at",
    times: [
      "Dec 19, 2026, 10:55:00 GMT-8",
      "Dec 19, 2026, 18:10:30 GMT-8",
      "Jul 19, 2026, 11:55:00 GMT-7",
    ],
    observed: [
      "Dec 19, 2026, 06:00:00 GMT-8",
      "Dec 19, 2026, 13:11:00 GMT-8",
      "Jul 19, 2026, 07:00:00 GMT-7",
    ],
    foot: "This sample uses fictional data. No account is connected.",
  },
  tr: {
    portal: ["Paket içi kullanım", "Kişisel alan"],
    admin: ["Kullanım görünümü incelemesi", "Personel önizlemesi"],
    preview: "Çevrimdışı örnek",
    switch: ["English", "en", "Switch to English"],
    label: "Örnek hesap durumu",
    options: [
      "Kullanım sürüyor",
      "İlk istekten önce",
      "Sonraki pencere başlamadı",
      "Limit doldu",
      "İstek kontrol ediliyor",
      "Beş saatlik sınır yok",
      "Etkin, kullanım yok",
      "Limit dolmak üzere",
      "%80 uyarısı",
      "Beş saatlik sınır yok (Max)",
    ],
    heading: "Beş saatlik pencere",
    percent: ["%38", "%0", "%0", "%100", null, null, "%0", "%99,99", "%80", null],
    used: "kullanıldı",
    absent: "Bu planda beş saatlik kullanım sınırı yok. Diğer plan sınırları geçerli.",
    warning: "Bu penceredeki kullanım hakkınızın en az %80’ini kullandınız.",
    stopped:
      "Sınıra ulaştınız. Bu örnekte kullanılabilecek başka bakiye yok. Pencerenin sıfırlanmasını bekleyin.",
    first: "İlk paket içi kullanımınızda başlayacak",
    next: "Sonraki paket içi kullanımınızda başlayacak",
    pending: "İsteğin durumu kontrol ediliyor. Tekrar denemeden önce sonucu bekleyin.",
    reset: "Pencerenin sıfırlanacağı zaman",
    times: [
      "19 Ara 2026 10:55:00 GMT-8",
      "19 Ara 2026 18:10:30 GMT-8",
      "19 Tem 2026 11:55:00 GMT-7",
    ],
    observed: [
      "19 Ara 2026 06:00:00 GMT-8",
      "19 Ara 2026 13:11:00 GMT-8",
      "19 Tem 2026 07:00:00 GMT-7",
    ],
    foot: "Bu örnekte kurgusal veriler kullanılır. Bağlı bir hesap yok.",
  },
};

async function confirmOrigin(page, name, lang, revision) {
  const t = languages[lang];
  const [heading, area] = t[name];
  const [text, target, action] = t.switch;
  const workspace = name === "portal" ? "Portal" : { en: "Admin", tr: "Yönetim" }[lang];
  assert.equal(await page.locator("html").getAttribute("lang"), lang);
  assert.equal(await page.locator("h1").innerText(), heading, "Wrong rendered preview");
  assert.equal(await page.locator("header strong").innerText(), "Relavium Access");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.equal(await page.title(), `Relavium Access · ${workspace} · ${heading}`);
  assert.equal(await page.locator("main .overline").innerText(), `${area} · ${t.preview}`);
  assert.equal(await page.getByRole("contentinfo").innerText(), `${t.foot} · ${revision}`);
  const button = page.getByRole("button", { name: action, exact: true });
  assert.equal(await button.count(), 1);
  assert.equal(await button.getAttribute("lang"), target);
  assert.equal(await button.innerText(), text);
  const select = page.getByRole("combobox", { name: t.label, exact: true });
  assert.equal(await select.count(), 1);
  assert.deepEqual(await select.locator("option").allTextContents(), t.options);
}

async function confirmFocus(page, tag) {
  const focus = await page.locator(":focus").evaluate((node) => {
    const style = getComputedStyle(node);
    return [
      node.tagName,
      style.outlineStyle,
      style.outlineColor,
      style.outlineWidth,
      style.outlineOffset,
      style.fontSize,
    ];
  });
  assert.deepEqual(focus, [tag, "solid", "rgb(35, 87, 215)", "3px", "4px", "16px"]);
}

async function confirmState(page, lang, index) {
  const t = languages[lang];
  const status = page.getByRole("status");
  const percent = t.percent[index];
  const variant = { 7: 1, 8: 2 }[index] ?? 0;
  const until = t.times[variant];
  assert.equal(await page.locator(".timestamp time").innerText(), t.observed[variant]);
  const timed = [0, 3, 6, 7, 8].includes(index);
  const warning = { 3: t.stopped, 7: t.warning, 8: t.warning }[index];
  assert.equal(
    await page.locator(".timestamp time").getAttribute("datetime"),
    ["2026-12-19T14:00:00Z", "2026-12-19T21:11:00Z", "2026-07-19T14:00:00Z"][variant],
  );
  const detail = timed
    ? `${t.reset} ${until}`
    : { 1: t.first, 2: t.next, 4: t.pending, 5: t.absent, 9: t.absent }[index];
  assert.equal(await page.getByRole("combobox").inputValue(), String(index));
  assert.equal(await status.getAttribute("aria-atomic"), "true");
  assert.deepEqual(
    await status.locator("h2").allTextContents(),
    [5, 9].includes(index) ? [] : [t.heading],
  );
  assert.equal(
    await status.locator("span").innerText(),
    "Plan · " +
      ["Plus", "Free", "One", "Pro", "Plus", "Ultra", "Plus", "Plus", "Plus", "Max"][index],
  );
  const paragraphs = [percent && `${percent} ${t.used}`, warning, detail].filter(Boolean);
  assert.deepEqual(await status.locator("p:visible").allTextContents(), paragraphs);
  assert.equal(await status.locator("meter").count(), percent ? 1 : 0);
  if (percent) {
    const meter = status.getByRole("meter", { name: t.heading, exact: true });
    assert.equal(await meter.count(), 1);
    const value = [38, 0, 0, 100, null, null, 0, 99.99, 80, null][index];
    assert.equal(await meter.getAttribute("aria-valuetext"), `${percent} ${t.used}`);
    const cdp = await page.context().newCDPSession(page);
    try {
      const { nodes } = await cdp.send("Accessibility.getFullAXTree");
      const node = nodes.find((item) => item.role.value === "meter");
      assert.equal(node?.name.value, t.heading);
      const attrs = Object.fromEntries(node.properties.map((p) => [p.name, p.value.value]));
      // Native Chromium meters leave valuetext empty. Check the exposed description.
      assert.equal(node.description?.value, `${percent} ${t.used}`);
      assert.equal(attrs.valuemin, 0);
      assert.equal(attrs.valuemax, 100);
      assert.ok(Math.abs(node.value.value - value) < 0.001);
    } finally {
      await cdp.detach();
    }
    assert.deepEqual(await meter.evaluate((node) => [node.min, node.value, node.max]), [
      0,
      value,
      100,
    ]);
  }
  assert.equal(await status.locator("time").count(), timed ? 1 : 0);
  if (timed) {
    assert.equal(await status.locator("time").innerText(), until);
    const instant = ["2026-12-19T18:55:00Z", "2026-12-20T02:10:30Z", "2026-07-19T18:55:00Z"][
      variant
    ];
    assert.equal(await status.locator("time").getAttribute("datetime"), instant);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

async function checkLargeText(page, lang) {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const selection = page.locator(".selection");
  for (const index of [2, 9]) {
    await page.getByRole("combobox").selectOption({ index });
    await selection.waitFor({ state: "visible" });
    assert.equal(await selection.innerText(), languages[lang].options[index]);
    assert.ok(
      await selection.evaluate(
        (node) =>
          node.scrollWidth <= node.clientWidth &&
          node.scrollHeight <= node.clientHeight &&
          document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
}

async function forcedContrast(page) {
  assert.ok(await page.evaluate(() => matchMedia("(forced-colors: active)").matches));
  const styles = await page
    .locator("h1, .metric, .warning, .timestamp, footer")
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const style = getComputedStyle(node);
        let parent = node;
        while (
          parent &&
          getComputedStyle(parent).backgroundColor.endsWith(", 0)") &&
          getComputedStyle(parent).backgroundColor.startsWith("rgba(")
        )
          parent = parent.parentElement;
        const background = parent ? getComputedStyle(parent).backgroundColor : "rgb(255, 255, 255)";
        return [style.color, background, style.visibility, style.opacity, style.forcedColorAdjust];
      }),
    );
  assert.equal(styles.length, 5);
  const luminance = (color) => {
    const channels = color.match(/\d+/g).map(Number);
    assert.equal(channels.length, 3, color);
    const [r, g, b] = channels
      .map((n) => n / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const [text, background, visibility, opacity, adjust] of styles) {
    assert.deepEqual([visibility, opacity, adjust], ["visible", "1", "auto"]);
    const a = luminance(text),
      b = luminance(background);
    assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, "Insufficient contrast");
  }
}

async function exercise(page, name, revision, coverage) {
  await confirmOrigin(page, name, "en", revision);
  await confirmState(page, "en", 0);
  await page.keyboard.press("Tab");
  await confirmFocus(page, "BUTTON");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Switch to English" }).waitFor();
  await page.keyboard.press("Tab");
  await confirmFocus(page, "SELECT");
  await page.keyboard.press("e");
  await confirmState(page, "tr", 6);
  for (const lang of ["tr", "en"]) {
    await confirmOrigin(page, name, lang, revision);
    for (let index = 0; index < 10; index++) {
      await page.getByRole("combobox").selectOption({ index });
      await confirmState(page, lang, index);
    }
    await checkLargeText(page, lang);
    await page.getByRole("combobox").selectOption({ index: 7 });
    await page.getByRole("button").tap();
    await confirmState(page, lang === "tr" ? "en" : "tr", 7);
  }
  await coverage?.checkpoint();
  await page.reload();
  await page.getByRole("heading", { level: 1 }).waitFor();
  await confirmOrigin(page, name, "tr", revision);
  await page.emulateMedia({ forcedColors: "active" });
  await page.getByRole("combobox").selectOption({ index: 7 });
  await confirmState(page, "tr", 7);
  await forcedContrast(page);
  const warning = page.locator(".warning");
  await warning.evaluate((node) => {
    node.style.opacity = "0";
  });
  await assert.rejects(forcedContrast(page), assert.AssertionError);
  await warning.evaluate((node) => node.style.removeProperty("opacity"));
  await page.emulateMedia({ forcedColors: "none" });
  // These mutations must each fail independently on the rendered Turkish sample.
  const meter = page.locator("meter");
  await meter.evaluate((node) => node.removeAttribute("aria-label"));
  await assert.rejects(confirmState(page, "tr", 7), assert.AssertionError);
  await meter.evaluate(
    (node, label) => node.setAttribute("aria-label", label),
    languages.tr.heading,
  );
  await confirmState(page, "tr", 7);
  await page.locator("small").evaluate((node) => {
    node.textContent = "used";
  });
  await assert.rejects(confirmState(page, "tr", 7), assert.AssertionError);
}

async function checkAssets(page, document, loaded, manifest) {
  assert.equal(document.headers()["content-security-policy"], policy);
  assert.deepEqual(loaded, new Set(Object.keys(manifest.files)));
  for (const { selector, attribute, suffix } of [
    { selector: "script[type=module][src]", attribute: "src", suffix: ".js" },
    { selector: "link[rel=stylesheet][href]", attribute: "href", suffix: ".css" },
  ]) {
    const asset = Object.keys(manifest.files).find((path) => path.endsWith(suffix));
    assert.ok(asset);
    assert.equal(await page.locator(selector).getAttribute(attribute), `/${asset}`);
  }
  assert.equal(await page.locator("script").count(), 1);
  assert.equal(await page.locator("link").count(), 1);
  assert.equal(await page.locator("script").textContent(), "");
}

function previewDirectory(name) {
  if (name !== "prior") return `apps/${name}/dist/`;
  const home = process.env.HOME;
  assert.ok(home && home === tmpdir() && home === resolve(home));
  assert.match(basename(home), /^portal-[a-zA-Z0-9]{6}$/);
  const dir = lstatSync(home);
  assert.ok(dir.isDirectory() && dir.uid === process.getuid() && (dir.mode & 0o7777) === 0o700);
  return `${home}/current/`;
}

async function previewOnly(page, origin, base, manifest) {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const file = url.pathname.slice(1) || "index.html";
    return url.origin === origin && Object.hasOwn(manifest.files, file)
      ? route.fulfill({ path: base + file, headers: { "content-security-policy": policy } })
      : route.abort();
  });
  return errors;
}

async function checkDisabledScript(browser, origin, base, manifest) {
  const noScript = await browser.newPage({ javaScriptEnabled: false, offline: true });
  const errors = await previewOnly(noScript, origin, base, manifest);
  const disabled = await noScript.goto(origin);
  assert.equal(disabled.headers()["content-security-policy"], policy);
  assert.deepEqual(errors, []);
  assert.match(await noScript.getByRole("alert").innerText(), /Enable JavaScript.*JavaScript’i/);
  await noScript.close();
}

async function checkLocalTime(browser, origin, name, base, manifest) {
  const local = await browser.newPage({
    timezoneId: "Europe/Istanbul",
    offline: true,
    serviceWorkers: "block",
  });
  const errors = await previewOnly(local, origin, base, manifest);
  await local.route("**/*.css", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await local.goto(`${origin}/?lang=tr`);
  await local.locator("h1").waitFor();
  await confirmOrigin(local, name, "tr", manifest.contract);
  assert.equal(await local.locator("#loading, noscript").count(), 0);
  for (const [index, at, until] of [
    [7, "20 Ara 2026 00:11:00 GMT+3", "20 Ara 2026 05:10:30 GMT+3"],
    [8, "19 Tem 2026 17:00:00 GMT+3", "19 Tem 2026 21:55:00 GMT+3"],
  ]) {
    await local.getByRole("combobox").selectOption({ index });
    assert.equal(await local.locator(".timestamp time").innerText(), at);
    assert.equal(await local.locator("[role=status] time").innerText(), until);
  }
  assert.deepEqual(errors, []);
  await local.close();
}

// Rebuild the map in memory. Only count the script if Chromium actually
// executed the exact bytes generated by this build. Never ship a map.
async function previewCoverage(page, name) {
  const root = resolve("apps", name);
  const { output } = await build({
    root,
    configFile: false,
    envDir: false,
    envPrefix: [],
    publicDir: false,
    logLevel: "error",
    css: { postcss: { plugins: [] } },
    build: { write: false, sourcemap: "hidden" },
    plugins: [
      {
        name: "browser-scope",
        moduleParsed({ id }) {
          checkBrowser(id, root);
        },
      },
    ],
  });
  const chunk = output.find((part) => part.type === "chunk");
  const files = new Map();
  async function collect() {
    const entries = await page.coverage.stopJSCoverage();
    const script = entries.find((entry) => entry.source === chunk.code);
    assert.ok(script, "Preview script differs from measured source");
    browserLines(files, script, chunk, root);
  }
  await page.coverage.startJSCoverage();
  return {
    async checkpoint() {
      await collect();
      await page.coverage.startJSCoverage();
    },
    async finish() {
      await collect();
      writeReport(name, files);
    },
  };
}
async function checkWrongAsset(page, name, manifest) {
  // Supply the expected URLs with wrong bytes, independently of the manifest.
  const admin = JSON.parse(readFileSync("apps/admin/dist/artifact.json", "utf8"));
  const script = Object.keys(admin.files).find((file) => file.endsWith(".js"));
  assert.ok(script);
  await page.route("**/*.js", (route) => route.fulfill({ path: `apps/admin/dist/${script}` }));
  await page.reload();
  await page.locator("h1").waitFor();
  await assert.rejects(
    confirmOrigin(page, name, "tr", manifest.contract),
    /Wrong rendered preview/,
  );
  await page.route("**/*.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "// empty" }),
  );
  await page.reload();
  assert.equal(await page.locator("h1").count(), 0);
  assert.equal(await page.getByRole("alert").count(), 0);
  assert.match(await page.locator("#loading").innerText(), /reload.*Önizleme yükleniyor/s);
  await assert.rejects(page.locator("h1").waitFor({ timeout: 150 }), { name: "TimeoutError" });
}
async function exerciseApplication(browser, name) {
  const base = previewDirectory(name);
  const manifest = JSON.parse(readFileSync(`${base}artifact.json`, "utf8"));
  // The historical decoder fetches a fixture. It is never a publishable static origin.
  const origin = name === "prior" ? "https://sample.invalid" : `https://${name}.invalid`;
  const context = await browser.newContext({
    offline: true,
    viewport: { width: 320, height: 640 },
    hasTouch: true,
    serviceWorkers: "block",
    timezoneId: "America/Los_Angeles",
  });
  context.setDefaultTimeout(3000);
  const page = await context.newPage();
  const errors = [];
  page.on("popup", (popup) => {
    errors.push("unexpected page");
    void popup.close();
  });
  await context.routeWebSocket("**/*", (socket) => {
    errors.push("unexpected socket");
    return socket.close();
  });
  const loaded = new Set();
  page.on("pageerror", () => errors.push("script"));
  page.on("console", (message) => {
    if (message.type() === "error" || /content security policy/i.test(message.text()))
      errors.push("browser error");
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (name === "prior" && url.href === "https://sample.invalid/snapshot")
      return route.fulfill({
        contentType: "application/json",
        path: `${process.env.HOME}/snapshot`,
      });
    const file = url.pathname.slice(1) || "index.html";
    if (url.origin !== origin || !Object.hasOwn(manifest.files, file)) {
      errors.push("unmapped");
      return route.abort();
    }
    loaded.add(file);
    return route.fulfill({
      path: base + file,
      ...(name !== "prior" && file === "index.html"
        ? { headers: { "content-security-policy": policy } }
        : {}),
    });
  });
  const measure = process.argv[2] === "measure" && name !== "prior";
  const coverage = measure ? await previewCoverage(page, name) : undefined;
  const document = await page.goto(origin);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  if (name !== "prior") {
    await checkAssets(page, document, loaded, manifest);
  }
  await page.getByRole("heading", { level: 1 }).waitFor();
  if (name === "prior") {
    await page.getByText("Starts with your first included request", { exact: true }).waitFor();
    assert.equal(
      await page.locator("output").innerText(),
      "Starts with your first included request",
    );
  } else await exercise(page, name, manifest.contract, coverage);
  await coverage?.finish();
  if (name !== "prior") {
    await checkDisabledScript(browser, origin, base, manifest);
    await checkLocalTime(browser, origin, name, base, manifest);
  }
  if (name === "portal") {
    await checkWrongAsset(page, name, manifest);
  }
  assert.deepEqual(errors, []);
  await context.close();
}
await withChromium(async (browser) => {
  const apps = process.argv[2] === "preview" ? ["portal", "admin"] : ["portal", "admin", "prior"];
  for (const name of apps) {
    await exerciseApplication(browser, name);
  }
  console.log("Browser previews passed in EN and TR");
});
