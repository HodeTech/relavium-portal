import assert from "node:assert/strict";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { environment } from "../tests/environment.ts";
import { verifyOwners, verifySnapshot } from "../tests/fixtures/owners.ts";

// Custodian only. No application roles may run until the recovered writer passes.
const { socket } = environment();
const root = postgres({ host: socket, username: "pilot", database: "postgres", max: 1 });
try {
  const [{ data_directory }] = await root`show data_directory`;
  assert.equal(realpathSync(data_directory), join(realpathSync(socket), "restored"));
  if (process.argv[2] === "tests/accounts.ts") {
    await verifyOwners(root);
    await verifySnapshot(root);
    const [{ ready }] = await root`select exists(select from identity.verification)
    and exists(select from workforce.session)
    and exists(select from identity.session)
    and exists(select from identity."deviceCode" where status='pending' and "userId" is not null)
    and exists(select from identity."deviceCode" where status='approved')
    and (select count(*) from pilot.devices where active)=1
    and not exists(select from pilot.devices d join identity.notice n using(device) where d.active and not n.connected) as ready`;
    assert.ok(ready);
    await root.unsafe(readFileSync("packages/database/restore-access.sql", "utf8")).simple();
    await verifyOwners(root);
  } else if (process.argv[2] === "tests/ledger.ts") {
    await verifyOwners(root);
    await verifySnapshot(root);
    await root.unsafe(readFileSync("packages/database/restore-access.sql", "utf8")).simple();
    await verifyOwners(root);
  } else assert.equal(process.argv[2], "tests/storage.ts");
} finally {
  await root.end();
}
