// A local file for design review only. No application server or sign-in service.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build } from "vite";
import { checkBrowser } from "./boundaries.mjs";

const root = resolve("apps/portal");
const { output } = await build({
  root,
  configFile: false,
  envDir: false,
  envPrefix: [],
  publicDir: false,
  logLevel: "error",
  css: { postcss: { plugins: [] } },
  build: { write: false, rolldownOptions: { input: resolve(root, "review/customer.tsx") } },
  plugins: [
    {
      name: "browser-scope",
      moduleParsed({ id }) {
        checkBrowser(id, root);
      },
    },
  ],
});
assert.equal(output.length, 2);
const js = output.find((part) => part.type === "chunk")?.code;
const css = output.find((part) => part.fileName.endsWith(".css"))?.source;
assert.ok(js && typeof css === "string");
assert.doesNotMatch(js, /<\/script/i);
assert.doesNotMatch(css, /<\/style/i);
const hash = (source) => createHash("sha256").update(source).digest("base64");
const file = join(mkdtempSync(join(tmpdir(), "relavium-review-")), "Customer-Portal.html");
writeFileSync(
  file,
  `<!doctype html>
<html lang="tr"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash(js)}'; style-src 'sha256-${hash(css)}'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Relavium Access · Portal</title><style>${css}</style></head>
<body><div id="root"></div><script type="module">${js}</script></body></html>`,
  { mode: 0o600, flag: "wx" },
);
if (process.argv.includes("--check")) {
  const { checkCustomerPreview } = await import("./check-customer-preview.mjs");
  await checkCustomerPreview(file);
}
console.log(file);
