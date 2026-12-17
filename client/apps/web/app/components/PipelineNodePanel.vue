<!-- The node the canvas has chosen (docs/web.md, 「Pipeline screen」): its name, key, kind and words, the role and the
     agent its send runs on, and for a tool node the tool and its input. A field is applied as it is written, and every
     change is told to the screen, which holds the draft. Where the pipeline is an old version nothing can be changed. -->
<template>
  <div class="flex min-w-0 flex-col gap-4" data-pipeline-node-panel>
    <UFormField :label="$t('common.label.name')" name="name">
      <UInput :model-value="node.name" class="w-full" :disabled="!props.editable" :aria-label="$t('common.label.name')" data-node-name @update:model-value="(value: string) => emit('change', { name: value })" />
    </UFormField>

    <UFormField :label="$t('pipelines.label.node_kind')" name="kind">
      <ChoiceSelect :model-value="node.kind" :items="kindItems" value-key="value" class="w-full" :disabled="!props.editable" :aria-label="$t('pipelines.label.node_kind')" data-node-kind @update:model-value="(value: string) => emit('kind', value as PipelineNodeKind)" />
    </UFormField>

    <UFormField :label="$t('pipelines.label.node_key')" name="key" :error="keyError" :help="$t('pipelines.message.key_help')">
      <UInput :model-value="keyText" class="w-full font-mono" :disabled="!props.editable" :aria-label="$t('pipelines.label.node_key')" data-node-key @update:model-value="keyWritten" />
    </UFormField>

    <UFormField v-if="takesWords" :label="$t('pipelines.label.node_instruction')" name="instruction">
      <GrowingTextarea :model-value="node.instruction" :rows="4" :disabled="!props.editable" :aria-label="$t('pipelines.label.node_instruction')" data-node-instruction @update:model-value="(value?: string) => emit('change', { instruction: value ?? '' })" />
    </UFormField>

    <UFormField v-if="takesRole" :label="$t('pipelines.label.node_role')" name="agent">
      <ChoiceSelect :model-value="node.agent === '' ? NONE : node.agent" :items="roleItems" value-key="value" class="w-full" :disabled="!props.editable" :aria-label="$t('pipelines.label.node_role')" data-node-role @update:model-value="(value: string) => emit('change', { agent: value === NONE ? '' : value })" />
    </UFormField>

    <template v-if="takesRole">
      <UFormField :label="$t('pipelines.label.node_agent')" name="source">
        <ChoiceSelect :model-value="source" :items="sourceItems" value-key="value" class="w-full" :disabled="!props.editable" :aria-label="$t('pipelines.label.node_agent')" data-node-source @update:model-value="sourceChosen" />
      </UFormField>

      <UFormField v-if="source === 'seat'" :label="$t('pipelines.label.node_seat')" name="seat">
        <ChoiceSelect :model-value="node.seat ?? ''" :items="seatItems" value-key="value" class="w-full" :disabled="!props.editable" :aria-label="$t('pipelines.label.node_seat')" data-node-seat @update:model-value="(value: string) => emit('change', { seat: value })" />
      </UFormField>

      <template v-else-if="node.declare !== null">
        <UFormField :label="$t('pipelines.label.declare_prompt')" name="prompt">
          <GrowingTextarea :model-value="node.declare.prompt" :rows="4" :disabled="!props.editable" :aria-label="$t('pipelines.label.declare_prompt')" data-declare-prompt @update:model-value="(value?: string) => declared({ prompt: value ?? '' })" />
        </UFormField>
        <UFormField :label="$t('pipelines.label.declare_provider')" name="provider">
          <ChoiceSelect :model-value="node.declare.provider" :items="providerItems" value-key="value" class="w-full" :disabled="!props.editable" :aria-label="$t('pipelines.label.declare_provider')" data-declare-provider @update:model-value="providerChosen" />
        </UFormField>
        <UFormField :label="$t('pipelines.label.declare_model')" name="model">
          <ChoiceSelect :model-value="node.declare.model" :items="modelItems" value-key="value" class="w-full" :disabled="!props.editable || node.declare.provider === ''" :loading="props.modelsReading" :aria-label="$t('pipelines.label.declare_model')" data-declare-model @update:model-value="(value: string) => declared({ model: value })" />
        </UFormField>
        <UFormField v-if="efforts.length > 0" :label="$t('pipelines.label.declare_effort')" name="effort">
          <ChoiceSelect :model-value="node.declare.effort ?? NONE" :items="effortItems" value-key="value" class="w-full" :disabled="!props.editable" :aria-label="$t('pipelines.label.declare_effort')" data-declare-effort @update:model-value="(value: string) => declared({ effort: value === NONE ? null : value })" />
        </UFormField>
      </template>
    </template>

    <template v-if="node.kind === 'tool' && node.tool !== null">
      <UFormField :label="$t('pipelines.label.tool_namespace')" name="namespace">
        <UInput :model-value="node.tool.namespace" class="w-full font-mono" :disabled="!props.editable" :aria-label="$t('pipelines.label.tool_namespace')" data-tool-namespace @update:model-value="(value: string) => tooled({ namespace: value })" />
      </UFormField>
      <UFormField :label="$t('pipelines.label.tool_name')" name="tool">
        <UInput :model-value="node.tool.name" class="w-full font-mono" :disabled="!props.editable" :aria-label="$t('pipelines.label.tool_name')" data-tool-name @update:model-value="(value: string) => tooled({ name: value })" />
      </UFormField>
      <UFormField :label="$t('pipelines.label.tool_input')" name="input" :error="inputError">
        <GrowingTextarea :model-value="inputText" :rows="4" class="font-mono" :disabled="!props.editable" :aria-label="$t('pipelines.label.tool_input')" data-tool-input @update:model-value="(value?: string) => inputWritten(value ?? '')" />
      </UFormField>
    </template>

    <USwitch v-if="takesRepeat" :model-value="node.repeat === 'parts'" :label="$t('pipelines.label.node_repeat')" :description="$t('pipelines.message.repeat_help')" :disabled="!props.editable" data-node-repeat @update:model-value="(value: boolean) => emit('change', { repeat: value ? 'parts' : null })" />
    <USwitch v-if="takesCommits" :model-value="node.commits" :label="$t('pipelines.label.node_commits')" :description="$t('pipelines.message.commits_help')" :disabled="!props.editable" data-node-commits @update:model-value="(value: boolean) => emit('change', { commits: value })" />
    <USwitch v-if="node.kind === 'review'" :model-value="node.aside" :label="$t('pipelines.label.node_aside')" :description="$t('pipelines.message.aside_help')" :disabled="!props.editable" data-node-aside @update:model-value="(value: boolean) => emit('change', { aside: value })" />

    <div v-if="props.editable" class="flex justify-end">
      <UButton :label="$t('common.action.delete')" size="sm" color="error" variant="ghost" data-node-delete @click="emit('remove')" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { effortChoices } from "~/domain/axes";
import { KINDS, KIND_LABEL } from "~/domain/pipeline-words";

import type { PipelineAgent, PipelineChoices, PipelineNode, PipelineNodeKind, PipelineTool } from "#shared/agency";
import type { ProviderModelsView, ProviderView } from "#shared/axes";

const props = defineProps<{
  node: PipelineNode;
  editable: boolean;
  // The roles and the agents a node may name, none until they are read.
  choices: PipelineChoices | null;
  providers: readonly ProviderView[] | null;
  // The models of the provider the node declares, and whether they are being read.
  models: ProviderModelsView | null;
  modelsReading: boolean;
  // Why the key written cannot stand for this node, from the draft: its shape, or another node holding it.
  keyFault: (key: string) => "shape" | "taken" | null;
}>();

const emit = defineEmits<{
  change: [change: Partial<Omit<PipelineNode, "key" | "kind">>];
  kind: [kind: PipelineNodeKind];
  rename: [key: string];
  remove: [];
  // The models of a provider are wanted: asked as the node is shown and as its provider is chosen.
  models: [provider: string];
}>();

const { t } = useI18n();

// The choice of nothing, which a select cannot hold as an empty value.
const NONE = ":none";

const node = computed(() => props.node);
const keyText = ref(props.node.key);
const keyError = ref<string | undefined>(undefined);
const inputText = ref(JSON.stringify(props.node.tool?.input ?? {}, null, 2));
const inputError = ref<string | undefined>(undefined);

// Another node chosen starts its fields afresh; the same node renamed keeps what is written.
watch(() => props.node.key, (key) => {
  keyText.value = key;
  keyError.value = undefined;
});
watch(() => props.node.key + props.node.kind, () => {
  inputText.value = JSON.stringify(props.node.tool?.input ?? {}, null, 2);
  inputError.value = undefined;
});
watch(() => props.node.declare?.provider, (provider) => {
  if (provider !== undefined && provider !== "") emit("models", provider);
}, { immediate: true });

const takesWords = computed(() => node.value.kind !== "tool" && node.value.kind !== "join");
const takesRole = computed(() => node.value.kind === "work" || node.value.kind === "check" || node.value.kind === "instruction");
const takesRepeat = computed(() => node.value.kind !== "join" && node.value.kind !== "review");
const takesCommits = computed(() => node.value.kind === "work" || node.value.kind === "instruction");

const source = computed<"none" | "seat" | "declare">(() => (node.value.seat !== null ? "seat" : node.value.declare !== null ? "declare" : "none"));

const kindItems = computed(() => KINDS.map((kind) => ({ value: kind, label: t(KIND_LABEL[kind]) })));
const roleItems = computed(() => [{ value: NONE, label: t("common.label.none") }, ...(props.choices?.roles ?? []).map((one) => ({ value: one.name, label: one.label }))]);
const seatItems = computed(() => (props.choices?.agents ?? []).map((one) => ({ value: one.name, label: one.label })));
const sourceItems = computed(() => [
  { value: "none", label: t("pipelines.label.agent_none") },
  { value: "seat", label: t("pipelines.label.agent_seat") },
  { value: "declare", label: t("pipelines.label.agent_declare") }
]);
const providerItems = computed(() => (props.providers ?? []).map((one) => ({ value: one.name, label: one.label })));
const modelItems = computed(() => (props.models?.models ?? []).map((one) => ({ value: one.id, label: one.id })));
const provider = computed(() => props.providers?.find((one) => one.name === node.value.declare?.provider));
const efforts = computed(() => effortChoices(provider.value, props.models, node.value.declare?.model ?? ""));
const effortItems = computed(() => [{ value: NONE, label: t("common.label.none") }, ...efforts.value.map((one) => ({ value: one, label: one }))]);

function keyWritten(value: string): void {
  keyText.value = value;
  const fault = props.keyFault(value);

  keyError.value = fault === null ? undefined : t(fault === "shape" ? "pipelines.error.key_shape" : "pipelines.error.key_taken");

  if (fault === null && value !== props.node.key) emit("rename", value);
}

// The agent a node runs on is a seat or one declared in the node, never both.
function sourceChosen(value: string): void {
  if (value === "seat") emit("change", { seat: props.choices?.agents[0]?.name ?? "", declare: null });
  else if (value === "declare") emit("change", { seat: null, declare: { prompt: "", provider: "", model: "", effort: null } });
  else emit("change", { seat: null, declare: null });
}

function declared(change: Partial<PipelineAgent>): void {
  if (node.value.declare !== null) emit("change", { declare: { ...node.value.declare, ...change } });
}

// A provider chosen leaves the model and the effort of the one before, which it may not hold.
function providerChosen(value: string): void {
  declared({ provider: value, model: "", effort: null });
  emit("models", value);
}

function tooled(change: Partial<PipelineTool>): void {
  if (node.value.tool !== null) emit("change", { tool: { ...node.value.tool, ...change } });
}

// The input is applied once what is written reads as one JSON object.
function inputWritten(value: string): void {
  inputText.value = value;

  try {
    const input: unknown = JSON.parse(value);

    if (typeof input !== "object" || input === null || Array.isArray(input)) throw new TypeError("not an object");

    inputError.value = undefined;
    tooled({ input: input as Record<string, unknown> });
  } catch {
    inputError.value = t("pipelines.error.input_json");
  }
}
</script>
