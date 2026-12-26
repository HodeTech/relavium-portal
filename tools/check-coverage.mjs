import assert from "node:assert/strict";
import { resolve } from "node:path";
import { browserLines, counter, merge, report } from "./lines.mjs";

const sources = new Map();
const file = "apps/api/src/main.ts";
merge(sources, `SF:${file}\nDA:1,0\nDA:2,1\nend_of_record\n`);
merge(sources, `SF:${file}\nDA:1,3\nDA:2,0\nDA:3,0\nend_of_record\n`);
merge(
  sources,
  "SF:tests/stack.ts\nDA:1,1\nend_of_record\nSF:apps/api/dist/main.js\nDA:2,1\nend_of_record\n",
);
assert.deepEqual(report(sources), {
  lcov: `SF:${file}\nDA:1,1\nDA:2,1\nDA:3,0\nLF:3\nLH:2\nend_of_record\n`,
  total: 3,
  hit: 2,
});
for (const sample of [
  "DA:1,1",
  `SF:${file}\nDA:1,1`,
  `SF:${file}\nDA:2,-1\nend_of_record`,
  `SF:${file}\nDA:0,0\nend_of_record`,
])
  assert.throws(() => merge(new Map(), sample));
assert.throws(() => report(new Map()), /No lines/);
assert.throws(() => report(new Map([[file, new Map([[1000000, 1]])]])), /Unmapped/);
const functions = [
  {
    ranges: [
      { startOffset: 0, endOffset: 8, count: 1 },
      { startOffset: 2, endOffset: 6, count: 0 },
      { startOffset: 3, endOffset: 4, count: 2 },
    ],
  },
];
const at = counter(functions);
assert.deepEqual(
  Array.from({ length: 9 }, (_, i) => at(i)),
  [1, 1, 0, 2, 0, 0, 1, 1, 0],
);
const chunk = {
  code: "a\nb",
  fileName: "assets/test.js",
  map: {
    version: 3,
    sources: ["../../src/private.tsx"],
    names: [],
    mappings: "AAAA;AACA",
  },
};
const browser = new Map();
const preview = "apps/portal/src/private.tsx";
browserLines(browser, { source: chunk.code, functions }, chunk, resolve("apps/portal"));
assert.deepEqual(
  [...browser.get(preview)],
  [
    [1, 1],
    [2, 0],
  ],
);
// The reloaded document executes only the other line. Both hits must survive.
const reloaded = [{ ranges: [{ startOffset: 2, endOffset: 3, count: 1 }] }];
browserLines(browser, { source: chunk.code, functions: reloaded }, chunk, resolve("apps/portal"));
assert.deepEqual([...browser.get(preview).values()], [1, 1]);
assert.throws(
  () => browserLines(browser, { source: "stale", functions }, chunk, resolve("apps/portal")),
  /Unexpected private script/,
);
console.log("Coverage merge, invalid reports and browser source mapping passed");
