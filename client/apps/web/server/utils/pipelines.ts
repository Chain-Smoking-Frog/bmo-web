import { PIPELINE_CODES, faultAt } from "#shared/pipelines";

import { agency, agencyCall } from "./agency";
import { unitRefusalOf } from "./units";

import type { H3Event } from "h3";
import type { PipelineChoices, PipelineEdge, PipelineNode } from "#shared/agency";

// The job pipelines' routes as the console relays them (docs/web.md, 「Pipeline screen」). The agency answers a
// refused definition with one English sentence for the first fault only, which stays on the server; the person is
// told by the pack's sentence for the code, and the node or the wire the sentence names is marked on the canvas.

/** How a refusal of the agency's pipeline routes reads to the person. */
export const PIPELINE_CALL = { codes: PIPELINE_CODES };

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
