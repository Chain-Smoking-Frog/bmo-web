// The file a pipeline is shared as (docs/web.md, 「Pipeline screen」). It is read strictly, so a file that is not one is
// refused before anything is sent; whether its graph stands is the agency's to say.

import { KINDS } from "./pipeline-words";
import { flag, listOf, oneOf, orNull, readSharedFile, shape, text } from "./shared-file";
import { isRecord } from "#shared/answer-values";

import type { PipelineAgent, PipelineDefinition, PipelineEdge, PipelineNode, PipelineTool } from "#shared/agency";
import type { Positions } from "./pipeline-graph";
import type { Check, FileFault } from "./shared-file";

export const PIPELINE_FILE_FORMAT = "bmo-pipeline";
export const PIPELINE_FILE_VERSION = 1;

export interface PipelineFile extends PipelineDefinition {
  format: typeof PIPELINE_FILE_FORMAT;
  version: typeof PIPELINE_FILE_VERSION;
  name: string;
  layout: Positions;
}

export type PipelineFileRead = { file: PipelineFile; fault: null } | { file: null; fault: FileFault };

export function pipelineFileName(name: string): string {
  return `${name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, "-")}.bmo-pipeline.json`;
}

export function pipelineFileOf(name: string, definition: PipelineDefinition, layout: Positions): PipelineFile {
  return { format: PIPELINE_FILE_FORMAT, version: PIPELINE_FILE_VERSION, name, node: definition.node, edge: definition.edge, layout };
}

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
  const { value, fault } = readSharedFile(source, PIPELINE_FILE_FORMAT, PIPELINE_FILE_VERSION);

  if (value === null) return { file: null, fault };

  const { layout = {}, ...rest } = value;
  const whole = shape({ format: text, version: Number.isSafeInteger, name: text, node: listOf(node), edge: listOf(edge) });

  if (!whole(rest) || !isLayout(layout, rest.node as PipelineNode[])) return { file: null, fault: "shape" };

  return { file: { ...rest, layout } as PipelineFile, fault: null };
}
