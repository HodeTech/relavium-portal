// A fresh process has no cached view of the selected document or its sibling.
import { validate } from "./artifacts.mjs";

const site = validate("current", process.argv[2]);
const admin = validate("admin");
console.log(JSON.stringify({ site, admin }));
