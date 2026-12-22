<template>
  <!-- The repositories the unit chosen owns, whose people's agents alone work on them, a section of the repositories page
       (docs/web.md, 「System and organisation」). Whether its people add and change repositories is a rule, and stands on
       the agent policies page; the add here stands while that rule allows it. -->
  <div class="flex flex-col gap-2" data-org-repositories>
    <SettingsList
      :rows="repositories"
      :columns="columns"
      :row-key="(one: UnitRepository) => one.name"
      :fields="fields"
      :empty="$t('org_agents.label.repositories_none')"
      :loading-label="$t('org_agents.status.loading')"
      :failure="repositories === null ? failure : ''"
      @retry="read"
    >
      <template #title="{ row }"><span :data-org-repository="row.name">{{ row.label ?? row.name }}</span></template>
      <template #sub="{ row }"><span class="font-mono wrap-anywhere">{{ row.path }}</span></template>
      <template #name-cell="{ row, query }"><SearchText :data-org-repository="row.original.name" :text="row.original.label ?? row.original.name" :query="query" /></template>
      <template #path-cell="{ row, query }"><SearchText class="font-mono wrap-anywhere" :text="row.original.path" :query="query" /></template>
      <template #actions="{ row }">
        <IconButton size="xs" icon="i-material-symbols-settings-outline" :label="$t('org_agents.aria.repository_settings', { name: row.label ?? row.name })" :disabled="busy" data-org-repository-settings @click="openSettings(row.name)" />
        <IconButton v-if="administrator" size="xs" color="error" icon="i-material-symbols-delete-outline" :label="$t('org_agents.aria.repository_remove', { name: row.label ?? row.name })" :disabled="busy" @click="openRemoval(row)" />
      </template>
    </SettingsList>
    <p v-if="repositories !== null && failure !== ''" role="alert" class="break-words py-3 text-sm text-error">{{ failure }}</p>

    <RepositorySettingsDialog v-if="settingsName !== null" :key="`${unit}:${settingsName}`" v-model:open="settingsOpen" :name="settingsName" :unit="unit" @saved="void read()" />

    <RepositoryRemovalDialog v-if="removingOne !== null" :key="`${unit}:${removingOne.name}`" v-model:open="removing" :name="removingOne.name" :label="removingOne.label ?? removingOne.name" :unit="unit" @removed="void read()" />

    <!-- A repository added under the unit. -->
    <RepositoryAddDialog ref="addDialog" v-model:open="adding" :title="$t('org_agents.title.repository_add')" form-id="org-repository-form" mark="org" :busy="busy" :failure="dialogFailure" @add="(draft) => void add(draft)" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useAdministrator } from "~/domain/access";
import { UNIT_KEY } from "~/domain/organization";

import type { SearchField } from "bmo-ui/shared/search";
import type { Organization } from "~/domain/organization";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { UnitAgentSettings, UnitRepository } from "#shared/organisation-agents";

const props = withDefaults(defineProps<{ company?: Organization }>(), { company: undefined });

const { t } = useI18n();
const route = useRoute();
// A repository's removal is the administrator's alone; a head of the unit adds and changes its own, and asks the
// administrator to take one away (docs/web.md, 「Access」).
const administrator = useAdministrator();

const unit = computed(() => {
  const chosen = Number(route.query[UNIT_KEY]);

  return Number.isInteger(chosen) && chosen > 0 ? chosen : (props.company?.id ?? 0);
});
const repositories = ref<UnitRepository[] | null>(null);
const failure = ref("");
const busy = ref(false);
// Whether the chain lets the unit's people add repositories, as the agent policies page's rule stands for this unit.
const mayAdd = ref(false);

async function read(): Promise<void> {
  failure.value = "";
  try {
    repositories.value = await $fetch<UnitRepository[]>(`/api/organization/units/${unit.value}/repositories`);
  } catch (error) {
    repositories.value = null;
    failure.value = failureText(error, t("org_agents.error.forbidden"));
  }
}

async function readRule(): Promise<void> {
  try {
    const view = await $fetch<UnitAgentSettings>(`/api/organization/units/${unit.value}/agent-settings`);

    mayAdd.value = view.repositories?.stands === true;
  } catch {
    mayAdd.value = false;
  }
}

const columns = computed<SettingsColumn<UnitRepository>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 240 },
  { id: "path", header: t("common.label.path"), ceiling: 360 }
]);

const fields = (one: UnitRepository): SearchField[] => [
  { label: "", text: one.label ?? one.name, shown: true },
  { label: "", text: one.path, shown: true }
];

// --- A repository's settings and its removal ---

const settingsOpen = ref(false);
const settingsName = ref<string | null>(null);

function openSettings(name: string): void {
  settingsName.value = name;
  settingsOpen.value = true;
}

const removing = ref(false);
const removingOne = ref<UnitRepository | null>(null);

function openRemoval(one: UnitRepository): void {
  removingOne.value = one;
  removing.value = true;
}

// --- A repository added ---

const adding = ref(false);
const addDialog = useTemplateRef<{ reset: () => void }>("addDialog");
const dialogFailure = ref("");

function openAdd(): void {
  addDialog.value?.reset();
  dialogFailure.value = "";
  adding.value = true;
}

async function add(draft: Record<string, string>): Promise<void> {
  busy.value = true;
  dialogFailure.value = "";
  try {
    await $fetch(`/api/organization/units/${unit.value}/repositories`, { method: "POST", body: draft });
    adding.value = false;
  } catch (error) {
    dialogFailure.value = failureText(error, t("org_agents.error.forbidden"));
  } finally {
    busy.value = false;
  }
  await read();
}

function load(): void {
  void read();
  void readRule();
}

watch(unit, load);
onMounted(load);

// The section's add, on its heading: a repository, standing off while the rule withholds it or a write runs.
defineExpose({ addLabel: computed(() => t("org_agents.title.repository_add")), addDisabled: computed(() => busy.value || !mayAdd.value), openAdd });
</script>
