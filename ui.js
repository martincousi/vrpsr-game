// User interface of the VRPSR game. Rules live in engine.js; this file only draws and dispatches actions.
(function () {
  "use strict";
  const V = window.VRPSR;
  const $ = id => document.getElementById(id);
  const board = $("board"), ctx = board.getContext("2d");
  // Board colours are fixed (the board is its own picture, like the paper's figures) and work in both themes.
  const C = { out: "#1b2230", area: "#e6e8ec", bar: "#003DA5", barLow: "#c0392b", track: "#3a4456",
              req: "#1f9d55", far: "#9bbfa8", depot: "#003DA5", veh: "#d6336c", served: "#8a94a3",
              missed: "#c0392b", path: "#003DA5", base: "#E69F00", wop: "#CC79A7", fov: "#5f6b7a" };
  const S = 504, TOP = 24;                    // board side and height of the time-bar band, in canvas pixels
  const VIEWS = ["survey", "zoom", "vehicle", "world"];
  let level = V.LEVELS[0], seed = 1, inst = null, game = null, nnwp = null, nnwop = null;
  // finishArmed: E was pressed once. showRefs: the references (both NN routes) are drawn over the board.
  let finishArmed = false, showRefs = false;
  // Replay (rp != null while the replay panel is open): a V.Replay re-steps a route's actions through the engine.
  const SPEEDS = [5, 10, 25, 50, 100, 250, 500];                     // replay speeds, steps per second
  // "Watch:" items, in the order of the selector: your game, then the references in the order of the stats grid.
  const ROUTES = { you: { name: "Your game", col: C.path, src: () => game },
                   nnwp: { name: "NN-WP", col: C.base, src: () => nnwp },
                   nnwop: { name: "NN-WOP", col: C.wop, src: () => nnwop } };
  const KEYS = Object.keys(ROUTES);
  let rp = null, rpSpeed = 3, rpView = null;
  const raf = typeof window.requestAnimationFrame === "function" ? f => window.requestAnimationFrame(f)
                                                                   : f => setTimeout(() => f(Date.now()), 16);

  // ---------------------------------------------------------------- game setup
  function newGame() {
    inst = V.generateInstance(level, seed);
    game = new V.Game(inst);
    nnwp = V.runPolicy(inst, V.nearestNeighbor(true));
    nnwop = V.runPolicy(inst, V.nearestNeighbor(false));
    closeReplay(false);
    finishArmed = false; showRefs = false;
    renderPaper();
    try { history.replaceState(null, "", `#level=${level.id}&seed=${seed}&view=${$("view").value}`); } catch (e) { /* file:// */ }
    flash("");
    render();
  }
  function setLevel(k) { level = V.LEVELS[k]; $("level").value = k; newGame(); }
  function setSeed(s) { seed = Math.max(1, Math.floor(s) || 1); $("seed").value = seed; newGame(); }

  function flash(t) { $("msg").textContent = t; }

  // Up to n steps of action a; stops (with a reason) at the first refused one.
  function act(a, n = 1) {
    if (game.done || rp) return;          // while the replay bar is open, the game waits
    finishArmed = false;
    for (let k = 0; k < n && !game.done; k++) {
      if (!game.isLegal(a)) {
        const [x, y] = game.target(a);
        flash(x < 0 || y < 0 || x >= inst.size || y >= inst.size ? "Edge of the area."
              : "Refused: not enough time left to get back to the depot from there.");
        break;
      }
      game.step(a); flash("");
    }
    render();
  }

  function driveHome() {          // shortest path to the depot (horizontal first), then wait: always legal
    while (!game.done) game.step(V.stepToward(game.pos, game.depot));
    finishArmed = false;
  }
  function finish() {
    if (game.done || rp) return;
    if (!finishArmed) { finishArmed = true; flash("Press E (or Finish) again to drive back to the depot and end the day."); return; }
    driveHome();
    render();
  }

  // ---------------------------------------------------------------- watch replays, show references
  // Both work at any time, also during the day (the owner's choice for class use), although the references' routes
  // and replays show requests still to come. Neither ends the day: closing the replay bar or hiding the references
  // returns to the game as it was, and play goes on.
  function watchKey() {
    if (rp) { closeReplay(true); return; }
    openReplay("you");
    if (!game.done) flash("Replays of this day; your game waits. W or Esc closes the replay bar and goes back to it.");
  }
  function refsKey() {
    showRefs = !showRefs; finishArmed = false;
    if (!game.done) flash(showRefs ? "Dashed: the references' whole routes on this day (they pass by requests still to come). O hides them." : "");
    render();
  }

  // ---------------------------------------------------------------- replay
  function openReplay(key) {            // "you" replays the moves made so far (the whole day once it is over)
    rpView = $("view").value; $("view").value = "world";              // the World View shows the whole route
    rp = { key: null, replay: null, final: 0, playing: false, acc: 0, last: null };
    $("replay").hidden = false;
    setRoute(key, 0);
  }
  function closeReplay(draw) {
    if (!rp) return;
    rp = null; $("replay").hidden = true;
    if (!game.done) flash("");
    if (rpView) $("view").value = rpView;
    rpView = null;
    if (draw) render();
  }
  function setRoute(key, k) {
    const src = ROUTES[key].src();
    rp.key = key; $("rp-route").value = key;
    $("rp-swatch").style.background = ROUTES[key].col;                // colour of the route on the board
    rp.replay = new V.Replay(inst, src.history);
    rp.final = new V.Replay(inst, src.history).seek(src.history.length).score;   // equals src.score (tested)
    $("rp-scrub").max = rp.replay.length;
    rpSeek(k);
  }
  function rpSeek(k) { rp.replay.seek(k); render(); }
  function rpStep(n) { rpPause(); rpSeek(rp.replay.k + n); }
  function rpPause() { if (rp) rp.playing = false; }
  function rpToggle() {
    if (rp.playing) { rpPause(); render(); return; }
    if (rp.replay.k >= rp.replay.length) rp.replay.seek(0);
    rp.playing = true; rp.acc = 0; rp.last = null;
    render(); raf(tick);
  }
  function tick(ts) {
    if (!rp || !rp.playing) return;
    if (rp.last !== null) rp.acc += Math.min(0.25, (ts - rp.last) / 1000) * SPEEDS[rpSpeed];
    rp.last = ts;
    const n = Math.floor(rp.acc);
    if (n > 0) { rp.acc -= n; rp.replay.seek(rp.replay.k + n); }
    if (rp.replay.k >= rp.replay.length) rp.playing = false;
    render();
    if (rp && rp.playing) raf(tick);
  }
  function cycleView() { const s = $("view"); s.value = VIEWS[(VIEWS.indexOf(s.value) + 1) % VIEWS.length]; render(); }
  function setSpeed(i) { rpSpeed = Math.max(0, Math.min(SPEEDS.length - 1, i)); $("rp-speed").value = rpSpeed; if (rp) render(); }
  function nextRoute(d) {          // previous (-1) / next (+1) item in "Watch:", at the same step
    const k = rp.replay.k;
    rpPause(); setRoute(KEYS[(KEYS.indexOf(rp.key) + d + KEYS.length) % KEYS.length], k);
  }
  function replayKeyDown(k, shift) {     // keys while the replay is open; false: not a replay key
    if (k === " " || k === "k" || k === "K") rpToggle();
    else if (k === "ArrowRight") rpStep(shift ? 10 : 1);
    else if (k === "ArrowLeft") rpStep(shift ? -10 : -1);
    else if (k === "Home") { rpPause(); rpSeek(0); }
    else if (k === "End") { rpPause(); rpSeek(rp.replay.length); }
    else if (k === "ArrowUp") nextRoute(-1);
    else if (k === "ArrowDown") nextRoute(1);
    else if (k === "+" || k === "=") setSpeed(rpSpeed + 1);
    else if (k === "-" || k === "_") setSpeed(rpSpeed - 1);
    else if (k === "Escape" || k === "w" || k === "W" || k === "p" || k === "P") closeReplay(true);   // P: old key
    else if (k === "o" || k === "O" || k === "b" || k === "B") refsKey();                             // B: old key
    else if (k === "v" || k === "V") cycleView();         // the view of the replayed vehicle
    else return false;
    return true;
  }
  function updateReplay() {
    const g = rp.replay.game, T = rp.replay.length, src = ROUTES[rp.key].src();
    const h = x => (x * V.HORIZON_H / (inst.epochs + 1)).toFixed(1);
    $("rp-scrub").value = g.t;
    $("rp-play").textContent = rp.playing ? "\u275A\u275A Pause" : "\u25B6 Play";
    $("rp-status").textContent = `Step ${g.t} of ${T} \u00B7 served ${g.score} \u00B7 ${h(g.t)} h of ${V.HORIZON_H} h` +
      ` \u00B7 waiting ${g.pending.length}` + (rp.final === src.score ? "" : ` (final ${rp.final} differs from the score ${src.score}!)`);
  }

  // ---------------------------------------------------------------- paper's averages for the level, if any
  function renderPaper() {
    const P = window.VRPSR_PAPER, e = P && P.PAPER[level.id];
    $("paper").hidden = !e;
    if (!e) return;
    const ours = P.OURS[level.id];
    $("paper-set").textContent = `Method (paper set ${e.set})`;
    $("paper-rows").innerHTML = e.rows.map(([name, v, o]) =>
      `<tr><td>${name}</td><td>${v === null ? "not shown" : v.toFixed(1)}</td>` +
      `<td class="ours">${o ? (ours[o] / P.OURS.seeds).toFixed(1) : ""}</td></tr>`).join("");
    $("paper-note").textContent = `Source: ${e.source} ${e.note} The paper's instances are not this game's seeds.`;
  }

  // ---------------------------------------------------------------- drawing
  function viewBox(g) {
    const W = inst.size, v = $("view").value;
    if (v === "world" || (!rp && g.done)) return { F: W, ox: 0, oy: 0 };
    const F = v === "vehicle" ? W : level.fov, h = Math.floor(F / 2);
    return { F, ox: g.pos[0] - h, oy: g.pos[1] - h };
  }

  function render() {
    const g = rp ? rp.replay.game : game;            // the replayed game, or the player's
    const W = inst.size, R = inst.requests, { F, ox, oy } = viewBox(g), c = S / F;
    const X = x => (x - ox) * c, Y = y => TOP + (F - 1 - (y - oy)) * c;   // top-left corner of a cell
    const cell = (x, y, col, min = 3) => {
      const s = Math.max(c, min), d = (s - c) / 2;
      ctx.fillStyle = col; ctx.fillRect(X(x) - d, Y(y) - d, s, s);
    };
    ctx.clearRect(0, 0, board.width, board.height);

    // time bar: length = time left; red when there is little slack beyond the trip back to the depot
    const slack = g.remaining - V.manhattan(g.pos, g.depot);
    ctx.fillStyle = C.out; ctx.fillRect(0, 0, S, TOP - 4);
    ctx.fillStyle = C.track; ctx.fillRect(4, 4, S - 8, TOP - 12);
    ctx.fillStyle = slack <= 0.05 * inst.epochs ? C.barLow : C.bar;
    ctx.fillRect(4, 4, (S - 8) * g.remaining / inst.epochs, TOP - 12);

    // playable area, clipped to the board
    ctx.save();
    ctx.beginPath(); ctx.rect(0, TOP, S, S); ctx.clip();
    ctx.fillStyle = C.out; ctx.fillRect(0, TOP, S, S);
    ctx.fillStyle = C.area; ctx.fillRect(X(0), Y(W - 1), W * c, W * c);

    cell(g.depot[0], g.depot[1], C.depot, 4);
    const missed = q => { const s = Math.max(c, 4), d = (s - c) / 2; ctx.strokeStyle = C.missed; ctx.lineWidth = 1.5;
                          ctx.strokeRect(X(q.x) - d + 0.75, Y(q.y) - d + 0.75, s - 1.5, s - 1.5); };
    if (rp) {                // replay: the route so far, requests revealed so far (grey once served by this route)
      if (showRefs) drawRefs(X, Y, c);
      drawPath(g.path, ROUTES[rp.key].col, [], X, Y, c);
      cell(g.depot[0], g.depot[1], C.depot, 4);                      // keep the depot visible over the route
      for (let i = 0; i < g.revealed; i++) if (g.servedAt[i] >= 0) cell(R[i].x, R[i].y, C.served, 4);
      if (g.done) g.pending.forEach(i => missed(R[i]));
      else for (const i of g.pending) cell(R[i].x, R[i].y, g.canServe(i) ? C.req : C.far, 4);
    } else if (game.done) {
      R.forEach((q, i) => { if (game.servedAt[i] >= 0) cell(q.x, q.y, C.served); else missed(q); });
      drawPath(game.path, C.path, [], X, Y, c);
      if (showRefs) drawRefs(X, Y, c);
    } else {
      if (showRefs) { drawPath(game.path, C.path, [], X, Y, c); drawRefs(X, Y, c); }
      for (const i of game.pending) cell(R[i].x, R[i].y, game.canServe(i) ? C.req : C.far);
    }
    drawVehicle(X(g.pos[0]), Y(g.pos[1]), c);
    ctx.restore();

    if ($("view").value === "survey" && (rp || !game.done)) drawMinimap(g, F, ox, oy);
    updateStats();
    if (rp) updateReplay();
  }

  function drawVehicle(x, y, c) {       // pink square with an open centre pixel (the vehicle's position)
    const hole = Math.max(c, 3), s = Math.max(3 * c, hole + 6), cx = x + c / 2, cy = y + c / 2;
    ctx.fillStyle = C.veh; ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    ctx.fillStyle = C.area; ctx.fillRect(cx - hole / 2, cy - hole / 2, hole, hole);
  }

  function drawRefs(X, Y, c) {       // both reference routes, dashed, over yours (the swatches are the legend)
    drawPath(nnwp.path, C.base, [6, 4], X, Y, c, 0);
    drawPath(nnwop.path, C.wop, [6, 4], X, Y, c, 5);
  }

  function drawPath(path, col, dash, X, Y, c, offset = 0) {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, c * 0.4); ctx.setLineDash(dash); ctx.lineDashOffset = offset;
    ctx.lineJoin = "round";
    ctx.beginPath();
    path.forEach(([x, y], k) => (k ? ctx.lineTo : ctx.moveTo).call(ctx, X(x) + c / 2, Y(y) + c / 2));
    ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
  }

  function drawMinimap(g, F, ox, oy) {      // downscaled overview of the whole area, top-left of the board
    const W = inst.size, M = Math.round(S * 0.3), m = M / W, x0 = 6, y0 = TOP + 6;
    const mx = x => x0 + x * m, my = y => y0 + (W - 1 - y) * m;
    const dot = (x, y, col, s) => { ctx.fillStyle = col; ctx.fillRect(mx(x) + m / 2 - s / 2, my(y) + m / 2 - s / 2, s, s); };
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = C.out; ctx.fillRect(x0 - 3, y0 - 3, M + 6, M + 6);
    ctx.fillStyle = C.area; ctx.fillRect(x0, y0, M, M);
    ctx.globalAlpha = 1;
    for (const i of g.pending) dot(inst.requests[i].x, inst.requests[i].y, g.canServe(i) ? C.req : C.far, 2.5);
    dot(g.depot[0], g.depot[1], C.depot, 3.5);
    dot(g.pos[0], g.pos[1], C.veh, 5);
    ctx.strokeStyle = C.fov; ctx.lineWidth = 1;     // the part of the area shown on the board
    const a = Math.max(0, ox), b = Math.max(0, oy), e = Math.min(W, ox + F), f = Math.min(W, oy + F);
    ctx.strokeRect(x0 + a * m + 0.5, y0 + (W - f) * m + 0.5, (e - a) * m - 1, (f - b) * m - 1);
  }

  function updateStats() {
    const reach = game.pending.filter(i => game.canServe(i)).length;
    const hours = game.remaining * V.HORIZON_H / (inst.epochs + 1);
    $("s-served").textContent = game.score;
    $("s-pending").textContent = `${game.pending.length} (${reach})`;
    $("s-revealed").textContent = game.revealed;
    $("s-time").textContent = `${game.remaining} steps (${hours.toFixed(1)} h)`;
    $("s-total").textContent = game.done ? inst.requests.length : "?";
    $("s-nnwp").textContent = nnwp.score;
    $("s-nnwop").textContent = nnwop.score;
    $("finish").disabled = game.done || !!rp;
    $("refs").textContent = showRefs ? "Hide references" : "Show references";
    $("refs").title = (showRefs ? "Hide references" : "Show references") + " (O)";
    $("watch").textContent = "Watch replays";
    if (game.done) {
      const n = inst.requests.length, best = Math.max(nnwp.score, nnwop.score);
      flash(`Day over: you served ${game.score} of ${n} requests (NN-WP ${nnwp.score}, NN-WOP ${nnwop.score})` +
            (game.score > best ? ". You beat both references." : ".") + " Grey: served; red outline: missed." +
            (rp ? "" : " W: watch replays; O: show references."));
    } else if (game.t === 0 && !finishArmed && !rp && !showRefs) flash("Arrow keys to move, Space to wait. Green squares are requests.");
  }

  // ---------------------------------------------------------------- input
  const KEYDIR = { ArrowLeft: "L", ArrowRight: "R", ArrowUp: "U", ArrowDown: "D" };
  document.addEventListener("keydown", ev => {
    if (ev.target.tagName === "A" && ev.key === "Enter") return;   // follow a focused link (site navigation)
    const el = ev.target, tag = el.tagName;
    if (tag === "SELECT" || (tag === "INPUT" && el.type !== "range") || !game || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (tag === "INPUT" && /^(Arrow|Home|End|Page)/.test(ev.key)) return;   // the focused scrubber moves itself
    if (tag === "BUTTON" && (ev.key === " " || ev.key === "Enter")) return;   // let a focused button act
    const k = ev.key, d = KEYDIR[k];
    let used = true;
    if (rp) used = replayKeyDown(k, ev.shiftKey);          // while the replay bar is open, keys act on it only
    else if (k === "w" || k === "W" || k === "p" || k === "P") watchKey();      // P: the former replay key
    else if (k === "o" || k === "O" || k === "b" || k === "B") refsKey();       // B: the former overlay key
    else if (d) act(d, ev.shiftKey ? 5 : 1);
    else if (k === " " || k === ".") act("W", ev.shiftKey ? 10 : 1);
    else if (k === "e" || k === "E") finish();
    else if (k === "r" || k === "R") newGame();
    else if (k === "n" || k === "N") setSeed(seed + 1);
    else if (k === "v" || k === "V") cycleView();
    else if (k >= "1" && k <= String(V.LEVELS.length)) setLevel(+k - 1);
    else used = false;
    if (used) ev.preventDefault();
  });

  const click = (el, fn) => el.addEventListener("click", () => { fn(); el.blur(); });
  document.querySelectorAll("[data-act]").forEach(b => click(b, () => act(b.dataset.act)));
  click($("restart"), newGame);
  click($("newseed"), () => setSeed(seed + 1));
  click($("finish"), finish);
  click($("watch"), watchKey);
  click($("refs"), refsKey);
  click($("rp-close"), () => closeReplay(true));
  click($("rp-play"), () => rpToggle());
  click($("rp-start"), () => { rpPause(); rpSeek(0); });
  click($("rp-end"), () => { rpPause(); rpSeek(rp.replay.length); });
  click($("rp-back"), () => rpStep(-1));
  click($("rp-fwd"), () => rpStep(1));
  $("rp-route").addEventListener("change", ev => { rpPause(); setRoute(ev.target.value, rp.replay.k); ev.target.blur(); });
  $("rp-speed").addEventListener("change", ev => { setSpeed(+ev.target.value); ev.target.blur(); });
  $("rp-scrub").addEventListener("input", ev => { rpPause(); rpSeek(+ev.target.value); });
  $("rp-scrub").addEventListener("change", ev => ev.target.blur());
  $("level").addEventListener("change", ev => { setLevel(+ev.target.value); ev.target.blur(); });
  $("seed").addEventListener("change", ev => { setSeed(+ev.target.value); ev.target.blur(); });
  $("view").addEventListener("change", ev => { render(); ev.target.blur(); });

  // ---------------------------------------------------------------- start (level, seed and view may come from the URL hash)
  $("rp-speed").innerHTML = SPEEDS.map((v, i) => `<option value="${i}">Speed: ${v} steps/s</option>`).join("");
  $("rp-speed").value = rpSpeed;
  $("level").innerHTML = V.LEVELS.map((l, k) => `<option value="${k}">${k + 1}. ${l.title}</option>`).join("");
  const h = new URLSearchParams(location.hash.slice(1));
  const li = V.LEVELS.findIndex(l => l.id === h.get("level"));
  if (VIEWS.includes(h.get("view"))) $("view").value = h.get("view");
  level = V.LEVELS[li >= 0 ? li : 0]; $("level").value = V.LEVELS.indexOf(level);
  seed = Math.max(1, parseInt(h.get("seed"), 10) || 1); $("seed").value = seed;
  newGame();
})();
