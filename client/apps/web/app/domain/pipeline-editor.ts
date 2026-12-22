import { PIPELINE_CODES, faultAt } from "#shared/pipelines";

import type { PipelineChoices, PipelineDefinition, PipelineList, PipelineRecord } from "#shared/agency";
import type { PipelineFault } from "#shared/pipelines";
import type { Refusal } from "./refusal";

// What the pipeline editor calls (docs/web.md, 「Lent editors」): the console's own routes on its pipeline screen, and
// a borrowing screen's on that screen's.

/** The default named, and whether it is one of the shared ones. */
export interface OwnedDefault {
  name: string;
  shared: boolean;
}

export interface PipelineListed {
  name: string;
  version: number;
}

export interface PipelineEditorList {
  default: OwnedDefault | null;
  pipelines: PipelineListed[];
  // The shared ones beside an owner's, which are read and copied there and nothing else.
  shared: PipelineListed[];
}

export type PipelineRead = PipelineRecord & { shared?: boolean };

export interface PipelineEditorApi {
  list: () => Promise<PipelineEditorList>;
  // The newest version where none is named.
  read: (name: string, version: number | null) => Promise<PipelineRead>;
  create: (body: PipelineDefinition & { name: string }) => Promise<PipelineRecord>;
  change: (name: string, definition: PipelineDefinition) => Promise<PipelineRecord>;
  remove: (name: string) => Promise<void>;
  setDefault: (name: string) => Promise<void>;
  choices: () => Promise<PipelineChoices>;
}

/** The pipeline and the version the editor shows; null is the default one and its newest version. */
export interface PipelineAt {
  pipeline: string | null;
  version: number | null;
}

/** A borrowing screen's service also refuses a seat no agent of the owner's stands under. */
export const PIPELINE_REFUSALS: Record<string, string> = { ...PIPELINE_CODES, "unknown-agent": "pipelines.error.unknown_agent" };

/** Where a refused definition is wrong: what the refusal names, else what its sentence names; null where it is no
 *  fault of the definition. */
export function faultOf(refusal: Refusal, definition: PipelineDefinition, name: string): PipelineFault | null {
  if (refusal.nodes !== undefined || refusal.edges !== undefined) return { nodes: refusal.nodes ?? [], edges: refusal.edges ?? [] };

  return refusal.code === "pipeline-invalid" ? faultAt(refusal.message ?? null, definition, name) : null;
}

const pipelineAt = (name: string): string => `/api/pipelines/${encodeURIComponent(name)}`;

export const consolePipelines: PipelineEditorApi = {
  list: async () => {
    const list = await $fetch<PipelineList>("/api/pipelines");

    return { default: { name: list.default, shared: false }, pipelines: list.pipelines, shared: [] };
  },
  read: (name, version) => $fetch<PipelineRecord>(pipelineAt(name), { query: version === null ? {} : { version } }),
  create: (body) => $fetch<PipelineRecord>("/api/pipelines", { method: "POST", body }),
  change: (name, definition) => $fetch<PipelineRecord>(pipelineAt(name), { method: "PUT", body: definition }),
  remove: async (name) => {
    await $fetch(pipelineAt(name), { method: "DELETE" });
  },
  setDefault: async (name) => {
    await $fetch("/api/pipeline-default", { method: "PUT", body: { name } });
  },
  choices: () => $fetch<PipelineChoices>("/api/pipeline-choices")
};
