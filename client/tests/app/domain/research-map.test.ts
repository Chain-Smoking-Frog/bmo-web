import { describe, expect, test } from "bun:test";

import { NODE_HEIGHT, NODE_WIDTH, SUBJECT_ID, SUBJECT_PLACE, borderPoint, draftOf, mapComplete, nodeKeyFault, presetNameFault, putOf, radialPlaces, runMapDrawing, withLink, withNewNode, withoutNode } from "../../../apps/web/app/domain/research-map";

import type { PresetDraft, Point } from "../../../apps/web/app/domain/research-map";
import type { ResearchPresetNode } from "../../../apps/web/shared/research";

// The research screen's mind maps (docs/web.md, 「Research screen」): the places around the subject, the lines, the
// draft a preset is edited as and what a run's map draws.

const node = (key: string, over: Partial<ResearchPresetNode> = {}): ResearchPresetNode => ({ key, ko: `${key}-ko`, en: `${key}-en`, holds: "holds", optional: false, ...over });
const preset = (nodes: ResearchPresetNode[]) => ({ name: "preset-a", purpose: "a purpose", map: { nodes, links: [{ from: "a", to: "b", label: "backs" }] } });
const draft = (): PresetDraft => draftOf(preset([node("a"), node("b")]));

const overlaps = (one: Point, other: Point): boolean => Math.abs(one.x - other.x) < NODE_WIDTH && Math.abs(one.y - other.y) < NODE_HEIGHT;

describe("the places around the subject", () => {
  test("stand a preset's seven nodes clear of each other and of the subject, the first straight up", () => {
    const places = [...radialPlaces(["a", "b", "c", "d", "e", "f", "g"].map((id) => ({ id, parent: null }))).values()];

    expect(places[0]!.x).toBe(SUBJECT_PLACE.x);
    expect(places[0]!.y).toBeLessThan(SUBJECT_PLACE.y);

    for (const [at, one] of places.entries()) {
      expect([SUBJECT_PLACE, ...places.slice(at + 1)].some((other) => overlaps(one, other))).toBe(false);
    }
  });

  test("put a node farther out than what it hangs under", () => {
    const places = radialPlaces([{ id: "a", parent: null }, { id: "b", parent: "a" }]);
    const away = (at: Point): number => Math.hypot(at.x - SUBJECT_PLACE.x, at.y - SUBJECT_PLACE.y);

    expect(away(places.get("b")!)).toBeGreaterThan(away(places.get("a")!));
  });

  test("place every item, one hanging under nothing known or in a circle among them", () => {
    const places = radialPlaces([{ id: "a", parent: "gone" }, { id: "b", parent: "c" }, { id: "c", parent: "b" }]);

    expect([...places.keys()].sort()).toEqual(["a", "b", "c"]);
  });
});

describe("a line between two cards", () => {
  const box = { x: 0, y: 0, width: 100, height: 40 };

  test("leaves a box at its side or its foot, by where it heads", () => {
    expect(borderPoint(box, { x: 500, y: 20 })).toEqual({ x: 100, y: 20 });
    expect(borderPoint(box, { x: 50, y: 500 })).toEqual({ x: 50, y: 40 });
  });
});

describe("a preset's draft", () => {
  test("saves as the preset it opened, each node placed and the links by key", () => {
    const put = putOf(draft());

    expect(put.purpose).toBe("a purpose");
    expect(put.map.nodes.map(({ x, y, ...rest }) => rest)).toEqual([node("a"), node("b")]);
    expect(put.map.nodes.every((one) => Number.isInteger(one.x) && Number.isInteger(one.y))).toBe(true);
    expect(put.map.links).toEqual([{ from: "a", to: "b", label: "backs" }]);
  });

  test("keeps a node where it was placed", () => {
    expect(putOf(draftOf(preset([node("a", { x: 7, y: -9 }), node("b")]))).map.nodes[0]).toMatchObject({ x: 7, y: -9 });
  });

  test("keeps a node's links when its key is written over", () => {
    const one = draft();

    one.nodes[0]!.key = "renamed";
    expect(putOf(one).map.links).toEqual([{ from: "renamed", to: "b", label: "backs" }]);
  });

  test("draws a link once, and none from a node to itself or to the subject", () => {
    const one = draft();
    const [a, b] = one.nodes.map((held) => held.id) as [string, string];

    expect(withLink(one, a, b)!.draft.links).toHaveLength(1);
    expect(withLink(one, b, a)!.draft.links).toHaveLength(2);
    expect(withLink(one, a, a)).toBeNull();
    expect(withLink(one, a, SUBJECT_ID)).toBeNull();
  });

  test("takes a node out with its links", () => {
    const one = draft();
    const left = withoutNode(one, one.nodes[0]!.id);

    expect(left.nodes).toHaveLength(1);
    expect(left.links).toEqual([]);
  });

  test("adds a node below the others, which is not complete until it is filled", () => {
    const added = withNewNode(draft());
    const last = added.draft.nodes.at(-1)!;

    expect(last.id).toBe(added.id);
    expect(added.draft.nodes.filter((one) => one.id !== added.id).some((one) => overlaps(one, last) || one.y > last.y)).toBe(false);
    expect(mapComplete(added.draft)).toBe(false);
  });

  test("is not complete with no node, a key twice or out of shape, or a word left empty", () => {
    const one = draft();

    expect(mapComplete(one)).toBe(true);
    expect(mapComplete({ ...one, nodes: [] })).toBe(false);

    one.nodes[1]!.key = "a";
    expect(nodeKeyFault(one, one.nodes[1]!)).toBe("taken");
    one.nodes[1]!.key = "B c";
    expect(nodeKeyFault(one, one.nodes[1]!)).toBe("shape");
    one.nodes[1]!.key = "b";
    one.nodes[1]!.holds = " ";
    expect(mapComplete(one)).toBe(false);
  });

  test("names no new preset over one that stands", () => {
    expect(presetNameFault("preset-b", ["default"])).toBeNull();
    expect(presetNameFault("default", ["default"])).toBe("taken");
    expect(presetNameFault("Preset B", [])).toBe("shape");
  });
});

describe("a run's map", () => {
  const drawn = runMapDrawing(
    {
      subject: "a thing",
      nodes: [
        { key: "a", name: "A", parent: null, required: true, stands: true },
        { key: "b", name: "B", parent: "a", required: true, stands: false }
      ],
      links: [{ from: "b", to: "a", label: "checks" }, { from: "b", to: "gone", label: "" }]
    },
    "nothing"
  );

  test("marks the node the result lacks", () => {
    expect(drawn.nodes.map(({ title, note, tone }) => ({ title, note, tone }))).toEqual([
      { title: "A", note: null, tone: "plain" },
      { title: "B", note: "nothing", tone: "missing" }
    ]);
  });

  test("branches each node from what it hangs under and draws the links between nodes it holds", () => {
    expect(drawn.edges.map(({ from, to, label, kind }) => ({ from, to, label, kind }))).toEqual([
      { from: SUBJECT_ID, to: "k:a", label: "", kind: "branch" },
      { from: "k:a", to: "k:b", label: "", kind: "branch" },
      { from: "k:b", to: "k:a", label: "checks", kind: "link" }
    ]);
  });
});
