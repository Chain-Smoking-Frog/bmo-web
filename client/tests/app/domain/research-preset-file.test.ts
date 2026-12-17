import { describe, expect, test } from "bun:test";

import { parsePresetFile, presetFileName, presetFileOf } from "../../../apps/web/app/domain/research-preset-file";

import type { ResearchPreset } from "../../../apps/web/shared/research";

const preset: ResearchPreset = {
  name: "preset-a",
  purpose: "what a thing is mapped by",
  updatedAt: 3,
  map: {
    nodes: [
      { key: "claims", ko: "claims ko", en: "claims", holds: "what is claimed", optional: false, x: -12, y: 40.5 },
      { key: "figures", ko: "figures ko", en: "figures", holds: "what is counted", optional: true }
    ],
    links: [{ from: "figures", to: "claims", label: "backs" }]
  }
};

const written = (): Record<string, any> => structuredClone(presetFileOf(preset)) as never;
const faultOf = (value: unknown): string | null => parsePresetFile(JSON.stringify(value)).fault;

describe("a research preset file", () => {
  test("read back holds the name, the purpose and the map it was written from", () => {
    const read = parsePresetFile(JSON.stringify(presetFileOf(preset), null, 2));

    expect(read.fault).toBeNull();
    expect(read.file).toEqual({ format: "bmo-research-preset", version: 1, name: "preset-a", purpose: preset.purpose, map: preset.map });
  });

  test("may leave out the purpose, the links, a node's optional mark and a link's label", () => {
    const file = written();
    const node = { key: "a", ko: "a", en: "a", holds: "a" };

    delete file.purpose;
    file.map = { nodes: [{ ...node, x: null }] };

    const read = parsePresetFile(JSON.stringify(file)).file!;

    expect(read).toMatchObject({ purpose: "", map: { nodes: [{ ...node, optional: false }], links: [] } });
    expect(read.map.nodes[0]).not.toHaveProperty("x");

    file.map.links = [{ from: "a", to: "a" }];
    expect(parsePresetFile(JSON.stringify(file)).file!.map.links).toEqual([{ from: "a", to: "a", label: "" }]);
  });

  test("is refused as not JSON, of another kind, or of another version", () => {
    expect(parsePresetFile("{").fault).toBe("json");
    expect(faultOf([])).toBe("format");
    expect(faultOf({ ...written(), format: "bmo-pipeline" })).toBe("format");
    expect(faultOf({ ...written(), version: 2 })).toBe("version");
  });

  test.each<[string, (file: Record<string, any>) => void]>([
    ["no name", (file) => delete file.name],
    ["an unknown field", (file) => (file.updatedAt = 1)],
    ["a purpose that is no text", (file) => (file.purpose = 1)],
    ["no map", (file) => delete file.map],
    ["nodes that are no list", (file) => (file.map.nodes = {})],
    ["a node with no key", (file) => delete file.map.nodes[0].key],
    ["a node with an unknown field", (file) => (file.map.nodes[0].colour = "red")],
    ["an optional mark that is no flag", (file) => (file.map.nodes[0].optional = "yes")],
    ["a place that is no number", (file) => (file.map.nodes[0].x = "12")],
    ["links that are no list", (file) => (file.map.links = {})],
    ["a link with no end", (file) => delete file.map.links[0].to],
    ["a label that is no text", (file) => (file.map.links[0].label = 1)]
  ])("is refused for its shape with %s", (_, spoil) => {
    const file = written();

    spoil(file);
    expect(faultOf(file)).toBe("shape");
  });

  test("is refused for a place past every number", () => {
    expect(parsePresetFile(JSON.stringify(written()).replace('"x":-12', '"x":1e999')).fault).toBe("shape");
  });

  test("is named after its preset", () => {
    expect(presetFileName("preset-a")).toBe("preset-a.bmo-research-preset.json");
  });
});
