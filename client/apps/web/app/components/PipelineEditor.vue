<!-- The pipeline editor (docs/web.md, 「Pipeline screen」 and 「Lent editors」): the job pipelines, each drawn as a graph of
     nodes and wires and edited as one. The pipelines stand in a list beside the canvas, and in a bottom drawer on a phone,
     the default one marked. The row over the canvas holds the version chosen, the save and a menu that clones the
     pipeline, makes it the default, saves it to a file, imports one from a file and deletes it. An older version opens to
     be read, and is edited from the button that unlocks it, a save then writing the next version. A save refused marks
     the nodes and wires the refusal names. A shared pipeline in an owner's list is read and copied and nothing else. -->
<template>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col" data-pipeline-editor>
    <ChoiceSidebar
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
        <UBadge v-if="list?.shared.some((one) => one.name === entry.value)" :label="$t('pipelines.label.shared')" size="sm" color="neutral" variant="subtle" data-pipeline-shared />
        <UBadge v-if="entry.value === list?.default?.name" :label="$t('pipelines.label.default')" size="sm" color="primary" variant="subtle" data-pipeline-default />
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

          <IconButton v-if="readOnly && mutable" size="sm" icon="i-material-symbols-edit-outline" :label="$t('pipelines.action.edit_version')" data-pipeline-unlock @click="unlocked = true" />
          <IconButton
            v-else-if="mutable"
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

    <PipelineCloneDialog v-model:open="cloning" :create="props.api.create" :definition="definition" :taken="taken" @cloned="(made) => void cloned(made)" @refused="(fault) => (faults = fault)" />
    <input ref="chooser" type="file" accept=".json,application/json" hidden :aria-label="$t('common.action.import')" data-pipeline-file @change="pick" />
    <PipelineImportDialog v-model:open="importing" :create="props.api.create" :picked="picked" :taken="taken" @imported="(made, places) => void imported(made, places)" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { askDiscard, useLeaveGuard, useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useIsland } from "bmo-ui/app/domain/island";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { TAB_ROW_LINE } from "bmo-ui/app/domain/tabs";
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
import { PIPELINE_REFUSALS, faultOf } from "~/domain/pipeline-editor";
import { usePipelineLayouts } from "~/domain/pipeline-layouts-read";
import { refusalOf, refusalText } from "~/domain/refusal";

import type { DropdownMenuItem } from "@nuxt/ui";
import type { PipelineNode, PipelineNodeKind, PipelineRecord } from "#shared/agency";
import type { PipelineFault } from "#shared/pipelines";
import type { PipelineAt, PipelineEditorApi, PipelineRead } from "~/domain/pipeline-editor";
import type { PipelineFileRead } from "~/domain/pipeline-file";
import type { PipelineDraft, PipelineSelection, Point, Positions } from "~/domain/pipeline-graph";

const props = defineProps<{
  api: PipelineEditorApi;
  // Whether the reader may change what the list holds; a shared pipeline in an owner's list is never changed.
  editable: boolean;
  // What the owner's pipelines are kept under among the account's node places, ending in `/`; none for the shared ones.
  layoutPrefix?: string;
  // The pipeline opened first, where the editor holds the choice itself.
  pipeline?: string;
  // The choice the host holds, which `go` then asks it to change.
  at?: PipelineAt;
}>();

const emit = defineEmits<{
  go: [at: PipelineAt, replace: boolean];
  // Whether the draft holds a change not saved, for a window the editor stands in.
  dirty: [dirty: boolean];
}>();

const { t } = useI18n();
const island = useIsland(t);
const askFirst = useConfirm();
const narrow = useNarrow();
const layouts = usePipelineLayouts();
const providers = useProviders();
const providerModels = useProviderModels();

const NO_FAULT: PipelineFault = { nodes: [], edges: [] };

const id = useId();
const { data: listed, error: listError, refresh: refreshList, status: listStatus } = useAsyncData(`pipelines:${id}`, () => props.api.list(), { lazy: true, server: false });
const { data: choices, error: choicesError } = useAsyncData(`pipeline-choices:${id}`, () => props.api.choices(), { lazy: true, server: false });
const list = computed(() => listed.value ?? null);

watch(choicesError, (failure) => {
  if (failure) island.fail(failure, t("pipelines.error.choices_failed"));
});

const held = ref<PipelineAt>({ pipeline: props.pipeline ?? null, version: null });
const at = computed(() => props.at ?? held.value);

// The pipeline and the version chosen; with no pipeline named, the default one, else the first.
const name = computed<string | null>(() => at.value.pipeline ?? list.value?.default?.name ?? list.value?.pipelines[0]?.name ?? list.value?.shared[0]?.name ?? null);
const asked = computed(() => at.value.version);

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
watch(opened.dirty, (dirty) => emit("dirty", dirty));

const readFailure = useReadFailure({ failed: () => readFailureText.value !== "", reading: () => reading.value, reread: () => void load() });

const listFailure = computed(() => (listError.value && !list.value ? failureText(listError.value, t("pipelines.error.list_failed")) : ""));
const every = computed(() => (list.value === null ? null : [...list.value.pipelines, ...list.value.shared]));
const entries = computed(() => every.value?.map((one) => ({ value: one.name, label: one.name, line: t("pipelines.label.version", { version: one.version }) })) ?? null);
const taken = computed(() => every.value?.map((one) => one.name) ?? []);

// A shared pipeline in an owner's list, whose node places stand under its own name.
const sharedNamed = (pipeline: string): boolean => list.value?.shared.some((one) => one.name === pipeline) === true;
const placesKey = (pipeline: string): string => (sharedNamed(pipeline) ? pipeline : `${props.layoutPrefix ?? ""}${pipeline}`);
const mutable = computed(() => props.editable && record.value !== null && (record.value as PipelineRead).shared !== true && !sharedNamed(record.value.name));
const definition = computed(() => toDefinition(draft.value));

const latest = computed(() => Math.max(0, ...(record.value?.versions.map((one) => one.version) ?? [])));
const versionItems = computed(() =>
  [...(record.value?.versions ?? [])]
    .sort((one, other) => other.version - one.version)
    .map((one) => ({ value: String(one.version), label: t(one.version === latest.value ? "pipelines.label.version_latest" : "pipelines.label.version", { version: one.version }) }))
);
const readOnly = computed(() => record.value !== null && (!mutable.value || (record.value.version < latest.value && !unlocked.value)));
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

const menuItems = computed<DropdownMenuItem[][]>(() =>
  [
    props.editable
      ? [
          { label: t("pipelines.action.clone"), icon: "i-material-symbols-content-copy-outline", onSelect: () => (cloning.value = true) },
          { label: t("pipelines.action.make_default"), icon: "i-material-symbols-star-outline", disabled: name.value === list.value?.default?.name, onSelect: () => void makeDefault() }
        ]
      : [],
    [
      { label: t("common.action.export"), icon: "i-material-symbols-download", onSelect: () => exportFile() },
      ...(props.editable ? [{ label: t("common.action.import"), icon: "i-material-symbols-upload", onSelect: () => chooser.value?.click() }] : [])
    ],
    mutable.value ? [{ label: t("common.action.delete"), icon: "i-material-symbols-delete-outline", color: "error" as const, onSelect: () => void remove() }] : []
  ].filter((group) => group.length > 0)
);

// What was said of a refused definition: the nodes and wires it names, and the sentence for the refusal.
function refused(error: unknown, pipeline: string, fallback: string): void {
  const said = refusalOf(error);
  const fault = faultOf(said, toDefinition(draft.value), pipeline);

  if (fault !== null) faults.value = fault;

  refusal.value = refusalText(said, PIPELINE_REFUSALS, t, fallback);
}

// A move to another pipeline or version. The host's address asks before a changed draft is left; where the editor holds
// the choice itself, it asks here.
async function go(next: PipelineAt, replace = false): Promise<void> {
  if (props.at !== undefined) return emit("go", next, replace);
  if (!replace && opened.dirty.value && !(await askDiscard(t))) return;

  held.value = next;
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
    const [read] = await Promise.all([props.api.read(wanted, asked.value), layouts.read()]);

    if (mine !== tick) return;

    record.value = read;
    draft.value = toFlow(read, layouts.placesOf(read.shared === true ? wanted : placesKey(wanted)));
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

// Another edit clears what a refused save marked, since the marks are about the definition that was sent.
watch(() => JSON.stringify(definition.value), () => {
  faults.value = NO_FAULT;
  refusal.value = null;
});

function choose(pipeline: string): void {
  if (pipeline === name.value && asked.value === null) return;

  void go({ pipeline, version: null });
}

function versionChosen(version: number): void {
  if (name.value === null || record.value === null || version === record.value.version) return;

  void go({ pipeline: name.value, version: version === latest.value ? null : version });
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
    const written = await props.api.change(pipeline, toDefinition(draft.value));

    await layouts.keep(placesKey(pipeline), positionsOf(draft.value));
    island.say({ tone: "success", title: t("pipelines.message.saved", { version: written.version }) });
    await opened.take();
    void refreshList();

    // The newest version is what the address then names.
    if (asked.value === null) await load();
    else await go({ pipeline, version: null }, true);
  } catch (error) {
    refused(error, pipeline, t("pipelines.error.save_failed"));
  } finally {
    saving.value = false;
  }
}

// A pipeline made from the draft keeps where its nodes stand, and is opened.
async function cloned(made: PipelineRecord): Promise<void> {
  await layouts.keep(`${props.layoutPrefix ?? ""}${made.name}`, positionsOf(draft.value));
  await refreshList();
  await go({ pipeline: made.name, version: null });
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
  await layouts.keep(`${props.layoutPrefix ?? ""}${made.name}`, places);
  await refreshList();
  await go({ pipeline: made.name, version: null });
}

async function makeDefault(): Promise<void> {
  const pipeline = name.value;

  if (pipeline === null) return;

  try {
    await props.api.setDefault(pipeline);
    await refreshList();
    island.say({ tone: "success", title: t("pipelines.message.default_set"), description: pipeline });
  } catch (error) {
    island.say({ tone: "error", title: t("pipelines.error.default_failed"), description: refusalText(refusalOf(error), PIPELINE_REFUSALS, t, "") });
  }
}

// A pipeline taken away once the question is answered; the unit refuses the default one and one a job runs on.
async function remove(): Promise<void> {
  const pipeline = name.value;

  if (pipeline === null) return;

  const taken = await askFirst({ title: t("pipelines.message.delete_confirm"), item: pipeline, effect: t("pipelines.message.delete_effect"), confirm: t("common.action.delete") });

  if (!taken) return;

  try {
    const key = placesKey(pipeline);

    await props.api.remove(pipeline);
    await layouts.drop(key);
    await opened.take();
    await refreshList();
    await go({ pipeline: null, version: null }, true);
  } catch (error) {
    island.say({ tone: "error", title: t("pipelines.error.delete_failed"), description: refusalText(refusalOf(error), PIPELINE_REFUSALS, t, "") });
  }
}
</script>
