<template>
  <!-- The nodes the unit chosen holds (docs/web.md, 「System and organisation」, its chart's organisation nodes): read from agency
       through the console's server, one row a node with its label and its name and a mark that takes it from the
       unit, and a searched list of the node list's hub nodes that gives the one chosen; agency judges who may. -->
  <SettingsGroup data-unit-nodes>
    <template #aside>
      <ChoiceSelect
        :model-value="undefined"
        :items="choices"
        value-key="value"
        icon="i-material-symbols-add"
        size="sm"
        :placeholder="$t('organization.action.add_unit_node')"
        :disabled="held === null || working !== null"
        class="w-56 min-w-0 shrink"
        :ui="{ placeholder: 'text-default' }"
        :loading="working === 'add'"
        data-unit-node-add
        @update:model-value="(node: unknown) => node && give(String(node))"
      />
    </template>
    <SettingsList
      :rows="held"
      :columns="columns"
      :row-key="(one: UnitNode) => one.node"
      :fields="fields"
      :empty="$t('organization.label.unit_nodes_none')"
      :loading-label="$t('organization.status.unit_nodes_loading')"
      :failure="held === null ? readFailure : ''"
      :reading="reading"
      data-unit-nodes-list
      @retry="read"
    >
      <template #title="{ row }"><span data-unit-node>{{ labelOf(row.node) }}</span></template>
      <template #sub="{ row }"><code v-if="labelOf(row.node) !== row.node">{{ row.node }}</code></template>
      <template #name-cell="{ row, query }"><SearchText data-unit-node :text="labelOf(row.original.node)" :query="query" /></template>
      <template #node-cell="{ row, query }"><SearchText class="font-mono" :text="row.original.node" :query="query" /></template>
      <template #actions="{ row }">
        <IconButton
          icon="i-material-symbols-link-off"
          :label="$t('organization.action.remove_unit_node', { name: labelOf(row.node) })"
          :loading="working === `take:${row.node}`"
          :disabled="working !== null"
          data-unit-node-remove
          @click="void take(row.node)"
        />
      </template>
    </SettingsList>
    <p v-if="failure !== ''" role="alert" class="text-sm text-error" data-unit-node-refusal>{{ failure }}</p>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useNodes } from "~/domain/nodes";

import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";

interface Props {
  // The unit whose nodes stand here.
  unit: number;
}

interface UnitNode {
  node: string;
  setAt: number | null;
}

const props = defineProps<Props>();

const { t } = useI18n();
const { nodes } = useNodes();

// The nodes the unit holds, null until first read; a read's failure, and a change's refusal, said in their places.
const held = ref<UnitNode[] | null>(null);
const readFailure = ref("");
const failure = ref("");
const reading = ref(false);
// Which change is under way, so the control that asked for it spins until it is done.
const working = ref<string | null>(null);

function path(): string {
  return `/api/organization/units/${props.unit}/nodes`;
}

// A node by its label in the node list, by its name where the list does not hold it.
function labelOf(name: string): string {
  return nodes.value.find((one) => one.name === name)?.label || name;
}

const columns = computed<SettingsColumn<UnitNode>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 240 },
  { id: "node", header: t("organization.label.node_name"), ceiling: 240 }
]);

const fields = (one: UnitNode): SearchField[] => [
  { label: "", text: labelOf(one.node), shown: true },
  { label: "", text: one.node, shown: true }
];

// The node list's hub nodes the unit does not hold, each by its label.
const choices = computed(() => {
  const holds = new Set((held.value ?? []).map((one) => one.node));

  return nodes.value.filter((one) => one.kind === "hub" && !holds.has(one.name)).map((one) => ({ label: one.label || one.name, value: one.name }));
});

async function read(): Promise<void> {
  const unit = props.unit;

  reading.value = true;
  try {
    const read = await $fetch<UnitNode[]>(path());

    if (unit === props.unit) {
      held.value = read;
      readFailure.value = "";
    }
  } catch (error) {
    if (unit === props.unit) readFailure.value = failureText(error, t("organization.error.unit_nodes_failed"));
  } finally {
    reading.value = false;
  }
}

// A change made at once, the list read again after it so it says what agency holds; a refusal said under the list.
async function change(what: string, work: () => Promise<unknown>): Promise<void> {
  working.value = what;
  failure.value = "";
  try {
    await work();
    await read();
  } catch (error) {
    failure.value = failureText(error, t("organization.error.failed"));
  } finally {
    working.value = null;
  }
}

function give(node: string): void {
  void change("add", () => $fetch(`${path()}/${encodeURIComponent(node)}`, { method: "PUT" }));
}

async function take(node: string): Promise<void> {
  await change(`take:${node}`, () => $fetch(`${path()}/${encodeURIComponent(node)}`, { method: "DELETE" }));
}

// Every unit chosen starts from what agency holds for it.
watch(
  () => props.unit,
  () => {
    held.value = null;
    readFailure.value = "";
    failure.value = "";
    void read();
  },
  { immediate: true }
);
</script>
