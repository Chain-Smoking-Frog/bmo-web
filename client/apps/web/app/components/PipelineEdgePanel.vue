<!-- The wire the canvas has chosen (docs/web.md, 「Pipeline screen」): where it leaves and leads, the condition it is
     taken on, and for a `fail` wire the most times it is taken. Where it leads is changed here as well as by dragging its
     end. Where the pipeline is an old version nothing can be changed. -->
<template>
  <div class="flex min-w-0 flex-col gap-4" data-pipeline-edge-panel>
    <p class="break-words text-sm text-highlighted" data-edge-ends>{{ $t("pipelines.label.edge_ends", { from: nameOf(props.edge.source), to: nameOf(props.edge.target) }) }}</p>

    <UFormField :label="$t('pipelines.label.edge_condition')" name="when">
      <p class="text-sm text-highlighted" data-edge-condition>{{ $t(conditionKey(kind, props.edge.data.when)) }}</p>
    </UFormField>

    <UFormField v-if="props.edge.data.when === 'fail'" :label="$t('pipelines.label.edge_max')" name="max" :error="maxError" :help="$t('pipelines.message.max_help')">
      <UInput :model-value="maxText" type="number" inputmode="numeric" min="1" class="w-full" :disabled="!props.editable" :aria-label="$t('pipelines.label.edge_max')" data-edge-max @update:model-value="maxWritten" />
    </UFormField>

    <UFormField :label="$t('pipelines.label.edge_target')" name="target">
      <ChoiceSelect :model-value="props.edge.target" :items="targets" value-key="value" class="w-full" :disabled="!props.editable" :aria-label="$t('pipelines.label.edge_target')" data-edge-target @update:model-value="(value: string) => emit('target', value)" />
    </UFormField>

    <div v-if="props.editable" class="flex justify-end">
      <UButton :label="$t('common.action.delete')" size="sm" color="error" variant="ghost" data-edge-delete @click="emit('remove')" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { conditionKey } from "~/domain/pipeline-words";

import type { FlowEdge, FlowNode } from "~/domain/pipeline-graph";

const props = defineProps<{
  edge: FlowEdge;
  // Every node of the draft: the names the ends are told by, and the nodes the wire may lead to.
  nodes: readonly FlowNode[];
  editable: boolean;
}>();

const emit = defineEmits<{ max: [max: number]; target: [key: string]; remove: [] }>();

const { t } = useI18n();

const maxText = ref(String(props.edge.data.max ?? ""));
const maxError = ref<string | undefined>(undefined);

// Another wire chosen starts the field afresh.
watch(() => props.edge.id, () => {
  maxText.value = String(props.edge.data.max ?? "");
  maxError.value = undefined;
});

const kind = computed(() => props.nodes.find((node) => node.id === props.edge.source)?.type ?? "work");
const targets = computed(() => props.nodes.filter((node) => node.id !== props.edge.source).map((node) => ({ value: node.id, label: node.data.name || node.id })));

const nameOf = (key: string): string => props.nodes.find((node) => node.id === key)?.data.name || key;

// The most is applied once it reads as a whole number of one or more; a number field hands on a number once it reads as one.
function maxWritten(value: string | number): void {
  const text = String(value);
  const max = Number(text);

  maxText.value = text;

  if (text.trim() === "" || !Number.isInteger(max) || max < 1) {
    maxError.value = t("pipelines.error.max_whole");

    return;
  }

  maxError.value = undefined;
  emit("max", max);
}
</script>
