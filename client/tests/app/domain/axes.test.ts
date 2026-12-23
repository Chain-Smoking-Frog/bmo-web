import { describe, expect, test } from "bun:test";

import { ADVISOR_NONE, advisorChoices, advisorElsewhere, advisorPicked, advisorShown, ceilingDefault, defaultThreshold, markedDefault, roadText, SUBAGENT_MODEL_NONE, subagentModelChoices, subagentModelPicked, subagentModelShown, thinkingDefault, thresholdText } from "../../../apps/web/app/domain/axes";
import { headOffset, sticksToBox } from "../../../apps/web/app/domain/held-heads";
import { wording } from "../../../apps/web/shared/wording";

import type { RoadView, ProviderModelsView, ProviderView } from "../../../apps/web/shared/axes";

// The defaults the agency's providers and models declare, marked where a value equals them (docs/web.md, 「The default
// among choices」).

const t = wording;

const provider = (name: string, foldRatioDefault: number | null): ProviderView => ({
  name, label: name, enabled: true, registered: false, lines: [], reason: null, reasonEnglish: null, foldRatioDefault, keyFile: null, takesWorkspace: false, workspace: null, ownersEngine: true,
  takesAdvisor: false, advisorWords: [], takesSubagentModel: false, subagentModelWords: [], peakHours: []
});
const entry = (name: string): RoadView => ({ provider: name, model: "model-a", effort: null, thinking: null, answerTokens: null, advisor: null, subagentModel: null });
const models: ProviderModelsView = {
  provider: "provider-a",
  models: [{ id: "model-a", efforts: [], inService: true, thinking: false, answerTokens: 8192 }, { id: "model-b", efforts: [], inService: null, thinking: null, answerTokens: null }],
  staleReadAt: null
};

describe("a compaction threshold", () => {
  test("is the row's default where it equals the declared one of its road's provider", () => {
    const providers = [provider("provider-a", 0.85), provider("provider-b", 0.6)];
    const fallback = defaultThreshold(providers, "provider-b");

    expect(fallback).toBe(0.6);
    expect(thresholdText(t, 0.6, fallback)).toBe(wording("agents.label.default_marked", { value: "60%" }));
    expect(thresholdText(t, 0.85, fallback)).toBe("85%");
  });

  test("is marked nowhere while its road's provider has not been read or declares none, or it names no road", () => {
    expect(defaultThreshold(undefined, "provider-a")).toBeNull();
    expect(defaultThreshold([provider("provider-a", null)], "provider-a")).toBeNull();
    expect(defaultThreshold([provider("provider-a", 0.85)], null)).toBeNull();
    expect(thresholdText(t, 0.85, null)).toBe("85%");
  });
});

describe("a model's declared run settings", () => {
  test("are its thinking default and answer ceiling, none where it declares none or is not listed", () => {
    expect(thinkingDefault(models, "model-a")).toBe(false);
    expect(ceilingDefault(models, "model-a")).toBe(8192);
    expect(thinkingDefault(models, "model-b")).toBeNull();
    expect(ceilingDefault(models, "model-c")).toBeNull();
    expect(thinkingDefault(null, "model-a")).toBeNull();
  });
});

describe("a held head of names", () => {
  test("stands as far down its table as the table's top has passed the box's top, never past its last row", () => {
    expect(headOffset(100, 150, 400, 40)).toBe(0);
    expect(headOffset(100, 60, 400, 40)).toBe(40);
    expect(headOffset(100, 59.6, 400, 40)).toBe(40);
    expect(headOffset(100, -500, 400, 40)).toBe(360);
  });

  test("is left alone where nothing between its table and the box scrolls, since it then sticks by itself", () => {
    const box = { parentElement: null } as Element;
    const own = { parentElement: box } as Element;
    const table = { parentElement: own } as Element;
    const drawn = (overflowX: string, overflowY: string) => () => ({ overflowX, overflowY });

    expect(sticksToBox(table, box, drawn("clip", "visible"))).toBe(true);
    expect(sticksToBox(table, box, drawn("auto", "auto"))).toBe(false);
    expect(sticksToBox(table, box, drawn("hidden", "auto"))).toBe(false);
  });
});

// A road on one line (docs/web.md, 「Agent management screen」): a supervisor's road cell and a role agent's alike.
describe("a road on one line", () => {
  test("is its provider's word, its model and its effort, and none where it names no provider", () => {
    const providers = [{ ...provider("provider-a", null), label: "Provider A" }];

    expect(roadText(providers, { ...entry("provider-a"), effort: "high" })).toBe("Provider A · model-a · high");
    expect(roadText(providers, entry("provider-a"))).toBe("Provider A · model-a");
    expect(roadText(providers, { provider: null, model: null, effort: null })).toBeNull();
  });
});

// A road's subagent model (docs/web.md, 「Agent management screen」): offered only where its provider declares it takes one.
describe("a road's subagent model", () => {
  const taking: ProviderView = { ...provider("provider-a", null), takesSubagentModel: true, subagentModelWords: ["word-a"] };

  test("is chosen among none, the provider's family words and its models, one neither carries kept", () => {
    expect(subagentModelChoices(t, taking, models, "model-z")).toEqual([
      [{ label: markedDefault(t, wording("agents.label.subagent_model_none"), true), value: SUBAGENT_MODEL_NONE }],
      [{ label: "word-a", value: "word-a" }],
      [{ label: "model-z", value: "model-z" }, { label: "model-a", value: "model-a" }, { label: "model-b", value: "model-b" }]
    ]);
  });

  test("is offered nowhere on a provider that takes none", () => {
    expect(subagentModelChoices(t, provider("provider-b", null), models, null)).toEqual([]);
  });

  test("stands as none in its select where the road names none, and none picked names none", () => {
    expect(subagentModelPicked(subagentModelShown(null))).toBeNull();
    expect(subagentModelPicked(subagentModelShown("word-a"))).toBe("word-a");
  });
});

// A road's advisor (docs/web.md, 「Agent management screen」): offered only where its provider declares it takes one.
describe("a road's advisor", () => {
  const taking: ProviderView = { ...provider("provider-a", null), label: "Provider A", takesAdvisor: true, advisorWords: ["word-a", "word-b"] };

  test("is chosen among none, the provider's family words and its models, a superseded model marked", () => {
    const held: ProviderModelsView = { ...models, models: [{ id: "model-a", efforts: [], inService: true, thinking: false, answerTokens: 8192 }, { id: "model-old", efforts: [], inService: false, thinking: null, answerTokens: null }] };

    expect(advisorChoices(t, taking, held, null)).toEqual([
      [{ label: markedDefault(t, wording("agents.label.switch_off"), true), value: ADVISOR_NONE }],
      [{ label: "word-a", value: "word-a" }, { label: "word-b", value: "word-b" }],
      [{ label: "model-a", value: "model-a" }, { label: "model-old", value: "model-old", description: wording("agents.label.model_superseded") }]
    ]);
  });

  test("keeps one the road names that neither list carries as its own choice", () => {
    expect(advisorChoices(t, taking, null, "model-z")[2]).toEqual([{ label: "model-z", value: "model-z" }]);
    expect(advisorChoices(t, taking, null, "word-a")).toHaveLength(2);
  });

  test("is offered nowhere on a provider that takes none or has not been read", () => {
    expect(advisorChoices(t, provider("provider-b", null), models, null)).toEqual([]);
    expect(advisorChoices(t, undefined, models, null)).toEqual([]);
  });

  test("stands as none in its select where the road names none, and none picked names none", () => {
    expect(advisorPicked(advisorShown(null))).toBeNull();
    expect(advisorPicked(advisorShown("word-a"))).toBe("word-a");
  });

  test("is said, on a provider that takes none, to be taken on the providers that declare one, and nowhere while none does", () => {
    expect(advisorElsewhere(t, [taking, provider("provider-b", null)])).toBe(wording("agents.message.advisor_only_on", { providers: "Provider A" }));
    expect(advisorElsewhere(t, [provider("provider-b", null)])).toBe("");
    expect(advisorElsewhere(t, undefined)).toBe("");
  });
});
