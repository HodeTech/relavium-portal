// Only the private host can supply payer-bound services. No merchant or network configuration.
type Jobs = {
  claimTick(scope: string): Promise<string | undefined>;
  finishTick(scope: string, token: string, failed: boolean): Promise<void>;
  reconcilePending(scope: string): Promise<string | undefined>;
  renew(scope: string): Promise<string | undefined>;
  reminder(scope: string): Promise<boolean>;
  deliver(scope: string): Promise<number>;
};

export async function serviceDue(scope: string, jobs: Jobs) {
  const token = await jobs.claimTick(scope);
  if (!token) return { skipped: true as const };
  const failures: string[] = [];
  async function attempt<T>(name: string, work: () => Promise<T>) {
    try {
      return await work();
    } catch {
      failures.push(name);
    }
  }
  // An unresolved collection is lookup-only. Delivery of existing notices is independent.
  const status = await attempt("lookup", () => jobs.reconcilePending(scope));
  const order =
    failures.length || status === "review" || status === "pending"
      ? undefined
      : await attempt("renew", () => jobs.renew(scope));
  const reminded = await attempt("reminder", () => jobs.reminder(scope));
  const delivered = await attempt("deliver", () => jobs.deliver(scope));
  await jobs.finishTick(scope, token, failures.length > 0);
  return { order, reminded, delivered, failures, skipped: false as const };
}

// Tenants come from the host's private registry. Each service owns a separate scoped pool.
// Drain an active pass on shutdown. An abandoned claim expires in the database.
export function scheduleSubscriptions(scopes: ReadonlyMap<string, Jobs>, signal: AbortSignal) {
  signal.throwIfAborted();
  let failures = 0;
  async function pass() {
    for (const [scope, jobs] of scopes) {
      if (signal.aborted) break;
      try {
        const result = await serviceDue(scope, jobs);
        if (!result.skipped) failures += result.failures.length;
      } catch {
        failures++;
      }
    }
  }
  let current = pass();
  let timer: ReturnType<typeof setTimeout>;
  function schedule() {
    if (signal.aborted) return;
    timer = setTimeout(() => {
      current = pass();
      void current.then(schedule);
    }, 15000);
  }
  void current.then(schedule);
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  return { drained: () => current, failures: () => failures };
}
