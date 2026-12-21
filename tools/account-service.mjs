import assert from "node:assert/strict";
import postgres from "postgres";
import { lab } from "../tests/fixtures/identity.ts";
import { loadServers } from "./artifacts.mjs";

const [service] = await loadServers();
const db = postgres({ host: process.env.HOME, username: "p_identity", database: "postgres" });
try {
  const { request, offer } = lab(db, service.privateAccounts);
  offer("bob@example.invalid", "two");
  const res = await request({ action: "login", issuer: "github", language: "en" });
  assert.equal(res.status, 200);
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  const view = await request({ action: "view" }, cookie);
  assert.equal(view.status, 200);
  assert.equal((await view.json()).plan, "Free");
  console.log("Built API returned the restored Free account");
} finally {
  await db.end();
}
