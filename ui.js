// User interface of the VRPSR game. Rules live in engine.js; this file only draws and dispatches actions.
(function () {
  "use strict";
  const V = window.VRPSR;
  const $ = id => document.getElementById(id);
  const board = $("board"), ctx = board.getContext("2d");
  // Board colours are fixed (the board is its own picture, like the paper's figures) and work in both themes.
  const C = { out: "#1b2230", area: "#e6e8ec", bar: "#003DA5", barLow: "#c0392b", track: "#3a4456",
              req: "#1f9d55", far: "#9bbfa8", depot: "#003DA5", veh: "#d6336c", served: "#8a94a3",
              missed: "#c0392b", path: "#003DA5", base: "#E69F00", fov: "#5f6b7a" };
  const S = 504, TOP = 24;                    // board side and height of the time-bar band, in canvas pixels
  const VIEWS = ["survey", "zoom", "vehicle", "world"];
  let level = V.LEVELS[0], seed = 1, inst = null, game = null, nnwp = null, nnwop = null;
  let finishArmed = false, showBase = false;

  // ---------------------------------------------------------------- game setup
  function newGame() {
    inst = V.generateInstance(level, seed);
    game = new V.Game(inst);
    nnwp = V.runPolicy(inst, V.nearestNeighbor(true));
    nnwop = V.runPolicy(inst, V.nearestNeighbor(false));
    finishArmed = false; showBase = false;
    try { history.replaceState(null, "", `#level=${level.id}&seed=${seed}&view=${$("view").value}`); } catch (e) { /* file:// */ }
    flash("");
    render();
  }
  function setLevel(k) { level = V.LEVELS[k]; $("level").value = k; newGame(); }
  function setSeed(s) { seed = Math.max(1, Math.floor(s) || 1); $("seed").value = seed; newGame(); }

  function flash(t) { $("msg").textContent = t; }

  // Up to n steps of action a; stops (with a reason) at the first refused one.
  function act(a, n = 1) {
    if (game.done) return;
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

  function finish() {
    if (game.done) return;
    if (!finishArmed) { finishArmed = true; flash("Press E (or Finish) again to drive back to the depot and end the day."); return; }
    while (!game.done) game.step(V.stepToward(game.pos, game.depot));   // always legal: shortest path, then wait
    finishArmed = false;
    render();
  }

  // ---------------------------------------------------------------- drawing
  function viewBox() {
    const W = inst.size, v = $("view").value;
    if (v === "world" || game.done) return { F: W, ox: 0, oy: 0 };
    const F = v === "vehicle" ? W : level.fov, h = Math.floor(F / 2);
    return { F, ox: game.pos[0] - h, oy: game.pos[1] - h };
  }

  function render() {
    const W = inst.size, R = inst.requests, { F, ox, oy } = viewBox(), c = S / F;
    const X = x => (x - ox) * c, Y = y => TOP + (F - 1 - (y - oy)) * c;   // top-left corner of a cell
    const cell = (x, y, col, min = 3) => {
      const s = Math.max(c, min), d = (s - c) / 2;
      ctx.fillStyle = col; ctx.fillRect(X(x) - d, Y(y) - d, s, s);
    };
    ctx.clearRect(0, 0, board.width, board.height);

    // time bar: length = time left; red when there is little slack beyond the trip back to the depot
    const slack = game.remaining - V.manhattan(game.pos, game.depot);
    ctx.fillStyle = C.out; ctx.fillRect(0, 0, S, TOP - 4);
    ctx.fillStyle = C.track; ctx.fillRect(4, 4, S - 8, TOP - 12);
    ctx.fillStyle = slack <= 0.05 * inst.epochs ? C.barLow : C.bar;
    ctx.fillRect(4, 4, (S - 8) * game.remaining / inst.epochs, TOP - 12);

    // playable area, clipped to the board
    ctx.save();
    ctx.beginPath(); ctx.rect(0, TOP, S, S); ctx.clip();
    ctx.fillStyle = C.out; ctx.fillRect(0, TOP, S, S);
    ctx.fillStyle = C.area; ctx.fillRect(X(0), Y(W - 1), W * c, W * c);

    cell(game.depot[0], game.depot[1], C.depot, 4);
    if (game.done) {
      R.forEach((q, i) => {
        if (game.servedAt[i] >= 0) cell(q.x, q.y, C.served);
        else { const s = Math.max(c, 4), d = (s - c) / 2; ctx.strokeStyle = C.missed; ctx.lineWidth = 1.5;
               ctx.strokeRect(X(q.x) - d + 0.75, Y(q.y) - d + 0.75, s - 1.5, s - 1.5); }
      });
      drawPath(game.path, C.path, [], X, Y, c);
      if (showBase) drawPath(nnwp.path, C.base, [5, 4], X, Y, c);
    } else {
      for (const i of game.pending) cell(R[i].x, R[i].y, game.canServe(i) ? C.req : C.far);
    }
    drawVehicle(X(game.pos[0]), Y(game.pos[1]), c);
    ctx.restore();

    if ($("view").value === "survey" && !game.done) drawMinimap(F, ox, oy);
    updateStats();
  }

  function drawVehicle(x, y, c) {       // pink square with an open centre pixel (the vehicle's position)
    const hole = Math.max(c, 3), s = Math.max(3 * c, hole + 6), cx = x + c / 2, cy = y + c / 2;
    ctx.fillStyle = C.veh; ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    ctx.fillStyle = C.area; ctx.fillRect(cx - hole / 2, cy - hole / 2, hole, hole);
  }

  function drawPath(path, col, dash, X, Y, c) {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, c * 0.4); ctx.setLineDash(dash); ctx.lineJoin = "round";
    ctx.beginPath();
    path.forEach(([x, y], k) => (k ? ctx.lineTo : ctx.moveTo).call(ctx, X(x) + c / 2, Y(y) + c / 2));
    ctx.stroke(); ctx.setLineDash([]);
  }

  function drawMinimap(F, ox, oy) {      // downscaled overview of the whole area, top-left of the board
    const W = inst.size, M = Math.round(S * 0.3), m = M / W, x0 = 6, y0 = TOP + 6;
    const mx = x => x0 + x * m, my = y => y0 + (W - 1 - y) * m;
    const dot = (x, y, col, s) => { ctx.fillStyle = col; ctx.fillRect(mx(x) + m / 2 - s / 2, my(y) + m / 2 - s / 2, s, s); };
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = C.out; ctx.fillRect(x0 - 3, y0 - 3, M + 6, M + 6);
    ctx.fillStyle = C.area; ctx.fillRect(x0, y0, M, M);
    ctx.globalAlpha = 1;
    for (const i of game.pending) dot(inst.requests[i].x, inst.requests[i].y, game.canServe(i) ? C.req : C.far, 2.5);
    dot(game.depot[0], game.depot[1], C.depot, 3.5);
    dot(game.pos[0], game.pos[1], C.veh, 5);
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
    $("finish").disabled = game.done;
    $("compare").disabled = !game.done;
    $("compare").textContent = showBase ? "Hide NN-WP route" : "Show NN-WP route";
    if (game.done) {
      const n = inst.requests.length, best = Math.max(nnwp.score, nnwop.score);
      flash(`Day over: you served ${game.score} of ${n} requests (NN-WP ${nnwp.score}, NN-WOP ${nnwop.score})` +
            (game.score > best ? ". You beat both baselines." : ".") + " Grey: served; red outline: missed.");
    } else if (game.t === 0 && !finishArmed) flash("Arrow keys to move, Space to wait. Green squares are requests.");
  }

  // ---------------------------------------------------------------- input
  const KEYDIR = { ArrowLeft: "L", ArrowRight: "R", ArrowUp: "U", ArrowDown: "D" };
  document.addEventListener("keydown", ev => {
    const tag = ev.target.tagName;
    if (tag === "INPUT" || tag === "SELECT" || !game || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (tag === "BUTTON" && (ev.key === " " || ev.key === "Enter")) return;   // let a focused button act
    const k = ev.key, d = KEYDIR[k];
    let used = true;
    if (d) act(d, ev.shiftKey ? 5 : 1);
    else if (k === " " || k === ".") act("W", ev.shiftKey ? 10 : 1);
    else if (k === "e" || k === "E") finish();
    else if (k === "r" || k === "R") newGame();
    else if (k === "n" || k === "N") setSeed(seed + 1);
    else if (k === "v" || k === "V") { const s = $("view"); s.value = VIEWS[(VIEWS.indexOf(s.value) + 1) % VIEWS.length]; render(); }
    else if (k === "b" || k === "B") { if (game.done) { showBase = !showBase; render(); } }
    else if (k >= "1" && k <= String(V.LEVELS.length)) setLevel(+k - 1);
    else used = false;
    if (used) ev.preventDefault();
  });

  const click = (el, fn) => el.addEventListener("click", () => { fn(); el.blur(); });
  document.querySelectorAll("[data-act]").forEach(b => click(b, () => act(b.dataset.act)));
  click($("restart"), newGame);
  click($("newseed"), () => setSeed(seed + 1));
  click($("finish"), finish);
  click($("compare"), () => { showBase = !showBase; render(); });
  $("level").addEventListener("change", ev => { setLevel(+ev.target.value); ev.target.blur(); });
  $("seed").addEventListener("change", ev => { setSeed(+ev.target.value); ev.target.blur(); });
  $("view").addEventListener("change", ev => { render(); ev.target.blur(); });

  // ---------------------------------------------------------------- start (level, seed and view may come from the URL hash)
  $("level").innerHTML = V.LEVELS.map((l, k) => `<option value="${k}">${k + 1}. ${l.title}</option>`).join("");
  const h = new URLSearchParams(location.hash.slice(1));
  const li = V.LEVELS.findIndex(l => l.id === h.get("level"));
  if (VIEWS.includes(h.get("view"))) $("view").value = h.get("view");
  level = V.LEVELS[li >= 0 ? li : 0]; $("level").value = V.LEVELS.indexOf(level);
  seed = Math.max(1, parseInt(h.get("seed"), 10) || 1); $("seed").value = seed;
  newGame();
})();
