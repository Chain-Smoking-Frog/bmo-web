<template>
  <!-- The base prompts the agency holds (docs/web.md, 「System and organisation」, the base prompts tab; the agency's
       docs/base-prompts.md): one row each with its length and whether its text follows the release, a person's own
       text that differs from the release's put back from its row. Pressing a prompt opens its text. -->
  <section class="flex min-w-0 flex-col" :class="props.stacked ? '' : 'min-h-0 flex-1'" :aria-label="$t('agents.label.tab_base_prompts')">
    <DataTableSkeleton v-if="!view && !error" :layout="props.stacked ? 'own' : 'fill'" :headers="tableHeaders(columns)" :rows="2" :label="$t('agents.status.base_prompts_loading')" />
    <ReadFailure
      v-else-if="error && !view"
      class="mx-4 my-4 w-auto"
      :failure="readFailure"
      :message="failureText(error, $t('agents.error.base_prompts_read_failed'))"
      :reading="status === 'pending'"
      @retry="refresh()"
    />
    <EmptyState v-else-if="view && view.prompts.length === 0" class="px-4 py-3" :text="$t('agents.status.no_base_prompts')" />

    <SettingsTable v-if="view && view.prompts.length > 0" :layout="props.stacked ? 'own' : 'fill'" :data="view.prompts" :columns="columns" :row-key="(row: BasePromptView) => row.name">
      <template #prompt-cell="{ row }">
        <button
          :id="settingsAnchor(`base-prompt-${row.original.name}`)"
          type="button"
          :class="CELL_BUTTON"
          class="ps-4"
          :aria-label="$t('agents.aria.text_of', { name: row.original.label })"
          :data-base-prompt="row.original.name"
          @click="openText(row.original.name)"
        >
          <SearchText class="truncate text-sm font-medium text-highlighted" :text="row.original.label" :query="props.query" />
          <SearchText class="truncate font-mono text-sm text-muted" :text="row.original.name" :query="props.query" />
        </button>
      </template>

      <template #characters-cell="{ row }">
        <span :class="CELL_TEXT" class="whitespace-nowrap text-sm tabular-nums text-highlighted">{{ charactersText(row.original) }}</span>
      </template>

      <template #release-cell="{ row }">
        <span :class="CELL_TEXT">
          <ReleaseStanding
            :standing="standingOf(row.original)"
            :name="row.original.label"
            put-back
            :busy="puttingBack === row.original.name"
            :disabled="puttingBack !== null"
            @put-back="void putBack(row.original)"
          />
        </span>
      </template>
    </SettingsTable>

    <p v-if="putBackFailed !== ''" role="alert" class="px-4 py-2 break-words text-sm text-error">{{ putBackFailed }}</p>

    <!-- One prompt's whole text, with where it stands against the release and the way back to it. -->
    <SettingsDialog v-model:open="reading" wide :title="shown?.label ?? ''" :description="shown === null ? '' : `${shown.name} · ${charactersText(shown)}`">
      <div v-if="shown !== null" class="flex flex-col gap-4">
        <ReleaseStanding
          :standing="standingOf(shown)"
          :name="shown.label"
          put-back
          :busy="puttingBack === shown.name"
          :disabled="puttingBack !== null"
          data-base-prompt-release
          @put-back="void putBack(shown)"
        />
        <p v-if="putBackFailed !== ''" role="alert" class="break-words text-sm text-error">{{ putBackFailed }}</p>
        <pre class="whitespace-pre-wrap break-words font-mono text-sm text-toned" data-base-prompt-text>{{ shown.text }}</pre>
      </div>
    </SettingsDialog>
  </section>
</template>

<script setup lang="ts">
import { tableHeaders } from "bmo-ui/app/domain/column-widths";
import { failureText } from "bmo-ui/app/domain/errors";

import { settingsAnchor } from "~/domain/agent-settings";
import { useConfirm } from "~/domain/confirm";
import { useReadFailure } from "~/domain/events";
import { countText } from "~/domain/numbers";
import { releaseStanding } from "~/domain/prompt-release";
import { CELL_BUTTON, CELL_TEXT } from "~/domain/settings-cells";

import type { BasePromptsView, BasePromptView } from "#shared/base-prompts";
import type { ReleaseStanding } from "~/domain/prompt-release";
import type { SettingsColumn } from "~/domain/settings-columns";

// `stacked` lays the table in a page holding other sections, running with the page's scroll rather than filling the
// region and scrolling inside itself (docs/web.md, 「System and organisation」).
const props = withDefaults(defineProps<{ query?: string; stacked?: boolean }>(), { query: "", stacked: false });
const { t } = useI18n();
const askFirst = useConfirm();

const { data: view, error, refresh, status } = useFetch<BasePromptsView>("/api/base-prompts", { key: "base-prompts", lazy: true, server: false });
const readFailure = useReadFailure({ failed: () => !!error.value && !view.value, reading: () => status.value === "pending", reread: () => void refresh() });

const columns = computed<SettingsColumn<BasePromptView>[]>(() => [
  { id: "prompt", header: t("agents.label.tab_base_prompts") },
  { id: "characters", header: t("agents.label.characters") },
  { id: "release", header: t("agents.label.release_column") }
]);

function standingOf(prompt: BasePromptView): ReleaseStanding {
  return releaseStanding(prompt.followsRelease, prompt.differsFromRelease);
}

function charactersText(prompt: BasePromptView): string {
  return `${countText(prompt.characters)}${t("agents.label.characters_unit")}`;
}

// The prompt whose text is open, read off the latest answer so a put-back shows its new text at once.
const reading = ref(false);
const shownName = ref<string | null>(null);
const shown = computed<BasePromptView | null>(() => view.value?.prompts.find((one) => one.name === shownName.value) ?? null);

function openText(name: string): void {
  shownName.value = name;
  putBackFailed.value = "";
  reading.value = true;
}

const puttingBack = ref<string | null>(null);
const putBackFailed = ref("");

// A prompt put back to the release, asked first; the agency writes the release's text into it at once and answers the
// prompts as they then stand.
async function putBack(prompt: BasePromptView): Promise<void> {
  const taken = await askFirst({ title: t("agents.message.follow_release_confirm"), item: prompt.label, effect: t("agents.message.follow_release_effect"), confirm: t("agents.action.follow_release") });

  if (!taken) return;

  puttingBack.value = prompt.name;
  putBackFailed.value = "";

  try {
    view.value = await $fetch<BasePromptsView>(`/api/base-prompts/${encodeURIComponent(prompt.name)}`, { method: "PATCH", body: { action: "follow" } });
  } catch (failure) {
    putBackFailed.value = failureText(failure, t("common.error.save_failed"));
  } finally {
    puttingBack.value = null;
  }
}

defineExpose({ refresh });
</script>
