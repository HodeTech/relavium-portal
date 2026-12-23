import { ref } from "@portal/contracts";
import { modelId } from "@portal/contracts/catalog";
import { measures } from "@portal/contracts/gateway";
import { z } from "zod";
import { type Attempt, day, exact, open, requireThat, time } from "./model.ts";
import type { meter } from "./store.ts";

const amount = z.int().nonnegative();
const basis = z.strictObject({
  deployment: modelId,
  region: z.enum(["eu", "us"]),
  revision: z.int().positive(),
});
const line = basis.extend({
  operation: ref,
  attempt: ref,
  receipt: ref,
  providerMicroUSD: amount,
  usage: measures,
});
const invoice = basis.extend({
  reference: ref,
  providerMicroUSD: amount,
  precision: z.enum(["microUSD", "cent"]),
});
const batch = z.strictObject({
  scope: z.uuid().toLowerCase(),
  start: time.refine((v) => v % day === 0),
  asOf: time,
  export: ref,
  lines: z.array(line).max(10000),
  invoices: z.array(invoice).max(256),
});
type Basis = z.infer<typeof basis>;
type Finding = {
  reason: "missing" | "conflict" | "pending" | "unexpected" | "invoice" | "aggregate-only";
  reference: string;
  operation?: string;
  attempt?: string;
  maximum?: number;
};
const group = (b: Basis) => [b.deployment, b.region, b.revision].join("/");
function route(a: Attempt): Basis {
  const { deployment, region } = a.request.route;
  return { deployment, region, revision: a.rate.revision };
}
function matches(a: Attempt, l: z.infer<typeof line>) {
  return (
    a.request.operation === l.operation &&
    group(route(a)) === group(l) &&
    a.settlement?.receipt === l.receipt &&
    a.actual?.provider === l.providerMicroUSD &&
    JSON.stringify(a.settlement.actual) === JSON.stringify(l.usage)
  );
}
function compareLine(
  a: Attempt,
  usage: z.infer<typeof line> | undefined,
  source: string,
): Finding | undefined {
  const { operation, attempt } = a.request;
  if (!usage) return { operation, attempt, reference: source, reason: "missing" };
  if (matches(a, usage)) return;
  return { operation, attempt, reference: usage.receipt, reason: "conflict" };
}
function unique<T>(items: T[], key: (item: T) => string) {
  const map = new Map(items.map((item) => [key(item), item]));
  requireThat(map.size === items.length, "duplicate");
  return map;
}
type Invoice = z.infer<typeof invoice>;
function invoicesByRoute(invoices: Invoice[]) {
  unique(invoices, (x) => x.reference);
  const bills = new Map<
    string,
    { references: string[]; precision: Invoice["precision"]; providerMicroUSD: number }
  >();
  for (const invoice of invoices) {
    const key = group(invoice);
    const bill = bills.get(key) ?? {
      references: [],
      precision: invoice.precision,
      providerMicroUSD: 0,
    };
    requireThat(bill.precision === invoice.precision, "precision");
    bill.references.push(invoice.reference);
    bill.providerMicroUSD = exact(bill.providerMicroUSD + invoice.providerMicroUSD);
    bills.set(key, bill);
  }
  return bills;
}
function compareTotals(
  totals: Map<string, number>,
  bills: ReturnType<typeof invoicesByRoute>,
  findings: Finding[],
) {
  const comparisons = [];
  for (const key of new Set([...totals.keys(), ...bills.keys()])) {
    const total = totals.get(key);
    const bill = bills.get(key);
    if (!bill) {
      if (total) findings.push({ reason: "invoice", reference: key });
      continue;
    }
    if (total === undefined) {
      for (const reference of bill.references)
        findings.push({ reason: "aggregate-only", reference });
      continue;
    }
    const expected =
      bill.precision === "cent"
        ? exact(Number(((BigInt(total) + 5000n) / 10000n) * 10000n))
        : total;
    const difference = bill.providerMicroUSD - expected;
    if (difference) findings.push({ reason: "invoice", reference: key });
    comparisons.push({
      key,
      references: bill.references,
      providerMicroUSD: total,
      rounding: expected - total,
      difference,
    });
  }
  return comparisons;
}
// One closed UTC day, one authorized personal scope. The comparison cannot issue
// a charge. Retrieve missing delivery proof through the gateway before rerunning.
export async function nightly(writer: ReturnType<typeof meter>, scope: string, input: unknown) {
  scope = batch.shape.scope.parse(scope);
  const b = batch.parse(input);
  const end = b.start + day;
  requireThat(b.scope === scope && b.asOf >= end, "period");
  const rows = unique(b.lines, (l) => l.attempt);
  unique(b.lines, (l) => l.receipt);
  const bills = invoicesByRoute(b.invoices);
  const book = await writer.inspectAt(scope, b.asOf);
  requireThat(book.at <= b.asOf, "cutoff");
  const findings: Finding[] = [];
  const totals = new Map<string, number>();
  const corrections = [];
  let exposure = 0;
  for (const a of book.attempts.values()) {
    const { operation, attempt } = a.request;
    const id = { operation, attempt };
    if (open(a) && (a.candidate ?? a.reserved) < end) {
      exposure = exact(exposure + a.maximum);
      findings.push({ ...id, reference: b.export, reason: "pending", maximum: a.maximum });
    }
    if (a.candidate === undefined || a.candidate < b.start || a.candidate >= end || !a.actual)
      continue;
    const key = group(route(a));
    totals.set(key, exact((totals.get(key) ?? 0) + a.actual.provider));
    const finding = compareLine(a, rows.get(attempt), b.export);
    if (finding) findings.push(finding);
    rows.delete(attempt);
    for (const p of a.actual.parts) {
      const c = book.corrections.get(`${attempt}/${p.lot}`);
      if (c)
        corrections.push({
          ...id,
          lot: p.lot,
          reference: book.effects.get(`correct/${attempt}/${p.lot}`)?.id,
          restoredTenths: c.total,
        });
    }
  }
  for (const l of rows.values())
    findings.push({
      operation: l.operation,
      attempt: l.attempt,
      reference: l.receipt,
      reason: "unexpected",
    });
  const comparisons = compareTotals(totals, bills, findings);
  return {
    scope,
    start: b.start,
    asOf: b.asOf,
    export: b.export,
    sequence: book.seq,
    exposure,
    comparisons,
    corrections,
    findings,
  };
}
