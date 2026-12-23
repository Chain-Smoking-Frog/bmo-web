import { describe, expect, test } from "bun:test";

import { laidChange, laidFormOf } from "../../../apps/web/app/domain/agent-laid";

import type { OwnAgentSettings, OwnOrigins, OwnRolePreset } from "../../../apps/web/shared/own-agents";

// What a save of an own agent's settings sends (the agency's docs/role-agents.md, 「A person's own agents」).

const preset: OwnRolePreset = { prompt: "role text", providerPrompts: { "provider-a": "role words" }, bundles: ["bundle-a"], skills: ["skill-a"], followsAsker: true };

const set: OwnAgentSettings = { prompt: "own text", providerPrompts: { "provider-a": "own words" }, bundles: [], skills: ["skill-b"], followsAsker: false, mcpOff: ["tool-a"], sessions: "fresh", keepsCache: true, foldRatio: 0.625 };

const unset: OwnAgentSettings = { prompt: null, providerPrompts: {}, bundles: null, skills: null, followsAsker: null, mcpOff: [], sessions: "keep", keepsCache: false, foldRatio: null };

function originsOf(origin: "own" | "default"): OwnOrigins {
  return { prompt: origin, providerPrompts: {}, bundles: origin, skills: origin, followsAsker: origin, mcpOff: origin, sessions: origin, keepsCache: origin, foldRatio: origin };
}

const formOf = (stored: OwnAgentSettings, origin: "own" | "default") => laidFormOf(stored, originsOf(origin), preset, ["provider-a", "provider-b"]);

// Every setting given back to the role or the default.
function givenBack() {
  const form = formOf(set, "own");

  for (const setting of Object.keys(form.own) as (keyof typeof form.own)[]) form.own[setting] = false;
  form.providerPrompts["provider-a"]!.own = false;

  return form;
}

describe("an own agent's save", () => {
  test("sends nothing for a form left as it was opened", () => {
    expect(laidChange(formOf(set, "own"), set, [])).toEqual({});
    expect(laidChange(formOf(unset, "default"), unset, [])).toEqual({});
  });

  test("gives a setting back to the role by null and to its default by the default's value", () => {
    expect(laidChange(givenBack(), set, [])).toEqual({
      prompt: null,
      providerPrompts: { "provider-a": null },
      bundles: null,
      skills: null,
      followsAsker: null,
      mcpOff: [],
      sessions: "keep",
      keepsCache: false,
      foldRatio: null
    });
  });

  test("keeps a provider's empty text apart from following the role, and an empty list from none", () => {
    const form = formOf(unset, "default");

    form.providerPrompts["provider-b"] = { own: true, text: "  " };
    form.own.bundles = true;
    form.bundles = [];
    form.own.foldRatio = true;
    form.threshold = 40;

    expect(laidChange(form, unset, [])).toEqual({ providerPrompts: { "provider-b": "" }, bundles: [], foldRatio: 0.4 });
  });

  test("sends no setting of a group held fixed", () => {
    expect(laidChange(givenBack(), set, ["instructions", "extensions", "settings"])).toEqual({ followsAsker: null });
    expect(laidChange(givenBack(), set, ["roads", "instructions", "extensions", "settings"])).toEqual({});
  });
});
