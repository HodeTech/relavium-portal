// Run once at startup and once per interval. The caller owns the private source.
export function reconciliation(
  clock: () => number,
  read: (signal: AbortSignal) => Promise<Uint8Array>,
  compare: (bytes: Uint8Array) => Promise<string>,
  timeout = 5000,
) {
  let due = 0,
    running = false;
  return async function tick() {
    const now = clock();
    if (running || now < due || !Number.isSafeInteger(now)) return "idle";
    running = true;
    due = now + 60_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const stopped = new Promise<undefined>((resolve) =>
        controller.signal.addEventListener("abort", () => resolve(undefined), { once: true }),
      );
      const bytes = await Promise.race([read(controller.signal), stopped]);
      return bytes ? await compare(bytes) : "unavailable";
    } catch {
      return "unavailable";
    } finally {
      clearTimeout(timer);
      running = false;
    }
  };
}
