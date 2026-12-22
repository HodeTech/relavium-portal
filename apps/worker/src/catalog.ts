// Run once at startup and once per interval. The caller owns the private source.
export function reconciliation(
  clock: () => number,
  read: () => Promise<Uint8Array>,
  compare: (bytes: Uint8Array) => Promise<string>,
) {
  let due = 0,
    running = false;
  return async function tick() {
    const now = clock();
    if (running || now < due || !Number.isSafeInteger(now)) return "idle";
    running = true;
    try {
      return await compare(await read());
    } catch {
      return "unavailable";
    } finally {
      due = clock() + 60_000;
      running = false;
    }
  };
}
