<template>
  <!-- The reader's own repositories (docs/web.md, 「Settings」, the own repositories): the repositories filed under their account,
       whose agents alone work on them, and the add of one while the delegation chain's repository management stands
       allowed for them; the agency judges the add in their name. -->
  <SettingsGroup :title="$t('org_agents.title.own_repositories')" data-own-repositories>
    <template #aside>
      <UTooltip :text="$t('org_agents.title.own_repository_add')">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-material-symbols-add"
          :aria-label="$t('org_agents.title.own_repository_add')"
          :disabled="view === null || !view.mayAdd || busy"
          data-own-repository-add
          @click="open"
        />
      </UTooltip>
    </template>

    <p v-if="view !== null && !view.mayAdd" class="pb-2 text-sm text-muted" data-own-repositories-withheld>{{ $t("org_agents.label.own_repositories_withheld") }}</p>
    <SettingsList
      :rows="view === null ? null : view.items"
      :columns="columns"
      :row-key="(one: Item) => one.name"
      :fields="fields"
      :empty="$t('org_agents.label.own_repositories_none')"
      :loading-label="$t('org_agents.status.loading')"
      :failure="view === null ? failure : ''"
      @retry="read"
    >
      <template #title="{ row }"><span :data-own-repository="row.name">{{ row.label ?? row.name }}</span></template>
      <template #sub="{ row }"><span class="font-mono wrap-anywhere">{{ row.path }}</span></template>
      <template #name-cell="{ row, query }"><SearchText :data-own-repository="row.original.name" :text="row.original.label ?? row.original.name" :query="query" /></template>
      <template #path-cell="{ row, query }"><SearchText class="font-mono wrap-anywhere" :text="row.original.path" :query="query" /></template>
    </SettingsList>

    <!-- A repository added under the reader's own account, as a unit's is added. -->
    <RepositoryAddDialog ref="addDialog" v-model:open="adding" :title="$t('org_agents.title.own_repository_add')" form-id="own-repository-form" mark="own" :busy="busy" :failure="dialogFailure" @add="(draft) => void add(draft)" />
  </SettingsGroup>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { failureText } from "bmo-ui/app/domain/errors";

import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { OwnRepositories } from "#shared/organisation-agents";

const { t } = useI18n();

const view = ref<OwnRepositories | null>(null);
const failure = ref("");
const adding = ref(false);
const busy = ref(false);
const dialogFailure = ref("");
const addDialog = useTemplateRef<{ reset: () => void }>("addDialog");

type Item = OwnRepositories["items"][number];

const columns = computed<SettingsColumn<Item>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 240 },
  { id: "path", header: t("common.label.path"), ceiling: 360 }
]);

const fields = (one: Item): SearchField[] => [
  { label: "", text: one.label ?? one.name, shown: true },
  { label: "", text: one.path, shown: true }
];

async function read(): Promise<void> {
  failure.value = "";
  try {
    view.value = await $fetch<OwnRepositories>("/api/account/own-repositories");
  } catch (error) {
    view.value = null;
    failure.value = failureText(error, t("org_agents.error.forbidden"));
  }
}

function open(): void {
  addDialog.value?.reset();
  dialogFailure.value = "";
  adding.value = true;
}

async function add(draft: Record<string, string>): Promise<void> {
  busy.value = true;
  dialogFailure.value = "";
  try {
    await $fetch("/api/account/own-repositories", { method: "POST", body: draft });
    adding.value = false;
    await read();
  } catch (error) {
    dialogFailure.value = failureText(error, t("org_agents.error.forbidden"));
  } finally {
    busy.value = false;
  }
}

onMounted(read);
</script>
