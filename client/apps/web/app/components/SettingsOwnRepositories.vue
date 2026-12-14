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
    <p v-if="view === null && failure !== ''" role="alert" class="py-3 text-sm text-error">{{ failure }}</p>
    <ContentSkeleton v-else-if="view === null" :rows="1" list-class="flex flex-col" :label="$t('org_agents.status.loading')">
      <div class="flex items-center py-3"><SkeletonLine width="w-1/3" /></div>
    </ContentSkeleton>
    <SettingsRow v-else-if="view.items.length === 0" :label="$t('org_agents.label.own_repositories_none')" />
    <template v-else>
      <SettingsRow v-for="one in view.items" :key="one.name" :label="one.label ?? one.name" :data-own-repository="one.name">
        <template #description>
          <span class="font-mono text-sm text-muted wrap-anywhere">{{ one.path }}</span>
        </template>
      </SettingsRow>
    </template>

    <!-- A repository added under the reader's own account, as a unit's is added. -->
    <RepositoryAddDialog ref="addDialog" v-model:open="adding" :title="$t('org_agents.title.own_repository_add')" form-id="own-repository-form" mark="own" :busy="busy" :failure="dialogFailure" @add="(draft) => void add(draft)" />
  </SettingsGroup>
</template>

<script setup lang="ts">
import { onMounted, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { failureText } from "bmo-ui/app/domain/errors";

import type { OwnRepositories } from "#shared/organisation-agents";

const { t } = useI18n();

const view = ref<OwnRepositories | null>(null);
const failure = ref("");
const adding = ref(false);
const busy = ref(false);
const dialogFailure = ref("");
const addDialog = useTemplateRef<{ reset: () => void }>("addDialog");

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
