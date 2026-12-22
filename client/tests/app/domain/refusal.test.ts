import { describe, expect, test } from "bun:test";

import { faultOf } from "../../../apps/web/app/domain/pipeline-editor";
import { refusalOf, refusalText } from "../../../apps/web/app/domain/refusal";

// A lent editor's function refused (docs/web.md, 「Lent editors」), in the console's shape and in a borrowing screen's.

const DRAFT = { node: ["a", "b"].map((key) => ({ key, name: key, kind: "work" as const, agent: "coder", instruction: "", tool: null, repeat: null, commits: false, seat: null, declare: null, aside: false })), edge: [] };

describe("a refused call of an editor's function", () => {
  test("of the console's routes reads its code, sentence and places", () => {
    const refusal = refusalOf({ data: { message: "said", data: { code: "pipeline-invalid", nodes: ["b"], edges: [] } } });

    expect(refusal).toEqual({ sentence: "said", message: "said", code: "pipeline-invalid", nodes: ["b"], edges: [] });
    expect(faultOf(refusal, DRAFT, "one")).toEqual({ nodes: ["b"], edges: [] });
    expect(refusalText(refusal, { "pipeline-invalid": "key" }, (key) => `word:${key}`, "fallback")).toBe("said");
  });

  test("of a borrowing screen with a code and a sentence alone marks what the sentence names", () => {
    const thrown = Object.assign(new Error("pipeline one has node a with no instruction"), { code: "pipeline-invalid", data: { error: "ignored" } });
    const refusal = refusalOf(thrown);

    expect(faultOf(refusal, DRAFT, "one")).toEqual({ nodes: ["a"], edges: [] });
    expect(refusalText(refusal, { "pipeline-invalid": "key" }, (key) => `word:${key}`, "fallback")).toBe("word:key");
    expect(refusalText(refusal, {}, (key) => key, "fallback")).toBe("pipeline one has node a with no instruction");
  });

  test("that is no refusal reads as the caller's own words and marks nothing", () => {
    const refusal = refusalOf(new TypeError("fetch failed"));

    expect(refusalText(refusal, {}, (key) => key, "fallback")).toBe("fallback");
    expect(faultOf(refusal, DRAFT, "one")).toBeNull();
  });
});
