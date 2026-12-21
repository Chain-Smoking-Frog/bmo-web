<template>
  <!-- What an item not yet kept is, shown whole before an install (docs/web.md, 「App catalogue」): its mark and
       publisher, where it was read from, what it asks for and injects, and its README. -->
  <div class="flex min-w-0 flex-col gap-3">
    <div class="flex min-w-0 items-center gap-3">
      <CatalogueItemMark :app="props.preview" :label="$t(KIND_WORDS[props.preview.kind])" />
      <span class="flex min-w-0 flex-col">
        <span class="truncate text-sm font-medium text-highlighted">{{ title }}</span>
        <span class="truncate text-sm text-muted">{{ line }}</span>
      </span>
    </div>

    <dl class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-sm">
      <slot />
    </dl>

    <SettingsGroup :title="$t('app_catalogue.label.permissions')">
      <p class="py-3 text-sm text-muted">{{ permissionsLine }}</p>
    </SettingsGroup>

    <!-- What it injects, shown before anything is kept: each point with what it is and what an install puts
         there, the list the reader confirms against. -->
    <SettingsGroup :title="$t('app_catalogue.label.injections')">
      <CatalogueInjections :injections="injected" :kind="props.preview.kind" :memories="props.preview.memories" class="py-3" />
    </SettingsGroup>

    <MarkdownText v-if="props.preview.readme !== null" :text="props.preview.readme" kind="document" data-catalogue-preview-readme />
  </div>
</template>

<script setup lang="ts">
import { KIND_WORDS, previewInjections, previewText } from "~/domain/app-catalogue";

import type { PreviewedItem } from "~/domain/app-catalogue";

interface Props {
  preview: PreviewedItem;
}

const props = defineProps<Props>();
const { t, locale } = useI18n();

const title = computed(() => previewText(props.preview.title, locale.value) || props.preview.name);
const line = computed(() => [t(KIND_WORDS[props.preview.kind]), props.preview.extension?.publisher ?? ""].filter((part) => part !== "").join(" · "));
const injected = computed(() => previewInjections(props.preview, locale.value));

const permissionsLine = computed(() => {
  const said = [...props.preview.permissions.network, ...props.preview.permissions.secrets];

  return said.length === 0 ? t("app_catalogue.label.none") : said.join(", ");
});
</script>
