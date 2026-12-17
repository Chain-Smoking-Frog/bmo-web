<!-- The node presets a research's mind map starts from (docs/web.md, 「Research screen」, the presets tab), one row
     each, with a preset made, changed, saved to a file, imported from one and taken away. The tab names them and
     holds their add, so the section carries no head. -->
<template>
  <section class="flex min-w-0 flex-col gap-3" :aria-label="$t('research.label.tab_presets')" data-research-presets>
    <div class="flex justify-end">
      <UButton :label="$t('common.action.import')" size="sm" color="neutral" variant="subtle" :loading="status === 'pending'" :disabled="!data" data-preset-import @click="chooser?.click()" />
      <input ref="chooser" type="file" accept=".json,application/json" hidden :aria-label="$t('common.action.import')" data-preset-file @change="pick" />
    </div>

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
          <UTooltip :text="$t('common.action.export')">
            <UButton size="xs" color="neutral" variant="ghost" icon="i-material-symbols-download" :aria-label="$t('research.aria.export_preset_named', { name: row.original.name })" @click="exportFile(row.original)" />
          </UTooltip>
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

    <ResearchPresetDialog v-model:open="dialogOpen" :preset="editing" :start="start" :taken="taken" @saved="refresh()" />
    <ResearchPresetImportDialog v-model:open="importing" :picked="picked" :taken="taken" @imported="refresh()" />
  </section>
</template>

<script setup lang="ts">
import { tableHeaders } from "bmo-ui/app/domain/column-widths";
import { failureText } from "bmo-ui/app/domain/errors";
import { useIsland } from "bmo-ui/app/domain/island";
import { countText } from "bmo-ui/app/domain/numbers";
import { CELL_TEXT } from "~/domain/agent-settings";
import { useConfirm } from "~/domain/confirm";
import { downloadJson } from "~/domain/download";
import { useReadFailure } from "~/domain/events";
import { parsePresetFile, presetFileName, presetFileOf } from "~/domain/research-preset-file";

import type { ResearchPreset } from "#shared/research";
import type { TableColumn } from "@nuxt/ui";
import type { PresetFileRead } from "~/domain/research-preset-file";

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
const chooser = useTemplateRef<HTMLInputElement>("chooser");
const importing = ref(false);
const picked = ref<{ fileName: string; read: PresetFileRead } | null>(null);
const taken = computed(() => (data.value ?? []).map((one) => one.name));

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

function exportFile(preset: ResearchPreset): void {
  downloadJson(presetFileName(preset.name), presetFileOf(preset));
}

async function pick(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];

  // Emptied, so the same file picked again is read again.
  input.value = "";

  if (file === undefined) return;

  const read = parsePresetFile(await file.text());

  // The list is read again first, since a put under a name made since would replace that preset.
  await refresh();

  if (!data.value) return;

  picked.value = { fileName: file.name, read };
  importing.value = true;
}

// A preset taken away once its dialog is answered; the unit refuses the default and one a category still names.
async function remove(preset: ResearchPreset): Promise<void> {
  const agreed = await askFirst({ title: t("research.message.preset_delete_confirm"), item: preset.name, confirm: t("common.action.delete") });

  if (!agreed) return;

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
