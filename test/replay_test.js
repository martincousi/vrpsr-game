// Node tests of the replay (engine.js, class Replay). Run: node test/replay_test.js
"use strict";
const path = require("path");
const assert = require("assert");
const V = require(path.join(__dirname, "..", "engine.js"));

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log("PASS", name); }
  catch (e) { fail++; console.log("FAIL", name, "-", e.message); }
}
const json = x => JSON.stringify(x);
const state = g => json([g.t, g.pos, g.score, g.pending, g.servedAt, g.revealed, g.path]);

function randomPlay(inst, seed) {
  const r = V.rng(seed), g = new V.Game(inst);
  while (!g.done) { const a = g.legalActions(); g.step(a[Math.floor(r() * a.length)]); }
  return g;
}
function fresh(inst, actions, k) {           // the game after the first k actions, stepped from scratch
  const g = new V.Game(inst);
  for (let i = 0; i < k; i++) g.step(actions[i]);
  return g;
}

test("replayed NN-WP and NN-WOP action sequences reproduce the baseline scores (engine and recount), all levels, seeds 1-250", () => {
  for (const L of V.LEVELS) for (let s = 1; s <= 250; s++) {
    const inst = V.generateInstance(L, s);
    for (const preempt of [true, false]) {
      const g = V.runPolicy(inst, V.nearestNeighbor(preempt));
      const rp = new V.Replay(inst, g.history), end = rp.seek(rp.length);
      assert.strictEqual(rp.length, L.epochs);
      assert.ok(end.done, "replay not at the end");
      assert.strictEqual(end.score, g.score, `${L.id} seed ${s} preempt ${preempt}`);
      assert.strictEqual(json(end.servedAt), json(g.servedAt));
      assert.strictEqual(json(end.path), json(g.path));
      const rc = V.recomputeScore(inst, rp.actions);
      assert.ok(rc.feasible);
      assert.strictEqual(rc.score, end.score);
    }
  }
});

test("replay of a player's route reproduces its score", () => {
  for (const L of V.LEVELS) for (let s = 1; s <= 10; s++) {
    const inst = V.generateInstance(L, s), g = randomPlay(inst, 500 + s);
    const end = new V.Replay(inst, g.history).seek(Infinity);
    assert.strictEqual(end.score, g.score);
    assert.strictEqual(V.recomputeScore(inst, g.history).score, g.score);
  }
});

test("seeking forward and back gives the same state as stepping from scratch", () => {
  const inst = V.generateInstance(V.LEVELS[2], 5), acts = V.runPolicy(inst, V.nearestNeighbor(true)).history;
  const rp = new V.Replay(inst, acts), r = V.rng(99);
  for (let n = 0; n < 60; n++) {
    const k = Math.floor(r() * (acts.length + 1));
    assert.strictEqual(state(rp.seek(k)), state(fresh(inst, acts, k)), "k=" + k);
    assert.strictEqual(rp.k, k);
  }
});

test("at step k the replay shows exactly the requests with arrival time <= k", () => {
  const inst = V.generateInstance(V.LEVELS[1], 2), acts = V.runPolicy(inst, V.nearestNeighbor(false)).history;
  const rp = new V.Replay(inst, acts);
  for (const k of [0, 1, 100, 374, 748, 749]) {
    const g = rp.seek(k), n = inst.requests.filter(q => q.t <= k).length;
    assert.strictEqual(g.revealed, n);
    g.servedAt.forEach((t, i) => { if (t >= 0) assert.ok(t <= k && i < n); });
    g.pending.forEach(i => assert.ok(i < n && g.servedAt[i] < 0));
  }
});

test("seek clamps to [0, length] and copies the action list", () => {
  const inst = V.generateInstance(V.LEVELS[0], 1), acts = V.runPolicy(inst, V.nearestNeighbor(true)).history;
  const rp = new V.Replay(inst, acts);
  assert.strictEqual(rp.seek(-5).t, 0);
  assert.strictEqual(rp.seek(1e9).t, acts.length);
  assert.strictEqual(rp.seek(NaN).t, 0);
  assert.strictEqual(rp.seek(3.7).t, 3);
  acts.length = 0;                              // changing the source list does not change the replay
  assert.strictEqual(rp.seek(Infinity).t, inst.epochs);
});

test("hand-made toy: replaying NN-WP (U U L L D D R R) step by step", () => {
  const TOY = { size: 5, epochs: 8, depot: [2, 2],
                requests: [{ t: 0, x: 2, y: 4 }, { t: 1, x: 0, y: 2 }, { t: 3, x: 4, y: 2 }, { t: 5, x: 2, y: 0 }] };
  const rp = new V.Replay(TOY, V.runPolicy(TOY, V.nearestNeighbor(true)).history);
  assert.strictEqual(rp.actions.join(""), "UULLDDRR");
  assert.deepStrictEqual([rp.seek(2).score, rp.game.pos], [1, [2, 4]]);
  assert.deepStrictEqual([rp.seek(4).score, rp.game.pos], [1, [0, 4]]);
  assert.deepStrictEqual([rp.seek(6).score, rp.game.pos], [2, [0, 2]]);
  assert.deepStrictEqual([rp.seek(1).score, rp.game.revealed], [0, 2]);
  assert.strictEqual(rp.seek(8).score, 2);
});

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
