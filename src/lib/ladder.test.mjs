/**
 * The ladder's wall and window follow the user's rating.
 * Run: `node src/lib/ladder.test.mjs`
 */
import assert from "node:assert/strict";
import { ladderWindow, rungBarHeight, wallFor } from "./dossier.ts";

assert.equal(wallFor(undefined), 1600);
assert.equal(wallFor(null), 1600);
assert.equal(wallFor(1399), 1600);
assert.equal(wallFor(1400), 1700);
assert.equal(wallFor(3400), 3500);
assert.equal(wallFor(3900), 3500);

assert.deepEqual(ladderWindow(wallFor(undefined)), { from: 800, to: 2000 });
assert.deepEqual(ladderWindow(wallFor(800)), { from: 800, to: 2000 });
assert.deepEqual(ladderWindow(wallFor(2400)), { from: 1900, to: 3100 });
assert.deepEqual(ladderWindow(wallFor(3400)), { from: 2300, to: 3500 });

for (const r of [undefined, 800, 1500, 2400, 3400]) {
  const { from, to } = ladderWindow(wallFor(r));
  assert.equal((to - from) / 100 + 1, 13);
}

assert.equal(rungBarHeight(0, 0), 0);
assert.equal(rungBarHeight(5, 0), 0);
assert.equal(rungBarHeight(2, 2), 100);
assert.equal(rungBarHeight(1, 4), 25);
assert.equal(rungBarHeight(0, 4), 0);

console.log("ladder ok");
