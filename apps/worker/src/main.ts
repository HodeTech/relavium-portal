import { scope } from "@portal/config";
import { notice } from "@portal/contracts";
export function worker(input: unknown) {
  const config = scope(input, "worker");
  return { config, decode: (value: unknown) => notice.parse(value) };
}

export { Exporter, Minute } from "@portal/operations";
