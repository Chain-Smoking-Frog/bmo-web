<template>
  <!-- The one layer over the whole page that names the item a room message's `#<number>` link opens (docs/web.md,
       「An item by its number」): the link stands in markup no component can wrap. -->
  <LibraryTooltip
    v-model:open="shown"
    :content="content"
    :reference="anchor ?? undefined"
    :disabled="anchor === null"
    disable-hoverable-content
    disable-closing-trigger
    :ui="PAGE_TIP_UI"
  >
    <template #content>
      <ItemTipBody :id="named" />
    </template>
  </LibraryTooltip>
</template>

<script setup lang="ts">
// The library's own tooltip, beneath the layer's own that a screen's tooltip is: this one answers a
// finger itself.
import LibraryTooltip from "@nuxt/ui/components/Tooltip.vue";
import { PAGE_TIP_UI, usePageTip } from "bmo-ui/app/domain/page-tip";
import { itemLinkAt, itemLinkId, itemLinkIn, itemTipLabel, useItemTip } from "~/domain/item-tips";

const { t } = useI18n();

// The number last found under a pointer, a focus or a finger, and the one the tooltip stands over.
const found = ref<number | null>(null);
const named = ref<number | null>(null);
const { ask } = useItemTip(() => found.value);
const { reading } = useItemTip(() => named.value);

// Asked as the link is found, so the read runs through the tooltip's own wait.
function read(link: HTMLElement | null): HTMLElement | null {
  if (link !== null) {
    found.value = itemLinkId(link);
    ask();
  }

  return link;
}

const { shown, words, content, anchor } = usePageTip({
  at: (target) => read(itemLinkAt(target)),
  within: (focused) => read(itemLinkIn(focused)),
  words: (link) => {
    named.value = itemLinkId(link);

    return named.value === null ? "" : itemTipLabel(t, named.value, reading.value);
  }
});

watch(reading, (now) => {
  if (shown.value) words.value = itemTipLabel(t, named.value, now);
});
</script>
