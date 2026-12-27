// The private host explicitly supplies one family at a time. Neither configuration
// nor an import can start a transport. The outbox owns leases and durable backoff.
type MailJobs = {
  family: "identity" | "billing" | "device";
  deliver(): Promise<boolean>;
  cancel(): Promise<boolean>;
  evidence(): Promise<boolean>;
  poll(): Promise<boolean>;
  health(): Promise<{ validUntil: number; stream: unknown }>;
};

export function scheduleMail(jobs: MailJobs, signal: AbortSignal) {
  signal.throwIfAborted();
  let failures = 0;
  function loop(task: () => Promise<boolean>) {
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      let busy = false;
      try {
        busy = await task();
      } catch {
        failures++;
      }
      if (!signal.aborted)
        timer = setTimeout(
          () => {
            current = tick();
          },
          busy ? 250 : 5000,
        );
    }
    let current = tick();
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    return () => current;
  }
  const delivery = loop(() => jobs.deliver());
  const cancellation = loop(() => jobs.cancel());
  const evidence = loop(() => jobs.evidence());
  const events = loop(() => jobs.poll());
  return {
    family: jobs.family,
    failures: () => failures,
    health: () => jobs.health(),
    drained: () => Promise.all([delivery(), cancellation(), evidence(), events()]),
  };
}
