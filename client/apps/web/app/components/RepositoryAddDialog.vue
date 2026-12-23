<template>
  <!-- A repository added: its name, the name it is shown by, and its base checkout's directory. The screen holding it
       writes the add and says what was refused. -->
  <SettingsDialog v-model:open="open" :title="props.title" :dirty="changes">
    <form :id="props.formId" class="flex flex-col gap-4" @submit.prevent="emit('add', { ...draft })">
      <UFormField required :label="$t('org_agents.label.repository_name')" name="name" :help="$t('org_agents.label.repository_name_note')">
        <UInput v-model="draft.name" class="w-full font-mono" autocomplete="off" spellcheck="false" v-bind="{ [`data-${props.mark}-repository-name`]: '' }" />
      </UFormField>
      <UFormField :hint="$t('common.label.optional')" :label="$t('org_agents.label.repository_label')" name="label">
        <UInput v-model="draft.label" class="w-full" autocomplete="off" />
      </UFormField>
      <UFormField required :label="$t('org_agents.label.repository_path')" name="path" :help="$t('org_agents.label.repository_path_note')">
        <UInput v-model="draft.path" class="w-full font-mono" autocomplete="off" spellcheck="false" v-bind="{ [`data-${props.mark}-repository-path`]: '' }" />
      </UFormField>
      <p v-if="props.failure !== ''" role="alert" class="break-words text-sm text-error">{{ props.failure }}</p>
    </form>
    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="props.busy" @click="close()" />
      <UButton type="submit" :form="props.formId" :label="$t('common.action.add')" :loading="props.busy" :disabled="props.busy || draft.name.trim() === '' || draft.path.trim() === ''" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { reactive } from "vue";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

interface Props {
  title: string;
  formId: string;
  // Whose repository is added, the word its fields' marks carry.
  mark: "org" | "own";
  busy: boolean;
  failure: string;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ add: [draft: { name: string; label: string; path: string }] }>();

const draft = reactive({ name: "", label: "", path: "" });
const changes = useOpenedWith(() => draft, { open });

/** Empties the fields, for the next opening. */
function reset(): void {
  draft.name = "";
  draft.label = "";
  draft.path = "";
}

defineExpose({ reset });
</script>
