import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import { modelFace } from "../../../apps/web/app/domain/model-face";
import { toolFace } from "../../../apps/web/app/domain/tool-face";
import { modelLabel } from "../../../apps/web/app/domain/status";

import KO from "../../fixtures/app/domain/tool-face.test.ko.json";

describe("a tool by the name a person reads it under", () => {
  test("is the act the call performed", () => {
    expect(toolFace(wording, "Bash")).toBe(wording("tool.label.bash"));
    expect(toolFace(wording, "ToolSearch")).toBe(KO.line_20);
    expect(toolFace(wording, "TaskOutput")).toBe(wording("tool.label.task_output"));
  });

  test("says which server and which tool for an MCP call", () => {
    expect(toolFace(wording, "mcp__chrome-devtools__take_snapshot")).toBe(KO.line_25);
    expect(toolFace(wording, "mcp__web__web_fetch")).toBe(KO.line_26);
    expect(toolFace(wording, "mcp__toolbook__list")).toBe(KO.line_27);
  });

  test("keeps a server's own name where there is no word for it, rather than dropping the shape", () => {
    expect(toolFace(wording, "mcp__toolhost__toolhost_launch_job")).toBe("toolhost · toolhost_launch_job");
  });

  test("is the name it came with for a tool that first ran today", () => {
    expect(toolFace(wording, "Frobnicate")).toBe("Frobnicate");
  });
});

describe("a Claude model's name", () => {
  // A model is no table the console keeps: a Claude identifier is read by the one rule, for the models the
  // catalogue names today and equally for one no list has ever held.
  test("every Claude model reads under the name the rule gives it", () => {
    for (const model of ["claude-opus-5-5", "claude-fable-5-1", "claude-sonnet-5", "claude-haiku-4-5-20251001", "claude-opus-4-8", "claude-opus-9"]) {
      expect(modelLabel(model)).toBe(modelFace(model));
    }

    expect(modelLabel("claude-opus-5-5")).toBe("Opus 5.5");
  });
});
