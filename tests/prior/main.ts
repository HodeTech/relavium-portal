import examples from "../../docs/reference/pilot-1.json";
import { read } from "../../packages/contracts/src/service.ts";

const snapshot = read(examples.examples[1], Date.parse("2026-12-19T14:00:00Z"), "owner-a", [
  "pilot-1",
]);
const output = document.querySelector("output");
if (
  output &&
  typeof snapshot !== "string" &&
  snapshot.kind === "account" &&
  snapshot.short.state === "unopened"
) {
  output.value = "Starts with your first included request";
}
