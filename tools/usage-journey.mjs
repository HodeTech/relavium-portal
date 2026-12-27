import assert from "node:assert/strict";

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
  assert.deepEqual(statuses, [409, 409, 409, 403, 400]);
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
    index: 1,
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
  const totals = {
    ...empty.totals,
    requests: 1,
    attempts: 1,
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
    rows: [row],
    models: [{ model, ...totals }],
    ...(detail
      ? { detail: { operation: detail, attempts: [{ ...row, tokens: { input: 17, output: 4 } }] } }
      : {}),
  };
}

export async function usageJourney({ page, button, t, fits }) {
  const empty = await emptyReport(page, button, t);
  await fits();
  const render = (route) => {
    const query = route.request().postDataJSON();
    if (query.action !== "activity") return route.fallback();
    return route.fulfill({ json: example(empty, query) });
  };
  await page.route(`**${path}`, render);
  try {
    await button(t("Last 30 days", "Son 30 gün")).click();
    const row = page.locator(".activity-line");
    await row.waitFor();
    assert.equal(await page.locator(".activity-bars > div").count(), 30);
    const tokens = t(/Input tokens · 17/, /Girdi belirteçleri · 17/);
    assert.equal(await page.getByText(tokens).count(), 0);
    await fits();
    await row.focus();
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: t("Request details", "İstek ayrıntıları") });
    await sheet.getByText(tokens).waitFor();
    await sheet.getByText(/prior-request/).waitFor();
    await sheet.getByText(t(/Correction applied/, /Uygulanan düzeltme/)).waitFor();
    await fits();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.classList.contains("activity-line"));
  } finally {
    await page.unroute(`**${path}`, render);
  }
}
