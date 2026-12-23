<template>
  <!-- The logins and keys runs go out on at one node (docs/web.md, the supply sections): the reader's own, a unit's or
       the platform's, one table of one read. A row's switch writes at once and its button opens its settings; a row the
       reader may not change keeps both, disabled, beside why. A read refused as forbidden draws nothing. -->
  <div v-if="!withheld" ref="box" class="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-4" data-supply-credentials>
    <SettingsList
      :stacked="stacked"
      :rows="table?.rows ?? null"
      :columns="columns"
      :row-key="(row: SupplyRow) => row.reference"
      :fields="fields"
      :empty="$t('supply.label.credentials_none')"
      :loading-label="$t('supply.status.loading')"
      :failure="table === null ? failure : ''"
      :reading="reading"
      @retry="void read()"
    >
      <template #title="{ row }"><span class="break-words" :data-supply-row="row.reference">{{ nameOf(row) }}</span></template>
      <template #sub="{ row }">
        <span class="flex min-w-0 flex-wrap items-center gap-x-2">
          <span>{{ kindOf(row) }}</span>
          <span>{{ providerWord($t, row.provider) }}</span>
          <span>{{ credentialOwner($t, row) }}</span>
          <span :class="stateOf(row).tone" data-supply-state>{{ stateOf(row).label }}</span>
          <span v-if="closedReason(row) !== ''" data-supply-closed>{{ closedReason(row) }}</span>
          <span v-if="openRequestsOf(row) !== ''" data-supply-open-requests>{{ openRequestsOf(row) }}</span>
        </span>
        <UsageFigures v-for="group in groupsOf(row)" :key="group.id" class="mt-1" :group="group" :now="now" />
      </template>

      <template #name-cell="{ row }"><span class="break-words font-medium text-highlighted" :data-supply-row="row.original.reference">{{ nameOf(row.original) }}</span></template>
      <template #kind-cell="{ row }">{{ kindOf(row.original) }}</template>
      <template #provider-cell="{ row }">{{ providerWord($t, row.original.provider) }}</template>
      <template #owner-cell="{ row }">{{ credentialOwner($t, row.original) }}</template>
      <template #state-cell="{ row }">
        <span class="flex flex-col">
          <span :class="stateOf(row.original).tone" data-supply-state>{{ stateOf(row.original).label }}</span>
          <span v-if="closedReason(row.original) !== ''" class="text-muted" data-supply-closed>{{ closedReason(row.original) }}</span>
          <span v-if="openRequestsOf(row.original) !== ''" class="text-muted" data-supply-open-requests>{{ openRequestsOf(row.original) }}</span>
        </span>
      </template>
      <template #usage-cell="{ row }">
        <!-- The figures size themselves by their box, so the cell hands them a width of its own. -->
        <div v-if="groupsOf(row.original).length > 0" class="w-56">
          <UsageFigures v-for="group in groupsOf(row.original)" :key="group.id" :group="group" :now="now" />
        </div>
      </template>

      <template #actions="{ row }">
        <!-- One tooltip, on the wrapper, since a disabled button takes no pointer: a locked row's says why. -->
        <UTooltip :text="lockedWhy(row) || $t('supply.aria.row_settings', { name: nameOf(row) })">
          <span class="inline-flex">
            <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-settings-outline" :aria-label="$t('supply.aria.row_settings', { name: nameOf(row) })" :disabled="row.edits.length === 0 || signingIn" data-supply-settings @click="rowBox?.start(row)" />
          </span>
        </UTooltip>
        <UTooltip :text="switchWhy(row)" :disabled="switchWhy(row) === ''">
          <span class="inline-flex">
            <USwitch :model-value="row.enabled" :loading="switching === row.reference" :disabled="!row.edits.includes('switch') || switching !== ''" :aria-label="$t('supply.aria.row_switch', { name: nameOf(row) })" data-supply-switch @update:model-value="(on: boolean) => void flip(row, on)" />
          </span>
        </UTooltip>
      </template>
    </SettingsList>

    <!-- Where neither kind can be added the add stands disabled, so why is said here. -->
    <p v-if="addRefusal !== ''" class="break-keep text-sm text-muted" data-supply-add-refusal>{{ addRefusal }}</p>
    <p v-if="table !== null && failure !== ''" role="alert" class="break-words text-sm text-error" data-supply-failure>{{ failure }}</p>

    <template v-if="table !== null">
      <SupplyAddDialog ref="addBox" :node="props.node" :table="table" @saved="void read()" @sign-in="void signInBox?.start(null)" />
      <SupplyRowDialog ref="rowBox" :rows="table.rows" @saved="void read()" @sign-in="(row: SupplyRow) => void signInBox?.start(row)" />
      <SupplySignIn ref="signInBox" :rows="table.rows" @saved="void read()" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { credentialOwner, credentialReason, credentialState, openRequestsText, providerWord } from "~/domain/credentials";
import { ADD_REFUSALS, supplyName, supplyNumbers, switchRequest } from "~/domain/supply-credentials";
import { accountGroup, platformGroups, providerGroups, usageGroups } from "~/domain/usage";
import { useUsageRead } from "~/domain/usage-read";

import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { UsageGroup } from "~/domain/usage";
import type { SupplyRow, SupplyTable } from "#shared/supply-credentials";

interface Props {
  // Where the table stands: the reader's own node, the platform's or a unit's.
  node: "me" | "platform" | number;
}

const props = defineProps<Props>();

const { t } = useI18n();
const { usage, now } = useUsageRead();

const table = ref<SupplyTable | null>(null);
const failure = ref("");
const reading = ref(false);
// Whether the reader holds no part of the node's supply, so the table stands for nobody.
const withheld = ref(false);
// The row whose switch is being written.
const switching = ref("");

// The six columns and a row's two presses need this much; a narrower box stands the rows two-line.
const TABLE_ROOM = 900;
const box = useTemplateRef<HTMLElement>("box");
const stacked = ref(false);
const sized = import.meta.client ? new ResizeObserver(([entry]) => (stacked.value = (entry?.contentRect.width ?? TABLE_ROOM) < TABLE_ROOM)) : null;

watch(box, (element) => {
  sized?.disconnect();
  if (element) sized?.observe(element);
});
onBeforeUnmount(() => sized?.disconnect());

const addBox = useTemplateRef<{ start: () => void }>("addBox");
const rowBox = useTemplateRef<{ start: (row: SupplyRow) => void }>("rowBox");
const signInBox = useTemplateRef<{ busy: boolean; start: (row: SupplyRow | null) => Promise<void> }>("signInBox");
const signingIn = computed<boolean>(() => signInBox.value?.busy === true);

// A failure stands until a read or a write goes through; a read that fails keeps the rows read before.
async function read(): Promise<void> {
  reading.value = true;
  try {
    table.value = await $fetch<SupplyTable>("/api/supply/credentials", { query: { node: String(props.node) } });
    failure.value = "";
    withheld.value = false;
  } catch (error) {
    withheld.value = (error as { statusCode?: number }).statusCode === 403;
    failure.value = failureText(error, t("supply.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

watch(
  () => props.node,
  () => {
    table.value = null;
    void read();
  }
);

onMounted(() => void read());

const numbers = computed(() => supplyNumbers(table.value?.rows ?? []));
const nameOf = (row: SupplyRow): string => supplyName(t, row, numbers.value);
const kindOf = (row: SupplyRow): string => t(row.kind === "login" ? "supply.label.kind_login" : "supply.label.kind_api_key");
const stateOf = (row: SupplyRow) => credentialState(t, row, now.value);
const closedReason = (row: SupplyRow): string => (row.state === "open" && row.closed ? (credentialReason(t, row) ?? "") : "");
const openRequestsOf = (row: SupplyRow): string => openRequestsText(t, row.openRequests);

// What is left: an account row's own group, a provider's key the provider's groups no account row carries; a gateway
// key is counted nowhere of its own.
function groupsOf(row: SupplyRow): UsageGroup[] {
  const platform = platformGroups(usage.value);
  let groups: UsageGroup[] = [];

  if (row.via === "provider") {
    const listed = new Set((table.value?.rows ?? []).filter((one) => one.via !== "provider").map((one) => one.reference));

    groups = providerGroups(platform, row.provider, listed);
  } else {
    const group = accountGroup([...usageGroups(usage.value), ...platform], row.reference);

    if (group !== null) groups = [group];
  }

  return groups.filter((group) => group.windows.length > 0 || group.balance !== null);
}

const addRefusal = computed(() => {
  const adds = table.value?.adds;

  return adds && adds.login !== null && adds.key !== null ? t(ADD_REFUSALS[adds.key]) : "";
});

const LOCKED: Readonly<Record<SupplyRow["owner"], string>> = {
  unit: "supply.label.locked_unit",
  none: "supply.label.locked_platform",
  person: "supply.label.add_read_only"
};

// Why a row takes no change at all: a unit's is its head's, the platform's its administrator's, a person's own waits
// on a writable account.
const lockedWhy = (row: SupplyRow): string => (row.edits.length > 0 ? "" : t(LOCKED[row.owner]));

const switchWhy = (row: SupplyRow): string => (row.via === "provider" ? t("supply.label.switch_provider") : lockedWhy(row));

// The switch writes at once, and goes back where the write is refused.
async function flip(row: SupplyRow, on: boolean): Promise<void> {
  const request = switchRequest(row, on);

  if (request === null || switching.value !== "") return;

  switching.value = row.reference;
  failure.value = "";
  row.enabled = on;
  try {
    await $fetch(request.url, { method: request.method, body: request.body });
    await read();
  } catch (error) {
    row.enabled = !on;
    failure.value = failureText(error, t(row.kind === "login" ? "supply.error.logins_failed" : "supply.error.key_failed"));
  } finally {
    switching.value = "";
  }
}

const columns = computed<SettingsColumn<SupplyRow>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 200 },
  { id: "kind", header: t("supply.label.kind") },
  { id: "provider", header: t("supply.label.road") },
  { id: "owner", header: t("supply.label.owner"), ceiling: 140 },
  { id: "state", header: t("supply.label.state"), ceiling: 140 },
  { id: "usage", header: t("supply.label.remaining") }
]);

const fields = (row: SupplyRow): SearchField[] => [
  { label: "", text: nameOf(row), shown: true },
  { label: "", text: kindOf(row), shown: true },
  { label: "", text: providerWord(t, row.provider), shown: true },
  { label: "", text: credentialOwner(t, row), shown: true }
];

// The tab's create: one add for both kinds, standing off where neither can be added here.
defineExpose({
  addLabel: computed(() => (withheld.value ? null : t("supply.action.credential_add"))),
  addDisabled: computed(() => table.value === null || signingIn.value || (table.value.adds.login !== null && table.value.adds.key !== null)),
  openAdd: () => addBox.value?.start()
});
</script>
