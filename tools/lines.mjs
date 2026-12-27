import assert from "node:assert/strict";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { SourceMapConsumer } from "source-map-js";

const workspace = /^(?:apps|packages)\/[\w-]+\/src\/(?:[\w-]+\/)*[\w-]+\.tsx?$/;
const tool = /^tools\/[\w-]+\.mjs$/;
// The two public bootstraps are inlined by Vite. Only this exact mount-only
// form may lack a source map. Any added logic requires measured coverage.
export function verifyWorkspace(files, paths, read = readFileSync) {
  for (const path of paths) {
    if (!/^(apps|packages)\/[^/]+\/src\/.*\.tsx?$/.test(path) || path.endsWith(".d.ts")) continue;
    if (files.get(path)?.size) continue;
    const app = /^apps\/(portal|admin)\/src\/main\.tsx$/.exec(path)?.[1];
    assert.ok(app, `Missing workspace coverage for ${path}`);
    assert.equal(
      read(path, "utf8").trim(),
      `import { revision } from "@portal/contracts/revision";
import { mount } from "@portal/ui";

mount("${app}", revision);`,
      `Unmeasured bootstrap changed: ${path}`,
    );
  }
}
export function record(files, path, line, runs) {
  if (!workspace.test(path) && !tool.test(path)) return;
  if (!files.has(path)) files.set(path, new Map());
  const lines = files.get(path);
  assert.ok(Number.isSafeInteger(line) && line > 0 && Number.isSafeInteger(runs) && runs >= 0);
  // LCOV consumers need the union of lines hit, not execution counts across runtimes.
  lines.set(line, Number(runs > 0 || lines.get(line) === 1));
}

export function merge(files, lcov) {
  let path;
  for (const row of lcov.split("\n")) {
    if (row.startsWith("SF:")) path = row.slice(3);
    if (row === "end_of_record") path = undefined;
    if (!row.startsWith("DA:")) continue;
    assert.ok(path);
    const match = /^DA:(\d+),(\d+)$/.exec(row);
    assert.ok(match, "Malformed LCOV line");
    const [, line, runs] = match;
    record(files, path, Number(line), Number(runs));
  }
  assert.equal(path, undefined);
}

export function report(files) {
  const rows = [];
  let total = 0;
  let hit = 0;
  for (const file of [...files.keys()].sort((a, b) => a.localeCompare(b, "en"))) {
    const lines = files.get(file);
    const length = readFileSync(file, "utf8").split("\n").length;
    let covered = 0;
    rows.push(`SF:${file}`);
    for (const [line, runs] of [...lines].sort(([a], [b]) => a - b)) {
      assert.ok(line <= length, `Unmapped line ${file}:${line}`);
      rows.push(`DA:${line},${runs}`);
      covered += runs;
    }
    rows.push(`LF:${lines.size}`, `LH:${covered}`, "end_of_record");
    total += lines.size;
    hit += covered;
  }
  assert.ok(total > 0 && hit > 0, "No lines covered");
  return { lcov: `${rows.join("\n")}\n`, total, hit };
}

// V8 ranges are nested and end-exclusive. The innermost range controls a mapping,
// including zero-count branches inside an executed function.
export function counter(functions) {
  const ranges = functions
    .flatMap((f) => f.ranges)
    .sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  const active = [];
  let next = 0;
  return (offset) => {
    while (next < ranges.length && ranges[next].startOffset <= offset) active.push(ranges[next++]);
    while (active.length && active.at(-1).endOffset <= offset) active.pop();
    return active.at(-1)?.count ?? 0;
  };
}

// Node reports UTF-16 offsets for the untransformed .mjs files. Ignore bundled
// dependencies and transformed TypeScript. Never open a path from the profile.
export function nodeLines(files, entry, file, source) {
  assert.ok(tool.test(file) && entry.url === pathToFileURL(file).href);
  const script = entry.functions[0].ranges[0];
  assert.equal(script.startOffset, 0);
  assert.equal(script.endOffset, source.length, "Node script length mismatch");
  const count = counter(entry.functions);
  let start = 0;
  for (const [index, line] of source.split("\n").entries()) {
    const text = line.trimStart();
    if (text && !text.startsWith("//") && !/^[}\]),;]+$/.test(text))
      record(files, file, index + 1, count(start + line.length - text.length));
    start += line.length + 1;
  }
}

export function writeReport(part, files) {
  const work = tmpdir();
  assert.equal(work, process.env.HOME);
  assert.match(basename(work), /^portal-[A-Za-z0-9]{6}$/);
  const stat = lstatSync(work);
  assert.ok(stat.isDirectory() && stat.uid === process.getuid() && (stat.mode & 0o7777) === 0o700);
  assert.ok(["portal", "admin", "browser", "review"].includes(part));
  writeFileSync(resolve(work, `${part}.lcov`), report(files).lcov, { flag: "wx", mode: 0o600 });
}
const mappings = new WeakMap();
function positions(chunk, root) {
  const rows = [];

  const starts = [0];
  for (const match of chunk.code.matchAll(/\n/g)) starts.push(match.index + 1);
  const map = new SourceMapConsumer(chunk.map);
  map.eachMapping(({ source, originalLine, generatedLine, generatedColumn }) => {
    if (!source || !originalLine) return;
    const file = relative(process.cwd(), resolve(root, "dist", chunk.fileName, "..", source));
    if (workspace.test(file))
      rows.push({ file, line: originalLine, offset: starts[generatedLine - 1] + generatedColumn });
  });
  return rows;
}
export function browserLines(files, entry, chunk, root) {
  assert.ok(entry.source === chunk.code, "Unexpected private script");
  if (!mappings.has(chunk)) mappings.set(chunk, positions(chunk, root));
  const count = counter(entry.functions);
  for (const { file, line, offset } of mappings.get(chunk))
    record(files, file, line, count(offset));
}
