import type { PipelineCondition } from "./agency";

// Where a refused pipeline is wrong, by the keys the screen draws it with: a node by its key, an edge by `edgeId`.
export interface PipelineFault {
  nodes: string[];
  edges: string[];
}

/** What an edge is told apart by on the canvas and in a fault: where it leaves, when it is taken and where it leads. */
export function edgeId(edge: { from: string; when: PipelineCondition; to: string }): string {
  return `${edge.from}>${edge.when}>${edge.to}`;
}
