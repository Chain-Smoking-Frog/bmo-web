// The pipeline screen's graph (docs/web.md, 「Pipeline screen」): a definition as the canvas draws it and back, the
// ports a node offers, the node and the wire a person adds, and the places nodes stand where none was kept.

import type { PipelineCondition, PipelineDefinition, PipelineEdge, PipelineNode, PipelineNodeKind } from "#shared/agency";

export interface Point {
  x: number;
  y: number;
}

/** A node as the canvas holds it: its key is its id, and its `type` is its kind, which picks the card drawn. */
export interface FlowNode {
  id: string;
  type: PipelineNodeKind;
  position: Point;
  data: PipelineNode;
}

/** A wire as the canvas holds it: it leaves the port named by `sourceHandle` and enters the node's one input. */
export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string;
  targetHandle: string;
  data: { when: PipelineCondition; max: number | null };
}

export interface PipelineDraft {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

/** What the screen has chosen: a node by its key, a wire by its id. */
export interface PipelineSelection {
  kind: "node" | "edge";
  id: string;
}

export type Positions = Record<string, Point>;

/** The id of the one input port every node has, on its left. */
export const INPUT_PORT = "in";

/** The size of a node's card as the canvas draws it, which the places are worked out for. */
export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 72;

const COLUMN_GAP = 120;
const ROW_GAP = 40;

/** How many times a new `fail` wire may be taken until the person writes another number. */
export const DEFAULT_MAX = 3;

// The shape a node's key takes: it is named by the labels `agent-<key>` and `model-<key>`.
const KEY = /^[a-z0-9-]+$/;

/** The output ports a kind of node offers, top to bottom, each named by the condition of the wires that leave it. */
export function portsOf(kind: PipelineNodeKind): PipelineCondition[] {
  return kind === "check" || kind === "review" ? ["pass", "fail"] : ["always"];
}

/** The port a wire leaves a node by: the one for its condition, or the node's first where it offers none. */
function portFor(kind: PipelineNodeKind, when: PipelineCondition): string {
  const ports = portsOf(kind);

  return ports.includes(when) ? when : ports[0]!;
}

/** The id of a wire, which no other wire of a graph shares. */
export function edgeId(edge: Pick<PipelineEdge, "from" | "to" | "when">): string {
  return `${edge.from}>${edge.when}>${edge.to}`;
}

function flowEdge(edge: PipelineEdge, kinds: ReadonlyMap<string, PipelineNodeKind>): FlowEdge {
  return {
    id: edgeId(edge),
    source: edge.from,
    target: edge.to,
    sourceHandle: portFor(kinds.get(edge.from) ?? "work", edge.when),
    targetHandle: INPUT_PORT,
    data: { when: edge.when, max: edge.max }
  };
}

const kindsOf = (nodes: readonly FlowNode[]): Map<string, PipelineNodeKind> => new Map(nodes.map((node) => [node.id, node.type]));

/** A definition as the canvas draws it, a node with no kept place standing where `layout` puts it. */
export function toFlow(definition: PipelineDefinition, positions: Positions): PipelineDraft {
  const placed = layout(definition);
  const nodes = definition.node.map((node): FlowNode => ({
    id: node.key,
    type: node.kind,
    position: positions[node.key] ?? placed[node.key]!,
    data: { ...node, tool: node.tool === null ? null : { ...node.tool }, declare: node.declare === null ? null : { ...node.declare } }
  }));
  const kinds = kindsOf(nodes);

  return { nodes, edges: definition.edge.map((edge) => flowEdge(edge, kinds)) };
}

/** What the canvas holds as the definition the server is sent, nodes and wires in the order they stand. */
export function toDefinition(draft: PipelineDraft): PipelineDefinition {
  return {
    node: draft.nodes.map((node) => ({ ...node.data })),
    edge: draft.edges.map((edge) => ({ from: edge.source, to: edge.target, when: edge.data.when, max: edge.data.max }))
  };
}

/** Where each node of the draft stands, rounded to a whole pixel. */
export function positionsOf(draft: PipelineDraft): Positions {
  return Object.fromEntries(draft.nodes.map((node) => [node.id, { x: Math.round(node.position.x), y: Math.round(node.position.y) }]));
}

/**
 * A place for every node: a column to each step along the longest way to it over the wires that are not `fail`, so
 * a loop back never pulls a node out of line, and in a column the nodes are ordered by where those before them stand.
 */
export function layout(definition: PipelineDefinition): Positions {
  const keys = definition.node.map((node) => node.key);
  const known = new Set(keys);
  const forward = definition.edge.filter((edge) => edge.when !== "fail" && known.has(edge.from) && known.has(edge.to) && edge.from !== edge.to);
  const before = new Map(keys.map((key) => [key, forward.filter((edge) => edge.to === key).map((edge) => edge.from)]));
  const columns = new Map<string, number>();
  const walking = new Set<string>();

  const columnOf = (key: string): number => {
    const standing = columns.get(key);

    if (standing !== undefined) return standing;

    walking.add(key);

    // A wire back into a node being walked is a cycle among the forward wires, which the server refuses: it is not followed.
    const column = Math.max(-1, ...before.get(key)!.filter((from) => !walking.has(from)).map(columnOf)) + 1;

    walking.delete(key);
    columns.set(key, column);

    return column;
  };

  for (const key of keys) columnOf(key);

  const rows = new Map<string, number>();
  const last = Math.max(0, ...columns.values());

  for (let column = 0; column <= last; column += 1) {
    const inColumn = keys.filter((key) => columns.get(key) === column);
    const centre = (key: string): number => {
      const rowsBefore = before.get(key)!.flatMap((from) => (rows.has(from) ? [rows.get(from)!] : []));

      return rowsBefore.length === 0 ? 0 : rowsBefore.reduce((sum, row) => sum + row, 0) / rowsBefore.length;
    };
    const ordered = [...inColumn].sort((one, other) => centre(one) - centre(other) || keys.indexOf(one) - keys.indexOf(other));

    // A row is at least one past the last, so two nodes of a column never share it; fan-outs keep their order.
    let taken = -1;

    for (const key of ordered) {
      taken = Math.max(taken + 1, Math.round(centre(key)));
      rows.set(key, taken);
    }
  }

  return Object.fromEntries(
    keys.map((key) => [key, { x: columns.get(key)! * (NODE_WIDTH + COLUMN_GAP), y: rows.get(key)! * (NODE_HEIGHT + ROW_GAP) }])
  );
}

/** A key nothing in `taken` holds: `base`, else `base-2`, `base-3` and so on. */
export function uniqueKey(base: string, taken: Iterable<string>): string {
  const held = new Set(taken);

  if (!held.has(base)) return base;

  let count = 2;

  while (held.has(`${base}-${count}`)) count += 1;

  return `${base}-${count}`;
}

/** A node of a kind as a person adds it: named by its key until they name it, holding nothing a kind does not use. */
export function newNode(kind: PipelineNodeKind, key: string, name = key): PipelineNode {
  return {
    key,
    name,
    kind,
    agent: "",
    instruction: "",
    tool: kind === "tool" ? { namespace: "", name: "", input: {} } : null,
    repeat: null,
    commits: false,
    seat: null,
    declare: null,
    aside: false
  };
}

/** A node of a kind added at a place, its key the kind's name made unique among the draft's. */
export function withNode(draft: PipelineDraft, kind: PipelineNodeKind, at: Point, name?: string): { draft: PipelineDraft; key: string } {
  const key = uniqueKey(kind, draft.nodes.map((node) => node.id));
  const node: FlowNode = { id: key, type: kind, position: { x: Math.round(at.x), y: Math.round(at.y) }, data: newNode(kind, key, name) };

  return { draft: { ...draft, nodes: [...draft.nodes, node] }, key };
}

/** A node taken out with every wire to or from it. */
export function withoutNode(draft: PipelineDraft, key: string): PipelineDraft {
  return {
    nodes: draft.nodes.filter((node) => node.id !== key),
    edges: draft.edges.filter((edge) => edge.source !== key && edge.target !== key)
  };
}

/** Why a node's key cannot be written for the node `current`: its shape, or another node holding it. */
export function keyFault(draft: PipelineDraft, current: string, key: string): "shape" | "taken" | null {
  if (!KEY.test(key)) return "shape";

  return draft.nodes.some((node) => node.id !== current && node.id === key) ? "taken" : null;
}

/** A node's key written over, with the wires to and from it following; null where the key cannot stand. */
export function renameKey(draft: PipelineDraft, current: string, key: string): PipelineDraft | null {
  if (!draft.nodes.some((node) => node.id === current) || keyFault(draft, current, key) !== null) return null;

  const nodes = draft.nodes.map((node) => (node.id === current ? { ...node, id: key, data: { ...node.data, key } } : node));
  const edges = draft.edges.map((edge): FlowEdge => {
    const source = edge.source === current ? key : edge.source;
    const target = edge.target === current ? key : edge.target;

    return { ...edge, source, target, id: edgeId({ from: source, to: target, when: edge.data.when }) };
  });

  return { nodes, edges };
}

/** A node's fields changed, but for its key and its kind, which have their own verbs. */
export function withChange(draft: PipelineDraft, key: string, change: Partial<Omit<PipelineNode, "key" | "kind">>): PipelineDraft {
  return { ...draft, nodes: draft.nodes.map((node) => (node.id === key ? { ...node, data: { ...node.data, ...change } } : node)) };
}

/**
 * A node made another kind. What only the old kind uses is dropped: a tool, and the aside of a review. A wire the new
 * kind has no port for keeps its condition and leaves from the node's first port.
 */
export function withKind(draft: PipelineDraft, key: string, kind: PipelineNodeKind): PipelineDraft {
  const nodes = draft.nodes.map((node): FlowNode => {
    if (node.id !== key) return node;

    const tool = kind === "tool" ? (node.data.tool ?? newNode("tool", key).tool) : null;

    return { ...node, type: kind, data: { ...node.data, kind, tool, aside: kind === "review" && node.data.aside } };
  });
  const kinds = kindsOf(nodes);

  return { nodes, edges: draft.edges.map((edge) => (edge.source === key ? { ...edge, sourceHandle: portFor(kinds.get(key)!, edge.data.when) } : edge)) };
}

/** What a wire is made of once it leaves a node by a port: a `fail` wire needs the most times it is taken. */
function wire(kinds: ReadonlyMap<string, PipelineNodeKind>, source: string, port: string, target: string, max: number | null): FlowEdge | null {
  const kind = kinds.get(source);

  if (kind === undefined || !kinds.has(target) || source === target || !portsOf(kind).includes(port as PipelineCondition)) return null;

  const when = port as PipelineCondition;

  return flowEdge({ from: source, to: target, when, max: when === "fail" ? (max ?? DEFAULT_MAX) : null }, kinds);
}

/** A wire drawn from a node's port to another node: the new one, or the one already running that way. */
export function withWire(draft: PipelineDraft, source: string, port: string, target: string): { draft: PipelineDraft; id: string } | null {
  const made = wire(kindsOf(draft.nodes), source, port, target, null);

  if (made === null) return null;

  if (draft.edges.some((edge) => edge.id === made.id)) return { draft, id: made.id };

  return { draft: { ...draft, edges: [...draft.edges, made] }, id: made.id };
}

/**
 * A wire taken up and put down again, by its ends: where it leaves and where it leads. Its place among the wires and,
 * while it stays a `fail` wire, its most are kept; null where the new ends make no wire or another already runs there.
 */
export function withRewire(draft: PipelineDraft, id: string, source: string, port: string, target: string): { draft: PipelineDraft; id: string } | null {
  const old = draft.edges.find((edge) => edge.id === id);

  if (old === undefined) return null;

  const made = wire(kindsOf(draft.nodes), source, port, target, old.data.max);

  if (made === null) return null;

  if (made.id !== id && draft.edges.some((edge) => edge.id === made.id)) return null;

  return { draft: { ...draft, edges: draft.edges.map((edge) => (edge.id === id ? made : edge)) }, id: made.id };
}

/** The most times a `fail` wire may be taken, written over. */
export function withMax(draft: PipelineDraft, id: string, max: number): PipelineDraft {
  return { ...draft, edges: draft.edges.map((edge) => (edge.id === id ? { ...edge, data: { ...edge.data, max } } : edge)) };
}

/** A wire taken out. */
export function withoutWire(draft: PipelineDraft, id: string): PipelineDraft {
  return { ...draft, edges: draft.edges.filter((edge) => edge.id !== id) };
}
