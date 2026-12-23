<template>
  <!-- A work check's dialog (docs/web.md, 「Pipeline screen」, the checks tab): one form with one save at its foot holding
       every field of a check. The checks tab opens it for a check that stands, or, with no name, for a new one. -->
  <SettingsDialog v-model:open="open" wide :title="adding ? $t('pipelines.title.check_add') : (props.name ?? '')" :dirty="changes">
    <form :id="formId" class="flex flex-col gap-4" data-work-check-form @submit.prevent="void save()">
      <DialogTabs v-model="tab" :tabs="tabs" :refused="refused" :aria-label="$t('common.aria.dialog_tabs')">
        <template #basic>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="basic">
            <UFormField required :label="$t('common.label.name')" name="name" :error="errorAt('name')">
              <UInput v-model="form.name" class="w-full font-mono sm:w-64" :disabled="!adding || busy" :aria-label="$t('common.label.name')" data-work-check-name />
            </UFormField>

            <UFormField required :label="$t('pipelines.label.check_label')" name="label" :error="errorAt('label')">
              <UInput v-model="form.label" class="w-full" :disabled="busy" :aria-label="$t('pipelines.label.check_label')" data-work-check-label-field />
            </UFormField>

            <UFormField required :label="$t('pipelines.label.check_command')" name="command" :error="errorAt('command')">
              <GrowingTextarea v-model="form.command" :rows="4" class="font-mono" :ui="{ base: 'text-sm' }" :disabled="busy" :aria-label="$t('pipelines.label.check_command')" data-work-check-command />
            </UFormField>

            <UFormField required :label="$t('pipelines.label.check_words')" name="words" :error="errorAt('words')">
              <GrowingTextarea v-model="form.words" :rows="4" class="font-mono" :ui="{ base: 'text-sm' }" :disabled="busy" :aria-label="$t('pipelines.label.check_words')" data-work-check-words />
            </UFormField>
          </div>
        </template>
        <template #run>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="run">
            <UFormField :hint="$t('common.label.optional')" :label="$t('pipelines.label.check_repositories')" name="repositories" :error="errorAt('repositories')">
              <UInputTags v-model="form.repositories" class="w-full" :disabled="busy" :placeholder="$t('pipelines.label.check_every_repository')" :aria-label="$t('pipelines.label.check_repositories')" data-work-check-repositories />
            </UFormField>

            <UFormField :label="$t('pipelines.label.check_timeout')" name="timeoutSeconds" :error="errorAt('timeoutSeconds')">
              <UInputNumber v-model="form.timeoutSeconds" :min="1" :step="10" class="w-full sm:w-40" :disabled="busy" :aria-label="$t('pipelines.label.check_timeout')" data-work-check-timeout />
            </UFormField>

            <UFormField name="once" :error="errorAt('once')">
              <SettingsRow class="py-0!" :label="$t('pipelines.label.check_once_switch')">
                <USwitch :aria-label="$t('pipelines.label.check_once_switch')" v-model="form.once" :disabled="busy" data-work-check-once />
              </SettingsRow>
            </UFormField>

            <UFormField name="enabled" :error="errorAt('enabled')">
              <SettingsRow class="py-0!" :label="$t('pipelines.label.check_enabled')">
                <USwitch :aria-label="$t('pipelines.label.check_enabled')" v-model="form.enabled" :disabled="busy" data-work-check-enabled-field />
              </SettingsRow>
            </UFormField>
          </div>
        </template>
      </DialogTabs>

      <p v-if="errorAt('form') !== undefined" role="alert" class="break-words text-sm text-error" data-work-check-refusal>{{ errorAt("form") }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton type="submit" :form="formId" :label="adding ? $t('common.action.add') : $t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value || !complete" data-work-check-save />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { refusalOf } from "~/domain/axes";

import type { WorkCheck } from "#shared/agency";

// The check to edit, none opening the dialog for a new one, and the checks that stand, which the form is filled from.
const props = withDefaults(defineProps<{ name?: string | null; checks: WorkCheck[] }>(), { name: null });
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ saved: [check: WorkCheck] }>();

const { t } = useI18n();
const formId = useId();

const adding = computed(() => props.name === null);

interface CheckForm {
  name: string;
  label: string;
  command: string;
  words: string;
  repositories: string[];
  once: boolean;
  enabled: boolean;
  timeoutSeconds: number;
}

const FIELDS = ["name", "label", "command", "words", "repositories", "once", "enabled", "timeoutSeconds"];

function emptyForm(): CheckForm {
  return { name: "", label: "", command: "", words: "", repositories: [], once: false, enabled: true, timeoutSeconds: 120 };
}

function formOf(held: WorkCheck): CheckForm {
  return { name: held.name, label: held.label, command: held.command, words: held.words, repositories: [...held.repositories], once: held.once, enabled: held.enabled, timeoutSeconds: held.timeoutSeconds };
}

const form = ref<CheckForm>(emptyForm());
const busy = ref(false);
const refusal = ref<{ field: string | null; text: string } | null>(null);

const changes = useOpenedWith(() => form.value, { open });
const complete = computed(() => form.value.name.trim() !== "" && form.value.label.trim() !== "" && form.value.command.trim() !== "" && form.value.words.trim() !== "" && form.value.timeoutSeconds >= 1);

const tab = ref("basic");
const tabs = computed(() => [
  { value: "basic", label: t("common.label.tab_basic"), fields: ["name", "label", "command", "words"] },
  { value: "run", label: t("common.label.tab_run"), fields: ["repositories", "timeoutSeconds", "once", "enabled"] }
]);
const refused = computed(() => (typeof refusal.value?.field === "string" ? [refusal.value.field] : []));

function errorAt(place: string): string | undefined {
  if (refusal.value === null) return undefined;

  const field = refusal.value.field;
  const at = field !== null && FIELDS.includes(field) ? field : "form";

  return at === place ? refusal.value.text : undefined;
}

// Every opening starts from the check as the list holds it now.
watch(
  open,
  async (now) => {
    if (!now) return;

    const held = props.name === null ? undefined : props.checks.find((one) => one.name === props.name);

    form.value = held === undefined ? emptyForm() : formOf(held);
    refusal.value = null;
    tab.value = "basic";
    await changes.take();
  },
  { immediate: true }
);

async function save(): Promise<void> {
  const { name, ...content } = form.value;

  busy.value = true;
  refusal.value = null;

  try {
    const answered = adding.value
      ? await $fetch<WorkCheck>("/api/work-checks", { method: "POST", body: { name: name.trim(), ...content } })
      : await $fetch<WorkCheck>(`/api/work-checks/${encodeURIComponent(name)}`, { method: "PUT", body: content });

    open.value = false;
    emit("saved", answered);
  } catch (failure) {
    refusal.value = refusalOf(t, failure);
  } finally {
    busy.value = false;
  }
}
</script>
