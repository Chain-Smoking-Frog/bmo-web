<template>
  <!-- A usage source of the reader's own added or changed (docs/web.md, 「Usage in the title bar」): its name, the
       address that answers the usage form, the name of one of the reader's own secrets whose key goes with each read
       or none, and, for one that stands, its switch. The agency owns every refusal; a refusal naming a field stands
       under it, any other under the form. -->
  <SettingsDialog v-model:open="open" :title="props.saved === null ? $t('usage.title.source_add') : $t('usage.title.source_edit')" :dirty="changes">
    <UForm id="usage-source-form" :state="draft" class="flex flex-col gap-4" @submit="save">
      <UFormField :label="$t('usage.label.source_name')" name="name" :error="refusals.name" required>
        <UInput v-model="draft.name" class="w-full" :maxlength="80" autocomplete="off" data-usage-source-name />
      </UFormField>
      <UFormField :label="$t('usage.label.source_url')" :description="$t('usage.message.source_url_hint')" name="url" :error="refusals.url" required>
        <UInput v-model="draft.url" type="url" class="w-full" inputmode="url" autocomplete="off" placeholder="https://" data-usage-source-url />
      </UFormField>
      <UFormField :label="$t('usage.label.source_secret')" :description="$t('usage.message.source_secret_hint')" name="secret" :error="refusals.secret">
        <ChoiceSelect v-model="draft.secret" :items="secretChoices" value-key="value" class="w-full" :loading="secretsStatus === 'pending'" data-usage-source-secret />
      </UFormField>
      <UFormField v-if="props.saved !== null" name="enabled">
        <SettingsRow class="py-0!" :label="$t('usage.label.source_enabled')">
          <USwitch :aria-label="$t('usage.label.source_enabled')" v-model="draft.enabled" data-usage-source-enabled />
        </SettingsRow>
      </UFormField>
      <UAlert v-if="failure !== ''" color="error" variant="subtle" :description="failure" class="whitespace-pre-line" />
    </UForm>

    <template #footer="{ close }">
      <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
      <UButton type="submit" form="usage-source-form" :label="props.saved === null ? $t('common.action.add') : $t('common.action.save')" :loading="busy" :disabled="busy || !ready || !changes.dirty.value" data-usage-source-save />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { refusalOf } from "~/domain/axes";

import type { SecretList, UsageSource } from "#shared/types";

const props = withDefaults(defineProps<{ saved?: UsageSource | null }>(), { saved: null });
const emit = defineEmits<{ saved: [] }>();
const open = defineModel<boolean>("open", { default: false });

const { t } = useI18n();

// None stands as a value no secret's name can be: a name holds no slash.
const NONE = "/";
const draft = reactive({ name: "", url: "", secret: NONE, enabled: true });
const busy = ref(false);
const failure = ref("");
const refusals = reactive<{ name?: string; url?: string; secret?: string }>({});

const { data: secrets, status: secretsStatus } = useFetch<SecretList>("/api/secrets", { lazy: true, server: false });

// The reader's own secrets by name, the one the source names where it is none of them, then none.
const secretChoices = computed(() => {
  const names = (secrets.value?.secrets ?? []).map((secret) => secret.name);
  const held = props.saved?.secret ?? null;
  const listed = held === null || names.includes(held) ? names : [held, ...names];

  return [...listed.map((name) => ({ value: name, label: name })), { value: NONE, label: t("common.label.none") }];
});

const ready = computed(() => draft.name.trim() !== "" && draft.url.trim() !== "");
const changes = useOpenedWith(() => draft, { open });

// Every opening starts from the source as it stands, or from nothing for a new one.
watch(
  open,
  (now) => {
    if (!now) return;

    Object.assign(draft, { name: props.saved?.name ?? "", url: props.saved?.url ?? "", secret: props.saved?.secret ?? NONE, enabled: props.saved?.enabled ?? true });
    failure.value = "";
    clearRefusals();
  },
  { immediate: true }
);

function clearRefusals(): void {
  delete refusals.name;
  delete refusals.url;
  delete refusals.secret;
}

async function save(): Promise<void> {
  if (!ready.value || !changes.dirty.value) return;

  const body = { name: draft.name.trim(), url: draft.url.trim(), secret: draft.secret === NONE ? null : draft.secret };

  busy.value = true;
  failure.value = "";
  clearRefusals();
  try {
    if (props.saved === null) {
      await $fetch("/api/usage-sources", { method: "POST", body });
    } else {
      await $fetch(`/api/usage-sources/${props.saved.id}`, { method: "PATCH", body: { ...body, enabled: draft.enabled } });
    }
    open.value = false;
    emit("saved");
  } catch (error) {
    const { field, text } = refusalOf(t, error);

    if (field === "name" || field === "url" || field === "secret") refusals[field] = text;
    else failure.value = text;
  } finally {
    busy.value = false;
  }
}
</script>
