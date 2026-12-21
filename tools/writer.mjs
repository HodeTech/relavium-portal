import assert from "node:assert/strict";

// The real database is launched as the leader of its own detached group.
export function writerGroup(pid, signal) {
  assert.ok(Number.isSafeInteger(pid) && pid > 1);
  try {
    process.kill(-pid, signal);
    return true;
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
    return false;
  }
}

// Retain the workspace unless there was no child or clean shutdown is confirmed.
export async function stopWriter(writer, exit, group, grace = 10000) {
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
          try {
            group(writer.pid, "SIGKILL");
          } catch (error) {
            reject(error);
          }
          writer.stderr.destroy();
          writer.unref();
          reject(new Error("Writer exit uncertain. Retain the isolated directory."));
        }, grace * 2);
      }),
    ]);
    if (group(writer.pid, 0)) {
      group(writer.pid, "SIGKILL");
      throw new Error("Writer descendants remained after shutdown");
    }
    assert.ok(!immediate && code === 0, "Unclean database stop");
  } finally {
    clearTimeout(fast);
    clearTimeout(deadline);
  }
}
