// Monotonic probes may have fractional readings. UTC slots require integer milliseconds.
export function readClock(clock: () => number) {
  try {
    const now = clock();
    if (Number.isFinite(now) && now >= 0 && now <= Number.MAX_SAFE_INTEGER) return now;
  } catch {
    // Never expose a clock failure to the health endpoint.
  }
  return Number.NaN;
}

export function readUtc(clock: () => number) {
  const now = readClock(clock);
  return Number.isSafeInteger(now) &&
    Math.floor(now / 60000) * 60000 >= 1000000000 &&
    now <= 9999999999999
    ? now
    : Number.NaN;
}
