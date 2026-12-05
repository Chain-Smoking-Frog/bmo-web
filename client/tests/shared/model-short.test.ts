import { afterEach, expect, test } from "bun:test";

import { setModelRegistrations, shortModel } from "../../apps/web/shared/model-short";

// A model's short name where room is short (docs/web.md, 「Model names where room is short」): `<provider>/<model>`,
// the provider's letters, then the maker's letters, the family words' initials and the version digits; a registered
// engine is its resolved engine's letters alone, with no provider.

afterEach(() => setModelRegistrations([]));

test("a DeepSeek model is DS and its words' initials, then v and its version", () => {
  expect(shortModel("deepseek-flash")).toBe("DS/DSF");
  expect(shortModel("deepseek/deepseek-flash")).toBe("DS/DSF");
  expect(shortModel("deepseek::deepseek-v4-pro")).toBe("DS/DSPv4");
  expect(shortModel("deepseek/deepseek-v4.1-flash")).toBe("DS/DSFv41");
});

test("a Qwen engine is Q and its words' initials, then its version digits, with no provider of its own", () => {
  expect(shortModel("qwen3-turbo-chat-coder-iq1_m")).toBe("QTCC3");
  expect(shortModel("registered/qwen3-turbo-chat-iq3_s")).toBe("QTC3");
  expect(shortModel("registered::qwen3-turbo-chat-coder-iq1_m")).toBe("QTCC3");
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

test("a Claude model is C and its family's initial, then its version digits with no v", () => {
  expect(shortModel("claude-code/claude-opus-5-5")).toBe("CC/CO55");
  expect(shortModel("claude-sonnet-5")).toBe("CC/CS5");
  expect(shortModel("claude-code::claude-haiku-4-5")).toBe("CC/CH45");
});

test("a GPT model is G, its version digits, then the family word as it is written", () => {
  expect(shortModel("gpt-5.6-sol")).toBe("CX/G56sol");
  expect(shortModel("codex/gpt-5.6-sol")).toBe("CX/G56sol");
});

test("a model no rule shortens stands whole, and a provider no letters are written for keeps its model whole", () => {
  expect(shortModel("openrouter/nvidia/nemotron-3-ultra-550b-a55b:free")).toBe("openrouter/nvidia/nemotron-3-ultra-550b-a55b:free");
  expect(shortModel("registered/hy-mt2-7b")).toBe("hy-mt2-7b");
  expect(shortModel("")).toBe("");
});
