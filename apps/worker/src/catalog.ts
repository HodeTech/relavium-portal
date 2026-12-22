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
    if (running) return "idle";
    running = true;
    const controller = new AbortController();
    const stopped = Promise.withResolvers<undefined>();
    const cancel = () => {
      stopped.resolve(undefined);
      controller.abort();
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const now = clock();
      if (stop?.aborted) return "idle";
      if (now < due || !Number.isSafeInteger(now)) return "idle";
      due = now + 60_000;
      stop?.addEventListener("abort", cancel, { once: true });
      timer = setTimeout(cancel, timeout);
      const signal = controller.signal;

      const bytes = await Promise.race([read(signal), stopped.promise]);
      if (!bytes || signal.aborted) return "unavailable";
      const result = await Promise.race([compare(bytes, signal), stopped.promise]);
      return signal.aborted ? "unavailable" : (result ?? "unavailable");
    } catch {
      return "unavailable";
    } finally {
      clearTimeout(timer);
      stop?.removeEventListener("abort", cancel);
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
