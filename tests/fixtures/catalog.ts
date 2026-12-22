import { readFileSync } from "node:fs";
export const vectors = readFileSync(new URL("./catalog.ndjson", import.meta.url), "utf8");
export function row(revision: number) {
  const raw = vectors.split("\n")[revision - 11];
  if (!raw) throw new Error("No such private vector");
  return new TextEncoder().encode(raw);
}
