<template>
  <!-- The agents tab's declarations (docs/web.md, 「System and organisation」, the agents tab): for the unit chosen in
       the tree, the company where none is, or the platform's own link, the agents it declares for its people — each person under it given one
       agent of each, carrying its settings — in the same table as a person's own agents: the agent, its role, its
       road, whether it is on, which groups of its settings its people may change of what they are given, whether it
       locks its role against the units below, and its removal. A unit that declares no agent of a role leaves the role
       to the units above and the platform, and a role a unit above locks stands as that unit declares it. Every value is
       a cell that shows it; the row's settings button opens one form of its road, its on switch, one switch for each
       group its people may change and its lock, saved at once. -->
  <SettingsGroup :title="$t('org_agents.title.declarations')" data-declarations>
    <p v-if="view === null && failure !== ''" role="alert" class="py-3 text-sm text-error">{{ failure }}</p>
    <ContentSkeleton v-else-if="view === null" :rows="3" list-class="flex flex-col divide-y divide-default" :label="$t('bmo_profile.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <SkeletonLine width="w-1/3" />
        <SkeletonBar class="ms-auto h-8 w-32 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>
    <template v-else>
      <!-- The line stands over the add press at a phone's width, beside it from a tablet's. -->
      <div class="flex min-h-12 flex-col items-end gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
        <p class="w-full min-w-0 text-sm text-muted sm:w-auto" data-declarations-note>{{ $t("org_agents.label.declarations_note") }}</p>
        <UDropdownMenu v-if="view.writable" :items="addItems" :content="{ align: 'end' }" :disabled="busy !== ''">
          <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-add" :label="$t('org_agents.action.declare')" :loading="busy === 'add'" :disabled="busy !== ''" data-declaration-add />
        </UDropdownMenu>
      </div>
      <EmptyState v-if="view.items.length === 0" class="py-3" data-declarations-empty :text="$t('org_agents.label.declarations_none')" />
      <SettingsTable v-else :data="view.items" fit :columns="columns" :row-key="(row: DeclarationView) => row.name" data-declarations-table>
        <template #agent-cell="{ row }">
          <span :class="CELL_TEXT" class="ps-4" :data-declaration="row.original.name">
            <span class="truncate text-sm font-medium" :class="row.original.enabled ? 'text-highlighted' : 'text-dimmed'">{{ row.original.name }}</span>
          </span>
        </template>
        <template #role-cell="{ row }">
          <span :class="CELL_TEXT"><span class="truncate text-sm text-toned">{{ row.original.roleLabel }}</span></span>
        </template>
        <template #road-cell="{ row }">
          <span :class="CELL_TEXT" class="w-full">
            <span class="truncate text-sm text-default" data-declaration-road>{{ roadLine(row.original.road, view.providers, $t("agents.label.agent_follows")) }}</span>
          </span>
        </template>
        <template #enabled-cell="{ row }">
          <span :class="CELL_TEXT">
            <span class="whitespace-nowrap text-sm" :class="row.original.enabled ? 'text-highlighted' : 'text-muted'" data-declaration-enabled>{{ row.original.enabled ? $t("agents.label.switch_on") : $t("agents.label.switch_off") }}</span>
          </span>
        </template>
        <template #editable-cell="{ row }">
          <span :class="CELL_TEXT">
            <span class="whitespace-nowrap text-sm" :class="row.original.fixed.length < DECLARATION_GROUPS.length ? 'text-highlighted' : 'text-muted'" data-declaration-editable>{{ freeLine(row.original) }}</span>
          </span>
        </template>
        <template #locked-cell="{ row }">
          <span :class="CELL_TEXT">
            <span class="whitespace-nowrap text-sm" :class="row.original.locked ? 'text-highlighted' : 'text-muted'" data-declaration-locked>{{ row.original.locked ? $t("agents.label.switch_on") : $t("agents.label.switch_off") }}</span>
          </span>
        </template>
        <!-- The row's settings button, then its removal. -->
        <template #actions-cell="{ row }">
          <span :class="CELL_TEXT" class="flex-row items-center justify-end gap-1 pe-2">
            <IconButton v-if="view.writable" size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: row.original.name })" :disabled="busy !== ''" data-row-settings @click="openRow(row.original)" />
            <UButton
              v-if="view.writable"
              size="sm"
              color="neutral"
              variant="ghost"
              icon="i-material-symbols-delete-outline"
              :aria-label="$t('org_agents.aria.declaration_remove', { name: row.original.name })"
              :loading="busy === `${row.original.name}:remove`"
              :disabled="busy !== ''"
              data-declaration-remove
              @click="void remove(row.original)"
            />
          </span>
        </template>
      </SettingsTable>
      <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-declarations-failure>{{ failure }}</p>
      <RoadDialog
        v-if="rowFor !== null"
        v-model:open="rowOpen"
        :title="rowFor.name"
        :providers="view.providers"
        :line="rowFor.line"
        :road="rowFor.road"
        :none-label="$t('agents.label.agent_follows')"
        :models-url="(provider: string) => `${base}/models/${encodeURIComponent(provider)}`"
        :switches="rowSwitches(rowFor)"
        :save="saveRow"
      />
    </template>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { DECLARATION_GROUPS } from "#shared/organisation-supply";
import { UNIT_KEY } from "~/domain/organization";
import { roadLine } from "~/domain/own-agents";
import { CELL_TEXT } from "~/domain/settings-cells";

import type { Organization } from "~/domain/organization";
import type { DeclarationGroup, DeclarationView, DeclarationsView } from "#shared/organisation-supply";
import type { OwnRoad } from "#shared/own-agents";
import type { RowChanges, RowSwitch } from "~/domain/own-agents";
import type { SettingsColumn } from "~/domain/settings-columns";

interface Props {
  // The organisation chosen; the unit read is the one the tree chooses under it, the company itself where none is.
  // None where the platform's own link is read instead.
  company?: Organization;
  // Whether the platform's own declarations are read, the administrator's.
  platform?: boolean;
}

const props = withDefaults(defineProps<Props>(), { company: undefined, platform: false });

const { t } = useI18n();
const route = useRoute();

const unit = computed(() => {
  const chosen = Number(route.query[UNIT_KEY]);

  return Number.isInteger(chosen) && chosen > 0 ? chosen : (props.company?.id ?? 0);
});
// Where the link's declarations are read and changed.
const base = computed(() => (props.platform ? "/api/organization/platform/declarations" : `/api/organization/units/${unit.value}/declarations`));
const view = ref<DeclarationsView | null>(null);
const failure = ref("");
const busy = ref("");

const columns = computed<SettingsColumn<DeclarationView>[]>(() => [
  { id: "agent", header: t("agents.label.column_agent"), ceiling: 200 },
  { id: "role", header: t("agents.label.column_role"), fold: 4 },
  { id: "road", header: t("agents.label.column_road"), ceiling: 360, fold: 3 },
  { id: "enabled", header: t("org_agents.label.column_enabled") },
  { id: "editable", header: t("org_agents.label.column_editable"), fold: 2 },
  { id: "locked", header: t("org_agents.label.delegation_lock"), fold: 1 },
  { id: "actions", header: "" }
]);

// A role a new declaration may be made of, each a press.
const addItems = computed(() => (view.value?.roles ?? []).map((role) => ({ label: role.label, onSelect: () => void add(role.name) })));

async function read(): Promise<void> {
  try {
    view.value = await $fetch<DeclarationsView>(base.value);
  } catch (error) {
    view.value = null;
    failure.value = failureText(error, t("org_agents.error.forbidden"));
  }
}

// One call, its refusal kept under the table once the table is read again.
async function act(key: string, call: () => Promise<unknown>): Promise<void> {
  busy.value = key;
  failure.value = "";
  try {
    await call();
  } catch (error) {
    failure.value = failureText(error, t("org_agents.error.bad_declaration"));
  } finally {
    busy.value = "";
  }

  await read();
}

async function add(role: string): Promise<void> {
  await act("add", () => $fetch(base.value, { method: "POST", body: { role } }));
}

async function remove(row: DeclarationView): Promise<void> {
  await act(`${row.name}:remove`, () => $fetch(`${base.value}/${encodeURIComponent(row.name)}`, { method: "DELETE" }));
}

// --- One declaration's settings ---

const rowFor = ref<DeclarationView | null>(null);
const rowOpen = ref(false);

function openRow(row: DeclarationView): void {
  rowFor.value = row;
  rowOpen.value = true;
}

// Each group's switch is keyed so, on where its people may change the group.
const FREE = "free:";

// The words each group of settings is named by.
const GROUP_LABELS: Readonly<Record<DeclarationGroup, string>> = {
  roads: "org_agents.label.group_roads",
  switch: "org_agents.label.group_switch",
  instructions: "org_agents.label.group_instructions",
  extensions: "org_agents.label.group_extensions",
  settings: "org_agents.label.group_settings"
};

// Which groups its people may change, in one word: every one, some, or none.
function freeLine(row: DeclarationView): string {
  if (row.fixed.length === 0) return t("org_agents.label.free_all");

  return row.fixed.length < DECLARATION_GROUPS.length ? t("org_agents.label.free_some") : t("org_agents.label.free_none");
}

// Its form's switches: on, one for each group under the title of the editable column, and its lock.
function rowSwitches(row: DeclarationView): RowSwitch[] {
  const group = t("org_agents.label.column_editable");

  return [
    { key: "enabled", label: t("org_agents.label.column_enabled"), value: row.enabled },
    ...DECLARATION_GROUPS.map((one) => ({ key: `${FREE}${one}`, label: t(GROUP_LABELS[one]), value: !row.fixed.includes(one), group })),
    { key: "locked", label: t("org_agents.label.delegation_lock"), description: t("org_agents.label.declaration_lock_note"), value: row.locked }
  ];
}

// What its form changed, written in one change; a refusal stays in the form. The groups held fixed go whole, read off
// what it held and the group switches that moved.
async function saveRow(changes: RowChanges): Promise<void> {
  const target = rowFor.value;

  if (target === null) return;

  const body: { road?: OwnRoad | null; enabled?: boolean; fixed?: DeclarationGroup[]; locked?: boolean } = {};
  const moved = changes.switches;

  if (moved.enabled !== undefined) body.enabled = moved.enabled;
  if (moved.locked !== undefined) body.locked = moved.locked;
  if (DECLARATION_GROUPS.some((one) => moved[`${FREE}${one}`] !== undefined)) {
    body.fixed = DECLARATION_GROUPS.filter((one) => !(moved[`${FREE}${one}`] ?? !target.fixed.includes(one)));
  }
  if (changes.road !== undefined) body.road = changes.road;
  if (Object.keys(body).length === 0) return;

  try {
    await $fetch(`${base.value}/${encodeURIComponent(target.name)}`, { method: "PATCH", body });
  } finally {
    await read();
  }
}

watch(base, () => {
  failure.value = "";
  void read();
});
onMounted(() => void read());
</script>
