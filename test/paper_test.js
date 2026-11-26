// Node tests of paper.js (the paper's reported averages and this game's NN averages). Run: node test/paper_test.js
"use strict";
const path = require("path");
const assert = require("assert");
const V = require(path.join(__dirname, "..", "engine.js"));
const P = require(path.join(__dirname, "..", "paper.js"));

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log("PASS", name); }
  catch (e) { fail++; console.log("FAIL", name, "-", e.message); }
}

test("one block per paper level, none for the warm-up level", () => {
  assert.deepStrictEqual(Object.keys(P.PAPER).sort(), V.LEVELS.filter(l => l.id !== "warmup").map(l => l.id).sort());
  assert.ok(!("warmup" in P.PAPER) && !("warmup" in P.OURS));
});

test("rows are well formed; NN-WP and NN-WOP rows carry this game's average", () => {
  for (const [id, e] of Object.entries(P.PAPER)) {
    assert.ok(e.source && e.note && e.set);
    for (const [name, v, ours] of e.rows) {
      assert.ok(typeof name === "string" && name.length);
      assert.ok(v === null || (typeof v === "number" && v > 0 && v < 200));
      if (name === "NN-WP" || name === "NN-WOP") assert.strictEqual(ours, name === "NN-WP" ? "nnwp" : "nnwop");
      else assert.strictEqual(ours, null);
    }
    assert.ok(e.rows.some(r => r[0] === "NN-WP") && e.rows.some(r => r[0] === "NN-WOP"), id);
  }
});

test("this game's NN-WP / NN-WOP totals over seeds 1-250 match the engine", () => {
  for (const id of Object.keys(P.PAPER)) {
    const L = V.LEVELS.find(l => l.id === id);
    let wp = 0, wop = 0;
    for (let s = 1; s <= P.OURS.seeds; s++) {
      const inst = V.generateInstance(L, s);
      wp += V.runPolicy(inst, V.nearestNeighbor(true)).score;
      wop += V.runPolicy(inst, V.nearestNeighbor(false)).score;
    }
    assert.deepStrictEqual(P.OURS[id], { nnwp: wp, nnwop: wop }, id);
    console.log(`     ${id}: NN-WP ${(wp / 250).toFixed(1)}, NN-WOP ${(wop / 250).toFixed(1)}`);
  }
});

test("set 4d: Figure 13's labels agree with the text's +51.5% of fine tuning (p. 18), within rounding", () => {
  const r = P.PAPER.set4d.rows, base = r[0][1], tuned = r[1][1];
  const lo = (tuned - 0.05) / (base + 0.05) - 1, hi = (tuned + 0.05) / (base - 0.05) - 1;
  assert.ok(lo <= 0.515 && 0.515 <= hi, `${lo} .. ${hi}`);
});

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
