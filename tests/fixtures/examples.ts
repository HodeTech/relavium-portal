// Read the reviewed JSON as fixed inputs. Production readers and the policy
// simulator must match these values without generating their own expectations.
import { readFileSync } from "node:fs";
import type {
  envelope,
  message,
  mutation,
  notice,
  orderQuote,
  permissions,
  suspension,
  Traffic,
} from "../../packages/contracts/src/index.ts";

type Body = ReturnType<typeof message.parse>;
type Sample<T = Body> = { version: string; asOf: string; expires: string; body: T };
type Snapshot = ReturnType<typeof permissions.parse>;
type Suspension = ReturnType<typeof suspension.parse>;
type Quote = ReturnType<typeof orderQuote.parse>;
type Payment = Extract<Body, { kind: "payment" }>;

type Unchanged = Extract<Body, { kind: "challenge" | "admission" | "frame" | "usage" | "error" }>;
type PriorRead = Extract<ReturnType<typeof envelope.parse>["body"], { kind: "account" | "lookup" }>;
type Obsolete = { kind: Exclude<Body["kind"], Unchanged["kind"] | PriorRead["kind"]> };

export const original: {
  examples: Sample<Unchanged | PriorRead | Obsolete>[];
  controls: {
    initial: unknown;
    final: unknown;
    changes: ReturnType<typeof mutation.parse>[];
    notifications: ReturnType<typeof notice.parse>[];
    conflict: unknown;
    revokedAfterHold: { reservedAt: number; dispatchAt: number; outcome: string };
  };
  status: {
    traffic: Traffic;
    zero: Traffic;
    missing: string;
    unsupported: unknown;
    withdrawn: unknown;
  };
} = JSON.parse(readFileSync("docs/reference/pilot-1.json", "utf8"));

export const supplement: {
  examples: Sample[];
  suspension: Suspension;
  quotes: Quote[];
  snapshots: { initial: Snapshot; final: Snapshot; afterRefusal: Snapshot };
  payouts: Sample<Extract<Body, { kind: "refund"; state: "approved" }>>[];
  delayed: Sample<Payment>;
  prepayment: { order: unknown; event: Sample<Payment> };
  restorations: { pending: Body; suspension: Suspension; decision: Sample<Body> }[];
  repricing: {
    remainingDays: number;
    monthlyRemainingBps: number;
    unstartedMonths: number;
    transferUSD: string;
    restored: Extract<Body, { kind: "refund"; state: "withdrawn" | "denied" }>;
    quote: Quote;
    order: Extract<Body, { kind: "order" }>;
  }[];
} = JSON.parse(readFileSync("docs/reference/pilot-2.json", "utf8"));

export const fixtures = {
  examples: [
    ...supplement.examples,
    ...original.examples.filter((entry): entry is Sample<Unchanged> =>
      ["challenge", "admission", "frame", "usage", "error"].includes(entry.body.kind),
    ),
  ],
  controls: {
    ...original.controls,
    initial: supplement.snapshots.initial,
    final: supplement.snapshots.final,
    revokedAfterHold: {
      ...original.controls.revokedAfterHold,
      afterRefusal: supplement.snapshots.afterRefusal,
    },
  },
  status: original.status,
};
