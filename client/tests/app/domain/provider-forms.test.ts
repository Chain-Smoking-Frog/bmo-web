import { describe, expect, test } from "bun:test";

import { emptyProviderForm, laidAddresses, providerAdd, providerChange, providerForm, providerKeyFile, providerKeyName, providerRefusalPlace } from "../../../apps/web/app/domain/provider-forms";
import { standsOnItsOwnRoad } from "../../../apps/web/shared/axes";

import type { ProviderFormView } from "../../../apps/web/shared/axes";

// A custom provider's form as the providers tab holds and sends it (the agency's docs/providers.md): an add sends the
// whole form, a change only what differs from the form as it opened, and the registered models read the addresses a
// provider lays on them under the agency's joined node label.

function custom(over: Partial<ProviderFormView> = {}): ProviderFormView {
  return {
    name: "engine-a",
    label: "Engine A",
    enabled: true,
    registered: true,
    lines: [],
    reason: null,
    reasonEnglish: null,
    foldRatioDefault: null,
    keyFile: "engine-a.key",
    takesWorkspace: false,
    workspace: null,
    ownersEngine: true,
    takesAdvisor: false,
    advisorWords: [],
    takesSubagentModel: false,
    subagentModelWords: [],
    peakHours: [],
    builtIn: false,
    road: "registered",
    protocol: "openai",
    addresses: [{ node: "lab", url: "https://engine.example/v1/chat/completions", mostRuns: 2 }],
    models: [{ key: "model-a", label: "Model A", model: "model-a" }],
    ...over
  };
}

describe("a custom provider's form", () => {
  test("an add sends the whole form, its blank address rows dropped and an empty most as no limit", () => {
    const form = { ...emptyProviderForm(), name: " engine-a ", addresses: [{ node: "lab", url: "https://engine.example/v1/chat/completions", mostRuns: "" }, { node: "", url: "", mostRuns: "" }], models: ["model-a"] };

    expect(providerAdd(form)).toEqual({
      name: "engine-a",
      protocol: "openai",
      keyFile: null,
      addresses: [{ node: "lab", url: "https://engine.example/v1/chat/completions", mostRuns: null }],
      models: ["model-a"]
    });
  });

  test("a change sends only the fields that differ, a list whole", () => {
    const opened = providerForm(custom());
    const form = { ...opened, addresses: [{ ...opened.addresses[0]!, mostRuns: "4" }] };

    expect(providerChange(form, opened)).toEqual({ addresses: [{ node: "lab", url: "https://engine.example/v1/chat/completions", mostRuns: 4 }] });
    expect(providerChange(opened, opened)).toEqual({});
  });

  test("a label emptied returns to the provider's name, and a label equal to the name opens empty", () => {
    const opened = providerForm(custom());

    expect(providerChange({ ...opened, label: "" }, opened)).toEqual({ label: "engine-a" });
    expect(providerForm(custom({ label: "engine-a" })).label).toBe("");
  });

  test("a key typed in the form names its vault file in the request and never carries its value", () => {
    const form = { ...emptyProviderForm(), name: " engine-a ", newKey: "sk-typed-value", addresses: [{ node: "lab", url: "https://engine.example/v1/chat/completions", mostRuns: "" }], models: [] };

    expect(providerKeyName(form.name)).toBe("engine-a.key");
    expect(providerKeyFile(form)).toBe("engine-a.key");

    const added = providerAdd(form);

    expect(added.keyFile).toBe("engine-a.key");
    expect(JSON.stringify(added)).not.toContain("sk-typed-value");

    const opened = providerForm(custom({ keyFile: null }));
    const typed = { ...opened, newKey: "sk-typed-value" };
    const changed = providerChange(typed, opened);

    expect(changed).toEqual({ keyFile: "engine-a.key" });
    expect(JSON.stringify(changed)).not.toContain("sk-typed-value");
    expect(providerChange({ ...opened, newKey: null }, opened)).toEqual({});
  });

  test("a refused field stands under its box, an indexed one under its list, any other under the form", () => {
    expect(providerRefusalPlace("addresses[1].url")).toBe("addresses");
    expect(providerRefusalPlace("label")).toBe("label");
    expect(providerRefusalPlace("enabled")).toBe("form");
    expect(providerRefusalPlace(null)).toBe("form");
  });
});

describe("the addresses a custom provider lays", () => {
  test("stand on each model it lists under the provider's name and the node joined, with their most", () => {
    expect(laidAddresses([custom()], "model-a")).toEqual([{ node: "engine-a-lab", url: "https://engine.example/v1/chat/completions", mostRuns: 2 }]);
    expect(laidAddresses([custom()], "model-b")).toEqual([]);
  });

  test("are none where the provider is switched off", () => {
    expect(laidAddresses([custom({ enabled: false })], "model-a")).toEqual([]);
  });
});

describe("the road a provider is reached on", () => {
  test("a built-in provider stands on its own road and a custom one on the registry's", () => {
    expect(standsOnItsOwnRoad({ name: "deepseek", road: "deepseek" })).toBe(true);
    expect(standsOnItsOwnRoad({ name: "engine-a", road: "registered" })).toBe(false);
  });
});
