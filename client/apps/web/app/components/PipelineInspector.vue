<!-- What the canvas has chosen, as the screen holds it beside the canvas on a wide screen and in a bottom drawer on a
     phone (docs/web.md, 「Pipeline screen」): the node's panel or the wire's. It holds nothing; every change is told to
     the screen, which applies it to what is chosen. -->
<template>
  <PipelineNodePanel
    v-if="node !== null"
    :node="node.data"
    :editable="props.editable"
    :choices="props.choices"
    :providers="props.providers"
    :models="props.models"
    :models-reading="props.modelsReading"
    :key-fault="(key: string) => keyFault(props.draft, node!.id, key)"
    @change="(change) => emit('change', change)"
    @kind="(kind) => emit('kind', kind)"
    @rename="(key) => emit('rename', key)"
    @remove="emit('remove')"
    @models="(provider) => emit('models', provider)"
  />

  <PipelineEdgePanel
    v-else-if="edge !== null"
    :edge="edge"
    :nodes="props.draft.nodes"
    :editable="props.editable"
    @max="(max) => emit('max', max)"
    @target="(key) => emit('target', key)"
    @remove="emit('remove')"
  />
</template>

<script setup lang="ts">
import { keyFault } from "~/domain/pipeline-graph";

import type { PipelineChoices, PipelineNode, PipelineNodeKind } from "#shared/agency";
import type { ProviderModelsView, ProviderView } from "#shared/axes";
import type { PipelineDraft, PipelineSelection } from "~/domain/pipeline-graph";

const props = defineProps<{
  draft: PipelineDraft;
  selection: PipelineSelection;
  editable: boolean;
  choices: PipelineChoices | null;
  providers: readonly ProviderView[] | null;
  models: ProviderModelsView | null;
  modelsReading: boolean;
}>();

const emit = defineEmits<{
  change: [change: Partial<Omit<PipelineNode, "key" | "kind">>];
  kind: [kind: PipelineNodeKind];
  rename: [key: string];
  models: [provider: string];
  max: [max: number];
  target: [key: string];
  remove: [];
}>();

const node = computed(() => (props.selection.kind === "node" ? (props.draft.nodes.find((one) => one.id === props.selection.id) ?? null) : null));
const edge = computed(() => (props.selection.kind === "edge" ? (props.draft.edges.find((one) => one.id === props.selection.id) ?? null) : null));
</script>
