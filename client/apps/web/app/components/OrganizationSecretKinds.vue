<template>
  <!-- The secret kinds (docs/web.md, 「System and organisation」, its kinds tab): the shapes every person's secret form
       asks a value in, the deployment's, kept by the administrator. A kind is added from the screen's create button,
       which the tab names and opens; no secret is listed here. A row's two actions are icon buttons named by their
       tooltips. -->
  <div class="flex flex-col gap-4">
    <SettingsList
      :rows="kinds"
      :columns="columns"
      :row-key="(kind: SecretKind) => kind.key"
      :fields="fields"
      :empty="$t('secrets.label.kinds_none')"
      :loading-label="$t('secrets.status.kinds_loading')"
      :failure="kinds === null ? failure : ''"
      :reading="reading"
      @retry="load"
    >
      <template #title="{ row }"><span :data-secret-kind-row="row.key">{{ row.name }}</span></template>
      <template #sub="{ row }">{{ kindRow(row) }}</template>
      <template #name-cell="{ row, query }"><SearchText :data-secret-kind-row="row.original.key" :text="row.original.name" :query="query" /></template>
      <template #fields-cell="{ row, query }"><SearchText class="[overflow-wrap:anywhere]" :text="keysOf(row.original)" :query="query" /></template>
      <template #description-cell="{ row, query }"><SearchText :text="row.original.description" :query="query" /></template>
      <template #actions="{ row }">
        <IconButton icon="i-material-symbols-edit-outline" :label="$t('common.action.edit')" :disabled="busy" data-secret-kind-edit @click="openKind(row)" />
        <IconButton color="error" icon="i-material-symbols-delete-outline" :label="$t('common.action.delete')" :disabled="busy" data-secret-kind-delete @click="removeKind(row)" />
      </template>
    </SettingsList>

    <p v-if="kinds !== null && failure !== ''" role="alert" class="text-sm text-error">{{ failure }}</p>

    <SecretKindForm v-model:open="kindEditing" :kind="kindAsked" @saved="onKindSaved" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";
import { useSecretLists } from "~/domain/secret-form";

import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { SecretKind, SecretKindList } from "#shared/secret-kinds";

const { t } = useI18n();
const confirm = useConfirm();

// The kinds the tab's form and every secret form in the tab share; only the kinds are read here.
const { kinds } = useSecretLists();
const failure = ref("");
const busy = ref(false);
const reading = ref(false);

// A failure stands until a read goes through, so a read asked again from it spins on its button.
async function load(): Promise<void> {
  reading.value = true;

  try {
    kinds.value = (await $fetch<SecretKindList>("/api/secret-kinds")).kinds;
    failure.value = "";
  } catch (error) {
    failure.value = failureText(error, t("secrets.error.kinds_read_failed"));
  } finally {
    reading.value = false;
  }
}

const keysOf = (kind: SecretKind): string => kind.fields.map((field) => field.key).join(", ");

const columns = computed<SettingsColumn<SecretKind>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 240 },
  { id: "fields", header: t("secrets.label.kind_keys"), ceiling: 320 },
  { id: "description", header: t("common.label.description"), ceiling: 320 }
]);

const fields = (kind: SecretKind): SearchField[] => [
  { label: "", text: kind.name, shown: true },
  { label: "", text: keysOf(kind), shown: true },
  { label: "", text: kind.description, shown: true }
];

function kindRow(kind: SecretKind): string {
  const keys = keysOf(kind);

  return kind.description === "" ? keys : t("secrets.label.kind_row", { description: kind.description, keys });
}

// The kind's form, on a kind to change or on a new one.
const kindEditing = ref(false);
const kindAsked = ref<SecretKind | null>(null);

function openKind(kind: SecretKind | null): void {
  kindAsked.value = kind;
  kindEditing.value = true;
}

function onKindSaved(kind: SecretKind): void {
  const standing = (kinds.value ?? []).some((one) => one.key === kind.key);

  kinds.value = standing ? (kinds.value ?? []).map((one) => (one.key === kind.key ? kind : one)) : [...(kinds.value ?? []), kind];
}

async function removeKind(kind: SecretKind): Promise<void> {
  const taken = await confirm({
    title: t("secrets.message.kind_delete_confirm"),
    item: kind.name,
    effect: t("secrets.message.kind_delete_effect"),
    confirm: t("common.action.delete")
  });

  if (!taken) return;

  busy.value = true;
  failure.value = "";

  try {
    await $fetch(`/api/secret-kinds/${encodeURIComponent(kind.key)}`, { method: "DELETE" });
    kinds.value = (kinds.value ?? []).filter((one) => one.key !== kind.key);
  } catch (error) {
    failure.value = failureText(error, t("secrets.error.kind_delete_failed"));
  } finally {
    busy.value = false;
  }
}

onMounted(() => void load());

// The tab's create: a kind, by the kind's form, standing off until the kinds are read.
defineExpose({ addLabel: computed(() => t("secrets.action.kind_add")), addDisabled: computed(() => kinds.value === null), openAdd: () => openKind(null) });
</script>
