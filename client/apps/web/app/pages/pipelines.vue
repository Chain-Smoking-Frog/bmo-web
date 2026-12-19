<!-- The pipeline screen (docs/web.md, 「Pipeline screen」): the job pipelines, each drawn as a graph of nodes and wires and
     edited as one. The pipelines stand in a list beside the canvas, and in a bottom drawer on a phone, the default one
     marked; the pipeline chosen and the version of it stand in the address. The row over the canvas holds the version
     chosen, the save and a menu that clones the pipeline, makes it the default, saves it to a file, imports one from a
     file and deletes it. An older version opens to be read, and is edited from the button that unlocks it, a save then
     writing the next version. A save the agency refuses marks the nodes and wires its sentence names, and says the
     pack's sentence for the refusal. A second tab holds the checks run when a coder says the work is done; the tab
     stands in the address. -->
<template>
  <UDashboardPanel id="pipelines" :ui="{ body: 'p-0 sm:p-0 gap-0 overflow-hidden [&>*]:max-w-none' }">
    <template #header>
      <ConsoleTitleBar :title="$t('screens.label.pipelines')" icon="i-material-symbols-account-tree-outline" />

      <div :class="['flex h-12 shrink-0 items-center gap-2 ps-2 pe-4 sm:ps-4', TAB_ROW_LINE]">
        <UTabs
          :model-value="tab"
          :items="tabItems"
          :content="false"
          color="neutral"
          variant="link"
          size="sm"
          class="min-w-0 flex-1 self-stretch"
          :ui="TAB_ROW_UI"
          :aria-label="$t('pipelines.aria.sections')"
          @update:model-value="(value: string | number) => setTab(String(value))"
        />

        <IconButton v-if="tab === 'checks'" size="sm" :icon="TAB_ADD_ICON" :label="$t('pipelines.title.check_add')" data-tab-add @click="checksRef?.openAdd()" />
      </div>
    </template>

    <template #body>
      <WorkChecks v-if="tab === 'checks'" ref="checksRef" />

      <ChoiceSidebar
        v-else
        :label="$t('pipelines.title.list')"
        :entries="entries"
        :chosen="name"
        save-id="pipelines"
        opener-in-body
        :failure="listFailure"
        :reading="listStatus === 'pending'"
        :empty-text="$t('pipelines.status.no_pipelines')"
        @choose="(value) => choose(String(value))"
        @retry="void refreshList()"
      >
        <template #trailing="{ entry }">
          <UBadge v-if="entry.value === list?.default" :label="$t('pipelines.label.default')" size="sm" color="primary" variant="subtle" data-pipeline-default />
        </template>

        <template #default="{ opener }">
          <div :class="['flex h-12 shrink-0 items-center gap-2 px-2', TAB_ROW_LINE]" data-pipeline-row>
            <component :is="opener" />

            <ChoiceSelect
              v-if="record !== null"
              :model-value="String(record.version)"
              :items="versionItems"
              value-key="value"
              :content="{ align: 'start' }"
              class="w-44 min-w-0 shrink"
              size="sm"
              color="neutral"
              variant="subtle"
              :aria-label="$t('pipelines.aria.versions')"
              data-pipeline-version
              @update:model-value="(value: string) => versionChosen(Number(value))"
            />

            <span class="ms-auto" />

            <IconButton v-if="readOnly" size="sm" icon="i-material-symbols-edit-outline" :label="$t('pipelines.action.edit_version')" data-pipeline-unlock @click="unlocked = true" />
            <IconButton
              v-else
              size="sm"
              icon="i-material-symbols-save-outline"
              :label="$t('common.action.save')"
              :loading="saving"
              :disabled="record === null || saving || !opened.dirty.value"
              data-pipeline-save
              @click="void save()"
            />

            <UDropdownMenu :items="menuItems" :content="{ align: 'end' }">
              <IconButton size="sm" icon="i-material-symbols-more-vert" :label="$t('common.action.more')" :disabled="record === null" data-pipeline-menu />
            </UDropdownMenu>
          </div>

          <p v-if="refusal !== null" role="alert" class="shrink-0 px-4 py-2 text-sm text-error" data-pipeline-refusal>{{ refusal }}</p>
          <ReadFailure :failure="readFailure" :message="readFailureText" :reading="reading" @retry="void load()" />

          <SkeletonStatus v-if="record === null && readFailureText === '' && (name !== null || list === null) && listFailure === ''" as="div" class="min-h-0 flex-1 p-2" :label="$t('pipelines.status.loading')">
            <SkeletonBar class="size-full min-h-96 rounded-md" />
          </SkeletonStatus>

          <EmptyState v-else-if="name === null && list !== null" class="p-4" :text="$t('pipelines.status.no_pipelines')" />

          <div v-else-if="record !== null" class="flex min-h-0 flex-1 p-2" data-pipeline-body>
            <PipelineCanvas
              :key="`${record.name}:${asked ?? 'latest'}`"
              :draft="draft"
              :editable="editable"
              :selected="selection"
              :faults="faults"
              @select="(chosen) => (selection = chosen)"
              @add="add"
              @move="move"
              @connect="connect"
              @rewire="rewire"
            />

            <aside v-if="!narrow && selection !== null" class="ms-2 flex w-80 shrink-0 flex-col gap-4 overflow-y-auto rounded-lg border border-default p-3" :aria-label="inspectorTitle" data-pipeline-inspector>
              <div class="flex items-center gap-2">
                <h2 class="me-auto text-base font-semibold text-highlighted">{{ inspectorTitle }}</h2>
                <IconButton size="sm" icon="i-material-symbols-close" :label="$t('common.action.close')" data-pipeline-inspector-close @click="selection = null" />
              </div>
              <PipelineInspector v-if="shown !== null" v-bind="inspectorProps" v-on="inspectorEvents" />
            </aside>
          </div>
        </template>
      </ChoiceSidebar>

      <UDrawer v-if="narrow" :open="selection !== null" :title="inspectorTitle" @update:open="(standing: boolean) => { if (!standing) selection = null; }">
        <template #body>
          <PipelineInspector v-if="shown !== null" v-bind="inspectorProps" v-on="inspectorEvents" />
        </template>
      </UDrawer>

      <PipelineCloneDialog v-model:open="cloning" :definition="definition" :taken="taken" @cloned="(made) => void cloned(made)" @refused="(fault) => (faults = fault)" />
      <input ref="chooser" type="file" accept=".json,application/json" hidden :aria-label="$t('common.action.import')" data-pipeline-file @change="pick" />
      <PipelineImportDialog v-model:open="importing" :picked="picked" :taken="taken" @imported="(made, places) => void imported(made, places)" />
    </template>
  </UDashboardPanel>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useLeaveGuard, useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useIsland } from "bmo-ui/app/domain/island";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";
import { useProviderModels, useProviders } from "~/domain/axes";
import { useConfirm } from "~/domain/confirm";
import { downloadJson } from "~/domain/download";
import { useReadFailure } from "~/domain/events";
import {
  positionsOf,
  renameKey,
  toDefinition,
  toFlow,
  withChange,
  withKind,
  withMax,
  withNode,
  withRewire,
  withWire,
  withoutNode,
  withoutWire
} from "~/domain/pipeline-graph";
import { parsePipelineFile, pipelineFileName, pipelineFileOf } from "~/domain/pipeline-file";
import { usePipelineLayouts } from "~/domain/pipeline-layouts-read";
import { TAB_ADD_ICON } from "~/domain/tab-create";

import type { DropdownMenuItem } from "@nuxt/ui";
import type { PipelineChoices, PipelineList, PipelineNode, PipelineNodeKind, PipelineRecord } from "#shared/agency";
import type { PipelineFault } from "#shared/pipelines";
import type { PipelineFileRead } from "~/domain/pipeline-file";
import type { PipelineDraft, PipelineSelection, Point, Positions } from "~/domain/pipeline-graph";

const { t } = useI18n();
const island = useIsland(t);
const askFirst = useConfirm();
const route = useRoute();
const router = useRouter();
const narrow = useNarrow();
const layouts = usePipelineLayouts();
const providers = useProviders();
const providerModels = useProviderModels();

// The screen's tabs, the pipelines first; the open one stands in the address, and moving to another is a step of the
// history.
const TABS = ["pipelines", "checks"] as const;
type Tab = (typeof TABS)[number];

const tab = computed<Tab>(() => (route.query.tab === "checks" ? "checks" : "pipelines"));
const tabItems = [
  { value: "pipelines", label: t("pipelines.label.tab_pipelines"), icon: "i-material-symbols-account-tree-outline" },
  { value: "checks", label: t("pipelines.label.tab_checks"), icon: "i-material-symbols-checklist" }
];
const checksRef = useTemplateRef<{ openAdd: () => void }>("checksRef");

function setTab(next: string): void {
  if (!TABS.includes(next as Tab) || next === tab.value) return;

  void router.push({ query: { ...route.query, tab: next === "checks" ? "checks" : undefined } });
}

const NO_FAULT: PipelineFault = { nodes: [], edges: [] };

const { data: list, error: listError, refresh: refreshList, status: listStatus } = useFetch<PipelineList>("/api/pipelines", { key: "pipelines", lazy: true, server: false });
const { data: choices, error: choicesError } = useFetch<PipelineChoices>("/api/pipeline-choices", { key: "pipeline-choices", lazy: true, server: false });

watch(choicesError, (failure) => {
  if (failure) island.fail(failure, t("pipelines.error.choices_failed"));
});

// The pipeline and the version the address names; with no pipeline named, the default one.
const name = computed<string | null>(() => (typeof route.query.pipeline === "string" && route.query.pipeline !== "" ? route.query.pipeline : (list.value?.default ?? null)));
const asked = computed<number | null>(() => {
  const version = Number(route.query.version);

  return Number.isSafeInteger(version) && version >= 1 ? version : null;
});

const record = ref<PipelineRecord | null>(null);
const draft = ref<PipelineDraft>({ nodes: [], edges: [] });
const selection = ref<PipelineSelection | null>(null);
const faults = ref<PipelineFault>(NO_FAULT);
const refusal = ref<string | null>(null);
const readFailureText = ref("");
const reading = ref(false);
const saving = ref(false);
const cloning = ref(false);
const chooser = useTemplateRef<HTMLInputElement>("chooser");
const importing = ref(false);
const picked = ref<{ fileName: string; read: PipelineFileRead } | null>(null);
// Whether an older version, which opens only to be read, is let be edited; the save then writes the next version.
const unlocked = ref(false);

const opened = useOpenedWith(() => ({ definition: toDefinition(draft.value), places: positionsOf(draft.value) }), { ready: () => record.value !== null && !reading.value });

useLeaveGuard(opened.dirty, t);

const readFailure = useReadFailure({ failed: () => readFailureText.value !== "", reading: () => reading.value, reread: () => void load() });

const listFailure = computed(() => (listError.value && !list.value ? failureText(listError.value, t("pipelines.error.list_failed")) : ""));
const entries = computed(() => list.value?.pipelines.map((one) => ({ value: one.name, label: one.name, line: t("pipelines.label.version", { version: one.version }) })) ?? null);
const taken = computed(() => list.value?.pipelines.map((one) => one.name) ?? []);
const definition = computed(() => toDefinition(draft.value));

const latest = computed(() => Math.max(0, ...(record.value?.versions.map((one) => one.version) ?? [])));
const versionItems = computed(() =>
  [...(record.value?.versions ?? [])]
    .sort((one, other) => other.version - one.version)
    .map((one) => ({ value: String(one.version), label: t(one.version === latest.value ? "pipelines.label.version_latest" : "pipelines.label.version", { version: one.version }) }))
);
const readOnly = computed(() => record.value !== null && record.value.version < latest.value && !unlocked.value);
const editable = computed(() => record.value !== null && !readOnly.value && !saving.value);

// What the panel draws is kept until it is off the screen, so a drawer closing never empties before it has gone.
const shown = ref<PipelineSelection | null>(null);

watch(selection, (chosen) => {
  if (chosen !== null) shown.value = chosen;
});

const inspectorTitle = computed(() => t(shown.value?.kind === "edge" ? "pipelines.title.wire" : "pipelines.title.node"));
const selectedNode = computed(() => (shown.value?.kind === "node" ? (draft.value.nodes.find((one) => one.id === shown.value?.id) ?? null) : null));
const nameOf = (key: string): string => draft.value.nodes.find((one) => one.id === key)?.data.name || key;

const declaredProvider = computed(() => selectedNode.value?.data.declare?.provider ?? "");
const modelsState = computed(() => (declaredProvider.value === "" ? null : providerModels.stateOf(declaredProvider.value).value));

const inspectorProps = computed(() => ({
  draft: draft.value,
  selection: shown.value!,
  editable: editable.value,
  choices: choices.value ?? null,
  providers: providers.data.value ?? null,
  models: modelsState.value?.view ?? null,
  modelsReading: modelsState.value?.reading ?? false
}));

const inspectorEvents = {
  change: (change: Partial<Omit<PipelineNode, "key" | "kind">>): void => {
    if (selection.value?.kind === "node") draft.value = withChange(draft.value, selection.value.id, change);
  },
  kind: (kind: PipelineNodeKind): void => {
    if (selection.value?.kind === "node") draft.value = withKind(draft.value, selection.value.id, kind);
  },
  rename: (key: string): void => {
    if (selection.value?.kind !== "node") return;

    const renamed = renameKey(draft.value, selection.value.id, key);

    if (renamed === null) return;

    draft.value = renamed;
    selection.value = { kind: "node", id: key };
  },
  models: (provider: string): void => {
    void providerModels.read(provider, (failure) => failureText(failure, t("pipelines.error.read_failed")));
  },
  max: (max: number): void => {
    if (selection.value?.kind === "edge") draft.value = withMax(draft.value, selection.value.id, max);
  },
  target: (key: string): void => {
    const edge = selection.value?.kind === "edge" ? draft.value.edges.find((one) => one.id === selection.value?.id) : undefined;

    if (edge !== undefined) rewire(edge.id, edge.source, edge.sourceHandle, key);
  },
  remove: (): void => {
    if (selection.value === null) return;

    draft.value = selection.value.kind === "node" ? withoutNode(draft.value, selection.value.id) : withoutWire(draft.value, selection.value.id);
    selection.value = null;
  }
};

const menuItems = computed<DropdownMenuItem[][]>(() => [
  [
    { label: t("pipelines.action.clone"), icon: "i-material-symbols-content-copy-outline", onSelect: () => (cloning.value = true) },
    { label: t("pipelines.action.make_default"), icon: "i-material-symbols-star-outline", disabled: name.value === list.value?.default, onSelect: () => void makeDefault() }
  ],
  [
    { label: t("common.action.export"), icon: "i-material-symbols-download", onSelect: () => exportFile() },
    { label: t("common.action.import"), icon: "i-material-symbols-upload", onSelect: () => chooser.value?.click() }
  ],
  [{ label: t("common.action.delete"), icon: "i-material-symbols-delete-outline", color: "error", onSelect: () => void remove() }]
]);

// What was said of a refused definition: the nodes and wires the agency's sentence names, and the pack's sentence.
function refused(error: unknown, fallback: string): void {
  const data = (error as { data?: { data?: { code?: string; nodes?: string[]; edges?: string[] } } }).data?.data;

  if (data?.code === "pipeline-invalid") faults.value = { nodes: data.nodes ?? [], edges: data.edges ?? [] };

  refusal.value = failureText(error, fallback);
}

let tick = 0;

// The pipeline and the version the address names, drawn where the account kept its nodes and by the layout otherwise.
async function load(): Promise<void> {
  const wanted = name.value;

  if (wanted === null) return;

  const mine = (tick += 1);

  reading.value = true;
  readFailureText.value = "";

  if (record.value !== null && record.value.name !== wanted) record.value = null;

  try {
    const [read] = await Promise.all([
      $fetch<PipelineRecord>(`/api/pipelines/${encodeURIComponent(wanted)}`, { query: asked.value === null ? {} : { version: asked.value } }),
      layouts.read()
    ]);

    if (mine !== tick) return;

    record.value = read;
    draft.value = toFlow(read, layouts.placesOf(wanted));
    selection.value = null;
    faults.value = NO_FAULT;
    refusal.value = null;
    unlocked.value = false;
    reading.value = false;
    await opened.take();
  } catch (error) {
    if (mine !== tick) return;

    record.value = null;
    readFailureText.value = failureText(error, t("pipelines.error.read_failed"));
  } finally {
    if (mine === tick) reading.value = false;
  }
}

onMounted(() => void load());
watch([name, asked], () => void load());

// The tab is left only once the reader has said to throw the draft's changes away, so the draft goes back to what was
// read.
watch(tab, async (now) => {
  if (now !== "checks" || record.value === null || !opened.dirty.value) return;

  draft.value = toFlow(record.value, layouts.placesOf(record.value.name));
  selection.value = null;
  await opened.take();
});

// Another edit clears what a refused save marked, since the marks are about the definition that was sent.
watch(() => JSON.stringify(definition.value), () => {
  faults.value = NO_FAULT;
  refusal.value = null;
});

function choose(pipeline: string): void {
  if (pipeline === name.value && asked.value === null) return;

  void router.push({ query: { pipeline } });
}

function versionChosen(version: number): void {
  if (name.value === null || record.value === null || version === record.value.version) return;

  void router.push({ query: { pipeline: name.value, version: version === latest.value ? undefined : version } });
}

// A node dropped or pressed into the canvas, and a wire drawn, are chosen at once where the panel stands beside the
// canvas; on a phone it would cover the canvas the next move is made on.
function add(kind: PipelineNodeKind, at: Point): void {
  const made = withNode(draft.value, kind, at);

  draft.value = made.draft;
  if (!narrow.value) selection.value = { kind: "node", id: made.key };
}

function move(key: string, x: number, y: number): void {
  draft.value = { ...draft.value, nodes: draft.value.nodes.map((node) => (node.id === key ? { ...node, position: { x, y } } : node)) };
}

function connect(source: string, port: string, target: string): void {
  const made = withWire(draft.value, source, port, target);

  if (made === null) return;

  draft.value = made.draft;
  if (!narrow.value) selection.value = { kind: "edge", id: made.id };
}

function rewire(id: string, source: string, port: string, target: string): void {
  const made = withRewire(draft.value, id, source, port, target);

  if (made === null) return;

  draft.value = made.draft;
  if (selection.value?.kind === "edge" && selection.value.id === id) selection.value = { kind: "edge", id: made.id };
}

async function save(): Promise<void> {
  const pipeline = name.value;

  if (pipeline === null || !editable.value || !opened.dirty.value) return;

  saving.value = true;
  refusal.value = null;
  faults.value = NO_FAULT;

  try {
    const written = await $fetch<PipelineRecord>(`/api/pipelines/${encodeURIComponent(pipeline)}`, { method: "PUT", body: toDefinition(draft.value) });

    await layouts.keep(pipeline, positionsOf(draft.value));
    island.say({ tone: "success", title: t("pipelines.message.saved", { version: written.version }) });
    await opened.take();
    void refreshList();

    // The newest version is what the address then names.
    if (asked.value === null) await load();
    else await router.replace({ query: { pipeline } });
  } catch (error) {
    refused(error, t("pipelines.error.save_failed"));
  } finally {
    saving.value = false;
  }
}

// A pipeline made from the draft keeps where its nodes stand, and is opened.
async function cloned(made: PipelineRecord): Promise<void> {
  await layouts.keep(made.name, positionsOf(draft.value));
  await refreshList();
  await router.push({ query: { pipeline: made.name } });
}

// The draft as it is drawn, unsaved changes and places with it.
function exportFile(): void {
  if (record.value === null) return;

  const { name: pipeline } = record.value;

  downloadJson(pipelineFileName(pipeline), pipelineFileOf(pipeline, definition.value, positionsOf(draft.value)));
}

async function pick(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];

  // Emptied, so the same file picked again is read again.
  input.value = "";

  if (file === undefined) return;

  picked.value = { fileName: file.name, read: parsePipelineFile(await file.text()) };
  importing.value = true;
}

// A pipeline made from a file stands where the file has its nodes, and is opened.
async function imported(made: PipelineRecord, places: Positions): Promise<void> {
  await layouts.keep(made.name, places);
  await refreshList();
  await router.push({ query: { pipeline: made.name } });
}

async function makeDefault(): Promise<void> {
  const pipeline = name.value;

  if (pipeline === null) return;

  try {
    await $fetch("/api/pipeline-default", { method: "PUT", body: { name: pipeline } });
    await refreshList();
    island.say({ tone: "success", title: t("pipelines.message.default_set"), description: pipeline });
  } catch (error) {
    island.fail(error, t("pipelines.error.default_failed"));
  }
}

// A pipeline taken away once the question is answered; the agency refuses the default one and one a job runs on.
async function remove(): Promise<void> {
  const pipeline = name.value;

  if (pipeline === null) return;

  const taken = await askFirst({ title: t("pipelines.message.delete_confirm"), item: pipeline, effect: t("pipelines.message.delete_effect"), confirm: t("common.action.delete") });

  if (!taken) return;

  try {
    await $fetch(`/api/pipelines/${encodeURIComponent(pipeline)}`, { method: "DELETE" });
    await layouts.drop(pipeline);
    await opened.take();
    await refreshList();
    await router.replace({ query: {} });
  } catch (error) {
    island.fail(error, t("pipelines.error.delete_failed"));
  }
}
</script>
