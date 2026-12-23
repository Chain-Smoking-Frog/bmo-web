<template>
  <!-- One plugin in a list of them (docs/web.md, 「App catalogue」): its icon, name, one-line description, what it
       holds counted by kind, and who stands behind it, the whole card leading to its page. -->
  <NuxtLink
    :to="props.to"
    class="flex min-w-0 flex-col gap-2 rounded-lg bg-elevated/40 p-4 hover:bg-elevated/70 active:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    :data-catalogue-app="props.app.id"
  >
    <span class="flex min-w-0 items-center gap-3">
      <CatalogueItemMark :app="props.app" :label="$t(KIND_WORDS[props.app.kind])" />
      <span class="min-w-0 flex-1 truncate text-base font-medium text-highlighted" data-catalogue-app-title>
        <span v-if="shown.titleOwn">{{ shown.title }}</span>
        <TranslatedInline v-else :text="props.app.title" :follow="auto" />
      </span>
      <UTooltip v-for="mark in stateMarks(t, props.app, locale)" :key="mark.key" :text="mark.label">
        <UIcon :name="mark.icon" :class="['size-4 shrink-0', mark.tone]" :aria-label="mark.label" role="img" :data-catalogue-mark="mark.key" />
      </UTooltip>
    </span>

    <span class="line-clamp-2 min-h-10 min-w-0 break-words text-sm text-muted" data-catalogue-app-line>
      <span v-if="shown.own">{{ shown.description }}</span>
      <TranslatedInline v-else :text="props.app.description" :follow="auto" />
    </span>

    <span class="flex min-w-0 items-center gap-2 text-sm text-muted">
      <span class="min-w-0 flex-1 truncate tabular-nums" data-catalogue-app-contents>{{ [contentsLine(t, props.app.parts), developerName(props.catalogue, props.app)].filter(Boolean).join(" · ") }}</span>
      <!-- A built-in is installed by nobody, so it carries no count. -->
      <span v-if="!props.app.builtIn" class="flex shrink-0 items-center gap-1 tabular-nums" data-catalogue-app-installs>
        <UIcon name="i-material-symbols-download" class="size-4" :aria-label="$t('app_catalogue.label.installs')" role="img" />
        {{ props.app.installs.toLocaleString() }}
      </span>
    </span>
  </NuxtLink>
</template>

<script setup lang="ts">
import { KIND_WORDS, contentsLine, developerName, shownText, stateMarks } from "~/domain/app-catalogue";
import { useAutoTranslate } from "~/domain/text-reading";

import type { RouteLocationRaw } from "vue-router";
import type { Catalogue, CatalogueApp } from "#shared/app-catalogue";

const props = defineProps<{ app: CatalogueApp; catalogue: Catalogue; to: RouteLocationRaw }>();
const { t, locale } = useI18n();
const auto = useAutoTranslate();
const shown = computed(() => shownText(props.app, locale.value));
</script>
