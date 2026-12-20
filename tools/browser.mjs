import assert from "node:assert/strict";
import { lstatSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, resolve } from "node:path";
import { withChromium } from "./chromium.mjs";

function policyFrom(caddy) {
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
      "Before the next window",
      "Exhausted",
      "Checking a request",
      "No five-hour limit",
      "Active, no usage",
      "Almost exhausted",
    ],
    heading: "Five-hour window",
    percent: ["38%", "0%", "0%", "100%", null, null, "0%", "99.99%"],
    used: "used",
    first: "Starts with your first included request",
    next: "Starts with your next included request",
    pending: "Checking the request status. Wait for confirmation before trying again.",
    reset: "Resets at",
    times: ["Dec 19, 2026, 18:55:00 UTC", "Dec 20, 2026, 02:10:30 UTC"],
    foot: "This sample uses fictional data. No account is connected.",
  },
  tr: {
    portal: ["Paket içi kullanım", "Kişisel alan"],
    admin: ["Kullanım önizlemesi", "Personel önizlemesi"],
    preview: "Çevrimdışı örnek",
    switch: ["English", "en", "Switch to English"],
    label: "Örnek hesap durumu",
    options: [
      "Kullanım sürüyor",
      "İlk istekten önce",
      "Yeni pencereden önce",
      "Limit doldu",
      "İstek kontrol ediliyor",
      "Beş saatlik sınır yok",
      "Etkin, kullanım yok",
      "Limit dolmak üzere",
    ],
    heading: "Beş saatlik pencere",
    percent: ["%38", "%0", "%0", "%100", null, null, "%0", "%99,99"],
    used: "kullanıldı",
    first: "İlk paket içi kullanımınızda başlayacak",
    next: "Sonraki paket içi kullanımınızda başlayacak",
    pending: "İsteğin durumu kontrol ediliyor. Tekrar denemeden önce sonucu bekleyin.",
    reset: "Yenilenme zamanı",
    times: ["19 Ara 2026 18:55:00 UTC", "20 Ara 2026 02:10:30 UTC"],
    foot: "Bu örnekte kurgusal veriler kullanılır. Bağlı bir hesap yok.",
  },
};

async function confirmOrigin(page, name, lang, revision) {
  const t = languages[lang];
  const [heading, area] = t[name];
  const [text, target, action] = t.switch;
  const workspace = name === "portal" ? "Portal" : "Admin";
  assert.equal(await page.locator("html").getAttribute("lang"), lang);
  assert.equal(await page.locator("h1").innerText(), heading, "Wrong rendered preview");
  assert.equal(await page.title(), `Relavium · ${workspace} · ${heading}`);
  assert.equal(await page.locator("main .overline").innerText(), `${area} · ${t.preview}`);
  assert.equal(await page.locator("footer").innerText(), `${t.foot} · ${revision}`);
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
  const until = t.times[index === 7 ? 1 : 0];
  const timed = [0, 3, 6, 7].includes(index);
  const detail = timed ? `${t.reset} ${until}` : { 1: t.first, 2: t.next, 4: t.pending }[index];
  assert.equal(await page.getByRole("combobox").inputValue(), String(index));
  assert.equal(await status.getAttribute("aria-atomic"), "true");
  assert.deepEqual(await status.locator("h2").allTextContents(), index === 5 ? [] : [t.heading]);
  assert.equal(
    await status.locator("span").innerText(),
    index === 5 ? "Plan · Ultra" : "Plan · Plus",
  );
  const paragraphs = [percent && `${percent} ${t.used}`, detail].filter(Boolean);
  assert.deepEqual(await status.locator("p:visible").allTextContents(), paragraphs);
  assert.equal(await status.locator("meter").count(), percent ? 1 : 0);
  if (percent) {
    const meter = status.getByRole("meter", { name: t.heading, exact: true });
    assert.equal(await meter.count(), 1);
    const value = [3800, 0, 0, 10000, null, null, 0, 9999][index];
    assert.deepEqual(await meter.evaluate((node) => [node.min, node.value, node.max]), [
      0,
      value,
      10000,
    ]);
  }
  assert.equal(await status.locator("time").count(), timed ? 1 : 0);
  if (timed) {
    assert.equal(await status.locator("time").innerText(), until);
    const instant = index === 7 ? "2026-12-20T02:10:30Z" : "2026-12-19T18:55:00Z";
    assert.equal(await status.locator("time").getAttribute("datetime"), instant);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

async function exercise(page, name, revision) {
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
    for (let index = 0; index < 8; index++) {
      await page.getByRole("combobox").selectOption({ index });
      await confirmState(page, lang, index);
    }
    await page.getByRole("button").tap();
    await confirmState(page, lang === "tr" ? "en" : "tr", 7);
  }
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

await withChromium(async (browser) => {
  const apps = process.argv[2] === "preview" ? ["portal", "admin"] : ["portal", "admin", "prior"];
  for (const name of apps) {
    if (name === "prior") {
      const home = process.env.HOME;
      assert.ok(home && home === tmpdir() && home === resolve(home));
      assert.match(basename(home), /^portal-[a-zA-Z0-9]{6}$/);
      const dir = lstatSync(home);
      assert.ok(dir.isDirectory() && dir.uid === process.getuid() && (dir.mode & 0o7777) === 0o700);
    }
    const base = name === "prior" ? `${process.env.HOME}/current/` : `apps/${name}/dist/`;
    const manifest = JSON.parse(readFileSync(`${base}artifact.json`, "utf8"));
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
    context.on("page", (popup) => {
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
      if (url.origin !== "https://sample.invalid" || !Object.hasOwn(manifest.files, file)) {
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
    const document = await page.goto("https://sample.invalid");
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    if (name !== "prior") {
      await checkAssets(page, document, loaded, manifest);
    }
    await page.getByRole("heading", { level: 1 }).waitFor();
    if (name === "prior") {
      assert.equal(
        await page.locator("output[data-loaded]").innerText(),
        "absent,first,next,active,active,exhausted,uncertain,Unavailable,Unavailable,Unavailable,Unavailable,Unavailable",
      );
    } else await exercise(page, name, manifest.contract);
    if (name === "portal") {
      // Supply the expected URLs with wrong bytes, independently of the manifest.
      const admin = JSON.parse(readFileSync("apps/admin/dist/artifact.json", "utf8"));
      const script = Object.keys(admin.files).find((file) => file.endsWith(".js"));
      assert.ok(script);
      await page.route("**/*.js", (route) => route.fulfill({ path: `apps/admin/dist/${script}` }));
      await page.reload();
      await page.locator("h1").waitFor();
      await assert.rejects(
        confirmOrigin(page, name, "en", manifest.contract),
        /Wrong rendered preview/,
      );
      await page.route("**/*.js", (route) =>
        route.fulfill({ contentType: "text/javascript", body: "// empty" }),
      );
      await page.reload();
      assert.equal(await page.locator("h1").count(), 0);
      await assert.rejects(page.locator("h1").waitFor({ timeout: 150 }), { name: "TimeoutError" });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log("Browser previews passed in EN and TR");
});
