<template>
  <!-- What an item not yet kept is, shown whole before an install (docs/web.md, 「App catalogue」): its mark, category
       and developer, where it was read from, its listing's links and description, what it holds with what each asks
       for, what is left out, and its README. -->
  <div class="flex min-w-0 flex-col gap-3">
    <div class="flex min-w-0 items-center gap-3">
      <CatalogueItemMark :app="props.preview" :label="$t(KIND_WORDS[props.preview.kind])" />
      <span class="flex min-w-0 flex-col">
        <span class="truncate text-sm font-medium text-highlighted">{{ title }}</span>
        <span class="truncate text-sm text-muted">{{ line }}</span>
      </span>
    </div>

    <p v-if="description !== ''" class="break-keep break-words text-sm text-default">{{ description }}</p>

    <dl class="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-sm">
      <slot />
    </dl>

    <div v-if="links.length > 0" class="flex flex-wrap gap-2" data-catalogue-links>
      <UButton v-for="link in links" :key="link.key" :to="link.url" target="_blank" rel="noopener noreferrer" color="neutral" variant="outline" size="sm" trailing-icon="i-material-symbols-open-in-new" :label="$t(link.word)" :data-catalogue-link="link.key" />
    </div>

    <TranslatedText v-if="details !== ''" :text="details" kind="document" text-class="break-words text-sm" />

    <CataloguePartList :parts="props.preview.parts" :reach="props.preview.reach" :language="props.preview.language" :memories="props.preview.memories" unread />

    <CatalogueLeftOutList v-if="props.preview.leftOut.length > 0" :left-out="props.preview.leftOut" />

    <MarkdownText v-if="props.preview.readme !== null" :text="props.preview.readme" kind="document" data-catalogue-preview-readme />
  </div>
</template>

<script setup lang="ts">
import { CATEGORY_WORDS, KIND_WORDS, LINK_WORDS, localized, previewText } from "~/domain/app-catalogue";

import type { CatalogueLinks, CataloguePreview, CatalogueRegistryPreview } from "#shared/app-catalogue";

const props = defineProps<{ preview: CataloguePreview | CatalogueRegistryPreview }>();
const { t, locale } = useI18n();

const title = computed(() => previewText(props.preview.title, locale.value) || props.preview.name);
const description = computed(() => previewText(props.preview.description, locale.value));
const line = computed(() => [t(CATEGORY_WORDS[props.preview.listing.category ?? "other"]), props.preview.listing.developer ?? props.preview.extension?.publisher ?? ""].filter((part) => part !== "").join(" · "));
const details = computed(() => localized(props.preview.listing.details, locale.value, props.preview.language).text);
const links = computed(() =>
  (Object.keys(LINK_WORDS) as (keyof CatalogueLinks)[]).flatMap((key) => {
    const url = props.preview.listing.links[key];

    return url === null ? [] : [{ key, url, word: LINK_WORDS[key] }];
  })
);
</script>
