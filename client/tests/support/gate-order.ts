import type { GatePartView } from "../../apps/web/shared/types";

// A gate order as the gate unit serves one: two parts of a round, the second with two gates starting together,
// one gate standing in both parts, two conditions, and a gate outside any round. The gate unit is not split, so
// the console's tests hold an order of their own with neutral names.
export const GATE_ORDER: GatePartView[] = [
  {
    part: "pre",
    inRound: true,
    steps: [
      { places: [{ key: "gate-a", condition: null }] },
      { places: [{ key: "gate-b", condition: null }, { key: "gate-c", condition: "fresh-session" }] }
    ]
  },
  {
    part: "post",
    inRound: true,
    steps: [{ places: [{ key: "gate-a", condition: null }] }, { places: [{ key: "gate-d", condition: "folding-dialect" }] }]
  },
  { part: "apart", inRound: false, steps: [{ places: [{ key: "gate-e", condition: null }] }] }
];
