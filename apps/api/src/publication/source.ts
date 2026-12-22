import { createHash } from "node:crypto";
import { candidate } from "@portal/contracts/catalog";

// The reviewed Catalog vectors are the only trust roots of this private exercise.
const rows = new Map<number, string>([
  [11, "9b22a36c216a506fa7f8b2ea0e358ad2898ce45fd524888f8faa09c57b1af9a0"],
  [12, "b6a9089ccb380db4fb5de55dfc7c417c4581d65f433a64ae31b32a38e82a0ed5"],
  [13, "5817d4f6d0d65284054383fc4ddb059264a62a77c1c92f09e4a1e87d762b3de8"],
  [14, "0c58ecc32a7e4ab9b9a386b16ab17404aff4aa6802c27e5721d75e1c7e33d6a1"],
  [15, "c0687869e48cf7c2bb7351507860b2d81fd515a1c28bade969aac79c7967b052"],
  [16, "72080faba5f386595ceffc8c5159520b9c92a142a61eb20050fbc2e08a17cc9c"],
]);
export function verifiedSource(bytes: Uint8Array) {
  if (bytes.byteLength > 65536) return;
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (!Array.from(rows.values()).includes(digest)) return;
  const raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const source = candidate.safeParse(JSON.parse(raw)).data;
  if (!source) return;
  if (JSON.stringify(source) !== raw || rows.get(source.revision) !== digest) return;
  return { source, raw, digest };
}
