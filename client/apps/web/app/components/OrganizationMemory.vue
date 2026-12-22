<template>
  <!-- The organisation screen's org memory tab (docs/web.md, 「System and organisation」, the org memory tab): one unit's
       memory, which every agent serving its people and the people under it is given — its own memories, the
       proposals waiting on it, the memories of the units above it, for a head who may write it without heading it,
       and whether the base and the org brains are read for its people, each a tab of the page. -->
  <div class="flex flex-col gap-4">
    <ContentSkeleton v-if="!answered" :rows="1" list-class="flex flex-col divide-y divide-default" :label="$t('org_memory.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <SkeletonLine width="w-1/3" />
        <SkeletonBar class="h-8 w-56 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <div v-else-if="unitsFailed" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="$t('org_memory.error.read_failed')" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="refreshingUnits" @click="refreshUnitsNow" />
    </div>

    <p v-else-if="units.length === 0" class="text-sm text-muted">{{ $t("org_memory.label.no_units") }}</p>

    <template v-else>
      <!-- The unit is the node chosen in the organisation tree; one whose memory the reader does not write says so. -->
      <p v-if="unit === 0" class="text-sm text-muted" data-org-memory-not-writer>{{ $t("org_memory.label.choose_unit") }}</p>

      <BrainLayersGroup v-else-if="part === 'layers'" :unit="unit" />

      <template v-else>
        <SettingsList
          v-if="part === 'own'"
          :rows="view === null ? null : view.own"
          :columns="ownColumns"
          :row-key="(memory: OrgMemory) => String(memory.id)"
          :fields="memoryFields"
          :empty="$t('org_memory.label.no_memories')"
          :loading-label="$t('org_memory.status.loading')"
          :failure="view === null ? failure : ''"
          :reading="reading"
          data-org-memory-own
          @retry="read"
        >
          <template #title="{ row }"><span class="whitespace-pre-wrap" data-org-memory-row>{{ row.text }}</span></template>
          <template #sub="{ row }"><OrganizationMemoryMarks :memory="row" /></template>
          <template #content-cell="{ row, query }"><SearchText class="whitespace-pre-wrap" data-org-memory-row :text="row.original.text" :query="query" /></template>
          <template #details-cell="{ row }"><OrganizationMemoryMarks :memory="row.original" /></template>
          <!-- One that may not be overwritten is neither edited nor deleted until it is allowed again. -->
          <template #actions="{ row }">
            <IconButton v-if="row.fixed" icon="i-material-symbols-lock-open-outline" :label="$t('org_memory.action.unfix')" :loading="working === `fix:${row.id}`" :disabled="busy" data-org-memory-unfix @click="setFixed(row, false)" />
            <template v-else-if="row.source === null">
              <IconButton icon="i-material-symbols-edit-outline" :label="$t('org_memory.action.edit')" :disabled="busy" data-org-memory-edit @click="openEdit(row)" />
              <IconButton icon="i-material-symbols-shield-lock-outline" :label="$t('org_memory.action.fix')" :loading="working === `fix:${row.id}`" :disabled="busy" data-org-memory-fix @click="setFixed(row, true)" />
              <IconButton icon="i-material-symbols-delete-outline" color="error" :label="$t('org_memory.action.delete')" :loading="working === `drop:${row.id}`" :disabled="busy" data-org-memory-delete @click="drop(row)" />
            </template>
          </template>
        </SettingsList>

        <SettingsList
          v-else-if="part === 'proposals'"
          :rows="view === null ? null : view.proposals"
          :columns="proposalColumns"
          :row-key="(memory: OrgMemory) => String(memory.id)"
          :fields="memoryFields"
          :empty="$t('org_memory.label.no_proposals')"
          :loading-label="$t('org_memory.status.loading')"
          :failure="view === null ? failure : ''"
          :reading="reading"
          data-org-memory-proposals
          @retry="read"
        >
          <template #title="{ row }"><span class="whitespace-pre-wrap" data-org-memory-proposal>{{ row.text }}</span></template>
          <template #sub="{ row }">{{ proposedLine(row) }}</template>
          <template #content-cell="{ row, query }"><SearchText class="whitespace-pre-wrap" data-org-memory-proposal :text="row.original.text" :query="query" /></template>
          <template #proposer-cell="{ row }">{{ proposedLine(row.original) }}</template>
          <template #actions="{ row }">
            <IconButton v-if="row.fixed" icon="i-material-symbols-lock-open-outline" :label="$t('org_memory.action.unfix')" :loading="working === `fix:${row.id}`" :disabled="busy" data-org-memory-unfix @click="setFixed(row, false)" />
            <template v-else>
              <IconButton icon="i-material-symbols-check" :label="$t('org_memory.action.accept')" :loading="working === `accept:${row.id}`" :disabled="busy" data-org-memory-accept @click="accept(row)" />
              <IconButton icon="i-material-symbols-close" color="error" :label="$t('org_memory.action.decline')" :loading="working === `drop:${row.id}`" :disabled="busy" data-org-memory-decline @click="decline(row)" />
            </template>
          </template>
        </SettingsList>

        <SettingsList
          v-else
          :rows="view === null ? null : inherited"
          :columns="inheritedColumns"
          :row-key="(one: Inherited) => String(one.memory.id)"
          :fields="(one: Inherited) => [...memoryFields(one.memory), { label: '', text: one.unit, shown: true }]"
          :empty="$t('org_memory.label.no_inherited')"
          :loading-label="$t('org_memory.status.loading')"
          :failure="view === null ? failure : ''"
          :reading="reading"
          data-org-memory-inherited
          @retry="read"
        >
          <template #title="{ row }"><span class="whitespace-pre-wrap" data-org-memory-inherited-row>{{ row.memory.text }}</span></template>
          <template #sub="{ row }"><OrganizationMemoryMarks :memory="row.memory" :unit="row.unit" /></template>
          <template #content-cell="{ row, query }"><SearchText class="whitespace-pre-wrap" data-org-memory-inherited-row :text="row.original.memory.text" :query="query" /></template>
          <template #unit-cell="{ row }">{{ row.original.unit }}</template>
          <template #details-cell="{ row }"><OrganizationMemoryMarks :memory="row.original.memory" /></template>
        </SettingsList>

        <p v-if="view !== null && failure !== ''" role="alert" class="break-words text-sm text-error">{{ failure }}</p>
      </template>
    </template>

    <OrganizationMemoryDialog v-model:open="editing" :title="editTitle" :topics="view?.topics ?? []" :people="view?.people ?? []" :saved="edited" :send="send" @saved="void read()" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { formatDateClock } from "bmo-ui/app/domain/time";

import { useConfirm } from "~/domain/confirm";
import { UNIT_KEY, useOrgMemoryUnits } from "~/domain/organization";

import type { SearchField } from "bmo-ui/shared/search";
import type { Organization } from "~/domain/organization";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { OrgMemory, OrgMemoryDraft, OrgMemoryUnitView, OrgMemoryView } from "#shared/org-memory";

const { t } = useI18n();
const route = useRoute();
const confirm = useConfirm();
const props = defineProps<{
  // The organisation chosen: the tab offers the units of it whose memory the reader writes.
  company: Organization;
  part: "own" | "proposals" | "inherited" | "layers";
}>();
const memory = useOrgMemoryUnits();
const units = computed(() => memory.units.value.filter((one) => one.company.id === props.company.id));
const answered = computed(() => memory.status.value === "success" || memory.status.value === "error");
const unitsFailed = memory.failed;
const refreshUnits = memory.refresh;

const unit = ref(0);
const view = ref<OrgMemoryView | null>(null);
const failure = ref("");
const reading = ref(false);
const refreshingUnits = ref(false);
// The act under way, by its mark: `drop:<memory>`, `accept:<memory>` or `fix:<memory>`.
const working = ref("");
const editing = ref(false);
const edited = ref<OrgMemory | null>(null);
const busy = computed(() => reading.value || working.value !== "");

const chosen = computed<OrgMemoryUnitView | null>(() => units.value.find((one) => one.id === unit.value) ?? null);
interface Inherited {
  memory: OrgMemory;
  unit: string;
}

const inherited = computed<Inherited[]>(() => (view.value?.inherited ?? []).flatMap((group) => group.memories.map((memory) => ({ memory, unit: group.unit.name }))));
const memoryFields = (memory: OrgMemory): SearchField[] => [{ label: "", text: memory.text, shown: true }];
const ownColumns = computed<SettingsColumn<OrgMemory>[]>(() => [
  { id: "content", header: t("org_memory.label.content"), ceiling: 480 },
  { id: "details", header: t("org_memory.label.details"), ceiling: 280 }
]);
const proposalColumns = computed<SettingsColumn<OrgMemory>[]>(() => [
  { id: "content", header: t("org_memory.label.content"), ceiling: 480 },
  { id: "proposer", header: t("org_memory.label.proposer"), ceiling: 280 }
]);
const inheritedColumns = computed<SettingsColumn<Inherited>[]>(() => [
  { id: "content", header: t("org_memory.label.content"), ceiling: 480 },
  { id: "unit", header: t("org_memory.label.unit"), ceiling: 200 },
  { id: "details", header: t("org_memory.label.details"), ceiling: 280 }
]);
const editTitle = computed(() => t(edited.value === null ? "org_memory.action.add" : "org_memory.action.edit"));

function proposedLine(memory: OrgMemory): string {
  const proposed = t("org_memory.label.proposed_by", { name: memory.writtenBy, when: formatDateClock(Math.floor(memory.writtenAt / 1000)) });

  return memory.fixed ? `${proposed} · ${t("org_memory.label.fixed")}` : proposed;
}

async function refreshUnitsNow(): Promise<void> {
  refreshingUnits.value = true;
  try {
    await refreshUnits();
  } finally {
    refreshingUnits.value = false;
  }
}

async function read(): Promise<void> {
  if (unit.value === 0) return;

  const asked = unit.value;

  reading.value = true;
  failure.value = "";
  try {
    const answer = await $fetch<OrgMemoryView>(`/api/organization/memory/${asked}`);

    if (asked === unit.value) view.value = answer;
  } catch (error) {
    if (asked === unit.value) {
      view.value = null;
      failure.value = failureText(error, t("org_memory.error.read_failed"));
    }
  } finally {
    reading.value = false;
  }
}

// The node chosen in the organisation tree where the reader writes its memory, none otherwise.
watch(
  [units, () => route.query[UNIT_KEY]],
  ([writes]) => {
    const node = Number(route.query[UNIT_KEY] ?? props.company.id);

    unit.value = writes.some((one) => one.id === node) ? node : 0;
  },
  { immediate: true }
);

watch(
  unit,
  (next, before) => {
    if (next === before || next === 0) return;

    view.value = null;
    void read();
  },
  { immediate: true }
);

// An act on one memory or one writer, its mark standing while it goes, and the lists read again once it has gone.
async function acting(mark: string, act: () => Promise<unknown>, after: () => Promise<void>, failed: Ref<string>): Promise<void> {
  working.value = mark;
  failed.value = "";
  try {
    await act();
    await after();
  } catch (error) {
    failed.value = failureText(error, t("org_memory.error.failed"));
  } finally {
    working.value = "";
  }
}

function openAdd(): void {
  edited.value = null;
  editing.value = true;
}

function openEdit(memory: OrgMemory): void {
  edited.value = memory;
  editing.value = true;
}

async function send(draft: OrgMemoryDraft): Promise<void> {
  const memory = edited.value;

  if (memory === null) await $fetch(`/api/organization/memory/${unit.value}`, { method: "POST", body: draft });
  else await $fetch(`/api/organization/memory/${unit.value}/${memory.id}`, { method: "PATCH", body: draft });
}

async function drop(memory: OrgMemory): Promise<void> {
  const taken = await confirm({ title: t("org_memory.message.delete"), item: memory.text, effect: t("org_memory.message.delete_effect"), confirm: t("common.action.delete") });

  if (taken) await acting(`drop:${memory.id}`, () => $fetch(`/api/organization/memory/${unit.value}/${memory.id}`, { method: "DELETE" }), read, failure);
}

async function accept(memory: OrgMemory): Promise<void> {
  await acting(`accept:${memory.id}`, () => $fetch(`/api/organization/memory/${unit.value}/${memory.id}/accept`, { method: "POST" }), read, failure);
}

async function setFixed(memory: OrgMemory, fixed: boolean): Promise<void> {
  await acting(`fix:${memory.id}`, () => $fetch(`/api/organization/memory/${unit.value}/${memory.id}/fixed`, { method: fixed ? "PUT" : "DELETE" }), read, failure);
}

async function decline(memory: OrgMemory): Promise<void> {
  const taken = await confirm({ title: t("org_memory.message.decline"), item: memory.text, confirm: t("org_memory.action.decline") });

  if (taken) await acting(`drop:${memory.id}`, () => $fetch(`/api/organization/memory/${unit.value}/${memory.id}`, { method: "DELETE" }), read, failure);
}

defineExpose({
  tabCounts: computed(() => ({ "memory-proposals": view.value?.proposals.length ?? 0 })),
  addLabel: computed(() => (props.part === "own" ? t("org_memory.action.add") : null)),
  addDisabled: computed(() => chosen.value === null || view.value === null),
  openAdd
});
</script>
