import type { PipelineCondition, PipelineEdge } from "./agency";

// Where a refused pipeline is wrong, by the keys the screen draws it with: a node by its key, an edge by `edgeId`.
export interface PipelineFault {
  nodes: string[];
  edges: string[];
}

/** What an edge is told apart by on the canvas and in a fault: where it leaves, when it is taken and where it leads. */
export function edgeId(edge: { from: string; when: PipelineCondition; to: string }): string {
  return `${edge.from}>${edge.when}>${edge.to}`;
}

/** The pack's sentence for each code a pipeline is refused with. */
export const PIPELINE_CODES: Record<string, string> = {
  "pipeline-invalid": "pipelines.error.invalid",
  "pipeline-exists": "pipelines.error.exists",
  "no-pipeline": "pipelines.error.missing",
  "default-pipeline": "pipelines.error.default_held",
  "pipeline-in-use": "pipelines.error.in_use",
  "job-pipeline-unanswered": "pipelines.error.unanswered"
};

// A key stands apart in a sentence where no character a key is made of stands beside it.
const KEY_CHAR = /[A-Za-z0-9_-]/;

// The places `key` stands apart at in `text`.
function placesOf(text: string, key: string): number[] {
  const places: number[] = [];

  for (let at = text.indexOf(key); key !== "" && at !== -1; at = text.indexOf(key, at + 1)) {
    if (!KEY_CHAR.test(text[at - 1] ?? " ") && !KEY_CHAR.test(text[at + key.length] ?? " ")) places.push(at);
  }

  return places;
}

/**
 * Where the agency's sentence about a refused pipeline `name` points in the draft. The keys the draft names, its nodes'
 * and its edges' ends, are found longest first and each place is taken once, so `implementation` is not taken for
 * the key `implementation-review` that stands there. An edge is the one the sentence writes as `a -> b` or as a `fail
 * edge from a`, and one that leads from or to a key no node holds, as the sentence "an edge naming node x, which it does
 * not have" says. A sentence that points at nothing is a fault of the graph as a whole, so all of it is marked.
 */
export function faultAt(said: string | null, definition: { node: { key: string }[]; edge: PipelineEdge[] }, name: string): PipelineFault {
  const head = `pipeline ${name}`;
  const sentence = (said ?? "").startsWith(head) ? (said ?? "").slice(head.length) : (said ?? "");
  const nodeKeys = definition.node.map((one) => one.key);
  const known = new Set(nodeKeys);
  const keys = [...new Set([...nodeKeys, ...definition.edge.flatMap((one) => [one.from, one.to])])].sort((one, other) => other.length - one.length);
  const named = new Set<string>();
  let rest = sentence;

  for (const key of keys) {
    for (const at of placesOf(rest, key)) {
      named.add(key);
      rest = `${rest.slice(0, at)}${"\u0000".repeat(key.length)}${rest.slice(at + key.length)}`;
    }
  }

  const arrows = (edge: PipelineEdge): boolean => placesOf(sentence, `${edge.from} -> ${edge.to}`).length > 0;
  const failing = (edge: PipelineEdge): boolean => edge.when === "fail" && placesOf(sentence, `fail edge from ${edge.from}`).length > 0;
  const dangling = (edge: PipelineEdge): boolean => [edge.from, edge.to].some((key) => !known.has(key) && named.has(key));
  const nodes = nodeKeys.filter((key) => named.has(key));
  const edges = definition.edge.filter((edge) => arrows(edge) || failing(edge) || dangling(edge)).map(edgeId);

  if (nodes.length === 0 && edges.length === 0) return { nodes: nodeKeys, edges: definition.edge.map(edgeId) };

  return { nodes, edges };
}
