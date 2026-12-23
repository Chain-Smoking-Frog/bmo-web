<template>
  <!-- The reader's own roles (docs/web.md, 「Settings」, the own-roles section): the roles supplied to them, each as it
       stands, written over or off for them, with the way back to it; then the roles they made. -->
  <div class="flex min-w-0 flex-col gap-6" data-own-roles>
    <ContentSkeleton v-if="view === null && failure === ''" :rows="3" list-class="flex flex-col divide-y divide-default" :label="$t('own_roles.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-1/2" />
        </div>
        <SkeletonBar class="h-8 w-20 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <div v-else-if="view === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" @click="void read()" />
    </div>

    <template v-else>
      <p v-if="withheldLine !== null" class="text-sm text-muted" data-own-roles-withheld>{{ withheldLine }}</p>
      <p v-if="actionFailure !== ''" role="alert" class="break-words text-sm text-error" data-own-roles-failure>{{ actionFailure }}</p>

      <SettingsGroup v-if="part === 'supplied'" :title="$t('own_roles.title.supplied')" data-own-supplied-roles>
        <SettingsList
          :rows="view.roles"
          :columns="suppliedColumns"
          :row-key="(role: SuppliedRoleView) => role.name"
          :fields="suppliedFields"
          :empty="$t('own_roles.label.no_supplied')"
          :loading-label="$t('own_roles.status.loading')"
        >
          <template #title="{ row }"><span :data-own-supplied-role="row.name">{{ row.label }}</span></template>
          <template #sub="{ row }">
            <span class="block">{{ describe(row) }}</span>
            <span v-if="standing(row) !== ''" class="block text-toned" data-own-role-standing>{{ standing(row) }}</span>
          </template>
          <template #name-cell="{ row, query }"><SearchText :data-own-supplied-role="row.original.name" :text="row.original.label" :query="query" /></template>
          <template #description-cell="{ row, query }"><SearchText class="wrap-anywhere" :text="describe(row.original)" :query="query" /></template>
          <template #standing-cell="{ row }"><span v-if="standing(row.original) !== ''" data-own-role-standing>{{ standing(row.original) }}</span></template>
          <template #actions="{ row }">
            <USwitch :model-value="!row.off" :label="$t('own_roles.label.use')" :disabled="busy !== '' || offClosed(row)" :loading="busy === row.name" data-own-role-off @update:model-value="(on: boolean) => void change(row.name, { off: !on })" />
            <IconButton size="sm" icon="i-material-symbols-restart-alt" :label="$t('own_roles.aria.back', { name: row.label })" :disabled="busy !== '' || (!row.offOwn && laidFields(row.layer).length === 0)" data-own-role-back @click="void back(row)" />
            <IconButton size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: row.label })" :disabled="busy !== ''" data-row-settings @click="edit(row)" />
          </template>
        </SettingsList>
      </SettingsGroup>

      <SettingsGroup v-else :title="$t('own_roles.title.own')" data-own-made-roles>
        <p v-if="full" class="py-2 text-sm text-muted">{{ $t("own_roles.error.too_many") }}</p>
        <SettingsList
          :rows="view.own"
          :columns="ownColumns"
          :row-key="(role: MadeRoleView) => role.name"
          :fields="madeFields"
          :empty="$t('own_roles.label.no_own')"
          :loading-label="$t('own_roles.status.loading')"
        >
          <template #title="{ row }"><span :data-own-made-role="row.name">{{ row.label }}</span></template>
          <template #sub="{ row }">{{ row.description }}</template>
          <template #name-cell="{ row, query }"><SearchText :data-own-made-role="row.original.name" :text="row.original.label" :query="query" /></template>
          <template #description-cell="{ row, query }"><SearchText class="wrap-anywhere" :text="row.original.description ?? ''" :query="query" /></template>
          <template #actions="{ row }">
            <IconButton size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: row.label })" :disabled="busy !== ''" data-row-settings @click="edit(row)" />
            <IconButton size="sm" color="error" icon="i-material-symbols-delete-outline" :label="$t('own_roles.aria.remove', { name: row.label })" :disabled="busy !== ''" data-own-role-remove @click="void remove(row)" />
          </template>
        </SettingsList>
      </SettingsGroup>

      <OwnRoleDialog v-model:open="editing" :view="view" :role="chosen" :closed-line="closedLine" @saved="void read()" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { failureText } from "bmo-ui/app/domain/errors";

import { decidedLine } from "~/domain/chain-decided";
import { useConfirm } from "~/domain/confirm";
import { laidFields, LAID_FIELD_WORDS } from "#shared/own-roles";

import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { MadeRoleView, OwnRoleChange, OwnRolesView, SuppliedRoleView } from "#shared/own-roles";

interface Props {
  // Which of the reader's role tabs is open: those supplied to them, or those they made.
  part: "supplied" | "made";
}

const props = defineProps<Props>();

const { t } = useI18n();
const askFirst = useConfirm();

const view = ref<OwnRolesView | null>(null);
const failure = ref("");
const actionFailure = ref("");
const busy = ref("");
const editing = ref(false);
const chosen = ref<SuppliedRoleView | MadeRoleView | null>(null);

async function read(): Promise<void> {
  failure.value = "";
  try {
    view.value = await $fetch<OwnRolesView>("/api/account/own-roles");
  } catch (error) {
    view.value = null;
    failure.value = failureText(error, t("own_roles.error.read_failed"));
  }
}

const withheldLine = computed(() => {
  const change = view.value?.change;

  if (change === undefined || change.allowed) return null;

  return t("own_roles.label.withheld", { decided: decidedLine(t, change.decided) ?? t("org_agents.label.decided_unit") });
});

const lockedLine = (role: SuppliedRoleView): string | null => (role.locked === null ? null : t("own_roles.label.locked", { decided: decidedLine(t, role.locked) }));

const closedLine = computed(() => {
  const role = chosen.value;

  return withheldLine.value ?? (role !== null && "layer" in role ? lockedLine(role) : null);
});

// What stands over a supplied role for the reader, said in one line.
function standing(role: SuppliedRoleView): string {
  const written = laidFields(role.layer);

  return [
    ...(written.length === 0 ? [] : [t("own_roles.label.overwritten", { fields: written.map((field) => t(LAID_FIELD_WORDS[field])).join(", ") })]),
    ...(role.offBy === null ? [] : [`${t("own_agents.label.role_off")} · ${decidedLine(t, role.offBy)}`]),
    ...(role.locked === null ? [] : [lockedLine(role)!]),
    ...(role.needed ? [t("own_roles.label.needed")] : [])
  ].join(" · ");
}

const describe = (role: SuppliedRoleView): string => role.layer?.description ?? role.description ?? "";

const suppliedColumns = computed<SettingsColumn<SuppliedRoleView>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 200 },
  { id: "description", header: t("common.label.description"), ceiling: 320 },
  { id: "standing", header: t("own_roles.label.standing"), ceiling: 240 }
]);
const ownColumns = computed<SettingsColumn<MadeRoleView>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 240 },
  { id: "description", header: t("common.label.description"), ceiling: 360 }
]);
const suppliedFields = (role: SuppliedRoleView): SearchField[] => [
  { label: "", text: role.label, shown: true },
  { label: "", text: describe(role), shown: true }
];
const madeFields = (role: MadeRoleView): SearchField[] => [
  { label: "", text: role.label, shown: true },
  { label: "", text: role.description ?? "", shown: true }
];

// Its switch is the reader's to press only where nothing above decided it and their jobs can do without the role.
const offClosed = (role: SuppliedRoleView): boolean => withheldLine.value !== null || role.locked !== null || role.offBy !== null || (role.needed && !role.off);

async function act(name: string, request: () => Promise<unknown>): Promise<void> {
  busy.value = name;
  actionFailure.value = "";
  try {
    await request();
  } catch (error) {
    actionFailure.value = failureText(error, t("common.error.save_failed"));
  }
  await read();
  busy.value = "";
}

const at = (name: string): string => `/api/account/own-roles/${encodeURIComponent(name)}`;

const change = (name: string, body: OwnRoleChange) => act(name, () => $fetch(at(name), { method: "PATCH", body }));

async function back(role: SuppliedRoleView): Promise<void> {
  if (!(await askFirst({ title: t("own_roles.message.back_confirm"), item: role.label, effect: t("own_roles.message.back_effect"), confirm: t("own_roles.action.back") }))) return;

  await act(role.name, () => $fetch(at(role.name), { method: "DELETE" }));
}

async function remove(role: MadeRoleView): Promise<void> {
  if (!(await askFirst({ title: t("own_roles.message.remove_confirm"), item: role.label, effect: t("own_roles.message.remove_effect"), confirm: t("common.action.delete") }))) return;

  await act(role.name, () => $fetch(at(role.name), { method: "DELETE" }));
}

function edit(role: SuppliedRoleView | MadeRoleView | null): void {
  chosen.value = role;
  editing.value = true;
}

const full = computed(() => view.value !== null && view.value.own.length >= view.value.most);

onMounted(read);

// The tab row's add names this section's add by its word and opens it.
defineExpose({
  addLabel: computed(() => (props.part !== "made" || view.value === null ? null : t("agents.title.role_add"))),
  addDisabled: computed(() => view.value === null || !view.value.change.allowed || full.value),
  openAdd: () => edit(null)
});
</script>
