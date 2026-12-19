<template>
  <!-- The checks run when a coder says the work is done (docs/web.md, 「Pipeline screen」, the checks tab; the
       pipeline's docs/api.md, 「Work checks」): one row each by name, with its command, the repositories it is for, how
       often it runs and a switch that turns it on or off; a narrow screen leaves out the middle columns. The row's settings button opens its dialog; its removal
       stands in the row's more-menu and is asked first. -->
  <section class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto" :aria-label="$t('pipelines.label.tab_checks')" data-work-checks>
    <DataTableSkeleton v-if="!view && !error" layout="own" :headers="tableHeaders(columns)" :rows="6" :label="$t('pipelines.status.checks_loading')" />
    <ReadFailure v-else-if="error && !view" class="mx-4 my-4 w-auto" :failure="readFailure" :message="failureText(error, $t('pipelines.error.checks_failed'))" :reading="status === 'pending'" @retry="refresh()" />
    <EmptyState v-else-if="view && view.checks.length === 0" class="px-4 py-3" :text="$t('pipelines.status.no_checks')" />

    <SettingsTable v-if="view && view.checks.length > 0" fit :data="view.checks" :columns="columns" :row-key="(row: WorkCheck) => row.name">
      <template #check-cell="{ row }">
        <span :class="CELL_TEXT" class="ps-4">
          <span class="flex flex-col">
            <span class="truncate text-sm font-medium text-highlighted" data-work-check-label>{{ row.original.label }}</span>
            <span class="truncate font-mono text-sm text-muted">{{ row.original.name }}</span>
          </span>
        </span>
      </template>

      <template #command-cell="{ row }">
        <span :class="CELL_TEXT" class="w-full">
          <span class="max-w-full truncate font-mono text-sm text-highlighted">{{ firstLine(row.original.command) }}</span>
        </span>
      </template>

      <template #repositories-cell="{ row }">
        <span :class="CELL_TEXT" class="w-full">
          <span v-if="row.original.repositories.length === 0" class="text-sm text-muted">{{ $t("pipelines.label.check_every_repository") }}</span>
          <span v-else class="max-w-full truncate font-mono text-sm text-highlighted">{{ row.original.repositories.join(" · ") }}</span>
        </span>
      </template>

      <template #runs-cell="{ row }">
        <span :class="CELL_TEXT">
          <span class="whitespace-nowrap text-sm text-highlighted">{{ row.original.once ? $t("pipelines.label.check_once") : $t("pipelines.label.check_each") }} · {{ $t("pipelines.label.check_seconds", { seconds: countText(row.original.timeoutSeconds) }) }}</span>
        </span>
      </template>

      <template #enabled-cell="{ row }">
        <span :class="CELL_TEXT">
          <USwitch
            :model-value="row.original.enabled"
            :loading="switching === row.original.name"
            :disabled="switching !== ''"
            :aria-label="$t('pipelines.aria.check_enabled_of', { name: row.original.name })"
            data-work-check-enabled
            @update:model-value="(on: boolean) => void turn(row.original, on)"
          />
        </span>
      </template>

      <template #actions-cell="{ row }">
        <span class="flex h-full min-h-12 items-center justify-end gap-1 pe-2">
          <IconButton size="sm" icon="i-material-symbols-settings-outline" :label="$t('pipelines.aria.check_settings_of', { name: row.original.name })" data-work-check-settings @click="openEdit(row.original.name)" />
          <UDropdownMenu :items="menuOf(row.original)" :content="{ align: 'end' }">
            <UTooltip :text="$t('common.aria.menu_of', { name: row.original.name })">
              <UButton color="neutral" variant="ghost" size="sm" icon="i-material-symbols-more-vert" :loading="removing === row.original.name" :aria-label="$t('common.aria.menu_of', { name: row.original.name })" />
            </UTooltip>
          </UDropdownMenu>
        </span>
      </template>
    </SettingsTable>

    <p v-if="actionFailed !== ''" role="alert" class="px-4 py-2 break-words text-sm text-error" data-work-check-failure>{{ actionFailed }}</p>

    <WorkCheckDialog v-model:open="editing" :name="editingName" :checks="view?.checks ?? []" @saved="() => void refresh()" />
  </section>
</template>

<script setup lang="ts">
import { tableHeaders } from "bmo-ui/app/domain/column-widths";
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";
import { useReadFailure } from "~/domain/events";
import { countText } from "~/domain/numbers";
import { CELL_TEXT } from "~/domain/settings-cells";

import type { DropdownMenuItem } from "@nuxt/ui";
import type { WorkCheck, WorkCheckList } from "#shared/agency";
import type { SettingsColumn } from "~/domain/settings-columns";

const { t } = useI18n();
const askFirst = useConfirm();

const { data: view, error, refresh, status } = useFetch<WorkCheckList>("/api/work-checks", { key: "work-checks", lazy: true, server: false });
const readFailure = useReadFailure({ failed: () => !!error.value && !view.value, reading: () => status.value === "pending", reread: () => void refresh() });

const columns = computed<SettingsColumn<WorkCheck>[]>(() => [
  { id: "check", header: t("pipelines.label.check_name") },
  { id: "command", header: t("pipelines.label.check_command"), ceiling: 384, fold: 3 },
  { id: "repositories", header: t("pipelines.label.check_repositories"), ceiling: 256, fold: 1 },
  { id: "runs", header: t("pipelines.label.check_runs"), fold: 2 },
  { id: "enabled", header: t("pipelines.label.check_enabled") },
  { id: "actions", header: "" }
]);

// A command written over several lines stands in the row by its first.
const firstLine = (command: string): string => command.split("\n", 1)[0] ?? "";

const editing = ref(false);
const editingName = ref<string | null>(null);
const switching = ref("");
const removing = ref("");
const actionFailed = ref("");

function openEdit(name: string): void {
  editingName.value = name;
  editing.value = true;
}

function openAdd(): void {
  editingName.value = null;
  editing.value = true;
}

// A check turned on or off is written at once, over the whole of it.
async function turn(check: WorkCheck, enabled: boolean): Promise<void> {
  const { name, updatedAt: _written, ...content } = check;

  switching.value = name;
  actionFailed.value = "";

  try {
    await $fetch(`/api/work-checks/${encodeURIComponent(name)}`, { method: "PUT", body: { ...content, enabled } });
    await refresh();
  } catch (failure) {
    actionFailed.value = failureText(failure, t("common.error.save_failed"));
  } finally {
    switching.value = "";
  }
}

function menuOf(check: WorkCheck): DropdownMenuItem[] {
  return [{ label: t("common.action.delete"), icon: "i-material-symbols-delete-outline", color: "error" as const, disabled: removing.value !== "", onSelect: () => void remove(check) }];
}

// A removal is asked first, naming the check; one taken away is not given back when the platform is updated.
async function remove(check: WorkCheck): Promise<void> {
  const taken = await askFirst({ title: t("pipelines.message.check_delete_confirm"), item: check.name, effect: t("pipelines.message.check_delete_effect"), confirm: t("common.action.delete") });

  if (!taken) return;

  removing.value = check.name;
  actionFailed.value = "";

  try {
    await $fetch(`/api/work-checks/${encodeURIComponent(check.name)}`, { method: "DELETE" });
    await refresh();
  } catch (failure) {
    actionFailed.value = failureText(failure, t("common.error.save_failed"));
  } finally {
    removing.value = "";
  }
}

// The tab row's add names this section's add by its word and opens it.
defineExpose({ addLabel: computed(() => t("pipelines.title.check_add")), openAdd, refresh });
</script>
