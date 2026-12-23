<template>
  <!-- A custom provider's form (docs/web.md, 「System and organisation」, the providers tab; the agency's
       docs/providers.md): its name, fixed once made, its label, its protocol, the saved secret its key is read from, its
       addresses each with the most requests it is sent at once, and the registered models it lists, saved together by
       one button. A key typed in the form is kept in the secret vault under `<name>.key` first, then named on the
       provider by the same save. A field the agency refuses keeps the box open with the reason under that field. -->
  <SettingsDialog v-model:open="open" :title="adding ? $t('agents.title.provider_add') : shownName({ name: opened.name, label: opened.label })" :description="adding || opened.label === '' ? undefined : opened.name" :dirty="changes">
    <form id="provider-form" class="flex flex-col gap-4" @submit.prevent="save">
      <DialogTabs v-model="tab" :tabs="tabs" :refused="refused" :aria-label="$t('common.aria.dialog_tabs')">
        <template #basic>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="basic">
            <UFormField :label="$t('common.label.name')" name="name" :error="errorAt('name')">
              <UInput v-model="form.name" class="w-full font-mono" :disabled="!adding" :placeholder="$t('agents.placeholder.provider_name')" :aria-label="$t('common.label.name')" />
            </UFormField>

            <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.display_name')" name="label" :error="errorAt('label')">
              <UInput v-model="form.label" class="w-full" :placeholder="form.name.trim() === '' ? undefined : form.name.trim()" :aria-label="$t('agents.label.display_name')" />
            </UFormField>

            <UFormField :label="$t('agents.label.provider_protocol')" name="protocol" :error="errorAt('protocol')">
              <ChoiceSelect v-model="form.protocol" :items="protocols" value-key="value" class="w-full" :aria-label="$t('agents.label.provider_protocol')" />
            </UFormField>

            <UFormField :label="$t('agents.label.provider_key')" :description="$t('agents.message.provider_key_line')" :help="form.newKey === null ? $t('agents.message.provider_key_new_off') : $t('agents.message.provider_key_new_hint', { name: providerKeyName(form.name) })" name="keyFile" :error="errorAt('keyFile')">
              <div class="flex flex-col gap-2">
                <ChoiceSelect
                  :model-value="form.newKey === null ? (form.keyFile ?? NONE) : NEW"
                  :items="keyChoices"
                  value-key="value"
                  class="w-full"
                  :aria-label="$t('agents.label.provider_key')"
                  @update:model-value="chooseKey"
                />
                <UInput :model-value="form.newKey ?? ''" class="w-full font-mono" type="password" autocomplete="off" spellcheck="false" :disabled="busy || form.newKey === null" :aria-label="$t('agents.label.provider_key_value')" data-provider-key-new @update:model-value="typeKey" />
              </div>
            </UFormField>
          </div>
        </template>
        <template #addresses>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="addresses">
            <UFormField :label="$t('agents.label.provider_addresses')" :description="$t('agents.message.provider_addresses_line')" name="addresses" :error="errorAt('addresses')">
              <div class="flex flex-col gap-2">
                <div v-for="(address, at) in form.addresses" :key="at" class="flex flex-wrap items-end gap-2 sm:flex-nowrap" data-provider-address>
                  <UFormField :label="$t('agents.label.address_node')" :error="addressFault" :ui="at === 0 ? undefined : LATER_LABEL_UI" class="w-full sm:w-32">
                    <UInput v-model="address.node" class="w-full font-mono" :aria-label="$t('agents.label.provider_node', { number: at + 1 })" />
                  </UFormField>
                  <UFormField :label="$t('agents.label.address_url')" :error="addressFault" :ui="at === 0 ? undefined : LATER_LABEL_UI" class="w-full min-w-0 sm:flex-1">
                    <UInput v-model="address.url" class="w-full font-mono" :placeholder="urlHint" :aria-label="$t('agents.label.provider_url', { number: at + 1 })" />
                  </UFormField>
                  <UFormField :label="$t('agents.label.address_most_runs')" :error="addressFault" :ui="at === 0 ? undefined : LATER_LABEL_UI" class="w-28">
                    <UInput v-model="address.mostRuns" class="w-full" inputmode="numeric" :aria-label="$t('agents.label.most_runs_of', { number: at + 1 })" />
                  </UFormField>
                  <UTooltip :text="$t('agents.action.provider_address_remove', { number: at + 1 })">
                    <UButton color="neutral" variant="ghost" icon="i-material-symbols-close" :disabled="form.addresses.length === 1" :aria-label="$t('agents.action.provider_address_remove', { number: at + 1 })" @click="form.addresses.splice(at, 1)" />
                  </UTooltip>
                </div>
                <UButton class="self-start" color="neutral" variant="ghost" icon="i-material-symbols-add" :label="$t('agents.action.provider_address_add')" @click="form.addresses.push(emptyAddress())" />
              </div>
            </UFormField>

            <UFormField :label="$t('agents.label.provider_models')" name="models" :error="errorAt('models')">
              <ChoiceSelect v-model="form.models" :items="modelChoices" value-key="value" multiple class="w-full" :loading="models === undefined" :aria-label="$t('agents.label.provider_models')" />
            </UFormField>
          </div>
        </template>
      </DialogTabs>

      <p v-if="errorAt('form') !== undefined" role="alert" class="break-words text-sm text-error">{{ errorAt("form") }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton type="submit" form="provider-form" :label="adding ? $t('common.action.add') : $t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value || (form.newKey !== null && form.newKey.trim() === '')" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { failureText } from "bmo-ui/app/domain/errors";

import { shownName } from "~/domain/axes";
import { emptyAddress, emptyProviderForm, providerAdd, providerChange, providerForm, providerKeyName, providerRefusalPlace } from "~/domain/provider-forms";
import { PROVIDER_KEYS_KEY } from "~/domain/provider-keys";
import { registrationName } from "~/domain/registry";

import { secretNameIsPlain } from "#shared/secrets";

import type { ModelPage } from "#shared/agency";
import type { ProviderFormView } from "#shared/axes";
import type { SecretList } from "#shared/types";
import type { ProviderForm } from "~/domain/provider-forms";

const emit = defineEmits<{ saved: [provider: ProviderFormView] }>();
const { t } = useI18n();

const NONE = "__none__";
const NEW = "__new__";
const open = ref(false);
const adding = ref(false);
const busy = ref(false);
const form = ref<ProviderForm>(emptyProviderForm());
const opened = ref<ProviderForm>(emptyProviderForm());
const changes = useOpenedWith(() => form.value, { open });
const refusal = ref<{ place: string; text: string } | null>(null);
// The vault name a key was written under in this dialog, so a save after the provider was refused replaces that key
// where it stands and no other.
const keptKey = ref<string | null>(null);

const tab = ref("basic");
const tabs = computed(() => [
  { value: "basic", label: t("common.label.tab_basic"), fields: ["name", "label", "protocol", "keyFile"] },
  { value: "addresses", label: t("common.label.tab_addresses"), fields: ["addresses", "models"] }
]);
const refused = computed(() => (refusal.value === null ? [] : [refusal.value.place]));

function errorAt(place: string): string | undefined {
  return refusal.value?.place === place ? refusal.value.text : undefined;
}

// The address fields stand in fields of their own, which cut off the addresses field's error: they keep its red edge,
// and its sentence stays under the group. Under the first row the labels head the columns; a later row shows its own
// only where the row wraps.
const addressFault = computed(() => errorAt("addresses") !== undefined);
const LATER_LABEL_UI = { label: "sm:sr-only" };

const protocols = computed(() => [
  { label: t("agents.label.protocol_openai"), value: "openai" },
  { label: t("agents.label.protocol_anthropic"), value: "anthropic" }
]);
// The path an address ends with is the protocol's (the agency's `docs/api.md`, 「providers, models and model files」).
const urlHint = computed(() => (form.value.protocol === "anthropic" ? "https://…/v1/messages" : "https://…/chat/completions"));

// The platform's saved secrets by name, read as the dialog opens; the name the provider holds stands first where it is
// none of them, so the box always shows what the agency holds, then none.
const { data: secrets, execute: readSecrets } = useFetch<SecretList>("/api/secrets", { key: "provider-form-secrets", lazy: true, server: false, immediate: false });
const keyChoices = computed(() => {
  const names = (secrets.value?.secrets ?? []).map((one) => one.name);
  const held = form.value.keyFile;
  const listed = held !== null && !names.includes(held) ? [held, ...names] : names;

  return [...listed.map((name) => ({ label: name, value: name })), { label: t("agents.label.provider_key_new"), value: NEW }, { label: t("common.label.none"), value: NONE }];
});

function typeKey(value: string): void {
  if (form.value.newKey !== null) form.value.newKey = value;
}

function chooseKey(value: string): void {
  form.value.newKey = value === NEW ? (form.value.newKey ?? "") : null;
  if (value !== NEW) form.value.keyFile = value === NONE ? null : value;
}

// The registry's own registrations a provider may list: a registration naming a card service is the arbiter's to
// place, so none is offered. A model the provider lists that the read does not carry stands as its key.
const { data: models, execute: readModels } = useFetch<ModelPage>("/api/models", { key: "models:all", lazy: true, server: false, immediate: false });
const modelChoices = computed(() => {
  const listed = (models.value?.items ?? [])
    .filter((one) => one.provider === "registered" && (one.cardService ?? null) === null)
    .map((one) => {
      const name = registrationName(one.key);

      return { label: shownName({ name, label: one.label }), value: name };
    });
  const unknown = form.value.models.filter((key) => !listed.some((one) => one.value === key)).map((key) => ({ label: key, value: key }));

  return [...listed, ...unknown];
});

function show(provider: ProviderFormView | null): void {
  adding.value = provider === null;
  form.value = provider === null ? emptyProviderForm() : providerForm(provider);
  opened.value = provider === null ? emptyProviderForm() : providerForm(provider);
  refusal.value = null;
  keptKey.value = null;
  tab.value = "basic";
  open.value = true;
  void readSecrets();
  void readModels();
}

function refusalOf(error: unknown): { place: string; text: string } {
  const data = (error as { data?: { data?: { field?: unknown } } } | null)?.data?.data;

  return { place: providerRefusalPlace(typeof data?.field === "string" ? data.field : null), text: failureText(error, t("common.error.save_failed")) };
}

// A key typed in the form kept under its name before the provider names it, the first time without replacing: a name
// the vault holds is refused. A save after the provider was refused replaces what this dialog wrote. False where the
// key was not kept, the refusal stood under the key's box.
async function keepKey(): Promise<boolean> {
  const name = providerKeyName(form.value.name);

  if (!secretNameIsPlain(name)) {
    refusal.value = { place: "name", text: t("agents.error.provider_name_refused") };

    return false;
  }

  try {
    await $fetch("/api/secrets", { method: "POST", body: { name, value: form.value.newKey!.trim(), replace: keptKey.value === name } });
    keptKey.value = name;
    await refreshNuxtData(PROVIDER_KEYS_KEY);

    return true;
  } catch (error) {
    const taken = (error as { statusCode?: unknown } | null)?.statusCode === 409;

    refusal.value = { place: "keyFile", text: taken ? t("agents.error.provider_key_exists", { name }) : failureText(error, t("agents.error.provider_key_failed")) };

    return false;
  }
}

async function save(): Promise<void> {
  busy.value = true;
  refusal.value = null;

  try {
    if (form.value.newKey !== null && !(await keepKey())) return;

    const saved = adding.value
      ? await $fetch<ProviderFormView>("/api/providers", { method: "POST", body: providerAdd(form.value) })
      : await $fetch<ProviderFormView>(`/api/providers/${encodeURIComponent(opened.value.name)}`, { method: "PATCH", body: providerChange(form.value, opened.value) });

    // What was saved is the box's saved value from here on (docs/web.md, 「Forms」); the key typed is not kept.
    if (form.value.newKey !== null) form.value.newKey = "";
    await changes.take();
    emit("saved", saved);
    open.value = false;
  } catch (error) {
    refusal.value = refusalOf(error);
  } finally {
    busy.value = false;
  }
}

defineExpose({ openAdd: () => show(null), openEdit: (provider: ProviderFormView) => show(provider) });
</script>
