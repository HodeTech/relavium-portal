// Run once at startup and once per interval. The caller owns the private source.
export function reconciliation(
  clock: () => number,
  read: (signal: AbortSignal) => Promise<Uint8Array>,
  compare: (bytes: Uint8Array, signal: AbortSignal) => Promise<string>,
  timeout = 5000,
) {
  let due = 0,
    running = false;
  return async function tick(stop?: AbortSignal) {
    if (stop?.aborted) return "idle";
    const now = clock();
    if (running || now < due || !Number.isSafeInteger(now)) return "idle";
    running = true;
    due = now + 60_000;
    const controller = new AbortController();
    const signal = stop ? AbortSignal.any([stop, controller.signal]) : controller.signal;
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const stopped = new Promise<undefined>((resolve) =>
        signal.addEventListener("abort", () => resolve(undefined), { once: true }),
      );
      const bytes = await Promise.race([read(signal), stopped]);
      if (!bytes || signal.aborted) return "unavailable";
      return (await Promise.race([compare(bytes, signal), stopped])) ?? "unavailable";
    } catch {
      return "unavailable";
    } finally {
      clearTimeout(timer);
      running = false;
    }
  };
}

export function scheduleCatalog(
  tick: ReturnType<typeof reconciliation>,
  signal: AbortSignal,
  every: (run: () => Promise<string>) => () => void = (run) => {
    const timer = setInterval(() => void run(), 1000);
    return () => clearInterval(timer);
  },
) {
  signal.throwIfAborted();
  const run = () => tick(signal);
  const cancel = every(run);
  signal.addEventListener("abort", cancel, { once: true });
  return run();
}
