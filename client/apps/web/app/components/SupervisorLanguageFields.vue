<template>
  <!-- The languages a supervisor's messages, voice messages and briefings are held to, as a block of its settings form
       (docs/web.md, 「Agent management screen」). The changes wait for the form's one save. -->
  <section class="flex min-w-0 flex-col gap-3" data-language-fields>
    <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.title.output_language") }}</h3>
    <p class="whitespace-pre-line break-keep text-sm text-muted">{{ $t("agents.message.output_language_precedence") }}</p>
    <p v-if="failed" role="alert" class="text-sm text-error">{{ $t("agents.error.output_language_read_failed") }}</p>
    <ContentSkeleton v-else-if="draft === null" :rows="3" :label="$t('agents.status.output_language_loading')">
      <SkeletonBar class="h-8 w-full rounded-md" />
    </ContentSkeleton>
    <template v-else>
      <UFormField v-for="field in fields" :key="field.name" :label="field.label" :name="field.name" :error="refusal?.field === field.name ? refusal.text : undefined">
        <ChoiceSelect v-model="draft[field.name]" :items="field.items" value-key="value" class="w-full" :disabled="busy" :aria-label="field.label" />
      </UFormField>
      <p v-if="refusal !== null && !fields.some((field) => field.name === refusal?.field)" role="alert" class="break-words text-sm text-error">{{ refusal.text }}</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { useFormPart, useOpenedWith } from "bmo-ui/app/domain/form-save";

import { refusalOf } from "~/domain/axes";
import { OUTPUT_LANGUAGE_FIELDS } from "#shared/axes";
import { isConsoleLanguage, ownName } from "#shared/languages";

import type { OutputLanguageField, SupervisorSettingsView } from "#shared/axes";

const props = defineProps<{ name: string }>();

const { t } = useI18n();

// A select holds no null, so this stands for no language of its own.
const AS_NOW = "as-now";

type Draft = Record<OutputLanguageField, string>;

const held = ref<SupervisorSettingsView | null>(null);
const draft = ref<Draft | null>(null);
const failed = ref(false);
const busy = ref(false);
const refusal = ref<{ field: string | null; text: string } | null>(null);

const address = computed(() => `/api/supervisors/${encodeURIComponent(props.name)}/settings`);

const labels = computed<Record<OutputLanguageField, string>>(() => ({
  messageLanguage: t("agents.label.output_message_language"),
  voiceLanguage: t("agents.label.output_voice_language"),
  briefingLanguage: t("agents.label.output_briefing_language")
}));

const fields = computed(() =>
  OUTPUT_LANGUAGE_FIELDS.map((name) => ({
    name,
    label: labels.value[name],
    items: [
      { label: t("agents.label.output_as_now"), value: AS_NOW },
      ...(held.value?.outputLanguages[name] ?? []).map((code) => ({ label: isConsoleLanguage(code) ? ownName(code) : code, value: code }))
    ]
  }))
);

function draftOf(view: SupervisorSettingsView): Draft {
  return {
    messageLanguage: view.messageLanguage ?? AS_NOW,
    voiceLanguage: view.voiceLanguage ?? AS_NOW,
    briefingLanguage: view.briefingLanguage ?? AS_NOW
  };
}

async function read(): Promise<void> {
  try {
    const view = await $fetch<SupervisorSettingsView>(address.value);

    held.value = view;
    draft.value = draftOf(view);
    failed.value = false;
  } catch {
    failed.value = true;
  }
}

const changes = useOpenedWith(() => draft.value, { ready: () => draft.value !== null });

async function save(): Promise<boolean> {
  const now = draft.value;
  const before = held.value;

  if (now === null || before === null) return true;

  const opened = draftOf(before);
  const change = Object.fromEntries(OUTPUT_LANGUAGE_FIELDS.filter((field) => now[field] !== opened[field]).map((field) => [field, now[field] === AS_NOW ? null : now[field]]));

  if (Object.keys(change).length === 0) return true;

  busy.value = true;
  refusal.value = null;

  try {
    const view = await $fetch<SupervisorSettingsView>(address.value, { method: "PATCH", body: change });

    held.value = view;
    draft.value = draftOf(view);

    return true;
  } catch (failure) {
    refusal.value = refusalOf(t, failure);

    return false;
  } finally {
    busy.value = false;
  }
}

defineExpose({ refused: computed(() => refusal.value !== null) });

useFormPart({
  dirty: changes,
  save,
  discard: () => {
    draft.value = held.value === null ? null : draftOf(held.value);
    refusal.value = null;
  }
});

onMounted(() => void read());
</script>
