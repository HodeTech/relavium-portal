import type { WindowState } from "@portal/contracts";

const interval = {
  interval: "sample",
  start: "2026-12-19T13:55:00Z",
  reset: "2026-12-19T18:55:00Z",
};
export const samples: readonly WindowState[] = [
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
];
export function planFor(sample: WindowState) {
  return sample.state === "absent" ? "ultra" : "plus";
}
