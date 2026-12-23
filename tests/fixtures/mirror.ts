import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { isAbsolute, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { environment } from "../environment.ts";
export async function mirror(dir?: string) {
  if (!dir) {
    const map = new Map<string, string>();
    return {
      get: async (k: string) => map.get(k) ?? null,
      set: async (k: string, v: string) => {
        map.set(k, v);
      },
      replace: async (k: string, before: string, next: string) => {
        if (map.get(k) !== before) return false;
        map.set(k, next);
        return true;
      },
      clear: () => map.clear(),
      close: async () => {},
    };
  }
  assert.ok(isAbsolute(dir));
  const cwd = environment().socket;
  const socket = join(cwd, "r.sock");
  const server = join(dir, "redis-server"),
    cli = join(dir, "redis-cli");
  const run = (file: string, ...args: string[]) =>
    execFileSync(file, args, {
      cwd,
      timeout: 2000,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  assert.match(run(server, "--version"), /v=7\.2\.17 /);
  assert.match(run(cli, "--version"), /7\.2\.17$/);
  const child = spawn(
    server,
    [
      "--port",
      "0",
      "--unixsocket",
      socket,
      "--unixsocketperm",
      "700",
      "--appendonly",
      "no",
      "--save",
      "",
      "--daemonize",
      "no",
    ],
    { cwd, stdio: "ignore" },
  );
  const exit = once(child, "exit");
  const close = async () => {
    child.kill("SIGTERM");
    await exit;
  };
  const redis = (...args: string[]) => run(cli, "-s", socket, "--raw", ...args);
  try {
    for (let i = 0; i < 100; i++) {
      try {
        if (redis("PING") === "PONG") break;
      } catch {}
      await sleep(20);
    }
    assert.equal(redis("PING"), "PONG");
    return {
      get: async (k: string) => redis("GET", k) || null,
      set: async (k: string, v: string) => {
        assert.equal(redis("SET", k, v), "OK");
      },
      replace: async (k: string, before: string, next: string) =>
        redis(
          "EVAL",
          "if redis.call('get',KEYS[1]) == ARGV[1] then redis.call('set',KEYS[1],ARGV[2]); return 1 end return 0",
          "1",
          k,
          before,
          next,
        ) === "1",
      clear: () => assert.equal(redis("FLUSHDB"), "OK"),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
