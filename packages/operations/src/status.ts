import type { Minute } from "./metrics.ts";

type Evidence = ReturnType<Minute["close"]>["internal"];
type Pair = Readonly<{ first: Evidence; second: Evidence }>;
const iso = (milliseconds: number) => new Date(milliseconds).toISOString().replace(".000Z", "Z");

// Local incident rehearsal only. No browser receives either
// credential or a diagnostic. Separate authorities can revoke their seats independently.
export function incidentReview(
  start: number,
  samples: readonly [Pair, Pair],
  gateway: "operational" | "down" | "unknown",
  investigate: (seat: symbol) => boolean,
  communicate: (seat: symbol) => boolean,
) {
  const evidence = structuredClone(samples);
  const observed = start + 120000;
  let published: number | undefined;
  let work: { begins: string; ends: string } | undefined;
  return {
    inspect(seat: symbol) {
      return investigate(seat) ? structuredClone(evidence) : undefined;
    },
    publish(seat: symbol, at: number) {
      if (!communicate(seat) || published !== undefined || !Number.isSafeInteger(at)) return false;
      if (
        at < observed ||
        at >= observed + 180000 ||
        !evidence.every((p) => p.first.health === "down")
      )
        return false;
      published = at;
      return true;
    },
    schedule(seat: symbol, begins: number, ends: number) {
      if (
        !communicate(seat) ||
        work ||
        !Number.isSafeInteger(begins) ||
        !Number.isSafeInteger(ends) ||
        begins <= observed ||
        ends <= begins ||
        ends > observed + 7 * 86400000
      )
        return false;
      work = { begins: iso(begins), ends: iso(ends) };
      return true;
    },
    read(at: number) {
      // A separately observed healthy gateway can coexist with a model interruption.
      // Keep the observed states separate from editorial decisions.
      const fresh = Number.isSafeInteger(at) && at >= observed && at < observed + 180000;
      const state = (key: keyof Pair) => {
        const latest = evidence[1][key].health;
        return fresh && evidence[0][key].health === latest ? latest : "unknown";
      };
      const issued = fresh && published !== undefined && at >= published ? published : undefined;
      return {
        observed: iso(observed),
        components: {
          entry: fresh ? gateway : "unknown",
          billing: "unknown",
          first: state("first"),
          second: state("second"),
        },
        ...(issued === undefined
          ? {}
          : {
              incident: { component: "first", stage: "investigating", published: iso(issued) },
              next: iso(issued + 1800000),
            }),
        ...(work && fresh ? { maintenance: { component: "entry", ...work } } : {}),
      };
    },
  };
}
