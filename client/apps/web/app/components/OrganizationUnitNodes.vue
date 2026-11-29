<template>
  <!-- The nodes the unit chosen holds (docs/web.md, 「System and organisation」, its chart's organisation nodes): read from agency
       through the console's server, one row a node with its label and its name and a mark that takes it from the
       unit, and a searched list of the node list's hub nodes that gives the one chosen; agency judges who may. -->
  <SettingsGroup :title="$t('organization.label.unit_nodes')" data-unit-nodes>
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
    <div v-if="held === null && readFailure === ''" class="flex h-14 items-center"><SkeletonBar class="h-4 w-1/3" /></div>
    <div v-else-if="held === null" class="flex min-h-14 items-center gap-2" data-unit-nodes-failed>
      <span class="min-w-0 flex-1 text-sm text-error">{{ readFailure }}</span>
      <UButton color="neutral" variant="subtle" size="sm" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="read" />
    </div>
    <SettingsRow v-else-if="held.length === 0" :label="$t('organization.label.unit_nodes_none')" />
    <SettingsRow v-for="one in held ?? []" v-else :key="one.node" :label="labelOf(one.node)" data-unit-node>
      <template v-if="labelOf(one.node) !== one.node" #description>
        <code class="text-sm">{{ one.node }}</code>
      </template>
      <IconButton
        icon="i-material-symbols-link-off"
        :label="$t('organization.action.remove_unit_node', { name: labelOf(one.node) })"
        :loading="working === `take:${one.node}`"
        :disabled="working !== null"
        data-unit-node-remove
        @click="void take(one.node)"
      />
    </SettingsRow>
    <p v-if="failure !== ''" role="alert" class="text-sm text-error" data-unit-node-refusal>{{ failure }}</p>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useNodes } from "~/domain/nodes";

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
