// Synthetic Free activity only. No account, catalog or provider lookup.
import type { ReportDay } from "../src/report.tsx";

export const models = ["Atlas Code", "Nova Mini", "Orion Flash", "Luma Lite"];
const counts = [
  34, 22, 52, 33, 48, 64, 53, 73, 11, 21, 32, 26, 62, 60, 40, 72, 36, 48, 39, 67, 55, 31, 43, 73,
  61, 56, 81, 57, 66, 88,
];

export function history(now: number): ReportDay[] {
  return counts.map((count, i) => {
    const start = new Date(now);
    start.setDate(start.getDate() - counts.length + i + 1);
    start.setHours(0, 0, 0, 0);
    const next = new Date(start);
    next.setDate(next.getDate() + 1);
    // A skipped midnight may have normalized the start to 01:00.
    next.setHours(0, 0, 0, 0);
    const span = Math.min(now, next.getTime()) - start.getTime();
    // Model two busy periods with longer gaps outside them. Keep the
    // existing chronological IDs and the same number of requests per day.
    const gaps = Array.from({ length: count + 1 }, (_, j) => {
      const busy = (j > count * 0.1 && j < count * 0.45) || (j > count * 0.6 && j < count * 0.9);
      return (busy ? 1 : 5) * (1 + ((j * 17 + i) % 7));
    });
    const total = gaps.reduce((sum, gap) => sum + gap, 0);
    let offset = 0;
    const requests = Array.from({ length: count }, (_, j) => {
      offset += gaps[j] ?? 0;
      const seed = i * 71 + j * 31;
      const bucket = (seed * 13 + j * j) % 101;
      const model = sampleModel(bucket, i);
      return {
        id: `rv_${String(i + 1).padStart(2, "0")}${String(j + 1).padStart(3, "0")}`,
        at: start.getTime() + Math.floor((span * offset) / total),
        model,
        duration: 510 + ((seed * 53) % 4230),
        tokens:
          seed % 11 ? { input: 173 + ((seed * 19) % 2850), output: 64 + ((seed * 7) % 940) } : null,
      };
    });
    return { at: start.getTime(), requests };
  });
}

function sampleModel(bucket: number, day: number) {
  if (bucket < 41) return 0;
  if (bucket < 68) return 1;
  return bucket < 88 || day % 5 === 0 ? 2 : 3;
}
