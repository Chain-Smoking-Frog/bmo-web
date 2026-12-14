<template>
  <!-- An item shown by its number names itself on hover, on focus and to a finger: its number and
       title, then its worker and where it stands (docs/web.md, 「An item by its number」). What it
       stands on is the caller's, the number itself where the caller gives nothing. A caller that
       shows the title beside the number reads it from the slot and carries no tooltip: the name
       already stands there, wrapped rather than cut. A caller may add lines of its own under the item's,
       for what it stands on says more than the item. -->
  <HintTip :as="props.as" :press="props.press" :label="label" :disabled="props.id === null || props.eager" @ask="ask">
    <slot :item="item" :settled="reading.kind !== 'unread'">#{{ props.id }}</slot>

    <template #content>
      <ItemTipBody :id="props.id">
        <template #more>
          <slot name="more" />
        </template>
      </ItemTipBody>
    </template>
  </HintTip>
</template>

<script setup lang="ts">
import { itemTipLabel, useItemTip } from "~/domain/item-tips";

import type { Component } from "vue";

interface Props {
  // Null where what it stands on names no item for now: it then stands with no tooltip at all.
  id: number | null;
  // What it stands on acts on a tap — a link, a row — so a finger rests on it to read it.
  press?: boolean;
  // Read as soon as it stands, for a caller that shows the title beside the number, which then
  // needs no tooltip to name it.
  eager?: boolean;
  as?: string | Component;
}

const props = withDefaults(defineProps<Props>(), { press: false, eager: false, as: "span" });

const { t } = useI18n();
const { reading, ask } = useItemTip(() => props.id);

const item = computed(() => (reading.value.kind === "item" ? reading.value.item : null));
const label = computed(() => itemTipLabel(t, props.id, reading.value));

onMounted(() => {
  if (props.eager) ask();
});

watch(
  () => props.id,
  () => {
    if (props.eager) ask();
  }
);
</script>
