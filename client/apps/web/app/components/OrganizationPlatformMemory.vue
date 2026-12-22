<template>
  <!-- The organisation screen's org memory tab with the platform chosen (docs/web.md, 「System and organisation」, the org memory
       tab): the base, what holds for any agent anywhere — its standing memories, each edited or deleted, the review of
       its candidates, each raised, kept in its source or dropped with it, the last two asked first — and whether the
       base and the org brains are read under the platform, each a tab of the page. -->
  <div class="flex flex-col gap-4" data-org-memory-platform>
    <BrainLayersGroup v-if="part === 'layers'" :unit="null" />

    <template v-else>
      <SettingsGroup v-if="part === 'own'" :title="$t('org_memory.label.base')">
        <SettingsList
          :rows="view === null ? null : view.memories"
          :columns="ownColumns"
          :row-key="(memory: OrgMemory) => String(memory.id)"
          :fields="(memory: OrgMemory) => [{ label: '', text: memory.text, shown: true }]"
          :empty="$t('org_memory.label.base_none')"
          :loading-label="$t('org_memory.status.loading')"
          :failure="view === null ? failure : ''"
          :reading="reading"
          data-org-memory-base
          @retry="read"
        >
          <template #title="{ row }"><span class="whitespace-pre-wrap" data-org-memory-row>{{ row.text }}</span></template>
          <template #sub="{ row }"><OrganizationMemoryMarks :memory="row" /></template>
          <template #content-cell="{ row, query }"><SearchText class="whitespace-pre-wrap" data-org-memory-row :text="row.original.text" :query="query" /></template>
          <template #details-cell="{ row }"><OrganizationMemoryMarks :memory="row.original" /></template>
          <template #actions="{ row }">
            <IconButton v-if="row.fixed" icon="i-material-symbols-lock-open-outline" :label="$t('org_memory.action.unfix')" :loading="working === `fix:${row.id}`" :disabled="busy" data-org-memory-unfix @click="setFixed(row, false)" />
            <template v-else-if="row.source === null">
              <IconButton icon="i-material-symbols-edit-outline" :label="$t('org_memory.action.edit')" :disabled="busy" data-org-memory-edit @click="openEdit(row)" />
              <IconButton icon="i-material-symbols-shield-lock-outline" :label="$t('org_memory.action.fix')" :loading="working === `fix:${row.id}`" :disabled="busy" data-org-memory-fix @click="setFixed(row, true)" />
              <IconButton icon="i-material-symbols-delete-outline" color="error" :label="$t('org_memory.action.delete')" :loading="working === `drop:${row.id}`" :disabled="busy" data-org-memory-delete @click="drop(row)" />
            </template>
          </template>
        </SettingsList>
      </SettingsGroup>

      <SettingsList
        v-else
        :rows="view === null ? null : view.candidates"
        :columns="candidateColumns"
        :row-key="(candidate: BaseCandidate) => String(candidate.id)"
        :fields="(candidate: BaseCandidate) => [{ label: '', text: candidate.text, shown: true }, { label: '', text: candidate.reason ?? '', shown: true }]"
        :empty="$t('org_memory.label.review_none')"
        :loading-label="$t('org_memory.status.loading')"
        :failure="view === null ? failure : ''"
        :reading="reading"
        data-org-memory-review
        @retry="read"
      >
        <template #title="{ row }"><span class="whitespace-pre-wrap" :data-org-memory-candidate="row.id">{{ row.text }}</span></template>
        <template #sub="{ row }">{{ typeLine(row) }}<span v-if="row.reason !== null"> · {{ row.reason }}</span><span v-if="row.source !== null"> · {{ $t("org_memory.label.review_source", { brain: row.source.name, id: row.source.memoryId.toLocaleString() }) }}</span></template>
        <template #content-cell="{ row, query }">
          <SearchText class="block whitespace-pre-wrap" :data-org-memory-candidate="row.original.id" :text="row.original.text" :query="query" />
          <span v-if="row.original.reason !== null" class="block text-muted">{{ row.original.reason }}</span>
        </template>
        <template #type-cell="{ row }">{{ typeLine(row.original) }}</template>
        <template #source-cell="{ row }">
          <span v-if="row.original.source !== null">{{ $t("org_memory.label.review_source", { brain: row.original.source.name, id: row.original.source.memoryId.toLocaleString() }) }}</span>
        </template>
        <template #actions="{ row }">
          <IconButton v-if="row.source !== null" icon="i-material-symbols-open-in-new" :label="$t('org_memory.action.open_source')" :to="`/brain/${row.source.brainId}?memory=${row.source.memoryId}`" data-org-memory-source />
          <IconButton icon="i-material-symbols-public" :label="$t('org_memory.action.raise')" :loading="working === `raise:${row.id}`" :disabled="busy" data-decide="raise" @click="decide(row, 'raise')" />
          <IconButton icon="i-material-symbols-bookmark-outline" :label="keepLabel(row)" :loading="working === `keep:${row.id}`" :disabled="busy" data-decide="keep" @click="ask(row, 'keep')" />
          <IconButton icon="i-material-symbols-delete-outline" color="error" :label="$t('org_memory.action.drop')" :loading="working === `drop:${row.id}`" :disabled="busy" data-decide="drop" @click="ask(row, 'drop')" />
        </template>
      </SettingsList>

      <p v-if="refusal !== ''" role="alert" class="break-words text-sm text-error" data-org-memory-refusal>{{ refusal }}</p>
      <p v-if="view !== null && failure !== ''" role="alert" class="break-words text-sm text-error">{{ failure }}</p>
    </template>

    <OrganizationMemoryDialog v-model:open="editing" platform :title="editTitle" :topics="view?.topics ?? []" :saved="edited" :send="send" @saved="void read()" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";

import type { SettingsColumn } from "~/domain/settings-columns";
import type { BaseCandidate, BaseDecision, BaseMemoryView, OrgMemory, OrgMemoryDraft } from "#shared/org-memory";

const { t } = useI18n();
// The base's own memories, the review of its candidates (the registry's proposals part) or its read layers.
const props = defineProps<{ part: "own" | "proposals" | "layers" }>();
const confirm = useConfirm();

const view = ref<BaseMemoryView | null>(null);
const failure = ref("");
const reading = ref(false);
// The act under way, by its mark: `drop:<memory>`, `fix:<memory>`, `raise:<candidate>`, `keep:<candidate>`.
const working = ref("");
const busy = computed(() => reading.value || working.value !== "");
const editing = ref(false);
const edited = ref<OrgMemory | null>(null);
const editTitle = computed(() => t(edited.value === null ? "org_memory.action.add" : "org_memory.action.edit"));
// Why the last decision was refused.
const refusal = ref("");

const ownColumns = computed<SettingsColumn<OrgMemory>[]>(() => [
  { id: "content", header: t("org_memory.label.content"), ceiling: 480 },
  { id: "details", header: t("org_memory.label.details"), ceiling: 280 }
]);
const candidateColumns = computed<SettingsColumn<BaseCandidate>[]>(() => [
  { id: "content", header: t("org_memory.label.content"), ceiling: 420 },
  { id: "type", header: t("common.label.kind") },
  { id: "source", header: t("org_memory.label.source"), ceiling: 240 }
]);

async function read(): Promise<void> {
  reading.value = true;

  try {
    view.value = await $fetch<BaseMemoryView>("/api/organization/platform/memory");
    failure.value = "";
  } catch (error) {
    failure.value = failureText(error, t("org_memory.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

// The types a candidate carries, each by its name in the pack (the brain's `docs/design.md`, 「Raising a memory to the
// base」); any other is named as another.
const TYPE_WORDS: Readonly<Record<string, string>> = {
  tip: "org_memory.label.type_tip",
  check: "org_memory.label.type_check",
  knowledge: "org_memory.label.type_knowledge"
};

function typeLine(candidate: BaseCandidate): string {
  return t(TYPE_WORDS[candidate.type] ?? "org_memory.label.type_other");
}

function sourceName(candidate: BaseCandidate): string {
  return candidate.source?.name ?? "";
}

function keepLabel(candidate: BaseCandidate): string {
  return t("org_memory.action.keep", { brain: sourceName(candidate) });
}

// Keeping and dropping are asked first, saying what going through does.
async function ask(candidate: BaseCandidate, what: "keep" | "drop"): Promise<void> {
  const taken = await confirm({
    title: t(what === "keep" ? "org_memory.message.keep_confirm" : "org_memory.message.drop_confirm"),
    item: candidate.text,
    effect: t(what === "keep" ? "org_memory.message.keep_effect" : "org_memory.message.drop_effect", { brain: sourceName(candidate) }),
    confirm: t(what === "keep" ? "org_memory.action.keep_short" : "org_memory.action.drop")
  });

  if (taken) await decide(candidate, what);
}

// A decision written; the candidate leaves the list, or stays with why where it was refused.
async function decide(candidate: BaseCandidate, decision: BaseDecision): Promise<void> {
  working.value = `${decision}:${candidate.id}`;
  refusal.value = "";

  try {
    await $fetch(`/api/organization/platform/memory/candidates/${candidate.id}`, { method: "POST", body: { decision } });
    if (view.value !== null) view.value = { ...view.value, candidates: view.value.candidates.filter((one) => one.id !== candidate.id) };
    if (decision === "raise") void read();
  } catch (error) {
    refusal.value = failureText(error, t("org_memory.error.failed"));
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

  if (memory === null) await $fetch("/api/organization/platform/memory", { method: "POST", body: draft });
  else await $fetch(`/api/organization/platform/memory/${memory.id}`, { method: "PATCH", body: draft });
}

async function drop(memory: OrgMemory): Promise<void> {
  const taken = await confirm({ title: t("org_memory.message.delete"), item: memory.text, effect: t("org_memory.message.delete_effect"), confirm: t("common.action.delete") });

  if (taken) await acting(`drop:${memory.id}`, () => $fetch(`/api/organization/platform/memory/${memory.id}`, { method: "DELETE" }));
}

async function setFixed(memory: OrgMemory, fixed: boolean): Promise<void> {
  await acting(`fix:${memory.id}`, () => $fetch(`/api/organization/platform/memory/${memory.id}/fixed`, { method: fixed ? "PUT" : "DELETE" }));
}

// An act on one memory of the base, its mark standing while it goes, and the base read again once it has gone.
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

onMounted(() => void read());

defineExpose({
  tabCounts: computed(() => ({ "memory-review": view.value?.candidates.length ?? 0 })),
  addLabel: computed(() => (props.part === "own" ? t("org_memory.action.add") : null)),
  addDisabled: computed(() => view.value === null),
  openAdd
});
</script>
