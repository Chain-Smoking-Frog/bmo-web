<template>
  <!-- An item's own mark, in a box of its own so a row and a details head read alike whether the item brought an icon
       or not (docs/web.md, 「App catalogue」). Its SVG is shown as a picture, so nothing of it runs on the page. -->
  <span
    :class="['flex shrink-0 items-center justify-center overflow-hidden bg-elevated/60', props.large ? 'size-16 rounded-lg' : 'size-8 rounded-md']"
    :data-catalogue-mark-box="app.kind"
  >
    <img v-if="svg !== null" :src="source" alt="" :class="['object-contain', props.large ? 'size-16' : 'size-8']" :data-catalogue-mark-svg="app.kind" />
    <UIcon v-else :name="name" :class="['text-muted', props.large ? 'size-9' : 'size-5']" :aria-label="label" role="img" :data-catalogue-mark-icon="app.kind" />
  </span>
</template>

<script setup lang="ts">
import { itemIcon } from "~/domain/app-catalogue";

import type { CatalogueApp } from "#shared/app-catalogue";

// Large, it heads an item's details as the marketplace's page does; small, it marks a row.
const props = defineProps<{ app: Pick<CatalogueApp, "kind" | "extension" | "listing">; label: string; large?: boolean }>();

const mark = computed(() => itemIcon(props.app));
const svg = computed(() => mark.value.svg);
const name = computed(() => mark.value.name);
const source = computed(() =>
  svg.value === null ? "" : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.value)}`
);
</script>
