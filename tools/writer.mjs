import assert from "node:assert/strict";

// Retain the workspace unless there was no child or clean shutdown is confirmed.
export async function stopWriter(writer, exit, grace = 10000) {
  if (!writer.pid) return;
  writer.kill("SIGINT");
  let immediate = false;
  const fast = setTimeout(() => {
    // PostgreSQL can return zero and remove its PID after immediate shutdown.
    // The cluster still requires crash recovery and cannot seed a cold copy.
    immediate = true;
    writer.kill("SIGQUIT");
  }, grace);
  let deadline;
  try {
    const [code] = await Promise.race([
      exit,
      new Promise((_, reject) => {
        deadline = setTimeout(() => {
          writer.kill("SIGKILL");
          writer.stderr.destroy();
          writer.unref();
          reject(new Error("Writer exit uncertain. Retain the isolated directory."));
        }, grace * 2);
      }),
    ]);
    assert.ok(!immediate && code === 0, "Unclean database stop");
  } finally {
    clearTimeout(fast);
    clearTimeout(deadline);
  }
}
