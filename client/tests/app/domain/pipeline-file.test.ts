import { describe, expect, test } from "bun:test";

import { pipelineFileName, pipelineFileOf, parsePipelineFile } from "../../../apps/web/app/domain/pipeline-file";
import { positionsOf, toDefinition, toFlow } from "../../../apps/web/app/domain/pipeline-graph";
import ahasDev from "../../fixtures/app/domain/ahas-dev-pipeline.json";

import type { PipelineDefinition } from "../../../apps/web/shared/agency";

const definition = ahasDev as PipelineDefinition;

// A definition using every setting a node and a wire can carry.
const full: PipelineDefinition = {
  node: [
    { key: "a", name: "A", kind: "tool", agent: "", instruction: "", tool: { namespace: "ns", name: "t", input: { n: 1 } }, repeat: "parts", commits: true, seat: "agent-a", declare: null, aside: false },
    { key: "b", name: "B", kind: "review", agent: "coder", instruction: "do", tool: null, repeat: null, commits: false, seat: null, declare: { prompt: "p", provider: "q", model: "m", effort: null }, aside: true }
  ],
  edge: [{ from: "a", to: "b", when: "always", max: null }, { from: "b", to: "a", when: "fail", max: 3 }]
};

const written = (): Record<string, any> => structuredClone(pipelineFileOf("p", full, { a: { x: 1, y: 2 } })) as never;
const faultOf = (value: unknown): string | null => parsePipelineFile(JSON.stringify(value)).fault;

describe("a pipeline file", () => {
  test("read back holds the definition and the places it was written from", () => {
    for (const one of [definition, full]) {
      const draft = toFlow(one, {});
      const file = pipelineFileOf("p", toDefinition(draft), positionsOf(draft));
      const read = parsePipelineFile(JSON.stringify(file, null, 2));

      expect(read.fault).toBeNull();
      expect(read.file).toEqual(file);
      expect({ node: read.file!.node, edge: read.file!.edge }).toEqual(one);
      expect(positionsOf(toFlow(read.file!, read.file!.layout))).toEqual(positionsOf(draft));
    }
  });

  test("may name no places", () => {
    const { layout: _, ...bare } = written();

    expect(parsePipelineFile(JSON.stringify(bare)).file?.layout).toEqual({});
  });

  test("is refused as not JSON, of another kind, or of another version", () => {
    expect(parsePipelineFile("{").fault).toBe("json");
    expect(faultOf([])).toBe("format");
    expect(faultOf({ ...written(), format: "bmo-research-preset" })).toBe("format");
    expect(faultOf({ ...written(), version: 2 })).toBe("version");
    expect(faultOf({ ...written(), version: "1" })).toBe("version");
  });

  test.each<[string, (file: Record<string, any>) => void]>([
    ["no name", (file) => delete file.name],
    ["an unknown field", (file) => (file.extra = 1)],
    ["nodes that are no list", (file) => (file.node = {})],
    ["a node missing a setting", (file) => delete file.node[0].aside],
    ["a node with an unknown setting", (file) => (file.node[0].colour = "red")],
    ["a kind there is none of", (file) => (file.node[0].kind = "loop")],
    ["a tool whose input is a list", (file) => (file.node[0].tool.input = [])],
    ["a declared agent with no model", (file) => delete file.node[1].declare.model],
    ["a condition there is none of", (file) => (file.edge[0].when = "never")],
    ["a most that is no whole number", (file) => (file.edge[1].max = 1.5)],
    ["a place for no node", (file) => (file.layout.z = { x: 0, y: 0 })],
    ["a place that is no number", (file) => (file.layout.a.x = null)],
    ["places that are a list", (file) => (file.layout = [])]
  ])("is refused for its shape with %s", (_, spoil) => {
    const file = written();

    spoil(file);
    expect(faultOf(file)).toBe("shape");
  });

  test("is named after its pipeline, by characters a file name holds", () => {
    expect(pipelineFileName("AHAS Dev")).toBe("AHAS Dev.bmo-pipeline.json");
    expect(pipelineFileName('a/b\\c:d*e?f"g<h>i|j')).toBe("a-b-c-d-e-f-g-h-i-j.bmo-pipeline.json");
  });
});
