<template>
  <!-- A table of machines, read-only (docs/web.md, 「System and organisation」, the people tab): the machine's name with
       the marks it carries, whether it is connected and how, and, where the rows are of several people, the person each
       is of in front. -->
  <SettingsTable :data="rows" :columns="columns" :row-key="(row: MachineRow) => `${row.person?.user ?? ''}:${row.name}`" fit>
    <template #person-cell="{ row }">
      <span :class="CELL_TEXT" class="justify-start ps-4"><span class="min-w-0 truncate text-sm text-highlighted">{{ row.original.person?.name }}</span></span>
    </template>
    <template #machine-cell="{ row }">
      <span :class="CELL_TEXT" class="flex-row flex-wrap items-center justify-start gap-2 ps-4">
        <span v-if="row.original.label !== null" class="min-w-0 truncate text-sm font-medium text-highlighted" :title="row.original.name">{{ row.original.label }}</span>
        <code v-else class="min-w-0 truncate text-sm">{{ row.original.name }}</code>
        <UBadge v-if="row.original.own" color="neutral" variant="subtle" :label="$t('organization.status.own_node')" />
        <UBadge v-if="row.original.coOwned" color="neutral" variant="subtle" :label="$t('machines.label.co_owned')" />
        <UBadge v-if="row.original.default" color="primary" variant="subtle" :label="$t('machines.label.default_node')" />
      </span>
    </template>
    <template #state-cell="{ row }">
      <span :class="CELL_TEXT">
        <UBadge :color="row.original.attached ? 'success' : 'warning'" variant="subtle" :label="stateOf(row.original)" />
      </span>
    </template>
    <template #kind-cell="{ row }">
      <span :class="CELL_TEXT"><span class="truncate text-sm text-toned">{{ row.original.kind === null ? "" : $t(row.original.kind === "desktop" ? "machines.label.desktop" : "machines.label.installed") }}</span></span>
    </template>
  </SettingsTable>
</template>

<script setup lang="ts">
import { CELL_TEXT } from "~/domain/settings-cells";

import type { SettingsColumn } from "~/domain/settings-columns";
import type { PersonMachineRow, UnitMachineRow } from "#shared/person-machine";

type MachineRow = PersonMachineRow & Partial<Pick<UnitMachineRow, "person">>;

const props = withDefaults(defineProps<{ rows: MachineRow[]; withPerson?: boolean }>(), { withPerson: false });

const { t } = useI18n();

const columns = computed<SettingsColumn<MachineRow>[]>(() => [
  ...(props.withPerson ? [{ id: "person", header: t("organization.label.unit_machines_person") }] : []),
  { id: "machine", header: t("machines.label.name") },
  { id: "state", header: t("machines.label.state") },
  { id: "kind", header: t("machines.label.kind"), fold: 1 }
]);

// A connection agency holds no record of yet is the one being confirmed while it is attached.
function stateOf(row: PersonMachineRow): string {
  if (!row.attached) return t("machines.status.waiting");

  return t(row.pending ? "machines.status.settling" : "machines.status.attached");
}
</script>
