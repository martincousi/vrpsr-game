// Smoke test of ui.js with a stub DOM and a recording canvas (no browser needed). Run: node test/ui_test.js
// Checks the shared interface conventions (../games/CONVENTIONS.md): ids, labels and order of the page elements, keys
// W and O, replays and references at any time without ending the day (no spoiler confirmation), and that each
// replay ends on the values of the stats grids. Also that keys and buttons drive the game and the replay without errors.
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
const stepIn = s => +/^Step (\d+) of/.exec(s)[1];

// ---------------------------------------------------------------- static checks of index.html
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const decode = t => t.replace(/<[^>]+>/g, "").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const tagOf = id => { const m = new RegExp(`<(\\w+)[^>]*\\bid="${id}"[^>]*>`).exec(html); assert.ok(m, "no element #" + id); return m; };
const textOf = id => { const m = tagOf(id); const end = html.indexOf(`</${m[1]}>`, m.index); return decode(html.slice(m.index + m[0].length, end)); };
const attr = (id, a) => { const m = new RegExp(`\\b${a}="([^"]*)"`).exec(tagOf(id)[0]); return m && m[1]; };
const pos = id => tagOf(id).index;
const RP = { "rp-start": "⇤ Start", "rp-back": "← Back", "rp-play": "▶ Play", "rp-fwd": "Forward →",
             "rp-end": "End ⇥", "rp-close": "✕ Close" };

test("conventions: ids, layout order, names and exact replay-bar labels in index.html", () => {
  for (const id of ["watch", "refs", "msg", "replay", "rp-route", "rp-speed", "rp-scrub", "rp-status", "rp-swatch",
                    "paper", ...Object.keys(RP)]) tagOf(id);
  assert.strictEqual(attr("msg", "role"), "status");
  assert.strictEqual(textOf("watch"), "Watch replays");
  assert.strictEqual(textOf("refs"), "Show references");
  assert.ok(pos("watch") < pos("refs"), "Watch replays comes before Show references");
  // toolbar row: level, seed, New seed, Restart, and nothing else
  const toolbar = html.slice(html.indexOf('<div class="row">', html.indexOf("<main>")), pos("view"));
  assert.deepStrictEqual([...toolbar.matchAll(/<(?:select|input|button)[^>]*id="([^"]+)"/g)].map(m => m[1]),
                         ["level", "seed", "newseed", "restart"]);
  assert.strictEqual(textOf("newseed"), "New seed"); assert.strictEqual(textOf("restart"), "Restart");
  // board, then the status line, then the replay bar right under it
  assert.ok(pos("board") < pos("msg") && pos("msg") < pos("replay"));
  assert.ok(/id="msg"[^>]*><\/div>\s*<div id="replay"/.test(html), "the replay bar is right under the status line");
  // replay bar: Watch selector, the six buttons in order, speed between End and Close, then scrubber and running line
  const order = ["rp-route", "rp-start", "rp-back", "rp-play", "rp-fwd", "rp-end", "rp-speed", "rp-close", "rp-scrub", "rp-status"];
  order.slice(1).forEach((id, i) => assert.ok(pos(order[i]) < pos(id), order[i] + " before " + id));
  for (const [id, label] of Object.entries(RP)) {
    assert.strictEqual(textOf(id), label, id);
    assert.ok(/\(.+\)/.test(attr(id, "title")) && attr(id, "aria-label") === attr(id, "title"), id + ": title and aria-label give the key");
  }
  for (const id of ["rp-start", "rp-back", "rp-fwd", "rp-end"])
    assert.ok(!/[▶▷◀◁►◄⏩⏪⏭⏮‣]/.test(textOf(id)), id + " uses no triangle");
  const opts = [...textOf("rp-route").matchAll(/Watch: [^\n]+?(?= Watch:|$)/g)].map(m => m[0]);
  assert.deepStrictEqual(opts, ["Watch: Your game", "Watch: NN-WP", "Watch: NN-WOP"]);
  // right panel: Your game (objective first), References with swatches, actions row, pad, help, paper details
  const yours = html.indexOf(">Your game</div>"), refs = html.indexOf(">References on this instance</div>");
  assert.ok(yours > 0 && yours < refs && refs < pos("watch"));
  assert.ok(/<div class="stats">\s*<span>Served \(higher is better\)<\/span>/.test(html.slice(yours)), "objective first");
  const grid = html.slice(refs, pos("watch"));
  assert.ok(/<i class="sw" style="background:#E69F00"><\/i>NN-WP/.test(grid) && /<i class="sw" style="background:#CC79A7"><\/i>NN-WOP/.test(grid));
  assert.ok(grid.indexOf("NN-WP") < grid.indexOf("NN-WOP"));
  assert.ok(pos("watch") < html.indexOf('class="pad"') && html.indexOf('class="pad"') < html.indexOf('class="help"') &&
            html.indexOf('class="help"') < pos("paper"));
  assert.ok(/<p><b>Keys:<\/b>/.test(html.slice(html.indexOf('class="help"'))), "help starts with the keys");
  assert.ok(/<details class="paper" id="paper"[^>]*>\s*<summary>Paper's reported averages \(paper instances, not this one\)<\/summary>/.test(html));
  assert.ok(!/id="reveal|seen before the end|Reveal</.test(html), "no spoiler confirmation");
  // citation in the footer, not in the header
  const header = html.slice(html.indexOf("<header>"), html.indexOf("</header>")), footer = html.slice(html.indexOf("<footer"));
  assert.ok(/nav class="crumbs"/.test(header) && /<h1>/.test(header) && !/INFORMS/.test(header));
  assert.ok(/Kullman ND.*INFORMS Journal on Computing/s.test(footer) && /README\.md/.test(footer));
});

test("conventions: colours of the player's route and the references in ui.js", () => {
  const ui = fs.readFileSync(path.join(dir, "ui.js"), "utf8");
  assert.ok(/path: "#003DA5"/.test(ui) && /base: "#E69F00"/.test(ui) && /wop: "#CC79A7"/.test(ui));
  assert.ok(!/7E57C2/i.test(ui));
});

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

test("no spoiler gate: W and O work during the day, do not end it, and closing returns to the game as it was", () => {
  const u = load("#level=set1&seed=3&view=survey");
  for (let i = 0; i < 20; i++) u.key("ArrowLeft");
  const before = ["s-served", "s-time", "s-revealed", "s-pending", "s-total"].map(id => u.els[id].textContent);
  assert.strictEqual(before[4], "?");
  assert.ok(u.els["s-nnwp"].textContent !== "-" && u.els["s-nnwop"].textContent !== "-");   // shown at any time
  u.key("w");
  assert.strictEqual(u.els.replay.hidden, false);
  assert.strictEqual(u.els.view.value, "world");
  const st = () => u.els["rp-status"].textContent;
  assert.strictEqual(u.els["rp-route"].value, "you");
  assert.ok(st().startsWith("Step 0 of 20"), st());              // your game: the 20 moves made so far
  u.key("End"); assert.strictEqual(servedIn(st()), +u.els["s-served"].textContent);
  u.key("ArrowDown"); u.key("End");
  assert.ok(st().startsWith("Step 749 of 749"));                 // a reference: its whole day
  assert.strictEqual(servedIn(st()), +u.els["s-nnwp"].textContent);
  u.click("padU"); u.key("e");                                   // the game waits while the replay bar is open
  assert.strictEqual(u.els.finish.disabled, true);
  u.key("Escape");
  assert.strictEqual(u.els.replay.hidden, true);
  assert.strictEqual(u.els.view.value, "survey");
  assert.deepStrictEqual(["s-served", "s-time", "s-revealed", "s-pending", "s-total"].map(id => u.els[id].textContent), before);
  assert.strictEqual(u.els.finish.disabled, false);
  u.key("ArrowUp");                                              // play goes on
  assert.notStrictEqual(u.els["s-time"].textContent, before[1]);
  u.click("refs");
  assert.strictEqual(u.els.refs.textContent, "Hide references");
  assert.strictEqual(u.els["s-total"].textContent, "?");         // the day is not ended
  const t = u.els["s-time"].textContent;
  u.key("ArrowUp"); assert.notStrictEqual(u.els["s-time"].textContent, t);   // and can be played with them shown
  u.key("o"); assert.strictEqual(u.els.refs.textContent, "Show references");
  u.key("b"); assert.strictEqual(u.els.refs.textContent, "Hide references");   // B: silent alias of O
  u.key("B"); assert.strictEqual(u.els.refs.textContent, "Show references");
  u.key("p"); assert.strictEqual(u.els.replay.hidden, false);    // P: silent alias of W
  u.key("P"); assert.strictEqual(u.els.replay.hidden, true);
  assert.strictEqual(u.els["s-total"].textContent, "?");
  u.click("watch"); assert.strictEqual(u.els.replay.hidden, false);
  u.click("rp-close"); assert.strictEqual(u.els.replay.hidden, true);
  assert.strictEqual(u.els["s-total"].textContent, "?");
});

test("each replay ends on the values of the stats grids (your game, NN-WP, NN-WOP), on every level", () => {
  for (const lv of ["warmup", "set1", "set3", "set4d", "set2"]) {
    const u = load(`#level=${lv}&seed=7&view=survey`);
    for (let i = 0; i < 15; i++) u.key("ArrowRight", true);
    u.key("e"); u.key("e");
    u.key("W");
    assert.strictEqual(u.els.replay.hidden, false);
    const st = () => u.els["rp-status"].textContent;
    const check = (key, col, stat) => {
      assert.strictEqual(u.els["rp-route"].value, key);
      assert.strictEqual(u.els["rp-swatch"].style.background, col, lv + " " + key);
      u.key("End");
      assert.strictEqual(stepIn(st()), +/of (\d+)/.exec(st())[1]);
      assert.strictEqual(servedIn(st()), +u.els[stat].textContent, lv + " " + key);
      assert.ok(!st().includes("differs"));
    };
    assert.ok(st().startsWith("Step 0 of"));
    check("you", "#003DA5", "s-served");
    u.key("ArrowDown"); check("nnwp", "#E69F00", "s-nnwp");
    u.key("ArrowDown"); check("nnwop", "#CC79A7", "s-nnwop");
    u.key("ArrowDown"); assert.strictEqual(u.els["rp-route"].value, "you");      // wraps around
    u.key("ArrowUp"); assert.strictEqual(u.els["rp-route"].value, "nnwop");
  }
});

test("replay controls: step, shift-step, home/end, scrubber, speed -/+, play to the end, buttons, keys on the replay only", () => {
  const u = load("#level=set1&seed=3&view=survey");
  u.key("e"); u.key("e"); u.click("watch");
  const st = () => u.els["rp-status"].textContent;
  assert.strictEqual(u.els["rp-play"].textContent, "▶ Play");
  u.key("ArrowRight"); u.key("ArrowRight"); u.key("ArrowRight", true); u.key("ArrowLeft");
  assert.strictEqual(stepIn(st()), 11);
  assert.strictEqual(u.els["rp-scrub"].value, 11);
  u.fire("rp-scrub", "input", 300); assert.strictEqual(stepIn(st()), 300);
  u.key("ArrowLeft", false, "INPUT");                 // a focused scrubber handles arrows itself
  assert.strictEqual(stepIn(st()), 300);
  u.key("Home"); assert.strictEqual(stepIn(st()), 0);
  assert.strictEqual(u.els["rp-speed"].value, 3);
  u.key("+"); assert.strictEqual(u.els["rp-speed"].value, 4);
  u.key("-"); u.key("-"); assert.strictEqual(u.els["rp-speed"].value, 2);
  u.fire("rp-speed", "change", 6); assert.strictEqual(u.els["rp-speed"].value, 6);
  assert.ok(u.els["rp-speed"].innerHTML.includes("Speed: 500 steps/s"));
  u.key(" "); assert.strictEqual(u.els["rp-play"].textContent, "❚❚ Pause");
  u.runFrames(3, 100);                                // 500 steps/s: 50 steps per 0.1 s frame
  assert.strictEqual(stepIn(st()), 100);
  u.key(" "); assert.strictEqual(u.els["rp-play"].textContent, "▶ Play");
  u.runFrames(5, 100); assert.strictEqual(stepIn(st()), 100);   // paused: no more steps
  u.key("k"); u.runFrames(1000, 100);
  assert.strictEqual(stepIn(st()), 749); assert.strictEqual(u.els["rp-play"].textContent, "▶ Play");
  assert.strictEqual(servedIn(st()), +u.els["s-served"].textContent);
  u.click("rp-play"); assert.strictEqual(stepIn(st()), 0);       // play at the end restarts
  u.click("rp-play");
  u.click("rp-fwd"); u.click("rp-fwd"); u.click("rp-back"); assert.strictEqual(stepIn(st()), 1);
  u.click("rp-end"); assert.strictEqual(stepIn(st()), 749);
  u.click("rp-start"); assert.strictEqual(stepIn(st()), 0);
  u.fire("rp-route", "change", "nnwop"); assert.strictEqual(u.els["rp-swatch"].style.background, "#CC79A7");
  for (const v of ["survey", "zoom", "vehicle", "world"]) { u.key("v"); assert.ok(st().length > 0, v); }
  u.key("o"); assert.strictEqual(u.els.refs.textContent, "Hide references");   // O works in the replay too
  u.key("o"); assert.strictEqual(u.els.refs.textContent, "Show references");
  const seed = u.els.seed.value;
  u.key("n"); u.key("2"); u.key("e");                 // game keys do nothing while the replay bar is open
  assert.strictEqual(u.els.seed.value, seed); assert.strictEqual(u.els.replay.hidden, false);
  u.click("rp-close"); assert.strictEqual(u.els.replay.hidden, true);
  u.key("p"); assert.strictEqual(u.els.replay.hidden, false);    // P: silent alias of W
  u.key("P"); assert.strictEqual(u.els.replay.hidden, true);
  u.key("w"); u.click("newseed"); assert.strictEqual(u.els.replay.hidden, true);   // a new seed closes the replay
  assert.strictEqual(u.els["s-total"].textContent, "?");
  assert.ok(u.draws.n > 1000);
});

test("game keys still work: moves, waits, refusal message, pad buttons, end-of-day message", () => {
  const u = load("#level=warmup&seed=1&view=zoom");
  for (let i = 0; i < 30; i++) u.key("ArrowLeft");
  assert.ok(/Edge of the area|Refused/.test(u.els.msg.textContent));
  u.key(" ", true);
  ["padU", "padD", "padL", "padR", "padW"].forEach(id => u.click(id));
  u.key("e"); assert.strictEqual(u.els["s-total"].textContent, "?");
  u.key("e");
  assert.ok(u.els.msg.textContent.startsWith("Day over") && u.els.msg.textContent.includes("W: watch replays"));
  u.key("Enter", false, "A");                         // a focused link keeps Enter
});

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
