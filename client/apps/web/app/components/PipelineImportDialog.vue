<!-- A pipeline made from a file picked on the pipeline screen (docs/web.md, 「Pipeline screen」): the file's name, then
     either why it cannot be read, or what it holds and the name it is made under. A definition the agency refuses is
     not the one on the canvas, so the nodes and the wires its refusal names are listed here. -->
<template>
  <SettingsDialog v-model:open="open" :title="$t('pipelines.title.import')" :dirty="opened">
    <div class="flex min-w-0 flex-col gap-4">
      <p class="break-all text-sm text-muted" data-import-file>{{ props.picked?.fileName }}</p>

      <p v-if="fault !== null" role="alert" class="text-sm text-error" data-import-fault>{{ $t(FAULT_KEY[fault]) }}</p>

      <form v-else-if="file !== null" id="pipeline-import-form" class="flex min-w-0 flex-col gap-4" novalidate @submit.prevent="void save()">
        <p class="text-sm text-muted" data-import-counts>{{ $t("pipelines.label.file_counts", { nodes: file.node.length, edges: file.edge.length }) }}</p>

        <UFormField required :label="$t('common.label.name')" name="name" :error="nameError">
          <UInput v-model="name" class="w-full" :disabled="busy" :aria-label="$t('common.label.name')" data-import-name />
        </UFormField>

        <p v-if="refusal !== null" role="alert" class="break-words text-sm text-error" data-import-refusal>{{ refusal }}</p>

        <ul v-if="marked.length > 0" class="flex min-w-0 flex-wrap gap-2" data-import-marked>
          <li v-for="one in marked" :key="one.id" class="min-w-0">
            <UBadge :label="one.label" color="error" variant="subtle" class="max-w-full break-all whitespace-normal" />
          </li>
        </ul>
      </form>
    </div>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton v-if="file !== null" type="submit" form="pipeline-import-form" :label="$t('common.action.import')" :loading="busy" :disabled="busy || nameError !== undefined" data-import-submit />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { PIPELINE_REFUSALS, faultOf } from "~/domain/pipeline-editor";
import { edgeId } from "~/domain/pipeline-graph";
import { refusalOf, refusalText } from "~/domain/refusal";

import type { PipelineRecord } from "#shared/agency";
import type { PipelineFault } from "#shared/pipelines";
import type { PipelineEditorApi } from "~/domain/pipeline-editor";
import type { PipelineFileRead } from "~/domain/pipeline-file";
import type { Positions } from "~/domain/pipeline-graph";
import type { FileFault } from "~/domain/shared-file";

const FAULT_KEY: Record<FileFault, string> = {
  json: "pipelines.error.file_json",
  format: "pipelines.error.file_format",
  version: "pipelines.error.file_version",
  shape: "pipelines.error.file_shape"
};

const props = defineProps<{
  create: PipelineEditorApi["create"];
  // The file picked, by its name, and what was read of it.
  picked: { fileName: string; read: PipelineFileRead } | null;
  // The names the pipelines hold, which a new one may not take.
  taken: readonly string[];
}>();

const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{
  // The pipeline made, and where the file has its nodes stand.
  imported: [record: PipelineRecord, layout: Positions];
}>();

const { t } = useI18n();

const name = ref("");
const busy = ref(false);
const refusal = ref<string | null>(null);
const exists = ref(false);
const refused = ref<PipelineFault | null>(null);
// The list then holds the name too, which the dialog still closing must not say is taken.
const done = ref(false);

const file = computed(() => props.picked?.read.file ?? null);
const fault = computed(() => props.picked?.read.fault ?? null);

const opened = useOpenedWith(() => name.value.trim(), { open });

const nameError = computed(() => {
  if (done.value) return undefined;
  if (name.value.trim() === "") return t("pipelines.error.name_empty");
  if (exists.value || props.taken.includes(name.value.trim())) return t("pipelines.error.exists");

  return undefined;
});

const marked = computed(() => {
  const named = refused.value;

  if (named === null || file.value === null) return [];

  return [
    ...file.value.node.filter((node) => named.nodes.includes(node.key)).map((node) => ({ id: node.key, label: node.key })),
    ...file.value.edge.filter((edge) => named.edges.includes(edgeId(edge))).map((edge) => ({ id: edgeId(edge), label: t("pipelines.label.edge_ends", { from: edge.from, to: edge.to }) }))
  ];
});

// A dialog opened again starts with the file's own name and no refusal.
watch(open, (standing) => {
  if (!standing) return;

  name.value = file.value?.name ?? "";
  refusal.value = null;
  exists.value = false;
  refused.value = null;
  done.value = false;
}, { immediate: true });

watch(name, () => {
  exists.value = false;
});

async function save(): Promise<void> {
  const read = file.value;
  const made = name.value.trim();

  if (busy.value || read === null || nameError.value !== undefined) return;

  busy.value = true;
  refusal.value = null;
  refused.value = null;

  try {
    const record = await props.create({ name: made, node: read.node, edge: read.edge });

    await opened.take();
    done.value = true;
    open.value = false;
    emit("imported", record, read.layout);
  } catch (error) {
    const said = refusalOf(error);

    if (said.code === "pipeline-exists") exists.value = true;
    else refusal.value = refusalText(said, PIPELINE_REFUSALS, t, t("pipelines.error.import_failed"));

    refused.value = faultOf(said, { node: read.node, edge: read.edge }, made);
  } finally {
    busy.value = false;
  }
}
</script>
