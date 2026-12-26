import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

// Give Chromium a separate home even when a probe runs outside the launcher.
export async function withChromium(check) {
  // Keep Node's launcher profile local to this process when starting Chrome.
  if (process.argv.includes("--measure") || process.argv.includes("measure"))
    delete process.env.NODE_V8_COVERAGE;
  const home = mkdtempSync(join(tmpdir(), "portal-browser-"));
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  let browser;
  let interrupted = false;
  function stop() {
    interrupted = true;
    process.exitCode = 1;
    void browser?.close().catch(() => {
      process.exitCode = 1;
    });
  }
  for (const signal of signals) process.on(signal, stop);
  try {
    browser = await chromium.launch({
      chromiumSandbox: true,
      ...(process.env.PORTAL_BROWSER === "chrome" ? { channel: "chrome" } : {}),
      env: { HOME: home, TMPDIR: home },
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
      // Allow a cold Chrome start on the hosted runner within the 30s probe deadline.
      timeout: 15000,
    });
    if (interrupted) throw new Error("Interrupted during browser launch");
    await check(browser, home);
  } finally {
    try {
      await browser?.close();
    } finally {
      for (const signal of signals) process.off(signal, stop);
      rmSync(home, { recursive: true, force: true });
    }
  }
}
