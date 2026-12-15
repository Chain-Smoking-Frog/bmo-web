<!-- A pipeline made from the one on the screen (docs/web.md, 「Pipeline screen」): the name it is made under and nothing
     else, since the definition is the draft's. The pipeline stands as its first version; whether it can be saved is the
     agency's to say, and its refusal stands under the field it names or under the form. -->
<template>
  <SettingsDialog v-model:open="open" :title="$t('pipelines.title.clone')" :dirty="opened">
    <form id="pipeline-clone-form" class="flex min-w-0 flex-col gap-4" novalidate @submit.prevent="void clone()">
      <UFormField :label="$t('common.label.name')" name="name" :error="nameError">
        <UInput v-model="name" class="w-full" :disabled="busy" :aria-label="$t('common.label.name')" data-clone-name />
      </UFormField>

      <p v-if="refusal !== null" role="alert" class="break-words text-sm text-error" data-clone-refusal>{{ refusal }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton type="submit" form="pipeline-clone-form" :label="$t('pipelines.action.clone')" :loading="busy" :disabled="busy || name.trim() === ''" data-clone-submit />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import type { PipelineDefinition, PipelineRecord } from "#shared/agency";
import type { PipelineFault } from "#shared/pipelines";

const props = defineProps<{
  // What the new pipeline is made of: the nodes and the wires on the screen.
  definition: PipelineDefinition;
  // The names the pipelines hold, which a new one may not take.
  taken: readonly string[];
}>();

const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{
  cloned: [record: PipelineRecord];
  // The nodes and the wires the agency named in a definition it refused.
  refused: [fault: PipelineFault];
}>();

const { t } = useI18n();

const name = ref("");
const busy = ref(false);
const refusal = ref<string | null>(null);
const exists = ref(false);

const opened = useOpenedWith(() => name.value.trim(), { open });

const nameError = computed(() => {
  if (exists.value || (name.value.trim() !== "" && props.taken.includes(name.value.trim()))) return t("pipelines.error.exists");

  return undefined;
});

// A dialog opened again starts with a blank name and no refusal.
watch(open, (standing) => {
  if (!standing) return;

  name.value = "";
  refusal.value = null;
  exists.value = false;
});

watch(name, () => {
  exists.value = false;
});

async function clone(): Promise<void> {
  const made = name.value.trim();

  if (busy.value || made === "" || nameError.value !== undefined) return;

  busy.value = true;
  refusal.value = null;

  try {
    const record = await $fetch<PipelineRecord>("/api/pipelines", { method: "POST", body: { name: made, ...props.definition } });

    await opened.take();
    open.value = false;
    emit("cloned", record);
  } catch (error) {
    const data = (error as { data?: { data?: { code?: string; nodes?: string[]; edges?: string[] } } }).data?.data;

    if (data?.code === "pipeline-exists") exists.value = true;
    else refusal.value = failureText(error, t("pipelines.error.clone_failed"));

    if (data?.code === "pipeline-invalid") emit("refused", { nodes: data.nodes ?? [], edges: data.edges ?? [] });
  } finally {
    busy.value = false;
  }
}
</script>
