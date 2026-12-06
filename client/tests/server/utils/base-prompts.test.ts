import { describe, expect, test } from "bun:test";

import { basePromptViewOf } from "../../../apps/web/server/utils/base-prompts";

// A base prompt as the agency's prompt documents answer it, read into the screen's shape (the agency's docs/api.md,
// 「prompt-documents」).

describe("a base prompt", () => {
  test("carries its label, its length and whether it follows the release and differs from it", () => {
    expect(basePromptViewOf({ name: "dsh", kind: "base", text: "text-a", label: "dsh harness", characters: 6, followsRelease: false, differsFromRelease: true })).toEqual({
      name: "dsh", label: "dsh harness", text: "text-a", characters: 6, followsRelease: false, differsFromRelease: true
    });
  });

  test("reads a release field the agency leaves out as a person's own text with nothing to put back", () => {
    expect(basePromptViewOf({ name: "base-a", kind: "base", text: "a\u{1F600}" })).toEqual({ name: "base-a", label: "base-a", text: "a\u{1F600}", characters: 2, followsRelease: false, differsFromRelease: false });
  });
});
