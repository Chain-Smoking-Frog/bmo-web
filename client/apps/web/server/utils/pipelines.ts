import { edgeId } from "#shared/pipelines";

import { agency, agencyCall } from "./agency";
import { unitRefusalOf } from "./units";

import type { H3Event } from "h3";
import type { PipelineChoices, PipelineEdge, PipelineNode } from "#shared/agency";
import type { PipelineFault } from "#shared/pipelines";

// The job pipelines' routes as the console relays them (docs/web.md, 「Pipeline screen」). The agency answers a
// refused definition with one English sentence for the first fault only, which stays on the server; the person is
// told by the pack's sentence for the code, and the node or the wire the sentence names is marked on the canvas.

/** How a refusal of the agency's pipeline routes reads to the person. */
export const PIPELINE_CALL = {
  codes: {
    "pipeline-invalid": "pipelines.error.invalid",
    "pipeline-exists": "pipelines.error.exists",
    "no-pipeline": "pipelines.error.missing",
    "default-pipeline": "pipelines.error.default_held",
    "pipeline-in-use": "pipelines.error.in_use",
    "job-pipeline-unanswered": "pipelines.error.unanswered"
  }
};

/** The body of a pipeline's create or change: its nodes and its edges, each a plain object that names what the fault
 * location reads; whether the pipeline stands is the agency's to say. Null where the body is not of that shape. */
export function pipelineBodyOf(body: unknown): { node: PipelineNode[]; edge: PipelineEdge[] } | null {
  const given = plain(body);
  const node = given?.node;
  const edge = given?.edge;

  if (!Array.isArray(node) || !Array.isArray(edge)) return null;
  if (!node.every((one) => typeof plain(one)?.key === "string")) return null;
  if (!edge.every((one) => typeof plain(one)?.from === "string" && typeof plain(one)?.to === "string")) return null;

  return { node: node as PipelineNode[], edge: edge as PipelineEdge[] };
}

function plain(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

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

/** A save refused as an invalid pipeline answers with where the draft is wrong beside the pack's sentence; any other
 * answer goes on as it is. */
export async function savedPipeline<T>(name: string, definition: { node: PipelineNode[]; edge: PipelineEdge[] }, saving: () => Promise<T>): Promise<T> {
  try {
    return await saving();
  } catch (error) {
    const data = (error as { data?: { code?: unknown } }).data;

    if (data?.code !== "pipeline-invalid") throw error;

    const refused = error as Error & { statusCode?: number };

    throw createError({
      statusCode: refused.statusCode ?? 400,
      message: refused.message,
      data: { ...data, ...faultAt(unitRefusalOf(error)?.said ?? null, definition, name) },
      cause: refused.cause
    });
  }
}

/** The roles and the agents a pipeline's nodes may name, as the agency holds them. */
export async function pipelineChoices(event: H3Event): Promise<PipelineChoices> {
  const [roles, agents] = await Promise.all([agencyCall(agency(event).GET("/roles")), agencyCall(agency(event).GET("/role-agents"))]);

  return {
    roles: roles.roles.map((role) => ({ name: role.name, label: role.label })),
    agents: agents.items.map((one) => ({ name: one.name, label: one.label ?? one.name }))
  };
}
