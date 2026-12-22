<template>
  <!-- Who may write the org memory of the unit chosen, a section of the use policies page (docs/web.md, 「System and
       organisation」, the org memory tab): the people a head granted it to, a grant from the people under the unit,
       and each grant taken back. A unit whose memory the reader does not head says so. -->
  <div class="flex flex-col gap-4">
    <ContentSkeleton v-if="!answered" :rows="1" list-class="flex flex-col divide-y divide-default" :label="$t('org_memory.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <SkeletonLine width="w-1/4" />
        <SkeletonBar class="h-8 w-8 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <div v-else-if="unitsFailed" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="$t('org_memory.error.read_failed')" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="refreshingUnits" @click="refreshUnitsNow" />
    </div>

    <p v-else-if="chosen?.head !== true" class="text-sm text-muted" data-org-memory-writers-none>{{ $t("org_memory.label.writers_not_head") }}</p>

    <SettingsGroup v-else data-org-memory-writers>
      <template #aside>
        <ChoiceSelect
          :model-value="undefined"
          :items="grantable"
          value-key="value"
          icon="i-material-symbols-person-add-outline"
          size="sm"
          :placeholder="$t('org_memory.action.grant')"
          :disabled="working !== '' || writers === null"
          class="ms-auto w-40 min-w-0 shrink sm:w-56"
          :ui="PICKER_UI"
          :loading="working === 'grant'"
          data-org-memory-grant
          @update:model-value="(user: unknown) => user && grant(String(user))"
        />
      </template>
      <SettingsList
        :rows="writers === null ? null : writers.writers"
        :columns="columns"
        :row-key="(writer: Writer) => writer.user"
        :fields="(writer: Writer) => [{ label: '', text: writer.name, shown: true }]"
        :empty="$t('org_memory.label.no_writers')"
        :loading-label="$t('org_memory.status.loading')"
        :failure="writers === null ? failure : ''"
        :reading="reading"
        @retry="read"
      >
        <template #title="{ row }"><span data-org-memory-writer>{{ row.name }}</span></template>
        <template #name-cell="{ row, query }"><SearchText data-org-memory-writer :text="row.original.name" :query="query" /></template>
        <template #actions="{ row }">
          <IconButton icon="i-material-symbols-person-remove-outline" :label="$t('org_memory.action.revoke', { name: row.name })" :loading="working === `revoke:${row.user}`" :disabled="working !== ''" data-org-memory-revoke @click="revoke(row.user)" />
        </template>
      </SettingsList>
      <p v-if="writers !== null && failure !== ''" role="alert" class="break-words py-3 text-sm text-error">{{ failure }}</p>
    </SettingsGroup>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { UNIT_KEY, useOrgMemoryUnits } from "~/domain/organization";
import { useChoiceLooks } from "~/domain/room-choices";

import type { Organization } from "~/domain/organization";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { OrgMemoryUnitView, OrgMemoryWritersView } from "#shared/org-memory";

const { t } = useI18n();
const { personLook } = useChoiceLooks();
const route = useRoute();
const props = defineProps<{
  // The organisation chosen: the section stands for the unit of it the tree chooses.
  company: Organization;
}>();
const memory = useOrgMemoryUnits();
const answered = computed(() => memory.status.value === "success" || memory.status.value === "error");
const unitsFailed = memory.failed;

const PICKER_UI = { placeholder: "text-default" };

type Writer = OrgMemoryWritersView["writers"][number];

const columns = computed<SettingsColumn<Writer>[]>(() => [{ id: "name", header: t("common.label.name"), ceiling: 320 }]);

const writers = ref<OrgMemoryWritersView | null>(null);
const failure = ref("");
const reading = ref(false);
const refreshingUnits = ref(false);
// The act under way, by its mark: `grant` or `revoke:<user>`.
const working = ref("");

// The node chosen in the organisation tree, the company itself where no unit is.
const unit = computed(() => Number(route.query[UNIT_KEY] ?? props.company.id));
const chosen = computed<OrgMemoryUnitView | null>(() => memory.units.value.find((one) => one.id === unit.value) ?? null);
const grantable = computed(() => {
  const granted = new Set((writers.value?.writers ?? []).map((one) => one.user));

  return (writers.value?.people ?? []).filter((one) => !granted.has(one.user)).map((one) => ({ label: one.name, value: one.user, ...personLook(one.user, one.name) }));
});

async function refreshUnitsNow(): Promise<void> {
  refreshingUnits.value = true;
  try {
    await memory.refresh();
  } finally {
    refreshingUnits.value = false;
  }
}

async function read(): Promise<void> {
  if (chosen.value?.head !== true) return;

  const asked = unit.value;

  reading.value = true;
  failure.value = "";
  try {
    const answer = await $fetch<OrgMemoryWritersView>(`/api/organization/memory/${asked}/writers`);

    if (asked === unit.value) writers.value = answer;
  } catch (error) {
    if (asked === unit.value) {
      writers.value = null;
      failure.value = failureText(error, t("org_memory.error.read_failed"));
    }
  } finally {
    reading.value = false;
  }
}

watch(
  () => [unit.value, chosen.value?.head === true] as const,
  ([next, head], before) => {
    if (!head || (before !== undefined && next === before[0] && head === before[1])) return;

    writers.value = null;
    void read();
  },
  { immediate: true }
);

// A grant or a revoke, its mark standing while it goes, and the list read again once it has gone.
async function acting(mark: string, act: () => Promise<unknown>): Promise<void> {
  working.value = mark;
  failure.value = "";
  try {
    await act();
    await read();
  } catch (error) {
    failure.value = failureText(error, t("org_memory.error.failed"));
  } finally {
    working.value = "";
  }
}

async function grant(user: string): Promise<void> {
  await acting("grant", () => $fetch(`/api/organization/memory/${unit.value}/writers/${encodeURIComponent(user)}`, { method: "PUT" }));
}

async function revoke(user: string): Promise<void> {
  await acting(`revoke:${user}`, () => $fetch(`/api/organization/memory/${unit.value}/writers/${encodeURIComponent(user)}`, { method: "DELETE" }));
}
</script>
