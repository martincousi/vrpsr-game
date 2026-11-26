// Averages reported in Kullman et al. (2026), per experiment set, and this game's own nearest-neighbour averages.
// The paper's values are averages over its own 250 simulated instances (Section 6.1, p. 13); they are not values
// for any seed of this game. Page numbers refer to the preprint. Only numbers printed in the paper are used; none
// is read off a bar length. See README.md, "Paper's reported averages".
(function (root) {
  "use strict";
  // rows: [label, paper value or null (not reported), key of this game's average or null]
  const PAPER = {
    set1: {
      set: "1",
      source: "Figure 5 (p. 15); same values in the text, p. 14.",
      note: "EVPI: expected value with perfect information, an upper (dual) bound on the value of an optimal policy (pp. 9, 11).",
      rows: [
        ["Deep RL agent, Survey View", 22.3, null],
        ["Deep RL agent, Vehicle View", 21.9, null],
        ["Deep RL agent, Zoom View", 21.8, null],
        ["Deep RL agent, World View", 3.4, null],
        ["Reoptimization, preemptive (Reopt-WP)", 23.7, null],
        ["Reoptimization, committed (Reopt-WOP)", 21.0, null],
        ["NN-WP", 23.5, "nnwp"],
        ["NN-WOP", 23.1, "nnwop"],
        ["Perfect-information bound (EVPI)", 27.7, null],
      ],
    },
    set2: {
      set: "2",
      source: "Figure 7 (p. 16); same values in the text, p. 16.",
      note: "The paper does not display the benchmarks for set 2 (\"the increased resolution does not affect the " +
            "benchmarks\", p. 16) and trains no World agent; EVPI not shown.",
      rows: [
        ["Deep RL agent, Survey View", 17.3, null],
        ["Deep RL agent, Zoom View", 14.2, null],
        ["Deep RL agent, Vehicle View", 1.9, null],
        ["NN-WP", null, "nnwp"],
        ["NN-WOP", null, "nnwop"],
      ],
    },
    set3: {
      set: "3",
      source: "Figure 9 (p. 18); same values in the text, p. 17.",
      note: "Only the Survey agent is trained on set 3; no EVPI for 100 requests (intractable, p. 13).",
      rows: [
        ["Deep RL agent, Survey View", 63.5, null],
        ["Reoptimization, preemptive (Reopt-WP)", 57.3, null],
        ["Reoptimization, committed (Reopt-WOP)", 55.9, null],
        ["NN-WP", 59.0, "nnwp"],
        ["NN-WOP", 60.5, "nnwop"],
      ],
    },
    set4d: {
      set: "4d",
      source: "Figure 13 (p. 20), its printed data labels; the text (p. 18) gives only the +51.5% of fine tuning.",
      note: "Survey agent trained on set 3, then fine-tuned on 4d for 10 million epochs (pp. 12-13). No EVPI (p. 13).",
      rows: [
        ["Deep RL agent, Survey View (trained on set 3)", 41.5, null],
        ["Deep RL agent, Survey View (fine-tuned on 4d)", 62.9, null],
        ["Reoptimization, preemptive (Reopt-WP)", 48.7, null],
        ["Reoptimization, committed (Reopt-WOP)", 48.4, null],
        ["NN-WP", 55.9, "nnwp"],
        ["NN-WOP", 56.7, "nnwop"],
      ],
    },
  };

  // This game's nearest-neighbour baselines, total requests served over seeds 1..250 (engine.js; the test
  // test/paper_test.js recomputes them). Average = total / 250.
  const OURS = {
    seeds: 250,
    set1: { nnwp: 6001, nnwop: 5957 },
    set2: { nnwp: 6067, nnwop: 6037 },
    set3: { nnwp: 15806, nnwop: 16084 },
    set4d: { nnwp: 14985, nnwop: 15406 },
  };

  const api = { PAPER, OURS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.VRPSR_PAPER = api;
})(this);
