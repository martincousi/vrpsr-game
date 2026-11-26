// Rules engine of the VRPSR game (Kullman et al. 2026, INFORMS J. Computing 38(5):1543-1557).
// Pure and deterministic: an instance is generated from (level, seed) by a seeded random number generator,
// and a game is a function of the instance and the action history. No DOM access; loads in node and in the browser.
// Coordinates: pixels (cells), x to the right, y upward, (0, 0) bottom-left (as in the paper's Figure 3).
(function (root) {
  "use strict";
  const MOVES = { U: [0, 1], D: [0, -1], L: [-1, 0], R: [1, 0], W: [0, 0] };   // W = no movement (wait)
  const ACTIONS = ["U", "D", "L", "R", "W"];

  // Request areas of the paper (Section 6.1, Table 2): centres in km from the bottom-left corner, sd 1 km.
  const AREAS3 = [{ p: 1 / 4, x: 5, y: 5 }, { p: 1 / 2, x: 5, y: 15 }, { p: 1 / 4, x: 15, y: 10 }];
  const AREAS4D = [{ p: 1 / 4, x: 5, y: 5 }, { p: 1 / 4, x: 5, y: 15 }, { p: 1 / 4, x: 15, y: 5 }, { p: 1 / 4, x: 15, y: 15 }];

  // Preset levels. size = pixels per side of the 20 km square region; epochs = decision epochs (one move each);
  // expected = expected number of requests; fov = side of the Zoom/Survey field of vision in pixels.
  const LEVELS = [
    { id: "warmup", title: "Warm-up: 50 x 50, 15 requests", size: 50, epochs: 374, expected: 15, fov: 42, areas: AREAS3 },
    { id: "set1", title: "Paper set 1: 100 x 100, 30 requests", size: 100, epochs: 749, expected: 30, fov: 84, areas: AREAS3 },
    { id: "set3", title: "Paper set 3: 100 x 100, 100 requests", size: 100, epochs: 749, expected: 100, fov: 84, areas: AREAS3 },
    { id: "set4d", title: "Paper set 4d: four areas, 100 requests", size: 100, epochs: 749, expected: 100, fov: 84, areas: AREAS4D },
    { id: "set2", title: "Paper set 2: 200 x 200, 30 requests", size: 200, epochs: 1499, expected: 30, fov: 84, areas: AREAS3 },
  ];
  const REGION_KM = 20, HORIZON_H = 6;

  // mulberry32: small, fast, deterministic 32-bit generator returning floats in [0, 1).
  function rng(seed) {
    let a = seed | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function poisson(r, lam) {            // Knuth's method; fine for the small rates used here
    const L = Math.exp(-lam);
    let k = 0, p = 1;
    do { k++; p *= r(); } while (p > L);
    return k - 1;
  }
  function normal(r) {                  // Box-Muller, one value per call
    const u = 1 - r(), v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  // Requests: in each epoch t = 0..epochs-1 a Poisson(expected/epochs) number of requests appear, each in an area
  // drawn with the area probabilities and at a bivariate normal location (sd 1 km, no correlation) within it.
  // Locations falling outside the region are redrawn from the same area.
  function generateInstance(spec, seed) {
    const r = rng(seed), W = spec.size, km = REGION_KM / W, lam = spec.expected / spec.epochs;
    const requests = [];
    for (let t = 0; t < spec.epochs; t++) {
      const n = poisson(r, lam);
      for (let k = 0; k < n; k++) {
        let u = r(), a = spec.areas[spec.areas.length - 1];
        for (const ar of spec.areas) { if (u < ar.p) { a = ar; break; } u -= ar.p; }
        let x, y;
        do {
          x = Math.floor((a.x + (a.sd || 1) * normal(r)) / km);
          y = Math.floor((a.y + (a.sd || 1) * normal(r)) / km);
        } while (x < 0 || x >= W || y < 0 || y >= W);
        requests.push({ t, x, y });
      }
    }
    const c = Math.floor(W / 2);
    return { level: spec.id, seed, size: W, epochs: spec.epochs, depot: [c, c], requests };
  }

  const manhattan = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const at = q => [q.x, q.y];

  // Game state. Time t counts the moves made (0..epochs). Before each move the requests with arrival time t are
  // visible; the vehicle moves one pixel or waits; t increases by one; requests arriving at the new t appear;
  // every visible, unserved request on the vehicle's pixel is served. A move is legal only if it stays in the
  // area and the vehicle can still reach the depot by t = epochs. The game ends at t = epochs, at the depot.
  class Game {
    constructor(inst) {
      this.inst = inst; this.W = inst.size; this.T = inst.epochs; this.depot = inst.depot;
      this.t = 0; this.pos = inst.depot.slice();
      this.next = 0;                                     // requests[0..next) are revealed (sorted by time)
      this.pending = [];                                 // revealed, unserved request indices, increasing
      this.servedAt = new Array(inst.requests.length).fill(-1);
      this.score = 0; this.history = []; this.path = [this.pos.slice()];
      this._reveal(); this._serve();
    }
    get done() { return this.t >= this.T; }
    get remaining() { return this.T - this.t; }
    get revealed() { return this.next; }
    target(a) { const [dx, dy] = MOVES[a]; return [this.pos[0] + dx, this.pos[1] + dy]; }
    isLegal(a) {
      if (this.done || !(a in MOVES)) return false;
      const [x, y] = this.target(a);
      return x >= 0 && x < this.W && y >= 0 && y < this.W && manhattan([x, y], this.depot) <= this.remaining - 1;
    }
    legalActions() { return ACTIONS.filter(a => this.isLegal(a)); }
    // true if request i can still be served and the vehicle still return to the depot in time
    canServe(i) {
      const q = at(this.inst.requests[i]);
      return manhattan(this.pos, q) + manhattan(q, this.depot) <= this.remaining;
    }
    step(a) {
      if (!this.isLegal(a)) throw new Error("illegal action " + a + " at t=" + this.t);
      this.pos = this.target(a); this.t += 1;
      this.history.push(a); this.path.push(this.pos.slice());
      this._reveal(); this._serve();
    }
    _reveal() {
      const R = this.inst.requests;
      while (this.next < R.length && R[this.next].t <= this.t) this.pending.push(this.next++);
    }
    _serve() {
      const R = this.inst.requests;
      this.pending = this.pending.filter(i => {
        if (R[i].x === this.pos[0] && R[i].y === this.pos[1]) { this.servedAt[i] = this.t; this.score++; return false; }
        return true;
      });
    }
  }

  // One step along a shortest path, horizontal first, then vertical (the rule of the paper's benchmarks, Section 5).
  function stepToward(p, q) {
    if (p[0] < q[0]) return "R"; if (p[0] > q[0]) return "L";
    if (p[1] < q[1]) return "U"; if (p[1] > q[1]) return "D";
    return "W";
  }

  // Nearest-neighbour benchmark (Section 5): go to the closest pending request (Manhattan distance; ties to the
  // earliest request) among those that still allow a return to the depot. With preemption (NN-WP) the target is
  // re-chosen every epoch; without (NN-WOP) the vehicle keeps its target until it is served. With no target, wait
  // if there is time to spare, else head to the depot.
  function nearestNeighbor(preempt) {
    let target = -1;
    return function (g) {
      const R = g.inst.requests;
      if (!preempt && target >= 0 && g.servedAt[target] < 0) return stepToward(g.pos, at(R[target]));
      target = -1;
      let best = Infinity;
      for (const i of g.pending) {
        const d = manhattan(g.pos, at(R[i]));
        if (d < best && g.canServe(i)) { best = d; target = i; }
      }
      if (target >= 0) return stepToward(g.pos, at(R[target]));
      return manhattan(g.pos, g.depot) < g.remaining ? "W" : stepToward(g.pos, g.depot);
    };
  }

  function runPolicy(inst, policy) {
    const g = new Game(inst);
    while (!g.done) g.step(policy(g));
    return g;
  }

  // Replay of a finished action sequence, re-stepped through the rules engine (not a separate simulation).
  // seek(k) returns the game after the first k actions; going back restarts from t = 0 and re-steps, which is
  // cheap (at most a few thousand steps) and keeps the engine the only source of the state.
  class Replay {
    constructor(inst, actions) {
      this.inst = inst; this.actions = actions.slice(); this.game = new Game(inst);
    }
    get length() { return this.actions.length; }
    get k() { return this.game.t; }
    seek(k) {
      k = Math.max(0, Math.min(this.length, Math.floor(k) || 0));
      if (k < this.game.t) this.game = new Game(this.inst);
      while (this.game.t < k) this.game.step(this.actions[this.game.t]);
      return this.game;
    }
  }

  // Independent recount of a game's score from the instance and the action list alone (used by the tests):
  // replay the positions, then count each request whose pixel the vehicle occupies at some time >= its arrival.
  function recomputeScore(inst, actions) {
    let p = inst.depot.slice(); const pos = [p];
    for (const a of actions) { p = [p[0] + MOVES[a][0], p[1] + MOVES[a][1]]; pos.push(p); }
    const inArea = pos.every(([x, y]) => x >= 0 && y >= 0 && x < inst.size && y < inst.size);
    const timely = pos.every((q, k) => manhattan(q, inst.depot) <= inst.epochs - k);
    let score = 0;
    for (const q of inst.requests)
      for (let k = q.t; k < pos.length; k++) if (pos[k][0] === q.x && pos[k][1] === q.y) { score++; break; }
    return { score, feasible: inArea && timely && actions.length <= inst.epochs };
  }

  const api = { LEVELS, REGION_KM, HORIZON_H, MOVES, ACTIONS, rng, poisson, normal, generateInstance, Game,
                manhattan, stepToward, nearestNeighbor, runPolicy, Replay, recomputeScore };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.VRPSR = api;
})(this);
