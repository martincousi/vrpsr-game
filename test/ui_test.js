// Smoke test of ui.js with a stub DOM and a recording canvas (no browser needed). Run: node test/ui_test.js
// Checks that keys and buttons drive the game and the replay without errors, that the replay opens only after
// the day is over (or after the two-press reveal, which ends the day), and that each replay ends on the score shown.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const dir = path.join(__dirname, "..");

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log("PASS", name); }
  catch (e) { fail++; console.log("FAIL", name, "-", e.message); }
}

function load(hash) {
  const draws = { n: 0 };
  const ctx = new Proxy({}, {
    get: (o, k) => k in o ? o[k] : (...a) => {
      draws.n++;
      for (const v of a) if (typeof v === "number" && !isFinite(v)) throw new Error("non-finite argument to " + String(k));
    },
    set: (o, k, v) => (o[k] = v, true),
  });
  const els = {};
  const TAGS = { view: "SELECT", level: "SELECT", "rp-route": "SELECT", "rp-speed": "SELECT", seed: "INPUT",
                 "rp-scrub": "INPUT", board: "CANVAS" };
  const el = id => els[id] = els[id] || { id, tagName: TAGS[id] || "BUTTON", type: id === "rp-scrub" ? "range" : "",
    value: id === "view" ? "survey" : "0", textContent: "", innerHTML: "", hidden: id === "replay" || id === "paper",
    disabled: false, max: "0", dataset: {}, style: {}, listeners: {},
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }, blur() {}, getContext: () => ctx };
  const pads = ["U", "D", "L", "R", "W"].map(a => { const e = el("pad" + a); e.dataset.act = a; return e; });
  let keydown = null; const frames = [];
  const win = {
    document: { getElementById: el, querySelectorAll: s => s === "[data-act]" ? pads : [],
                addEventListener: (t, f) => { if (t === "keydown") keydown = f; } },
    location: { hash }, history: { replaceState() {} }, URLSearchParams,
    requestAnimationFrame: f => frames.push(f),
  };
  win.window = win; vm.createContext(win);
  for (const f of ["engine.js", "paper.js", "ui.js"]) vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), win, { filename: f });
  const key = (k, shift = false, tagName = "BODY") => keydown({ key: k, shiftKey: shift, target: { tagName }, preventDefault() {} });
  const click = id => els[id].listeners.click.forEach(f => f());
  const fire = (id, t, value) => { if (value !== undefined) els[id].value = String(value); els[id].listeners[t].forEach(f => f({ target: els[id] })); };
  const runFrames = (n, dt) => { let ts = 0; for (let i = 0; i < n && frames.length; i++) frames.shift()(ts += dt); };
  return { els: new Proxy(els, { get: (o, id) => el(id) }), key, click, fire, frames, runFrames, draws, V: win.VRPSR };
}
const servedIn = s => +/served (\d+)/.exec(s)[1];
const stepIn = s => +/step (\d+) of/.exec(s)[1];

test("paper block: shown with the paper's averages on paper levels, hidden on the warm-up level", () => {
  const u = load("#level=set1&seed=3&view=survey");
  assert.strictEqual(u.els.paper.hidden, false);
  assert.strictEqual((u.els["paper-rows"].innerHTML.match(/<tr>/g) || []).length, 9);
  assert.ok(u.els["paper-rows"].innerHTML.includes("<td>22.3</td>"));
  assert.ok(u.els["paper-rows"].innerHTML.includes('<td class="ours">24.0</td>'));
  assert.ok(u.els["paper-note"].textContent.startsWith("Source: Figure 5"));
  u.key("2"); assert.strictEqual(u.els["paper-set"].textContent, "Method (paper set 1)");
  u.key("3"); assert.strictEqual(u.els["paper-set"].textContent, "Method (paper set 3)");
  u.key("4"); assert.strictEqual(u.els["paper-set"].textContent, "Method (paper set 4d)");
  u.key("5"); assert.ok(u.els["paper-rows"].innerHTML.includes("not shown"));
  u.key("1"); assert.strictEqual(u.els.paper.hidden, true);
});

test("replay opens only after the day: P arms, another action disarms, P twice ends the day and opens it", () => {
  const u = load("#level=set1&seed=3&view=survey");
  for (let i = 0; i < 20; i++) u.key("ArrowLeft");
  u.key("p");
  assert.ok(u.els.msg.textContent.startsWith("A replay shows"));
  assert.strictEqual(u.els.replay.hidden, true);
  u.key("ArrowUp"); u.key("p");                      // a move disarms: this P only arms again
  assert.strictEqual(u.els.replay.hidden, true);
  assert.strictEqual(u.els["s-total"].textContent, "?");   // the day goes on
  u.key("p");
  assert.strictEqual(u.els.replay.hidden, false);
  assert.strictEqual(u.els.view.value, "world");
  assert.ok(u.els["s-total"].textContent !== "?", "day not over");
  u.key("Escape");
  assert.strictEqual(u.els.replay.hidden, true);
  assert.strictEqual(u.els.view.value, "survey");    // the view is restored
});

test("each replay ends on the score shown (NN-WP, NN-WOP, yours), on every level", () => {
  for (const lv of ["warmup", "set1", "set3", "set4d", "set2"]) {
    const u = load(`#level=${lv}&seed=7&view=survey`);
    for (let i = 0; i < 15; i++) u.key("ArrowRight", true);
    u.key("e"); u.key("e");
    u.key("p");
    const st = () => u.els["rp-status"].textContent;
    assert.ok(st().startsWith("NN-WP: step 0 of"));
    assert.strictEqual(u.els["rp-swatch"].style.background, "#E69F00");
    u.key("End"); assert.strictEqual(servedIn(st()), +u.els["s-nnwp"].textContent, lv + " NN-WP");
    assert.ok(!st().includes("differs"));
    u.key("c"); assert.ok(st().startsWith("NN-WOP:"));
    u.key("End"); assert.strictEqual(servedIn(st()), +u.els["s-nnwop"].textContent, lv + " NN-WOP");
    u.key("c"); assert.ok(st().startsWith("Your route:"));
    u.key("End"); assert.strictEqual(servedIn(st()), +u.els["s-served"].textContent, lv + " yours");
    u.key("c"); assert.ok(st().startsWith("NN-WP:"));
  }
});

test("replay controls: step, shift-step, home/end, scrubber, speed, play to the end, buttons", () => {
  const u = load("#level=set1&seed=3&view=survey");
  u.key("e"); u.key("e"); u.click("replaybtn");
  const st = () => u.els["rp-status"].textContent;
  u.key("ArrowRight"); u.key("ArrowRight"); u.key("ArrowRight", true); u.key("ArrowLeft");
  assert.strictEqual(stepIn(st()), 11);
  assert.strictEqual(u.els["rp-scrub"].value, 11);
  u.fire("rp-scrub", "input", 300); assert.strictEqual(stepIn(st()), 300);
  u.key("ArrowLeft", false, "INPUT");                 // a focused scrubber handles arrows itself
  assert.strictEqual(stepIn(st()), 300);
  u.key("Home"); assert.strictEqual(stepIn(st()), 0);
  u.key("ArrowUp"); assert.ok(st().includes("100 steps/s"));
  u.key("ArrowDown"); u.key("ArrowDown"); assert.ok(st().includes("25 steps/s"));
  u.fire("rp-speed", "change", 6); assert.ok(st().includes("500 steps/s"));
  u.key(" "); assert.strictEqual(u.els["rp-play"].textContent, "Pause");
  u.runFrames(3, 100);                                // 500 steps/s: 50 steps per 0.1 s frame
  assert.strictEqual(stepIn(st()), 100);
  u.key(" "); assert.strictEqual(u.els["rp-play"].textContent, "Play");
  u.runFrames(5, 100); assert.strictEqual(stepIn(st()), 100);   // paused: no more steps
  u.key("k"); u.runFrames(1000, 100);
  assert.strictEqual(stepIn(st()), 749); assert.strictEqual(u.els["rp-play"].textContent, "Play");
  assert.strictEqual(servedIn(st()), +u.els["s-nnwp"].textContent);
  u.click("rp-play"); assert.strictEqual(stepIn(st()), 0);       // play at the end restarts
  u.click("rp-play");
  u.click("rp-fwd"); u.click("rp-fwd"); u.click("rp-back"); assert.strictEqual(stepIn(st()), 1);
  u.click("rp-end"); assert.strictEqual(stepIn(st()), 749);
  u.click("rp-start"); assert.strictEqual(stepIn(st()), 0);
  u.fire("rp-route", "change", "nnwop"); assert.ok(st().startsWith("NN-WOP:"));
  for (const v of ["survey", "zoom", "vehicle", "world"]) { u.key("v"); assert.ok(st().length > 0, v); }
  u.click("rp-close"); assert.strictEqual(u.els.replay.hidden, true);
  u.key("p"); assert.strictEqual(u.els.replay.hidden, false);    // day over: P opens at once
  u.key("n"); assert.strictEqual(u.els.replay.hidden, true);     // a new seed closes the replay
  assert.strictEqual(u.els["s-total"].textContent, "?");
  assert.ok(u.draws.n > 1000);
});

test("game keys still work: moves, waits, refusal message, B overlay, pad buttons", () => {
  const u = load("#level=warmup&seed=1&view=zoom");
  for (let i = 0; i < 30; i++) u.key("ArrowLeft");
  assert.ok(/Edge of the area|Refused/.test(u.els.msg.textContent));
  u.key(" ", true);
  ["padU", "padD", "padL", "padR", "padW"].forEach(id => u.click(id));
  u.key("e"); u.key("e");
  assert.ok(u.els.msg.textContent.startsWith("Day over") && u.els.msg.textContent.includes("P: replay"));
  u.key("b"); assert.strictEqual(u.els.compare.textContent, "Hide NN-WP route");
});

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
