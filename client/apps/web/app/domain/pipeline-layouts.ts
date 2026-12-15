import type { Point, Positions } from "./pipeline-graph";

// Where a person put the nodes of each pipeline (docs/web.md, 「Pipeline screen」): kept against the account on the
// server under the screen key `pipeline-layouts`, since the definition itself carries no place. A pipeline's entry
// holds a node's place by its key; a node with none stands where the layout puts it.
export type PipelineLayouts = Record<string, Positions>;

const isPlace = (value: unknown): value is Point => {
  const place = value as { x?: unknown; y?: unknown } | null;

  return typeof place === "object" && place !== null && Number.isFinite(place.x) && Number.isFinite(place.y);
};

/** The layouts as the server kept them: a place is two finite numbers and a pipeline's entry an object of them; the rest is none. */
export function readLayouts(state: unknown): PipelineLayouts {
  if (typeof state !== "object" || state === null || Array.isArray(state)) return {};

  const layouts: PipelineLayouts = {};

  for (const [pipeline, kept] of Object.entries(state)) {
    if (typeof kept !== "object" || kept === null || Array.isArray(kept)) continue;

    layouts[pipeline] = Object.fromEntries(
      Object.entries(kept).flatMap(([key, place]) => (isPlace(place) ? [[key, { x: place.x, y: place.y }]] : []))
    );
  }

  return layouts;
}

/** The layouts with one pipeline's entry replaced by the places of the nodes it holds now, so no place outlives its node. */
export function withLayout(layouts: PipelineLayouts, pipeline: string, positions: Positions): PipelineLayouts {
  return { ...layouts, [pipeline]: Object.fromEntries(Object.entries(positions).map(([key, place]) => [key, { x: place.x, y: place.y }])) };
}

/** The layouts without a pipeline's entry. */
export function withoutLayout(layouts: PipelineLayouts, pipeline: string): PipelineLayouts {
  return Object.fromEntries(Object.entries(layouts).filter(([name]) => name !== pipeline));
}

/** The places kept for a pipeline, none where it has none. */
export function layoutOf(layouts: PipelineLayouts, pipeline: string): Positions {
  return Object.hasOwn(layouts, pipeline) ? layouts[pipeline]! : {};
}
