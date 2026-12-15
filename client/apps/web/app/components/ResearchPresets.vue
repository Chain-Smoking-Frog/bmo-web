<!-- The node presets a research's mind map starts from (docs/web.md, 「Research screen」, the presets tab), one row
     each, with a preset made, changed and taken away. The tab names them and holds their add, so the section carries
     no head. -->
<template>
  <section class="flex min-w-0 flex-col gap-3" :aria-label="$t('research.label.tab_presets')" data-research-presets>
    <ReadFailure v-if="error && !data" :failure="readFailure" :message="failureText(error, $t('research.error.presets_read_failed'))" :reading="status === 'pending'" @retry="refresh()" />

    <DataTableSkeleton v-else-if="!data" :headers="tableHeaders(columns)" :rows="2" :label="$t('research.status.presets_loading')" />

    <EmptyState v-else-if="data.length === 0" class="py-4" :text="$t('research.status.no_presets')" />

    <DataTable v-else :data="data" :columns="columns">
      <template #name-cell="{ row }">
        <span :class="CELL_TEXT" class="ps-4">
          <span class="font-mono text-highlighted">{{ row.original.name }}</span>
          <span class="block max-w-64 whitespace-normal break-words text-sm text-muted">{{ row.original.purpose }}</span>
        </span>
      </template>

      <template #nodes-cell="{ row }">
        <span :class="CELL_TEXT" class="tabular-nums text-highlighted">{{ countText(row.original.map.nodes.length) }}</span>
      </template>

      <template #links-cell="{ row }">
        <span :class="CELL_TEXT" class="tabular-nums text-highlighted">{{ countText(row.original.map.links.length) }}</span>
      </template>

      <template #actions-cell="{ row }">
        <span :class="CELL_TEXT" class="flex-row items-center justify-end gap-1 pe-4">
          <UTooltip :text="$t('common.action.edit')">
            <UButton size="xs" color="neutral" variant="ghost" icon="i-material-symbols-edit-outline" :aria-label="$t('research.aria.edit_preset_named', { name: row.original.name })" @click="openDialog(row.original)" />
          </UTooltip>
          <UTooltip :text="$t('common.action.delete')">
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-material-symbols-delete-outline"
              :loading="removing === row.original.name"
              :aria-label="$t('research.aria.delete_preset_named', { name: row.original.name })"
              @click="void remove(row.original)"
            />
          </UTooltip>
        </span>
      </template>
    </DataTable>

    <ResearchPresetDialog v-model:open="dialogOpen" :preset="editing" :start="start" :taken="(data ?? []).map((one) => one.name)" @saved="refresh()" />
  </section>
</template>

<script setup lang="ts">
import { tableHeaders } from "bmo-ui/app/domain/column-widths";
import { failureText } from "bmo-ui/app/domain/errors";
import { useIsland } from "bmo-ui/app/domain/island";
import { countText } from "bmo-ui/app/domain/numbers";
import { CELL_TEXT } from "~/domain/agent-settings";
import { useConfirm } from "~/domain/confirm";
import { useReadFailure } from "~/domain/events";

import type { ResearchPreset } from "#shared/research";
import type { TableColumn } from "@nuxt/ui";

// The preset a research takes where none is named, whose map a new preset opens with.
const DEFAULT_PRESET = "default";

const { t } = useI18n();
const island = useIsland(t);
const askFirst = useConfirm();

const { data, error, refresh, status } = useFetch<ResearchPreset[]>("/api/research/presets", { key: "research-presets", lazy: true, server: false });
const readFailure = useReadFailure({ failed: () => Boolean(error.value), reading: () => status.value === "pending", reread: () => void refresh() });

const removing = ref<string | null>(null);
const dialogOpen = ref(false);
const editing = ref<ResearchPreset | null>(null);

const start = computed<ResearchPreset["map"]>(() => data.value?.find((one) => one.name === DEFAULT_PRESET)?.map ?? { nodes: [], links: [] });

const columns = computed<TableColumn<ResearchPreset>[]>(() => [
  { accessorKey: "name", header: t("common.label.name") },
  { id: "nodes", header: t("research.label.preset_nodes") },
  { id: "links", header: t("research.label.preset_links") },
  { id: "actions", header: "" }
]);

function openDialog(preset: ResearchPreset | null): void {
  editing.value = preset;
  dialogOpen.value = true;
}

// A new preset, from the add the tab row holds, once the names taken are known.
function openAdd(): void {
  openDialog(null);
}

defineExpose({ openAdd, loaded: computed(() => Boolean(data.value)) });

// A preset taken away once its dialog is answered; the unit refuses the default and one a category still names.
async function remove(preset: ResearchPreset): Promise<void> {
  const taken = await askFirst({ title: t("research.message.preset_delete_confirm"), item: preset.name, confirm: t("common.action.delete") });

  if (!taken) return;

  removing.value = preset.name;

  try {
    await $fetch<null>(`/api/research/presets/${encodeURIComponent(preset.name)}`, { method: "DELETE" });
    await refresh();
  } catch (failure) {
    island.fail(failure, t("research.error.preset_delete_failed"));
  } finally {
    removing.value = null;
  }
}
</script>
