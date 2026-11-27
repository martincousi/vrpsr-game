# VRPSR game

The vehicle routing problem with stochastic requests (VRPSR), played as a game in the browser. One vehicle leaves
the depot; customers request service at random times and places over a 6-hour day; the player drives the vehicle
pixel by pixel onto as many requests as possible and must be back at the depot when time runs out.

Open `index.html` in a browser (no build step, no server needed). Level, seed and view can be set in the URL hash,
e.g. `index.html#level=set3&seed=7&view=survey`.

Source: Kullman ND, Dudorov N, Cousineau M, Mendoza JE, Goodson JC (2026) Gamifying the vehicle routing problem
with stochastic requests. *INFORMS Journal on Computing* 38(5):1543-1557. Page numbers below refer to the preprint.

## Game design implemented

The **Survey View** (Section 3, p. 7; Figure 3d): the vehicle stays in the centre of a zoomed field of vision
(84 x 84 pixels on the paper's levels) and a minimap of the whole area sits in the top-left corner. It is the view
on which the paper's agents did best in every experiment where it was tested (Figures 5, 7, 9: 22.3 vs 21.9 Vehicle,
21.8 Zoom, 3.4 World on set 1; 17.3 vs 14.2 Zoom on set 2). The other three views (Zoom, Vehicle, World) are offered
as display options; the rules are the same in all four, only the picture differs.

## Rules as implemented (`engine.js`)

- The service area is a square of `size` x `size` pixels; the depot is at pixel (`floor(size/2)`, `floor(size/2)`);
  the vehicle starts at the depot.
- Time `t` counts moves, from 0 to `epochs`. At each epoch the player picks one of five actions: up, down, left,
  right (one pixel), or wait.
- After the move, `t` increases by one, the requests with arrival time `t` appear, and every visible, unserved
  request on the vehicle's pixel is served (+1 each). Requests with arrival time 0 are visible at the start.
- A move is legal only if it stays in the area and the Manhattan distance from the new pixel to the depot is at most
  the time then left. So the vehicle can never be stranded, and the game ends at `t = epochs`, at the depot.
- Score: number of requests served.
- Requests: in each epoch `t = 0..epochs-1`, a Poisson number with mean `expected / epochs` arrive. Each picks an
  area with the area probabilities, then a location from a bivariate normal centred on the area (sd 1 km, no
  correlation), converted to a pixel.
- Instances are generated from `(level, seed)` by a seeded generator, so a level is reproducible and the baselines
  play exactly the requests the player sees.

## Levels

| # | Level | Pixels | Epochs | Expected requests | Areas | Field of vision |
| - | ----- | ------ | ------ | ----------------- | ----- | --------------- |
| 1 | Warm-up (not in the paper) | 50 x 50 | 374 | 15 | 3, set-1 probabilities | 42 |
| 2 | Paper set 1 | 100 x 100 | 749 | 30 | 3: 1/4, 1/2, 1/4 | 84 |
| 3 | Paper set 3 | 100 x 100 | 749 | 100 | 3: 1/4, 1/2, 1/4 | 84 |
| 4 | Paper set 4d | 100 x 100 | 749 | 100 | 4: 1/4 each | 84 |
| 5 | Paper set 2 | 200 x 200 | 1499 | 30 | 3: 1/4, 1/2, 1/4 | 84 |

## Controls

All play is by keyboard; the on-screen pad is for phones.

| Key | Action |
| --- | --- |
| Arrow keys | Move one pixel (hold to keep moving) |
| Shift + arrow | Move 5 pixels (5 single moves; stops at the first refused one) |
| Space or `.` | Wait one step; Shift + Space waits 10 |
| `E` twice | Drive back to the depot (horizontal first, then vertical), wait there until the end |
| `V` | Change view (Survey, Zoom, Vehicle, World) |
| `R` / `N` | Restart / next seed |
| `1`-`5` | Choose a level |
| `W` | Watch replays: open or close the replay bar (any time; `P` also works) |
| `O` | Show or hide the references (both NN routes, dashed, over yours; any time; `B` also works) |

Replay keys (while the replay bar is open, keys act on the replay only; the same actions have buttons):

| Key | Action |
| --- | --- |
| Space or `K` | Play / pause (play at the end restarts from the start) |
| Left / Right arrow | One step back / forward; with Shift, 10 steps |
| Home / End | Go to the start / the end |
| Up / Down arrow | Previous / next item in "Watch:" (Your game, NN-WP, NN-WOP), at the same step |
| `-` / `+` | Slower / faster: 5, 10, 25, 50 (default), 100, 250 or 500 steps per second |
| `V` | Change view (the replay opens in the World View) |
| `O` | Show or hide the references' whole routes under the replayed one |
| `Esc` or `W` | Close the replay bar (the previous view and the game come back as they were) |

The scrubber under the buttons moves to any step (mouse, touch, or arrows when it has the focus).

## Page layout

The page follows the interface conventions shared by the games on the site (the same layout, names, keys and
colours in every game). Left: the toolbar (level, seed, New seed, Restart), a second row with the view and Finish,
the board, the status line, the replay bar right under it, and the board legend. Right: "Your game" (served, higher
is better; time left; requests so far; waiting now; all requests of the day, shown at the end), "References on this
instance" (NN-WP in orange `#E69F00`, NN-WOP in pink `#CC79A7`, the same colours in the stats swatches, the overlay
and the replays; the player's route is navy `#003DA5`), the actions row "Watch replays" (`W`) and "Show references"
(`O`), the touch pad, the help, and the paper's averages (collapsed). The citation is in the footer.

## References shown

On the same instance: **NN-WP** (nearest neighbour with preemption) and **NN-WOP** (without preemption), the two
nearest-neighbour benchmarks of Section 5 (p. 11). Reoptimization (MILP) policies, the paper's learned agents and the
perfect-information bound are not implemented, so they have no score for a given seed; their averages as reported
in the paper are shown in a separate block (next section).

## Replays

"Watch replays" opens the replay bar under the status line, with the controls
`[Watch: Your game v] [⇤ Start] [← Back] [▶ Play] [Forward →] [End ⇥] [Speed v] [✕ Close]`, a scrubber and a running
line (step k of T, served so far, time of day, requests waiting). It plays back the player's own game (the moves made
so far, or the whole day once it is over), the NN-WP route or the NN-WOP route on the same day: the vehicle moves
along its route, requests appear at their arrival time (green, or light green when they can no longer be reached in
time by this vehicle), turn grey when this route serves them, and the ones still unserved at the end get a red
outline; the time bar shows the time left. The replay opens in the World View (the
whole area); `V` switches to the other views, which follow the replayed vehicle.

The replay is driven by the route's action sequence (the one the engine produced for a reference, or the player's
history), re-stepped through the rules engine (`Replay` in `engine.js`), not by a separate simulation. Its final
score therefore equals the score shown for that route in the stats grids; the running line says so if it ever did
not, and the tests check it on every level for seeds 1-250, against the engine and the independent recount.

**Spoilers are allowed.** Replays and references work at any time, also during the day, with no confirmation (the
owner's choice for class use), although the references' routes and replays show requests that have not yet appeared
to the player. They never end the day: while the replay bar is open the game waits, and closing it (or hiding the
references) returns to the game as it was, and play goes on. The references' scores are shown from the start.

## Paper's reported averages

For the levels that correspond to a paper set (all but the warm-up level), a collapsed block "Paper's reported
averages (paper instances, not this one)" under the help lists the averages the paper reports over its own 250
simulated instances (Section 6.1, p. 13), and, for NN-WP and NN-WOP, this game's averages over seeds 1-250 (exact totals in `paper.js`,
recomputed by `test/paper_test.js`). The paper's instances are not this game's seeds, so these are not values for
the day being played. Data: `paper.js`.

| Method | Set 1 | Set 2 | Set 3 | Set 4d |
| --- | --- | --- | --- | --- |
| Deep RL agent (categorical DQN), Survey View | 22.3 | 17.3 | 63.5 | 41.5 (trained on set 3), 62.9 (fine-tuned on 4d) |
| Deep RL agent, Vehicle View | 21.9 | 1.9 | - | - |
| Deep RL agent, Zoom View | 21.8 | 14.2 | - | - |
| Deep RL agent, World View | 3.4 | - | - | - |
| Reopt-WP (reoptimization, MILP, with preemption) | 23.7 | not shown | 57.3 | 48.7 |
| Reopt-WOP (reoptimization, without preemption) | 21.0 | not shown | 55.9 | 48.4 |
| NN-WP, paper | 23.5 | not shown | 59.0 | 55.9 |
| NN-WOP, paper | 23.1 | not shown | 60.5 | 56.7 |
| EVPI (perfect-information bound) | 27.7 | not shown | - | - |
| NN-WP, this game, seeds 1-250 | 24.0 | 24.3 | 63.2 | 59.9 |
| NN-WOP, this game, seeds 1-250 | 23.8 | 24.1 | 64.3 | 61.6 |

Sources (page numbers of the preprint):

- Set 1: Figure 5 (p. 15); all nine values are also stated in the text (p. 14).
- Set 2: Figure 7 (p. 16) and the text (p. 16): agents only. The paper does not display the benchmarks for set 2
  ("Because the increased resolution does not affect the benchmarks, their performance values are not displayed",
  p. 16), trains no World agent on it, and the EVPI, although estimated for 30 expected requests (p. 13), is not
  shown for set 2.
- Set 3: Figure 9 (p. 18); all five values are also stated in the text (p. 17). Only the Survey agent is trained.
  No EVPI for 100 expected requests ("Tractability issues prevent estimation of meaningful bounds", p. 13).
- Set 4d: Figure 13 (p. 20). The body text gives none of these six values, only that fine tuning "raises the
  expected requests served by 51.5 percent" (p. 18). The values are the numbers printed as data labels in Figure 13
  (they are in the figure's text, not read off the bar lengths); 62.9 / 41.5 = 1.516 agrees with the 51.5 % within
  rounding (checked in `test/paper_test.js`). Fine tuning: 10 million additional epochs on 4d instances (pp. 12-13).
- Sets 4a, 4b and 4c (Figures 10-12) have no level here.

The paper gives no per-instance values, no standard errors and no confidence intervals for these averages.

## Files

| File | What |
| --- | --- |
| `index.html`, `ui.js` | Page and user interface (canvas drawing, keyboard input, replay player) |
| `engine.js` | Rules engine: instance generator, game state, legal actions, step, score, baselines, replay, independent recount. UMD module, loads in node |
| `paper.js` | The paper's reported averages per set, with sources, and this game's NN averages over seeds 1-250 |
| `test/engine_test.js` | Node tests of the rules and baselines |
| `test/replay_test.js` | Replay: the replayed action sequences reproduce the scores (engine and independent recount) |
| `test/paper_test.js` | `paper.js`: structure, and this game's NN totals recomputed with the engine |
| `test/ui_test.js` | Stub-DOM test of `index.html` and `ui.js`: the shared conventions (ids, layout order, labels, keys `W` and `O`, colours), replays and references at any time without ending the day, each replay ending on the stats values |

Tests: `node test/run_all.js` runs every `test/*_test.js` (node 22, no dependencies).

## Assumptions and deviations from the paper

1. **Design choice.** Survey View as the main view (Section 3, p. 7; Section 6.2, Figures 5, 7, 9). The other views
   are display options only.
2. **Epochs and time.** Section 6.1 (p. 11) has 750 time steps of 0.008 h, "749 epochs plus a final time step that
   concludes service", and a Poisson rate of 30/749 per step. Here: 749 decision epochs (moves), arrivals in epochs
   0..748, the game ends after the 749th move. The "final time step" is not modelled separately. Set 2 uses 1499
   epochs (p. 12). Hours shown on the page are steps x 6 / (epochs + 1).
3. **Order within an epoch** (not specified): move, then reveal the new arrivals, then serve. A request that appears
   on the vehicle's pixel is served at once; several requests on one pixel each count.
4. **Return to the depot.** The paper requires the vehicle to be back at the depot by the end of the horizon
   (Section 3, p. 6; Section 5, latest service time $l_i = T - d_{i0}$) and ends training episodes once only moves
   toward the depot remain (Section 6.1, p. 12). Here moves that would make the return impossible are refused, and
   play continues to the end of the horizon; requests passed on the way back still count.
5. **Locations.** Kilometres are converted to pixels by `floor(km / pixel size)`; a draw outside the area is redrawn
   from the same area (the paper does not say how out-of-area draws are handled). Depot "in the centre" (p. 12) is
   taken as pixel (50, 50) on a 100-pixel area.
6. **Start.** The vehicle starts at the depot. The paper starts training episodes at a random location to speed up
   exploration (p. 12); that is a training device, not part of the problem.
7. **Field of vision.** 84 x 84 pixels for Zoom and Survey on the paper's levels (Table 2). With an even width the
   vehicle sits one pixel right of and above the geometric centre. The Vehicle View has the size of the whole area,
   centred on the vehicle (Figure 3b). The warm-up level uses 42 pixels (my choice).
8. **Minimap.** The paper's minimap averages the colours of the pixels it aggregates (p. 7). Here it is drawn as a
   downscaled area with dots for requests, depot and vehicle, 30% of the board width, plus an outline of the part
   shown on the board (not in the paper).
9. **Drawing.** Colours follow the paper's description (green requests, blue depot, pink vehicle square with an open
   centre pixel, time bar on top; Section 3, pp. 5-6), drawn as simple shapes; markers are enlarged to at least
   3 screen pixels. Two aids not in the paper: requests that can no longer be served in time are drawn lighter, and
   the time bar turns red when the time left exceeds the trip back to the depot by 5% of the horizon or less.
10. **Turn-based.** Time advances only when the player acts; there is no real-time clock. The paper's agents also act
    once per epoch. Multi-step keys (Shift, `E`) are sequences of single legal actions.
11. **No undo.** Undoing would show future requests and remove the uncertainty that defines the problem.
12. **Warm-up level** is not in the paper: same 20 km region and 6 h day at 0.4 km per pixel (374 epochs), 15 expected
    requests.
13. **Nearest-neighbour baselines** (Section 5, p. 11). The paper says only that they move to the closest pending
    request, with or without preemption. Filled in here: Manhattan distance (as in the paper's MILP); ties go to the
    earliest request; only requests that still allow a return to the depot in time are candidates (consistent with
    $l_i$); the path is horizontal first, then vertical, and with no candidate the vehicle waits if it has time to spare,
    else heads to the depot (both taken from the reoptimization policies' rule, p. 11). NN-WP re-chooses its target
    every epoch; NN-WOP keeps it until served and chooses again only when it has no target.
14. **Random numbers.** mulberry32 generator, Knuth's Poisson sampler, Box-Muller normals; these are not the paper's
    instances. Over seeds 1-250 (the paper also uses 250 instances), this implementation's averages are
    NN-WP 24.0 and NN-WOP 23.8 on set 1 (paper: 23.5 and 23.1, Figure 5), NN-WP 63.2 and NN-WOP 64.3 on set 3
    (paper: 59.0 and 60.5, Figure 9) and NN-WP 59.9 and NN-WOP 61.6 on set 4d (paper: 55.9 and 56.7, Figure 13).
    The 100-request values are about 4-5 requests higher than the paper's; the cause is not known (different
    instances, or a detail of the paper's benchmarks not given in the text).
15. **Replays and references** (not in the paper). Available at any time, also during the day, although they show
    requests still to come; they do not end the day.
