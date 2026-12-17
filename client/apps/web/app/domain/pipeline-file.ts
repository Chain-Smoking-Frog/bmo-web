// The file a pipeline is shared as (docs/web.md, 「Pipeline screen」). It is read strictly, so a file that is not one is
// refused before anything is sent; whether its graph stands is the agency's to say.

import { KINDS } from "./pipeline-words";

import type { PipelineAgent, PipelineDefinition, PipelineEdge, PipelineNode, PipelineTool } from "#shared/agency";
import type { Positions } from "./pipeline-graph";

export const PIPELINE_FILE_FORMAT = "bmo-pipeline";
export const PIPELINE_FILE_VERSION = 1;

export interface PipelineFile extends PipelineDefinition {
  format: typeof PIPELINE_FILE_FORMAT;
  version: typeof PIPELINE_FILE_VERSION;
  name: string;
  layout: Positions;
}

/** Why a file is not read: not JSON, a file of another kind, a version not read here, or contents of another shape. */
export type PipelineFileFault = "json" | "format" | "version" | "shape";

export type PipelineFileRead = { file: PipelineFile; fault: null } | { file: null; fault: PipelineFileFault };

export function pipelineFileName(name: string): string {
  return `${name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "-")}.bmo-pipeline.json`;
}

export function pipelineFileOf(name: string, definition: PipelineDefinition, layout: Positions): PipelineFile {
  return { format: PIPELINE_FILE_FORMAT, version: PIPELINE_FILE_VERSION, name, node: definition.node, edge: definition.edge, layout };
}

type Check = (value: unknown) => boolean;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text: Check = (value) => typeof value === "string";
const flag: Check = (value) => typeof value === "boolean";
const oneOf = (...allowed: unknown[]): Check => (value) => allowed.includes(value);
const orNull = (check: Check): Check => (value) => value === null || check(value);
const listOf = (check: Check): Check => (value) => Array.isArray(value) && value.every(check);

// Every field there and nothing beside them.
const shape = (fields: Record<string, Check>): Check => (value) =>
  isRecord(value) &&
  Object.keys(value).every((key) => Object.hasOwn(fields, key)) &&
  Object.entries(fields).every(([key, check]) => check(value[key]));

const tool = shape({ namespace: text, name: text, input: isRecord } satisfies Record<keyof PipelineTool, Check>);
const agent = shape({ prompt: text, provider: text, model: text, effort: orNull(text) } satisfies Record<keyof PipelineAgent, Check>);

const node = shape({
  key: text,
  name: text,
  kind: oneOf(...KINDS),
  agent: text,
  instruction: text,
  tool: orNull(tool),
  repeat: orNull(oneOf("parts")),
  commits: flag,
  seat: orNull(text),
  declare: orNull(agent),
  aside: flag
} satisfies Record<keyof PipelineNode, Check>);

const edge = shape({ from: text, to: text, when: oneOf("always", "pass", "fail"), max: orNull(Number.isSafeInteger) } satisfies Record<keyof PipelineEdge, Check>);

const place = shape({ x: Number.isFinite, y: Number.isFinite });

// The places name nodes of the file alone.
function isLayout(layout: unknown, nodes: readonly PipelineNode[]): boolean {
  const keys = new Set(nodes.map((one) => one.key));

  return isRecord(layout) && Object.entries(layout).every(([key, at]) => keys.has(key) && place(at));
}

export function parsePipelineFile(source: string): PipelineFileRead {
  let value: unknown;

  try {
    value = JSON.parse(source);
  } catch {
    return { file: null, fault: "json" };
  }

  if (!isRecord(value) || value.format !== PIPELINE_FILE_FORMAT) return { file: null, fault: "format" };
  if (value.version !== PIPELINE_FILE_VERSION) return { file: null, fault: "version" };

  const { layout = {}, ...rest } = value;
  const whole = shape({ format: text, version: Number.isSafeInteger, name: text, node: listOf(node), edge: listOf(edge) });

  if (!whole(rest) || !isLayout(layout, rest.node as PipelineNode[])) return { file: null, fault: "shape" };

  return { file: { ...rest, layout } as PipelineFile, fault: null };
}
