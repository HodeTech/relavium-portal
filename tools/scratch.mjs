import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

// Own one detached process group at a time. Stop it before cleaning up its workspace.
export function children(env) {
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  let interrupted = false;
  let cancel;
  function stop() {
    interrupted = true;
    process.exitCode = 1;
    cancel?.();
  }
  for (const signal of signals) process.on(signal, stop);
  async function run(program, args, options = {}, timeout = 60000) {
    if (interrupted) throw new Error("Interrupted before child startup");
    const child = spawn(program, args, { env, stdio: "inherit", detached: true, ...options });
    let force;
    function stopGroup(signal) {
      if (!child.pid) return;
      try {
        process.kill(-child.pid, signal);
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    }
    cancel = () => {
      if (force) return;
      stopGroup("SIGTERM");
      force = setTimeout(() => stopGroup("SIGKILL"), 3000);
    };
    const deadline = setTimeout(cancel, timeout);
    try {
      // events.once rejects on child errors too, including ENOENT before a PID exists.
      const [code] = await once(child, "exit");
      const name = basename(program);
      if (interrupted) throw new Error(`${name} interrupted`);
      if (force) throw new Error(`${name} timed out after ${timeout} ms`);
      if (code !== 0) throw new Error(`${name} failed with exit code ${code}`);
    } finally {
      clearTimeout(deadline);
      if (force) {
        clearTimeout(force);
        stopGroup("SIGKILL");
      }
      cancel = undefined;
    }
  }

  return {
    run,
    interrupted: () => interrupted,
    dispose() {
      for (const signal of signals) process.off(signal, stop);
    },
  };
}

export async function scratch(prefix, work) {
  const path = mkdtempSync(join(tmpdir(), prefix));
  const group = children({ HOME: path, TMPDIR: path, PATH: "/usr/bin:/bin" });
  try {
    return await work(path, group.run);
  } finally {
    group.dispose();
    rmSync(path, { recursive: true, force: true });
  }
}
