import { PortalMark } from "@portal/ui";

const paths = {
  dashboard: "M3 10 12 3l9 7v10H3zM9 20v-7h6v7",
  wallet: "M20 8V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h16v12H5a2 2 0 0 1-2-2V6m18 6h-5v4h5",
  settings: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z",
  setup:
    "M14 5a12 12 0 0 1 7-2 12 12 0 0 1-2 7l-8 8-5-5zM9 10H4l-2 4 5 1m7 0v5l-4 2-1-5M5 18l-2 3 3-1M16 8h.1",
  models: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  usage: "M4 19v-6m6 6V5m6 14V9m5 10V3",
  devices: "M3 5h18v13H3zM1 20h22M7 9l2 2-2 2m5 0h4",
  plans: "m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5",
  billing: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M2 10h20M6 15h3",
  account: "M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21a8 6 0 0 1 16 0",
  privacy: "M12 2Q6 5 4 5v7q0 6 8 10 8-4 8-10V5q-2 0-8-3M9 12l2 2 4-5",
  support: "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.1",
  moon: "M20.8 14A9 9 0 0 1 10 3a9 9 0 1 0 10.8 11z",
  sun: "M7 12a5 5 0 1 1 10 0 5 5 0 0 1-10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4",
  language: "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20",
  exit: "M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5",
  down: "m6 9 6 6 6-6",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  box: "m12 2 9 5v10l-9 5-9-5V7l9-5zm-9 5 9 5 9-5M12 12v10M7.5 4.5l9 5",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  next: "m9 6 6 6-6 6",
  menu: "M3 5h18M3 12h18M3 19h18",
  close: "m5 5 14 14M5 19 19 5",
  copy: "M9 9h12v12H9zM15 5V3H3v12h2",
  check: "m4 12 5 5L20 6",
  terminal: "m5 6 6 6-6 6m8 0h6",
  refresh: "M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6m6 5a9 9 0 0 1-16 4l-2-3m0 6v-6h6",
  calendar: "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  activity: "M2 12h5l3-9 4 18 3-9h5",
  clock: "M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M12 7v5l3 2",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2",
  receipt: "M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2zM9 10h6m-6 4h4",
};
export type SymbolName = keyof typeof paths;
export function Icon({ name, size = 18 }: Readonly<{ name: SymbolName; size?: number }>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Brand() {
  return (
    <div className="wordmark" lang="en">
      <PortalMark />
      <span>
        Relavium <span>Access</span>
      </span>
    </div>
  );
}
