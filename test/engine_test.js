// Node tests of the VRPSR game engine. Run: node test/engine_test.js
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

// A random legal player driven by its own seeded generator.
function randomPlay(inst, seed) {
  const r = V.rng(seed), g = new V.Game(inst);
  while (!g.done) {
    const a = g.legalActions();
    assert.ok(a.length > 0, "no legal action before the end");
    g.step(a[Math.floor(r() * a.length)]);
  }
  return g;
}

// Hand-made 5 x 5 instance, 8 epochs, depot at (2, 2).
const TOY = {
  level: "toy", seed: 0, size: 5, epochs: 8, depot: [2, 2],
  requests: [{ t: 0, x: 2, y: 4 }, { t: 1, x: 0, y: 2 }, { t: 3, x: 4, y: 2 }, { t: 5, x: 2, y: 0 }],
};

test("same level and seed give the same instance; different seeds differ", () => {
  for (const L of V.LEVELS) {
    const a = V.generateInstance(L, 7), b = V.generateInstance(L, 7), c = V.generateInstance(L, 8);
    assert.strictEqual(json(a), json(b));
    assert.notStrictEqual(json(a.requests), json(c.requests));
  }
});

test("instances: requests inside the area, sorted by arrival time, arrival in [0, epochs)", () => {
  for (const L of V.LEVELS) for (let s = 1; s <= 20; s++) {
    const inst = V.generateInstance(L, s);
    inst.requests.forEach((q, k) => {
      assert.ok(q.x >= 0 && q.y >= 0 && q.x < L.size && q.y < L.size);
      assert.ok(q.t >= 0 && q.t < L.epochs);
      if (k) assert.ok(inst.requests[k - 1].t <= q.t);
    });
  }
});

test("mean number of requests over 250 seeds is close to the expected number", () => {
  for (const L of V.LEVELS) {
    let n = 0;
    for (let s = 1; s <= 250; s++) n += V.generateInstance(L, s).requests.length;
    const m = n / 250, se = Math.sqrt(L.expected / 250);
    assert.ok(Math.abs(m - L.expected) < 4 * se, `${L.id}: mean ${m.toFixed(2)} vs ${L.expected}`);
  }
});

test("same instance and same actions give the same game (determinism)", () => {
  const inst = V.generateInstance(V.LEVELS[1], 3);
  const g1 = randomPlay(inst, 11), g2 = randomPlay(inst, 11);
  assert.strictEqual(json(g1.history), json(g2.history));
  assert.strictEqual(g1.score, g2.score);
  assert.strictEqual(json(g1.servedAt), json(g2.servedAt));
});

test("legality: random play stays in the area, never runs out of time, ends at the depot", () => {
  for (const L of V.LEVELS) for (let s = 1; s <= 10; s++) {
    const inst = V.generateInstance(L, s), g = randomPlay(inst, 100 + s);
    assert.strictEqual(g.history.length, L.epochs);
    assert.strictEqual(json(g.pos), json(inst.depot));
    g.path.forEach(([x, y], k) => {
      assert.ok(x >= 0 && y >= 0 && x < L.size && y < L.size);
      assert.ok(V.manhattan([x, y], inst.depot) <= L.epochs - k);
    });
    assert.deepStrictEqual(g.legalActions(), []);
  }
});

test("legality: illegal actions throw and leave the state unchanged", () => {
  const g = new V.Game(TOY);
  assert.throws(() => g.step("X"));
  assert.strictEqual(g.t, 0);
  ["L", "L"].forEach(a => g.step(a));           // (0, 2), t = 2
  assert.throws(() => g.step("L"));             // off the area
  assert.strictEqual(g.t, 2);
  assert.strictEqual(json(g.pos), json([0, 2]));
});

test("score equals an independent recount from the action history", () => {
  for (const L of V.LEVELS) for (let s = 1; s <= 10; s++) {
    const inst = V.generateInstance(L, s);
    const games = [randomPlay(inst, s), V.runPolicy(inst, V.nearestNeighbor(true)),
                   V.runPolicy(inst, V.nearestNeighbor(false))];
    for (const g of games) {
      const rc = V.recomputeScore(inst, g.history);
      assert.ok(rc.feasible, "recount says infeasible");
      assert.strictEqual(rc.score, g.score, `${L.id} seed ${s}`);
      assert.strictEqual(g.servedAt.filter(x => x >= 0).length, g.score);
    }
  }
});

test("scripted toy game: U U D D L L R R serves 2 (hand-checked)", () => {
  const g = new V.Game(TOY);
  assert.deepStrictEqual(g.pending, [0]);                       // request 0 visible at t = 0
  g.step("U"); assert.deepStrictEqual(g.pending, [0, 1]);       // t = 1, (2, 3): request 1 appears
  g.step("U"); assert.strictEqual(g.servedAt[0], 2);            // t = 2, (2, 4): request 0 served
  g.step("D"); g.step("D");                                     // t = 4, depot; request 2 appeared at t = 3
  assert.deepStrictEqual(g.pending, [1, 2]);
  g.step("L"); g.step("L");                                     // t = 6, (0, 2): request 1 served
  assert.strictEqual(g.servedAt[1], 6);
  assert.deepStrictEqual(g.legalActions(), ["R"]);              // 2 steps left, 2 from the depot
  assert.strictEqual(g.canServe(2), false);
  assert.strictEqual(g.canServe(3), false);
  g.step("R"); g.step("R");
  assert.ok(g.done);
  assert.strictEqual(g.score, 2);
  assert.deepStrictEqual(g.servedAt, [2, 6, -1, -1]);
  assert.deepStrictEqual(V.recomputeScore(TOY, g.history), { score: 2, feasible: true });
});

test("scripted toy game: NN-WP plays U U L L D D R R and serves 2 (hand-checked)", () => {
  const g = V.runPolicy(TOY, V.nearestNeighbor(true));
  assert.strictEqual(g.history.join(""), "UULLDDRR");
  assert.strictEqual(g.score, 2);
});

test("a request appearing on the vehicle's pixel is served at once", () => {
  const inst = { size: 3, epochs: 4, depot: [1, 1], requests: [{ t: 0, x: 1, y: 1 }, { t: 2, x: 1, y: 1 }] };
  const g = new V.Game(inst);
  assert.strictEqual(g.score, 1);
  g.step("W"); g.step("W");
  assert.strictEqual(g.score, 2);
});

// Reference check, not a pass/fail criterion of the rules: the paper (Figures 5 and 9) reports NN-WP 23.5 and
// NN-WOP 23.1 on set 1, NN-WP 59.0 and NN-WOP 60.5 on set 3, each over 250 simulated instances.
test("nearest-neighbour baselines over 250 seeds (printed for comparison with the paper)", () => {
  for (const id of ["set1", "set3"]) {
    const L = V.LEVELS.find(l => l.id === id);
    let wp = 0, wop = 0;
    for (let s = 1; s <= 250; s++) {
      const inst = V.generateInstance(L, s);
      wp += V.runPolicy(inst, V.nearestNeighbor(true)).score;
      wop += V.runPolicy(inst, V.nearestNeighbor(false)).score;
    }
    console.log(`     ${id}: NN-WP ${(wp / 250).toFixed(1)}, NN-WOP ${(wop / 250).toFixed(1)}`);
    assert.ok(wp > 0 && wop > 0);
  }
});

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
