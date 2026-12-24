import { afterEach, expect, test } from "bun:test";

import { setModelRegistrations, shortModel } from "../../apps/web/shared/model-short";

// A model's short name where room is short (docs/web.md, 「Model names where room is short」): `<provider>/<model>`,
// the provider's letters, then the maker's letters, the family words' initials and the version digits; a registered
// engine is its resolved engine's letters alone, with no provider.

afterEach(() => setModelRegistrations([]));

test("a DeepSeek model is DS and its words' initials, then v and its version", () => {
  const cases = [
    ["deepseek-flash", "DS/DSF"],
    ["deepseek/deepseek-flash", "DS/DSF"],
    ["deepseek::deepseek-v4-pro", "DS/DSPv4"],
    ["deepseek/deepseek-v4.1-flash", "DS/DSFv41"],
    ["qwen3-turbo-chat-coder-iq1_m", "QTCC3"],
    ["registered/qwen3-turbo-chat-iq3_s", "QTC3"],
    ["registered::qwen3-turbo-chat-coder-iq1_m", "QTCC3"],
    ["claude-code/claude-opus-5-5", "CC/CO55"],
    ["claude-sonnet-5", "CC/CS5"],
    ["claude-code::claude-haiku-4-5", "CC/CH45"],
    ["gpt-5.6-sol", "CX/G56sol"],
    ["codex/gpt-5.6-sol", "CX/G56sol"]
  ] as const;

  for (const [model, short] of cases) expect(shortModel(model)).toBe(short);
});
test("a registered engine resolves its alias and carries no provider", () => {
  setModelRegistrations([{ key: "registered::chat-coder", provider: "registered", model: "qwen3-turbo-chat-coder" }]);

  expect(shortModel("registered::chat-coder")).toBe("QTCC3");
  expect(shortModel("registered/chat-coder")).toBe("QTCC3");
  expect(shortModel("registered::qwen3-turbo-chat-coder")).toBe("QTCC3");
});

test("a registered engine the owner named stands as that name, ahead of its engine's letters", () => {
  setModelRegistrations([
    { key: "registered::example-local", provider: "registered", model: "qwen3-turbo-chat", label: "EX" },
    { key: "registered::chat-coder", provider: "registered", model: "qwen3-turbo-chat-coder", label: " " }
  ]);

  expect(shortModel("registered::example-local")).toBe("EX");
  expect(shortModel("registered/example-local")).toBe("EX");
  // A blank name is no name: the engine's letters stand.
  expect(shortModel("registered::chat-coder")).toBe("QTCC3");
});

test("a registered alias no registration names stands as the alias itself", () => {
  setModelRegistrations([{ key: "registered::chat-coder", provider: "registered", model: "qwen3-turbo-chat-coder" }]);

  expect(shortModel("registered::mystery-coder")).toBe("mystery-coder");
  expect(shortModel("registered::mystery-coder-iq1_m")).toBe("mystery-coder-iq1_m");
});

test("a model no rule shortens stands whole, and a provider no letters are written for keeps its model whole", () => {
  expect(shortModel("openrouter/nvidia/nemotron-3-ultra-550b-a55b:free")).toBe("openrouter/nvidia/nemotron-3-ultra-550b-a55b:free");
  expect(shortModel("registered/hy-mt2-7b")).toBe("hy-mt2-7b");
  expect(shortModel("")).toBe("");
});
