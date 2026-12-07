<template>
  <!-- The repositories the unit chosen owns, whose people's agents alone work on them, a section of the repositories page
       (docs/web.md, 「System and organisation」). Whether its people add and change repositories is a rule, and stands on
       the policies page; the add here stands while that rule allows it. -->
  <div class="flex flex-col gap-2" data-org-repositories>
    <p v-if="repositories === null && failure !== ''" role="alert" class="py-3 text-sm text-error">{{ failure }}</p>
    <ContentSkeleton v-else-if="repositories === null" :rows="1" list-class="flex flex-col" :label="$t('org_agents.status.loading')">
      <div class="flex items-center py-3"><SkeletonLine width="w-1/3" /></div>
    </ContentSkeleton>
    <EmptyState v-else-if="repositories.length === 0" :text="$t('org_agents.label.repositories_none')" />
    <SettingsGroup v-else>
      <SettingsRow v-for="one in repositories" :key="one.name" :label="one.label ?? one.name" :data-org-repository="one.name">
        <template #description>
          <span class="font-mono text-sm text-muted wrap-anywhere">{{ one.path }}</span>
        </template>
        <IconButton size="xs" icon="i-material-symbols-settings-outline" :label="$t('org_agents.aria.repository_settings', { name: one.label ?? one.name })" :disabled="busy" data-org-repository-settings @click="openSettings(one.name)" />
        <IconButton v-if="administrator" size="xs" color="error" icon="i-material-symbols-delete-outline" :label="$t('org_agents.aria.repository_remove', { name: one.label ?? one.name })" :disabled="busy" @click="openRemoval(one)" />
      </SettingsRow>
    </SettingsGroup>
    <p v-if="repositories !== null && failure !== ''" role="alert" class="break-words py-3 text-sm text-error">{{ failure }}</p>

    <RepositorySettingsDialog v-if="settingsName !== null" :key="`${unit}:${settingsName}`" v-model:open="settingsOpen" :name="settingsName" :unit="unit" @saved="void read()" />

    <RepositoryRemovalDialog v-if="removingOne !== null" :key="`${unit}:${removingOne.name}`" v-model:open="removing" :name="removingOne.name" :label="removingOne.label ?? removingOne.name" :unit="unit" @removed="void read()" />

    <!-- A repository added under the unit: its name, the name it is shown by, and its base checkout's directory. -->
    <SettingsDialog v-model:open="adding" :title="$t('org_agents.title.repository_add')" :dirty="draftChanged">
      <form id="org-repository-form" class="flex flex-col gap-4" @submit.prevent="void add()">
        <UFormField :label="$t('org_agents.label.repository_name')" name="name" :help="$t('org_agents.label.repository_name_note')">
          <UInput v-model="draft.name" class="w-full font-mono" autocomplete="off" spellcheck="false" data-org-repository-name />
        </UFormField>
        <UFormField :label="$t('org_agents.label.repository_label')" name="label">
          <UInput v-model="draft.label" class="w-full" autocomplete="off" />
        </UFormField>
        <UFormField :label="$t('org_agents.label.repository_path')" name="path" :help="$t('org_agents.label.repository_path_note')">
          <UInput v-model="draft.path" class="w-full font-mono" autocomplete="off" spellcheck="false" data-org-repository-path />
        </UFormField>
        <p v-if="dialogFailure !== ''" role="alert" class="break-words text-sm text-error">{{ dialogFailure }}</p>
      </form>
      <template #footer="{ close: shut }">
        <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="shut()" />
        <UButton type="submit" form="org-repository-form" :label="$t('common.action.add')" :loading="busy" :disabled="busy || draft.name.trim() === '' || draft.path.trim() === ''" />
      </template>
    </SettingsDialog>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { useAdministrator } from "~/domain/access";
import { UNIT_KEY } from "~/domain/organization";

import type { Organization } from "~/domain/organization";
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
// Whether the chain lets the unit's people add repositories, as the policies page's rule stands for this unit.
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
const draft = reactive({ name: "", label: "", path: "" });
const draftChanged = useOpenedWith(() => draft, { open: adding });
const dialogFailure = ref("");

function openAdd(): void {
  draft.name = "";
  draft.label = "";
  draft.path = "";
  dialogFailure.value = "";
  adding.value = true;
}

async function add(): Promise<void> {
  busy.value = true;
  dialogFailure.value = "";
  try {
    await $fetch(`/api/organization/units/${unit.value}/repositories`, { method: "POST", body: { ...draft } });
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
