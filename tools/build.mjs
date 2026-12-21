// A direct package build uses the same private inputs as a full release, without Turbo.
import { basename } from "node:path";
import { release } from "./releases.mjs";

await release(basename(process.cwd()), true);
