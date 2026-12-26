// One controlled tick per personal scope. Expiry must run even without a browser read.
export async function serviceDue(
  scope: string,
  jobs: {
    renew(scope: string): Promise<string | undefined>;
    reminder(scope: string): Promise<boolean>;
    deliver(scope: string): Promise<number>;
  },
) {
  const order = await jobs.renew(scope);
  const reminded = await jobs.reminder(scope);
  const delivered = await jobs.deliver(scope);
  return { order, reminded, delivered };
}
