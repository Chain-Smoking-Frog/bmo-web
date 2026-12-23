import { describe, expect, test } from "bun:test";

import { laidChange, laidFormOf, settingLock } from "../../../apps/web/app/domain/agent-laid";

import type { OwnAgentSettings, OwnRolePreset } from "../../../apps/web/shared/own-agents";

// What a save of an own agent's settings sends (the agency's docs/role-agents.md, 「A person's own agents」).

const preset: OwnRolePreset = { prompt: "role text", providerPrompts: { "provider-a": "role words" }, bundles: ["bundle-a"], skills: ["skill-a"], followsAsker: true };

const set: OwnAgentSettings = { prompt: "own text", providerPrompts: { "provider-a": "own words" }, bundles: [], skills: ["skill-b"], followsAsker: false, mcpOff: ["tool-a"], sessions: "fresh", keepsCache: true, foldRatio: 0.625 };

const unset: OwnAgentSettings = { prompt: null, providerPrompts: {}, bundles: null, skills: null, followsAsker: null, mcpOff: [], sessions: "keep", keepsCache: false, foldRatio: null };

const formOf = (stored: OwnAgentSettings) => laidFormOf(stored, preset, ["provider-a", "provider-b"]);

// Every setting given back to the role or the default.
function givenBack() {
  const form = formOf(set);

  for (const setting of Object.keys(form.own) as (keyof typeof form.own)[]) form.own[setting] = false;
  form.providerPrompts["provider-a"]!.own = false;
  Object.assign(form, { mcpOff: [], sessions: "keep", keepsCache: false, threshold: null });

  return form;
}

describe("an own agent's save", () => {
  test("sends nothing for a form left as it was opened", () => {
    expect(laidChange(formOf(set), set, [])).toEqual({});
    expect(laidChange(formOf(unset), unset, [])).toEqual({});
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
    const form = formOf(unset);

    form.providerPrompts["provider-b"] = { own: true, text: "  " };
    form.own.bundles = true;
    form.bundles = [];
    form.threshold = 40;

    expect(laidChange(form, unset, [])).toEqual({ providerPrompts: { "provider-b": "" }, bundles: [], foldRatio: 0.4 });
  });

  test("sends no setting of a group held fixed", () => {
    expect(laidChange(givenBack(), set, ["instructions", "extensions", "settings"])).toEqual({ followsAsker: null });
    expect(laidChange(givenBack(), set, ["roads", "instructions", "extensions", "settings"])).toEqual({});
  });
});

describe("an own agent's setting", () => {
  test("is locked by a declaration before the right it asks, and the session settings ask none", () => {
    const none = { ownRoles: false, extensions: false, road: false };

    expect(settingLock("prompt", ["instructions"], none)).toBe("fixed");
    expect([settingLock("bundles", [], none), settingLock("mcpOff", [], none), settingLock("followsAsker", [], none), settingLock("sessions", [], none)]).toEqual(["ownRoles", "extensions", "road", null]);
    expect(settingLock("prompt", [], { ...none, ownRoles: true })).toBeNull();
  });
});
