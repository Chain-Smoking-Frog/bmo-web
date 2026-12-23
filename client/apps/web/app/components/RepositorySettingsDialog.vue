<template>
  <!-- A repository's dialog (docs/web.md, 「Agent management screen」, the repositories tab; the agency's
       docs/repositories.md): one form with one save at its foot holding every field of a repository. The
       repositories tab and the repository's own screen open this one dialog; with no name it adds a repository. Its
       name is what its checkouts and its jobs are kept under, so it never moves once made. -->
  <SettingsDialog v-model:open="open" wide :title="adding ? $t('agents.title.repository_add') : (held?.label ?? props.name ?? '')" :description="adding || held?.label === props.name ? undefined : (props.name ?? undefined)" :dirty="changes">
    <p v-if="failed" role="alert" class="text-sm text-error">{{ $t("agents.error.repositories_read_failed") }}</p>
    <ContentSkeleton v-else-if="!adding && held === null" :rows="3" :label="$t('agents.status.repositories_loading')">
      <div class="flex flex-col gap-2">
        <SkeletonBar class="h-5 w-32" />
        <SkeletonBar class="h-8 w-full rounded-md" />
      </div>
    </ContentSkeleton>

    <form v-else :id="formId" class="flex flex-col gap-4" @submit.prevent="void save()">
      <DialogTabs v-model="tab" :tabs="tabs" :refused="refused" :aria-label="$t('common.aria.dialog_tabs')">
        <template #basic>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="basic">
            <div class="grid gap-4 sm:grid-cols-2">
              <UFormField required :label="$t('common.label.name')" name="name" :error="errorAt('name')">
                <UInput v-model="form.name" class="w-full font-mono" :disabled="!adding || busy" :aria-label="$t('common.label.name')" />
              </UFormField>
              <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.display_name')" name="label" :error="errorAt('label')">
                <UInput v-model="form.label" class="w-full" :disabled="busy" :aria-label="$t('agents.label.display_name')" />
              </UFormField>
            </div>

            <UFormField :label="$t('common.label.path')" name="path" :error="errorAt('path')">
              <UInput v-model="form.path" class="w-full font-mono" :disabled="busy" :aria-label="$t('common.label.path')" />
            </UFormField>

            <!-- An umbrella takes no node checkouts: while it stands on, no node checkout is added, and the agency's refusal
                 of one left standing is said under the switch. -->
            <UFormField data-repository-umbrella name="umbrella" :error="errorAt('umbrella')">
              <SettingsRow class="py-0!" :label="$t('agents.label.umbrella')" :description="$t('agents.message.umbrella_means')">
                <USwitch :aria-label="$t('agents.label.umbrella')" v-model="form.umbrella" :disabled="busy" />
              </SettingsRow>
            </UFormField>
          </div>
        </template>
        <template #nodes>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="nodes">
            <!-- Named apart from the refusal's field: a control named `nodeName` would stand as the form's own `nodeName`,
                 which the select's list reads to place itself. -->
            <UFormField :label="$t('agents.label.exec_node')" name="node" :error="errorAt('nodeName')">
              <ChoiceSelect v-model="form.node" :items="nodeItems" value-key="value" class="w-full" data-repository-node :disabled="busy" :aria-label="$t('agents.label.exec_node')" />
            </UFormField>

            <!-- The checkouts kept on the work nodes, the list sent whole with the save: one standing keeps its own path, a
                 new one names its path or leaves it to the agency's place beside the base. -->
            <UFormField
              v-if="!adding"
              data-repository-node-checkouts
              :label="$t('agents.label.node_checkouts')"
              name="nodeCheckouts"
              :error="errorAt('nodeCheckouts')"
              :help="nodeCheckoutsHelp"
            >
              <div class="flex flex-col gap-2">
                <!-- The list's columns are named over them in the rows' own widths, so each word stands above its column. The
                     list never wraps, so they line up at every width; the last cell only holds the room the remove button
                     takes, so the path column ends where the rows' does. -->
                <template v-if="form.nodeCheckouts.length > 0">
                  <div data-node-checkout-head class="flex min-w-0 items-center gap-2 text-sm font-medium text-default">
                    <span class="w-28 shrink-0 sm:w-36">{{ $t('agents.label.checkout_node') }}</span>
                    <span class="min-w-0 flex-1">{{ $t('common.label.path') }}</span>
                    <span class="w-10 shrink-0" aria-hidden="true" />
                  </div>
                  <ul class="flex flex-col gap-1">
                    <li v-for="checkout in form.nodeCheckouts" :key="checkout.nodeName" data-node-checkout class="flex min-w-0 items-center gap-2 text-sm">
                      <span class="w-28 shrink-0 truncate text-toned sm:w-36">{{ nodeLabel(checkout.nodeName) }}</span>
                      <span class="min-w-0 flex-1 truncate font-mono" :class="checkout.path === '' ? 'text-muted' : ''">{{ checkout.path === "" ? "—" : checkout.path }}</span>
                      <UTooltip :text="$t('agents.aria.node_checkout_remove', { node: nodeLabel(checkout.nodeName) })">
                        <UButton icon="i-material-symbols-close" color="neutral" variant="ghost" :disabled="busy" :aria-label="$t('agents.aria.node_checkout_remove', { node: nodeLabel(checkout.nodeName) })" @click="dropNodeCheckout(checkout.nodeName)" />
                      </UTooltip>
                    </li>
                  </ul>
                </template>
                <EmptyState v-else :text="$t('agents.status.no_node_checkouts')" />
                <!-- The row a new checkout is added from names each of its two fields, which stand filled or empty alike. -->
                <div data-node-checkout-add class="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
                  <UFormField :label="$t('agents.label.checkout_node')" :error="checkoutFault" class="w-full sm:w-44">
                    <ChoiceSelect
                      v-model="addingCheckout.node"
                      :items="checkoutNodeItems"
                      value-key="value"
                      class="w-full"
                      :disabled="busy || checkoutClosed || checkoutNodeItems.length === 0"
                      :aria-label="$t('agents.aria.node_checkout_node')"
                    />
                  </UFormField>
                  <UFormField :label="$t('common.label.path')" :error="checkoutFault" class="min-w-0 flex-1">
                    <div class="flex min-w-0 items-center gap-2">
                      <UInput
                        v-model="addingCheckout.path"
                        class="min-w-0 flex-1 font-mono"
                        :disabled="busy || checkoutClosed"
                        :aria-label="$t('agents.aria.node_checkout_path')"
                        @keydown.enter.prevent="addNodeCheckout"
                      />
                      <UTooltip :text="$t('agents.action.node_checkout_add')">
                        <UButton icon="i-material-symbols-add" color="neutral" variant="ghost" :disabled="addingCheckout.node === '' || busy || checkoutClosed" :aria-label="$t('agents.action.node_checkout_add')" @click="addNodeCheckout" />
                      </UTooltip>
                    </div>
                  </UFormField>
                </div>
              </div>
            </UFormField>

            <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.dev_server')" :help="$t('agents.label.dev_server_help')" name="devCommand" :error="errorAt('devCommand')">
              <UInput v-model="form.devCommand" class="w-full font-mono" :maxlength="DEV_COMMAND_MOST" :disabled="busy" :aria-label="$t('agents.label.dev_server')" />
            </UFormField>
          </div>
        </template>
        <template #documents>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="documents">
            <!-- The documents a run's prefix carries in this repository, in order, sent whole. -->
            <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.prefix_documents')" name="prefixDocuments" :error="errorAt('prefixDocuments')">
              <!-- The documents stand in the layer's sortable list: a document is carried by its handle, lifted and
                   following the pointer while the others slide to make room, or with the handle focused Space or Enter
                   picks it up and sets it down, the arrows move it a place and Escape puts it back. Where it lands is a
                   change of the form. -->
              <div class="flex flex-col gap-2">
                <SortableList
                  v-if="prefixItems.length > 0"
                  :items="prefixItems"
                  :item-key="(one: PrefixItem) => one.key"
                  :item-label="(one: PrefixItem) => one.path"
                  :disabled="busy"
                  tag="div"
                  item-tag="div"
                  list-class="flex flex-col gap-2"
                  @move="(from: number, to: number) => movePrefix(from, to)"
                >
                  <template #row="{ item: one, index: at }">
                    <div data-prefix-document class="flex min-w-0 items-center gap-1">
                      <SortableHandle :index="at" />
                      <span class="min-w-0 flex-1 truncate font-mono text-sm">{{ one.path }}</span>
                      <UTooltip :text="$t('agents.aria.prefix_document_remove', { path: one.path })">
                        <UButton icon="i-material-symbols-close" color="neutral" variant="ghost" :disabled="busy" :aria-label="$t('agents.aria.prefix_document_remove', { path: one.path })" @click="dropPrefix(at)" />
                      </UTooltip>
                    </div>
                  </template>
                </SortableList>
                <div class="flex min-w-0 items-center gap-2">
                  <UInput v-model="addingPrefix" class="min-w-0 flex-1 font-mono" :disabled="busy" :aria-label="$t('agents.aria.prefix_document_path')" @keydown.enter.prevent="addPrefix" />
                  <UTooltip :text="$t('agents.action.prefix_document_add')">
                    <UButton icon="i-material-symbols-add" color="neutral" variant="ghost" :disabled="addingPrefix.trim() === '' || busy" :aria-label="$t('agents.action.prefix_document_add')" @click="addPrefix" />
                  </UTooltip>
                </div>
              </div>
            </UFormField>

            <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.preamble')" :help="$t('agents.label.preamble_help')" name="preamble" :error="errorAt('preamble')">
              <GrowingTextarea v-model="form.preamble" :rows="4" :maxlength="PREAMBLE_MOST" :disabled="busy" :aria-label="$t('agents.label.preamble')" />
            </UFormField>

            <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.rules_folder')" :help="$t('agents.label.rules_folder_help')" name="rules" :error="errorAt('rules')">
              <UInput v-model="form.rules" class="w-full font-mono" :disabled="busy" :aria-label="$t('agents.label.rules_folder')" />
            </UFormField>
          </div>
        </template>
        <template #model>
          <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="model">
            <!-- The model every job here runs on instead of its role's order, or the role's order. -->
            <UFormField :label="$t('agents.label.pinned_model')" name="pin" :error="errorAt('pin')" :help="form.pinProvider === ROLE_ORDER ? $t('agents.message.pin_choose_provider') : $t('agents.message.pin_waits')">
              <div class="grid gap-2 sm:grid-cols-2">
                <ChoiceSelect v-model="form.pinProvider" :items="pinProviderItems" value-key="value" class="w-full" :disabled="busy" :aria-label="$t('agents.label.pinned_provider')" @update:model-value="() => (form.pinModel = '')" />
                <ChoiceSelect
                  :model-value="form.pinModel === '' ? undefined : form.pinModel"
                  :items="pinModelItems"
                  value-key="value"
                  class="w-full"
                  :loading="pinModels.reading"
                  :disabled="busy || form.pinProvider === ROLE_ORDER"
                  :aria-label="$t('agents.label.pinned_model')"
                  @update:model-value="(value: string) => (form.pinModel = value)"
                />
              </div>
              <!-- The models that could not be read stand where the field's error stands, said as they come. -->
              <template v-if="pinModels.failure !== null && errorAt('pin') === undefined" #error>
                <span role="alert" class="break-words">{{ pinModels.failure }}</span>
              </template>
            </UFormField>

            <!-- The sampling a run on a pinned registration is sent: a setting the repository leaves out is the engine's own. -->
            <div v-if="samplingSettings.length > 0" class="flex flex-col gap-2">
              <h3 :id="`${formId}-sampling`" class="text-sm font-medium text-highlighted">{{ $t("agents.label.sampling") }}</h3>
              <p class="text-sm text-muted">{{ $t("agents.message.sampling_registered") }}</p>
              <GenerationFields v-model="form.sampling" :settings="samplingSettings" :id-prefix="`${formId}-sampling`" :labelledby="`${formId}-sampling`" :disabled="busy || !samplingShown" :refusal-at="samplingRefusal" />
              <p v-if="errorAt('sampling') !== undefined" role="alert" class="break-words text-sm text-error">{{ errorAt("sampling") }}</p>
            </div>

            <UFormField name="downgradeHeal" :error="errorAt('downgradeHeal')">
              <SettingsRow class="py-0!" :label="markedDefault($t, $t('agents.label.restore'), form.downgradeHeal === DEFAULT_DOWNGRADE_HEAL)" :description="$t('agents.label.restore_help')">
                <USwitch :aria-label="markedDefault($t, $t('agents.label.restore'), form.downgradeHeal === DEFAULT_DOWNGRADE_HEAL)" v-model="form.downgradeHeal" :disabled="busy" />
              </SettingsRow>
            </UFormField>
          </div>
        </template>
      </DialogTabs>

      <p v-if="errorAt('form') !== undefined" role="alert" class="break-words text-sm text-error">{{ errorAt("form") }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton type="submit" :form="formId" :label="adding ? $t('common.action.add') : $t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value || !complete" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useAgentScope } from "~/domain/agent-scope";
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { DEFAULT_DOWNGRADE_HEAL, JOB_LINE, markedDefault, refusalOf, useProviderModels, useProviders } from "~/domain/axes";
import { sameValue } from "~/domain/form-values";
import { generationChange, generationMeaning, settingsDraft } from "~/domain/generation";
import { movedOrder } from "~/domain/agents";

import type { GenerationSetting } from "#shared/agency";
import type { NodeCheckoutAsk, ProviderView, RepositoryView, UnitRepositoryDetail, WorkNodeView } from "#shared/axes";

interface Props {
  // The repository to edit; none opens the dialog for a new one.
  name?: string | null;
  // The organisation unit whose repository it is, read and saved through the unit's own routes so a head needs no part
  // of agent management (docs/web.md, 「Agent management screen」, the agents tab); none on agent management's repository tab.
  unit?: number | null;
}

const agentScope = useAgentScope();
const props = withDefaults(defineProps<Props>(), { name: null, unit: null });
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ saved: [repository: RepositoryView] }>();

const { t } = useI18n();
const formId = useId();

// The longest preamble and dev command the agency keeps (the agency's docs/worker-bench.md).
const PREAMBLE_MOST = 8_000;
const DEV_COMMAND_MOST = 1_000;
// The pin chooser's value for no pin, and the node chooser's for this machine; no provider's or node's name takes an @.
const ROLE_ORDER = "@roles";
const HERE = "@here";

// A unit's repository is read whole with the choices its dialog offers through the unit's own route; agent management's
// reads stand untouched then.
const forUnit = props.unit !== null;
const unitAddress = computed(() => `/api/organization/units/${props.unit}/repositories/${encodeURIComponent(props.name ?? "")}`);
const unitDetail = useFetch<UnitRepositoryDetail>(() => unitAddress.value, { lazy: true, server: false, immediate: false, watch: false });
// The repositories tab reads the same answer under the same key, of the node the address chooses.
const listed = useFetch<RepositoryView[]>("/api/repositories", {
  key: computed(() => `repositories:${agentScope.value?.key ?? "all"}`),
  query: computed(() => agentScope.value?.params ?? {}),
  lazy: true,
  server: false,
  immediate: !forUnit
});
// The nodes the agency places jobs on; one the repository names that takes none now still stands as its own choice.
const nodesRead = useFetch<WorkNodeView[]>("/api/work-nodes", { key: "work-nodes", lazy: true, server: false, immediate: !forUnit });
const providersRead = forUnit ? null : useProviders();
const repositories = computed<RepositoryView[] | null>(() => (forUnit ? (unitDetail.data.value ? [unitDetail.data.value.repository] : null) : (listed.data.value ?? null)));
const nodes = computed<WorkNodeView[] | null>(() => (forUnit ? (unitDetail.data.value?.nodes ?? null) : (nodesRead.data.value ?? null)));
const providers = computed<ProviderView[] | null>(() => (forUnit ? (unitDetail.data.value?.providers ?? null) : (providersRead?.data.value ?? null)));
const models = useProviderModels(forUnit ? (provider) => `${unitAddress.value}/models/${encodeURIComponent(provider)}` : undefined);

async function refresh(): Promise<void> {
  await (forUnit ? unitDetail.refresh() : listed.refresh());
}

const adding = computed(() => props.name === null);
const held = computed<RepositoryView | null>(() => (props.name === null ? null : (repositories.value?.find((one) => one.name === props.name) ?? null)));
// Every setting a repository's sampling may hold, as the agency answers them: this repository's, or for a new one any
// repository's, since the settings are the engine's and not the repository's.
const samplingSettings = computed<GenerationSetting[]>(() => held.value?.samplingSettings ?? repositories.value?.[0]?.samplingSettings ?? []);
const failed = ref(false);

interface RepositoryForm {
  name: string;
  label: string;
  path: string;
  node: string;
  umbrella: boolean;
  prefixDocuments: string[];
  preamble: string;
  rules: string;
  devCommand: string;
  pinProvider: string;
  pinModel: string;
  downgradeHeal: boolean;
  // The checkouts on the work nodes: a node and the path it is kept at, empty for the agency's own place; one already
  // standing is kept as the agency holds it.
  nodeCheckouts: { nodeName: string; path: string; kept: boolean }[];
  // Each sampling setting's box as text, empty for the engine's own.
  sampling: Record<string, string>;
}

function emptyForm(): RepositoryForm {
  return {
    name: "",
    label: "",
    path: "",
    node: HERE,
    umbrella: false,
    prefixDocuments: [],
    preamble: "",
    rules: "",
    devCommand: "",
    pinProvider: ROLE_ORDER,
    pinModel: "",
    downgradeHeal: DEFAULT_DOWNGRADE_HEAL,
    nodeCheckouts: [],
    sampling: settingsDraft(samplingSettings.value, {})
  };
}

function formOf(repository: RepositoryView): RepositoryForm {
  return {
    name: repository.name,
    label: repository.ownLabel ?? "",
    path: repository.path,
    node: repository.nodeName ?? HERE,
    umbrella: repository.umbrella,
    prefixDocuments: [...repository.prefixDocuments],
    preamble: repository.preamble ?? "",
    rules: repository.rules ?? "",
    devCommand: repository.devCommand ?? "",
    pinProvider: repository.pin?.provider ?? ROLE_ORDER,
    pinModel: repository.pin?.model ?? "",
    downgradeHeal: repository.downgradeHeal,
    nodeCheckouts: repository.checkouts.filter((one) => one.kind === "node" && one.nodeName !== null).map((one) => ({ nodeName: one.nodeName ?? "", path: one.path, kept: true })),
    sampling: settingsDraft(repository.samplingSettings, repository.sampling)
  };
}

const form = ref<RepositoryForm>(emptyForm());
// The repository as the agency holds it now, which a save is read against.
const saved = computed<RepositoryForm>(() => (held.value === null ? emptyForm() : formOf(held.value)));
const addingPrefix = ref("");
const busy = ref(false);
const refusal = ref<{ field: string | null; text: string } | null>(null);

// The form is filled once the repository it edits, or for a new one the list its sampling settings come from, has
// been read; the sampling boxes are read as the values they send.
const changes = useOpenedWith(() => ({ ...form.value, sampling: generationMeaning(form.value.sampling) }), {
  open,
  ready: () => (adding.value ? (repositories.value ?? null) !== null : held.value !== null)
});
const tab = ref("basic");
const tabs = computed(() => [
  { value: "basic", label: t("common.label.tab_basic"), fields: ["name", "label", "path", "umbrella"] },
  { value: "nodes", label: t("common.label.tab_nodes"), fields: ["nodeName", "nodeCheckouts", "devCommand"] },
  { value: "documents", label: t("common.label.tab_documents"), fields: ["prefixDocuments", "preamble", "rules"] },
  { value: "model", label: t("common.label.tab_model"), fields: ["pin", "sampling", "sampling-setting", "downgradeHeal"] }
]);
// A refusal naming one sampling setting is the model tab's.
const refused = computed(() => {
  const field = refusal.value?.field;

  if (typeof field !== "string") return [];

  return [FIELDS.includes(field) ? field : "sampling-setting"];
});
const complete = computed(() => form.value.name.trim() !== "" && (form.value.pinProvider === ROLE_ORDER || form.value.pinModel !== ""));

const FIELDS = ["name", "label", "path", "umbrella", "nodeName", "nodeCheckouts", "prefixDocuments", "preamble", "rules", "devCommand", "pin", "sampling", "downgradeHeal"];

function errorAt(place: string): string | undefined {
  if (refusal.value === null) return undefined;

  const field = refusal.value.field;
  // A refusal naming one sampling setting stands under that setting's own box.
  const named = field !== null && samplingSettings.value.some((one) => one.name === field) ? "sampling-setting" : field;

  return (named !== null && (FIELDS.includes(named) || named === "sampling-setting") ? named : "form") === place ? refusal.value.text : undefined;
}

function nodeLabel(name: string): string {
  return nodes.value?.find((node) => node.name === name)?.label ?? name;
}

// A checkout is added only for a repository on this machine that is no umbrella.
const checkoutClosed = computed(() => form.value.node !== HERE || form.value.umbrella);

const nodeCheckoutsHelp = computed(() => {
  if (form.value.umbrella) return t("agents.message.umbrella_no_node_checkouts");

  return form.value.node === HERE ? undefined : t("agents.message.node_checkouts_need_here");
});

// The add row's fields stand in fields of their own, which cut off the node checkouts field's error: they keep its red
// edge, and its sentence stays under the group.
const checkoutFault = computed(() => errorAt("nodeCheckouts") !== undefined);

const nodeItems = computed(() => {
  const items = [{ label: t("agents.label.this_machine"), value: HERE }, ...(nodes.value ?? []).map((node) => ({ label: node.label, value: node.name, description: node.kind }))];

  return items.some((one) => one.value === form.value.node) ? items : [...items, { label: form.value.node, value: form.value.node }];
});

// A node checkout is added on a node that takes jobs and holds none of this repository's yet.
const addingCheckout = ref<{ node: string; path: string }>({ node: "", path: "" });
const checkoutNodeItems = computed(() =>
  (nodes.value ?? []).filter((node) => !form.value.nodeCheckouts.some((one) => one.nodeName === node.name)).map((node) => ({ label: node.label, value: node.name, description: node.kind }))
);

function addNodeCheckout(): void {
  const node = addingCheckout.value.node;

  if (node === "" || form.value.nodeCheckouts.some((one) => one.nodeName === node)) return;

  form.value.nodeCheckouts = [...form.value.nodeCheckouts, { nodeName: node, path: addingCheckout.value.path.trim(), kept: false }];
  addingCheckout.value = { node: "", path: "" };
}

function dropNodeCheckout(node: string): void {
  form.value.nodeCheckouts = form.value.nodeCheckouts.filter((one) => one.nodeName !== node);
}

const samplingShown = computed(() => samplingSettings.value.length > 0 && form.value.pinProvider !== ROLE_ORDER && providers.value?.find((one) => one.name === form.value.pinProvider)?.registered === true);

function samplingRefusal(field: string): string {
  return refusal.value?.field === field ? refusal.value.text : "";
}

const pinProviderItems = computed(() => [
  { label: t("agents.label.role_order"), value: ROLE_ORDER },
  ...(providers.value ?? [])
    .filter((one) => one.lines.length === 0 || one.lines.includes(JOB_LINE) || one.name === form.value.pinProvider)
    .map((one) => ({ label: one.label, value: one.name, ...(one.reason === null ? {} : { description: one.reason }) }))
]);

const pinModels = computed(() => models.stateOf(form.value.pinProvider === ROLE_ORDER ? "" : form.value.pinProvider).value);
const pinModelItems = computed(() => {
  const items = (pinModels.value.view?.models ?? []).map((one) => ({ label: one.id, value: one.id, ...(one.inService === false ? { description: t("agents.label.model_superseded") } : {}) }));

  return form.value.pinModel === "" || items.some((one) => one.value === form.value.pinModel) ? items : [{ label: form.value.pinModel, value: form.value.pinModel }, ...items];
});

watch(() => form.value.pinProvider, (provider) => {
  if (provider !== ROLE_ORDER) void models.read(provider, (error) => failureText(error, t("agents.error.provider_models_read_failed")));
}, { immediate: true });

function addPrefix(): void {
  const path = addingPrefix.value.trim();

  if (path === "") return;

  form.value.prefixDocuments = [...form.value.prefixDocuments, path];
  addingPrefix.value = "";
}

// A prefix document as its list stands it: the path, and a key that lasts while it moves. The same path may stand
// twice, and equal paths are one document to the order, so a path's key counts the equal ones above it.
interface PrefixItem {
  path: string;
  key: string;
}

const prefixItems = computed<PrefixItem[]>(() => {
  const seen = new Map<string, number>();

  return form.value.prefixDocuments.map((path) => {
    const nth = seen.get(path) ?? 0;

    seen.set(path, nth + 1);

    return { path, key: `${nth}:${path}` };
  });
});

// The list's items are the documents in their order, so a move's places are the documents' own.
function movePrefix(from: number, to: number): void {
  form.value.prefixDocuments = movedOrder(form.value.prefixDocuments, from, to);
}

function dropPrefix(at: number): void {
  form.value.prefixDocuments = form.value.prefixDocuments.filter((_, index) => index !== at);
}

// Every opening starts from what the agency holds now.
function load(): void {
  form.value = held.value === null ? emptyForm() : formOf(held.value);
  addingPrefix.value = "";
  addingCheckout.value = { node: "", path: "" };
  refusal.value = null;
}

// Every opening and closing is counted, so a read knows whether the opening it was made for still stands.
let reads = 0;

watch(open, async (now) => {
  const read = ++reads;

  if (!now) return;

  load();
  tab.value = "basic";
  failed.value = false;
  await refresh();
  // A read that lands once the dialog has closed, or has opened again, belongs to no form standing now (docs/web.md,
  // 「Forms」).
  if (read !== reads) return;

  failed.value = !adding.value && held.value === null;

  // A form nobody has changed takes what was read; one being written keeps what was written, read against what it
  // opened with.
  if (!changes.dirty.value) {
    load();
    await changes.take();
  }
}, { immediate: true });

// What a save sends: a new repository every field it holds, an edited one the fields that differ, an emptied text as
// none.
function body(): Record<string, unknown> {
  const now = form.value;
  const before = saved.value;
  const changed = (key: keyof RepositoryForm): boolean => adding.value || !sameValue(now[key], before[key]);
  const textOrNone = (text: string): string | null => (text.trim() === "" ? null : text);
  const sent: Record<string, unknown> = {};

  if (adding.value) sent.name = now.name.trim();
  // Added at a node of the organisation screen, the row is filed under its unit or the reader's account; the agency judges the heading.
  if (adding.value && agentScope.value?.ownerUnit !== undefined) sent.ownerUnit = agentScope.value.ownerUnit;
  if (adding.value && agentScope.value?.ownerAccount !== undefined) sent.ownerAccount = agentScope.value.ownerAccount;
  if (changed("label") && (!adding.value || now.label.trim() !== "")) sent.label = textOrNone(now.label.trim());
  if (changed("path") && now.path.trim() !== "") sent.path = now.path.trim();
  if (changed("node")) sent.nodeName = now.node === HERE ? null : now.node;
  if (changed("umbrella")) sent.umbrella = now.umbrella;
  if (changed("prefixDocuments")) sent.prefixDocuments = now.prefixDocuments;
  if (changed("preamble") && (!adding.value || now.preamble.trim() !== "")) sent.preamble = textOrNone(now.preamble);
  if (changed("rules") && (!adding.value || now.rules.trim() !== "")) sent.rules = textOrNone(now.rules.trim());
  if (changed("devCommand") && (!adding.value || now.devCommand.trim() !== "")) sent.devCommand = textOrNone(now.devCommand.trim());
  if (changed("pinProvider") || changed("pinModel")) sent.pin = now.pinProvider === ROLE_ORDER ? null : { provider: now.pinProvider, model: now.pinModel };
  if (changed("downgradeHeal")) sent.downgradeHeal = now.downgradeHeal;
  if (!adding.value && changed("nodeCheckouts")) {
    sent.nodeCheckouts = now.nodeCheckouts.map((one): NodeCheckoutAsk => ({ nodeName: one.nodeName, path: one.kept || one.path === "" ? null : one.path }));
  }
  if (samplingShown.value) {
    const sampling = generationChange(now.sampling, adding.value ? {} : (held.value?.sampling ?? {}));

    if (Object.keys(sampling).length > 0) sent.sampling = sampling;
  }

  return sent;
}

async function save(): Promise<void> {
  busy.value = true;
  refusal.value = null;

  try {
    const answered = adding.value
      ? await $fetch<RepositoryView>("/api/repositories", { method: "POST", body: body() })
      : await $fetch<RepositoryView>(forUnit ? unitAddress.value : `/api/repositories/${encodeURIComponent(form.value.name)}`, { method: "PATCH", body: body() });

    open.value = false;
    emit("saved", answered);
    await refresh();
  } catch (failure) {
    refusal.value = refusalOf(t, failure);
  } finally {
    busy.value = false;
  }
}
</script>
