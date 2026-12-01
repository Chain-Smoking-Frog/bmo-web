<template>
  <!-- The agents tab's declarations (docs/web.md, 「System and organisation」, the agents tab): for the unit chosen in
       the tree, the company where none is, or the platform's own link, the agents it declares for its people — each person under it given one
       agent of each, carrying its settings — in the same table as a person's own agents: the agent, its role, its
       road, whether it is on, whether its people may change what they are given, and its removal. A unit that
       declares no agent of a role leaves the role to the units above and the platform. Each change is saved as it is
       made, a road in its own form. -->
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
      <SettingsTable v-else :data="view.items" :columns="columns" :row-key="(row: DeclarationView) => row.name" data-declarations-table>
        <template #agent-cell="{ row }">
          <span :class="CELL_TEXT" class="ps-4" :data-declaration="row.original.name">
            <span class="truncate text-sm font-medium" :class="row.original.enabled ? 'text-highlighted' : 'text-dimmed'">{{ row.original.name }}</span>
          </span>
        </template>
        <template #role-cell="{ row }">
          <span :class="CELL_TEXT"><span class="truncate text-sm text-toned">{{ row.original.roleLabel }}</span></span>
        </template>
        <template #road-cell="{ row }">
          <button
            type="button"
            :class="CELL_BUTTON"
            :disabled="busy !== '' || !view.writable"
            :aria-label="$t('org_agents.aria.declaration_road', { name: row.original.name })"
            data-declaration-road-change
            @click="openRoad(row.original)"
          >
            <span class="truncate text-sm text-default" data-declaration-road>{{ roadLine(row.original.road, view.providers, $t("agents.label.agent_follows")) }}</span>
          </button>
        </template>
        <template #enabled-cell="{ row }">
          <span :class="CELL_TEXT">
            <USwitch
              :model-value="row.original.enabled"
              :aria-label="$t('org_agents.aria.declaration_switch', { name: row.original.name })"
              :loading="busy === `${row.original.name}:enabled`"
              :disabled="busy !== '' || !view.writable"
              data-declaration-switch
              @update:model-value="(on: boolean) => void change(row.original, 'enabled', { enabled: on })"
            />
          </span>
        </template>
        <template #editable-cell="{ row }">
          <span :class="CELL_TEXT">
            <USwitch
              :model-value="row.original.editable"
              :aria-label="$t('org_agents.aria.declaration_editable', { name: row.original.name })"
              :loading="busy === `${row.original.name}:editable`"
              :disabled="busy !== '' || !view.writable"
              data-declaration-editable
              @update:model-value="(on: boolean) => void change(row.original, 'editable', { editable: on })"
            />
          </span>
        </template>
        <template #actions-cell="{ row }">
          <span :class="CELL_TEXT" class="flex-row items-center justify-end pe-2">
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
        v-if="roadFor !== null"
        v-model:open="roadOpen"
        :title="roadFor.name"
        :providers="view.providers"
        :line="roadFor.line"
        :road="roadFor.road"
        :none-label="$t('agents.label.agent_follows')"
        :models-url="(provider: string) => `${base}/models/${encodeURIComponent(provider)}`"
        :save="saveRoad"
      />
    </template>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { UNIT_KEY } from "~/domain/organization";
import { roadLine } from "~/domain/own-agents";
import { CELL_BUTTON, CELL_TEXT } from "~/domain/settings-cells";

import type { Organization } from "~/domain/organization";
import type { DeclarationView, DeclarationsView } from "#shared/organisation-supply";
import type { OwnRoad } from "#shared/own-agents";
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
  { id: "agent", header: t("agents.label.column_agent") },
  { id: "role", header: t("agents.label.column_role") },
  { id: "road", header: t("agents.label.column_road"), ceiling: 360 },
  { id: "enabled", header: t("org_agents.label.column_enabled") },
  { id: "editable", header: t("org_agents.label.column_editable") },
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

async function change(row: DeclarationView, what: string, body: Record<string, unknown>): Promise<void> {
  await act(`${row.name}:${what}`, () => $fetch(`${base.value}/${encodeURIComponent(row.name)}`, { method: "PATCH", body }));
}

async function remove(row: DeclarationView): Promise<void> {
  await act(`${row.name}:remove`, () => $fetch(`${base.value}/${encodeURIComponent(row.name)}`, { method: "DELETE" }));
}

// --- One declaration's road ---

const roadFor = ref<DeclarationView | null>(null);
const roadOpen = ref(false);

function openRoad(row: DeclarationView): void {
  roadFor.value = row;
  roadOpen.value = true;
}

// The road written; a refusal stays in the form.
async function saveRoad(road: OwnRoad | null): Promise<void> {
  const target = roadFor.value;

  if (target === null) return;

  await $fetch(`${base.value}/${encodeURIComponent(target.name)}`, { method: "PATCH", body: { road } });
  await read();
}

watch(base, () => {
  failure.value = "";
  void read();
});
onMounted(() => void read());
</script>
