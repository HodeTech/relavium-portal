import assert from "node:assert/strict";
import { baselineCatalog } from "../packages/contracts/src/checkout.ts";

const path = "/private/v1/account";

// Exercise the real authenticated reader first. This account completed
// setup via the completion role and has no metered requests yet.
async function emptyReport(page, button, t) {
  const response = page.waitForResponse(
    (r) => r.url().endsWith(path) && r.request().postDataJSON().action === "activity",
  );
  await button(t("Last 7 days", "Son 7 gün")).click();
  const res = await response;
  assert.equal(res.status(), 200);
  assert.equal(res.headers()["cache-control"], "no-store");
  await page
    .getByText(t("No requests in this period.", "Bu dönemde istek yok."), { exact: true })
    .waitFor();
  const query = res.request().postDataJSON();
  assert.equal(query.edges.length, 8);
  const statuses = await page.evaluate(
    async ({ path, query }) => {
      const statuses = [];
      for (const change of [
        { scope: crypto.randomUUID() },
        { revision: query.revision + 1 },
        { sequence: query.sequence + 1 },
        { detail: "missing" },
        { edges: [1, 1] },
      ]) {
        const response = await fetch(path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...query, ...change }),
        });
        statuses.push(response.status);
      }
      return statuses;
    },
    { path, query },
  );
  assert.deepEqual(statuses, [409, 409, 409, 409, 400]);
  return res.json();
}

// Presentation-only history. Gateway tests exercise the same fields with
// journal entries, including failed, pending and asynchronous requests.
function example(empty, query) {
  const { scope, revision, sequence, edges, offset, detail } = query;
  const model = "terra";
  const row = {
    operation: "prior-request",
    plan: "One",
    index: 2,
    at: edges.at(-1) - 1000,
    model,
    funding: "balance",
    kind: "image",
    outcome: "success",
    goodwill: 5,
    promotion: 7,
    purchased: 12,
    corrected: 3,
  };
  const earlier = {
    ...row,
    at: row.at - 100,
    index: 1,
    funding: "included",
    outcome: "failure",
    goodwill: 0,
    promotion: 0,
    purchased: 0,
    corrected: 0,
  };
  const history = [
    row,
    earlier,
    ...Array.from({ length: 7 }, (_, i) => ({
      ...earlier,
      at: earlier.at - i - 1,
      operation: `older-${i}`,
    })),
  ];
  const entry = history.find((r) => r.operation === detail);
  const totals = {
    ...empty.totals,
    requests: 8,
    attempts: 9,
    included: 8,
    goodwill: 5,
    promotion: 7,
    purchased: 12,
    corrected: 3,
  };
  return {
    scope,
    revision,
    sequence,
    edges,
    offset,
    unit: empty.unit,
    totals,
    days: edges
      .slice(0, -1)
      .map((at, i) => ({ at, ...(i === edges.length - 2 ? totals : empty.totals) })),
    rows: history.slice(offset, offset + 8),
    models: [{ model, ...totals }],
    ...(detail
      ? {
          detail: {
            operation: detail,
            attempts:
              detail === row.operation
                ? [earlier, { ...row, tokens: { input: 17123, output: 4 } }]
                : [entry],
          },
        }
      : {}),
  };
}

async function periods(page, button, t, days) {
  const select = async (name) => {
    const [request] = await Promise.all([
      page.waitForRequest((r) => r.url().endsWith(path) && r.postDataJSON()?.action === "activity"),
      button(name).click(),
    ]);
    // The preceding period stays visible until its replacement has arrived.
    await page.locator('.activity[aria-busy="false"] input[type="range"]:enabled').waitFor();
    return request.postDataJSON().edges;
  };
  const selected = await select(t(`Last ${days} days`, `Son ${days} gün`));
  assert.equal(selected.length, days + 1);
  const earlier = await select(t("Earlier", "Önceki dönem"));
  assert.equal(earlier.at(-1), selected[0]);
  assert.equal(earlier.length, selected.length);
  const later = await select(t("Later", "Sonraki dönem"));
  assert.deepEqual(later, selected);
}
async function funding(page, t) {
  await page.locator(".activity summary").click();
  const groups = page.locator(".activity-breakdown");
  const labels = t(
    ["Goodwill", "Promotional", "Purchased"],
    ["Hediye", "Promosyon", "Satın alınan"],
  );
  for (const group of [groups.nth(29), groups.last()]) {
    await group
      .getByText(t("Requests · 8 / Attempts · 9", "İstekler · 8 / Denemeler · 9"))
      .waitFor();
    for (const [i, label] of labels.entries()) {
      const charge = new Intl.NumberFormat(t("en-US", "tr-TR"), {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 7,
      }).format([5, 7, 12][i] / 10000000);
      await group.getByText(`${label} · ${charge}`, { exact: true }).waitFor();
    }
  }
}

export async function usageJourney({ page, button, t, fits, openMenu }) {
  const empty = await emptyReport(page, button, t);
  await fits();
  let loseDetail = false;
  let hold;
  const attempts = [];
  const render = async (route) => {
    const query = route.request().postDataJSON();
    if (query.action !== "activity") return route.fallback();
    attempts.push(query);
    if (hold) {
      const gate = hold;
      await gate.release.promise;
      if (gate.fail) return route.fulfill({ status: 503, json: { error: "unavailable" } });
    }
    if (query.detail && loseDetail) {
      loseDetail = false;
      return route.fulfill({ status: 503, json: { error: "unavailable" } });
    }
    return route.fulfill({ json: example(empty, query) });
  };
  await page.route(`**${path}`, render);
  try {
    await periods(page, button, t, 7);
    await periods(page, button, t, 30);
    const row = page.locator(".activity-line").first();
    await row.waitFor();
    const day = page.getByRole("slider", { name: t("Inspect day", "Günü incele") });
    await day.press("Home");
    const start = await day.getAttribute("aria-valuetext");
    await day.press("End");
    assert.notEqual(await day.getAttribute("aria-valuetext"), start);
    assert.equal(await day.inputValue(), "29");
    await day.press("Home");
    assert.equal(await day.inputValue(), "0");
    await funding(page, t);
    assert.equal(new Set(await page.locator(".activity-line").allTextContents()).size, 8);
    await button(t("Models in this period", "Dönemdeki modeller")).press("Enter");
    await page.locator("#model-breakdown:focus").waitFor();
    await button(t("Spending settings", "Harcama ayarları")).tap();
    await page.locator("#spending:focus").waitFor();
    assert.equal(await row.isVisible(), false);
    await button(t("Reports", "Raporlar")).press("Enter");
    await page.locator("#report-title:focus").waitFor();
    await row.waitFor();
    assert.equal(await day.inputValue(), "0");
    await button(t("History", "Geçmiş")).press("Enter");
    await page.locator("#request-history:focus").waitFor();
    const bars = page.locator(".activity-bars > div");
    assert.equal(await bars.count(), 30);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    assert(
      await bars.evaluateAll((elements) =>
        elements.every((el) => el.getBoundingClientRect().width > 0),
      ),
    );
    await fits();
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
    const tokens = t(/Input tokens · 17,123/, /Girdi belirteçleri · 17\.123/);
    assert.equal(await page.getByText(tokens).count(), 0);
    await fits();
    await row.focus();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: t("Request details", "İstek ayrıntıları") });
    await sheet.getByText(tokens).waitFor();
    await sheet
      .locator('[aria-current="true"]')
      .getByText(t(/Attempt 2/, /Deneme 2/))
      .waitFor();
    await sheet.getByText(/prior-request/).waitFor();
    await sheet
      .getByText(t(/Debit reduced by correction/, /Kesintiden düşülen düzeltme/))
      .waitFor();
    await fits();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.classList.contains("activity-line"));
    await row.press("Enter");
    await sheet.waitFor();
    await page.goBack();
    await page.locator("#spending:focus").waitFor();
    assert.equal(await page.locator("dialog[open]").count(), 0);
    const limit = page.locator("#daily");
    const draft = t("2.36", "2,36");
    await limit.fill(draft);
    await Promise.all([
      page.waitForResponse(
        (r) => r.url().endsWith(path) && r.request().postDataJSON().action === "view",
      ),
      page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))),
    ]);
    await page.locator("#daily:focus").waitFor();
    assert.equal(await limit.inputValue(), draft);
    await page.goForward();
    await page.locator("#report-title:focus").waitFor();
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.evaluate(() => window.dispatchEvent(new Event("private-usage")));
    await page.locator(".limits meter").first().waitFor({ state: "hidden" });
    await button(t("Spending settings", "Harcama ayarları")).click();
    await button(t("Refresh spending details", "Harcama bilgilerini yenile")).click();
    await limit.waitFor();
    assert.equal(await limit.inputValue(), draft);
    await button(t("Reports", "Raporlar")).click();
    const next = button(t("Next page", "Sonraki sayfa"));
    await next.click();
    await page.getByText(t("Attempts · 9–9 / 9", "Denemeler · 9–9 / 9"), { exact: true }).waitFor();
    await page.locator("#request-history:focus").waitFor();
    await page.keyboard.press("Tab");
    assert(await row.evaluate((el) => el === document.activeElement));
    assert(await next.isDisabled());
    await row.getByText(t(/Failed/, /Başarısız/)).waitFor();
    loseDetail = true;
    await row.press("Enter");
    const retry = button(t("Retry details", "Ayrıntıları yeniden yükle"));
    await retry.waitFor();
    await page.locator("#report-retry:focus").waitFor();
    assert.equal(await row.count(), 0);
    const first = attempts.at(-1);
    await retry.press("Enter");
    await sheet.getByText("older-6", { exact: false }).waitFor();
    await sheet
      .getByText(t("Token counts unavailable", "Belirteç sayıları mevcut değil"))
      .waitFor();
    await page.keyboard.press("Escape");
    assert.deepEqual(attempts.at(-1), first);
    assert.equal(await day.inputValue(), "0");
    await button(t("Previous page", "Önceki sayfa")).click();
    await page.getByText(t("Attempts · 1–8 / 9", "Denemeler · 1–8 / 9"), { exact: true }).waitFor();
    await page.locator("#request-history:focus").waitFor();

    // Verify a hidden report cannot interrupt spending. Hold the refresh on return.
    for (const fail of [false, true]) {
      await button(t("Spending settings", "Harcama ayarları")).click();
      await page
        .getByLabel(t("Monthly fallback limit (USD)", "Aylık otomatik geçiş limiti (USD)"))
        .fill(fail ? "4" : "5");
      await button(t("Update monthly limit", "Aylık limiti değiştir")).click();
      const before = attempts.length;
      hold = { fail, release: Promise.withResolvers() };
      try {
        await button(t("Confirm change", "Değişikliği onayla")).press("Enter");
        await page.locator("#spending:focus").waitFor();
        await page
          .getByText(t("Spending preference saved.", "Harcama ayarı kaydedildi."), { exact: true })
          .waitFor();
        const reports = button(t("Reports", "Raporlar"));
        assert(await reports.isEnabled());
        assert.equal(attempts.length, before);
        assert.equal(await limit.inputValue(), draft);
        await Promise.all([
          page.waitForRequest(
            (r) => r.url().endsWith(path) && r.postDataJSON()?.action === "activity",
          ),
          reports.press("Enter"),
        ]);
        await page.locator("#report-title:focus").waitFor();
      } finally {
        hold.release.resolve();
        hold = undefined;
      }
      await page.locator('.activity[aria-busy="false"]').waitFor();
      assert(await page.locator("#report-title").evaluate((el) => el === document.activeElement));
      if (fail) {
        await button(t("Retry report", "Raporu yeniden yükle")).press("Enter");
        await page.locator("#request-history:focus").waitFor();
      } else await row.waitFor();
      assert.equal(await day.inputValue(), "0");
    }
  } finally {
    await page.unroute(`**${path}`, render);
  }
  await billingRefresh(page, button, t);
  await openMenu(page);
  await button(t("Dashboard", "Genel bakış")).click();
  await inspectDevices(page, button, t, fits);
  await button(t("Open usage report", "Kullanım raporunu aç")).click();
}

async function inspectDevices(page, button, t, fits) {
  const account = await page.evaluate(
    async (path) =>
      (
        await fetch(path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "view" }),
        })
      ).json(),
    path,
  );
  const cursor = crypto.randomUUID();
  const examples = Array.from({ length: 26 }, () => ({
    device: crypto.randomUUID(),
    label: "Same workstation",
    activity: Date.now(),
  }));
  let count = 0;
  const sample = (route) => {
    const query = route.request().postDataJSON();
    if (query.action === "devices" && query.after === cursor)
      return route.fulfill({ json: { devices: examples.slice(20), next: null } });
    return query.action === "view"
      ? route.fulfill({
          json: {
            ...account,
            devices: examples.slice(0, Math.min(count, 20)),
            next: count > 20 ? cursor : null,
          },
        })
      : route.fallback();
  };
  const connections = page.locator(".connections");
  const rows = connections.locator("li");
  await page.route(`**${path}`, sample);
  try {
    for (count of [1, 3, 4, 6, 26, 0]) {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().endsWith(path) && r.request().postDataJSON().action === "view",
        ),
        button(t("Refresh", "Yenile")).click(),
      ]);
      assert.equal(response.status(), 200);
      await page.locator('[aria-busy="false"] .connections').waitFor();
      assert.equal(await rows.count(), Math.min(3, count));
      for (const [index, device] of examples.slice(0, Math.min(count, 3)).entries()) {
        assert(
          (await rows.nth(index).innerText()).includes(device.device.slice(0, 13).toUpperCase()),
        );
      }
      assert.equal(
        await button(t("View all devices", "Tüm cihazları görüntüle")).count(),
        count > 3 ? 1 : 0,
      );
      if (count === 6 || count === 26) {
        await button(t("View all devices", "Tüm cihazları görüntüle")).click();
        if (count === 26) {
          await button(t("Next", "Sonraki")).click();
          await button(t("Previous", "Önceki")).waitFor();
        }
        const search = page.locator(".session-search input");
        await search.fill("unknown");
        assert.equal(await page.locator(".device-list li").count(), 0);
        const ref = examples[count - 4].device.slice(0, 13);
        await search.fill(ref);
        if (count === 26) {
          await Promise.all([
            page.waitForResponse(
              (r) => r.url().endsWith(path) && r.request().postDataJSON().action === "view",
            ),
            page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))),
          ]);
          await button(t("Previous", "Önceki")).waitFor();
          assert.equal(await search.inputValue(), ref);
        }
        assert.equal(await page.locator(".device-list li").count(), 1);
        await search.fill("WORKSTATION");
        assert.equal(await page.locator(".device-list li").count(), 6);
        await page.goBack();
        await connections.waitFor();
      }
      await fits();
    }
  } finally {
    await page.unroute(`**${path}`, sample);
  }
}

// The same owner and ledger can have different billing settings between
// reads. This route is local to this tab and never performs a checkout.
function bill(owner, configured) {
  const {
    scope,
    usage: { sequence, asOf },
  } = owner;
  return {
    version: "checkout-1",
    catalog: baselineCatalog(),
    catalogAsOf: asOf,
    catalogUntil: null,
    scope,
    revision: configured ? 2 : 1,
    effective: asOf,
    sequence,
    armed: configured,
    termPaused: false,
    profileEligible: false,
    canAddMethod: false,
    profile: null,
    currency: "USD",
    rate: 10000,
    taxBps: 0,
    rates: { USD: 10000, EUR: 9500, GBP: 7900, TRY: 330000 },
    methods: [],
    primary: null,
    backup: null,
    renewal: null,
    retryUntil: null,
    recharge: configured ? { threshold: 500, cents: 500, cap: 1000 } : null,
    reason: configured ? "method" : "disabled",
    period: asOf,
    reset: asOf + 86400000,
    committed: 0,
    pending: 0,
    remaining: configured ? 1000 : null,
    dispute: false,
    inFlight: null,
    history: [],
    next: null,
  };
}

async function billingRefresh(page, button, t) {
  const owner = await page.evaluate(async (path) => {
    const result = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "view" }),
    });
    return result.json();
  }, path);
  const refresh = button(t("Refresh", "Yenile"));
  const snapshot = page.locator(".plan-overview");
  const poll = () => page.evaluate(() => window.dispatchEvent(new Event("private-checkout")));
  let configured = false,
    offline = false;
  let reads = 0;
  let advanced = false;
  let paused = false;
  const view = Promise.withResolvers();
  const recovery = Promise.withResolvers();
  const render = async (route) => {
    const query = route.request().postDataJSON();
    if (query.action === "view") {
      if (advanced) await view.promise;
      return route.fulfill({ json: { ...owner, checkoutEnabled: true, followCountry: true } });
    }
    if (query.command?.kind !== "read") return route.fallback();
    reads++;
    if (offline) return route.fulfill({ status: 503, json: { error: "unavailable" } });
    const value = bill(owner, configured);
    if (paused) value.reason = "paused";
    if (advanced) {
      value.sequence++;
      if (reads === 7) await recovery.promise;
    }
    return route.fulfill({ json: value });
  };
  const untrusted = snapshot.getByText(
    t(/Could not verify billing/, /Ödeme ayarları doğrulanamadı/),
  );
  const off = snapshot.getByText(t(/Auto-recharge Off/, /Otomatik yükleme Kapalı/));
  await page.route(`**${path}`, render);
  try {
    await refresh.click();
    await off.waitFor();
    configured = true;
    await poll();
    await snapshot
      .getByText(t(/Auto-recharge Method required/, /Otomatik yükleme Yöntem gerekli/))
      .waitFor();
    configured = false;
    await refresh.click();
    await off.waitFor();
    offline = true;
    await poll();
    await untrusted.waitFor();
    assert.equal(await off.count(), 0);
    assert.equal(reads, 4);
    offline = false;
    await button(t("Retry billing check", "Ödeme kontrolünü tekrarla")).click();
    await off.waitFor();
    assert.equal(reads, 5);

    // Observe both mismatches separately. The account refresh must trigger
    // a new checkout read before the second warning can count as recovery.
    advanced = true;
    const reread = page.waitForRequest(
      (r) => r.url().endsWith(path) && r.postDataJSON()?.action === "view",
    );
    await poll();
    await reread;
    await untrusted.waitFor();
    const checkout = page.waitForRequest(
      (r) => r.url().endsWith(path) && r.postDataJSON()?.command?.kind === "read",
    );
    view.resolve();
    await checkout;
    await snapshot.getByText(t("Checking billing…", "Ödeme bilgileri kontrol ediliyor…")).waitFor();
    recovery.resolve();
    await untrusted.waitFor();
    assert.equal(await off.count(), 0);
    assert.equal(reads, 7);
    advanced = false;
    configured = true;
    paused = true;
    await poll();
    await snapshot.getByText(t(/Auto-recharge Paused/, /Otomatik yükleme Duraklatıldı/)).waitFor();
  } finally {
    view.resolve();
    recovery.resolve();
    await page.unroute(`**${path}`, render);
  }
  await refresh.click();
  await button(t("Manage auto-recharge", "Otomatik yüklemeyi yönet")).waitFor({ state: "hidden" });
}
