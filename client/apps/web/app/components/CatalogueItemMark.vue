<template>
  <!-- An item's own mark, in a box of its own so a row reads alike whether the item brought an icon or not
       (docs/web.md, 「App catalogue」). Its SVG is shown as a picture, so nothing of it runs on the page. -->
  <span class="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-elevated/60" :data-catalogue-mark-box="app.kind">
    <img v-if="svg !== null" :src="source" alt="" class="size-8 object-contain" :data-catalogue-mark-svg="app.kind" />
    <UIcon v-else :name="name" class="size-5 text-muted" :aria-label="label" role="img" :data-catalogue-mark-icon="app.kind" />
  </span>
</template>

<script setup lang="ts">
import { itemIcon } from "~/domain/app-catalogue";

import type { CatalogueApp } from "#shared/app-catalogue";

const props = defineProps<{ app: Pick<CatalogueApp, "kind" | "extension">; label: string }>();

const mark = computed(() => itemIcon(props.app));
const svg = computed(() => mark.value.svg);
const name = computed(() => mark.value.name);
const source = computed(() =>
  svg.value === null ? "" : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.value)}`
);
</script>
