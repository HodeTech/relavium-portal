import type { WindowState } from "@portal/contracts";

const interval = {
  interval: "sample",
  start: "2026-12-19T13:55:00Z",
  reset: "2026-12-19T18:55:00Z",
};
export const samples = [
  { state: "active", ...interval, usedBps: 3800 },
  { state: "unopened", next: "first", usedBps: 0 },
  { state: "unopened", next: "next", usedBps: 0 },
  { state: "exhausted", ...interval, usedBps: 10000 },
  { state: "uncertain", operation: "sample", attempt: "sample", candidate: interval.start },
  { state: "absent" },
  { state: "active", ...interval, usedBps: 0 },
  {
    state: "active",
    ...interval,
    usedBps: 9999,
    start: "2026-12-19T21:10:30Z",
    reset: "2026-12-20T02:10:30Z",
  },
  {
    state: "active",
    interval: "summer",
    start: "2026-07-19T13:55:00Z",
    reset: "2026-07-19T18:55:00Z",
    usedBps: 8000,
  },
  { state: "absent" },
] as const satisfies readonly WindowState[];
export const plans = [
  "Plus",
  "Free",
  "One",
  "Pro",
  "Plus",
  "Ultra",
  "Plus",
  "Plus",
  "Plus",
  "Max",
] as const;
export function asOf(sample: WindowState) {
  if (sample.state === "active" && sample.interval === "summer") return "2026-07-19T14:00:00Z";
  return sample.state === "active" && sample.start > interval.start
    ? "2026-12-19T21:11:00Z"
    : "2026-12-19T14:00:00Z";
}
