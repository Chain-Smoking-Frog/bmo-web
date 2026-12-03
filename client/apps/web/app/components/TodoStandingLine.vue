<template>
  <!-- Why this row is not starting, as the agency's last look at its queue read it (its `docs/api.md`, 「queue」):
       a line of the row like the wait above, with no press of its own. Its words are this console's own,
       fixed per reason, so an agency sentence never reaches a screen in another language.
       What stands behind the short words is said in the shared tooltip over them (docs/web.md, 「Tooltips」): the parts
       of the condition the item waits on, the note left beside them and since when this reason has held. The line
       keeps its short words, and a line with nothing more to say carries no tooltip at all. A pointer brings it up on
       hover and the keyboard on focus, the words taking a stop of their own so a keyboard reaches what no button
       answers; a finger rests on them, the row being one a finger taps to open. -->
  <p class="flex items-start gap-1 pt-1 text-sm break-words text-muted" data-item-standing>
    <UIcon :name="blocking ? 'i-material-symbols-play-disabled-outline' : 'i-material-symbols-hourglass-top'" class="mt-0.5 size-4 shrink-0" />
    <!-- The words are the tooltip's own trigger and take the keyboard's stop, so the focus and the ring stand on the
         same box the tooltip names. -->
    <HintTip :label="speech" press :disabled="tip.length === 0" class="min-w-0 cursor-help" tabindex="0" data-item-standing-tip>
      <SearchText class="min-w-0" :text="line" :query="query" />

      <template #content>
        <span class="flex min-w-0 flex-col gap-1 py-1 text-sm">
          <span v-for="(one, at) in tip" :key="at" class="break-words [overflow-wrap:anywhere]">{{ one }}</span>
        </span>
      </template>
    </HintTip>
  </p>
</template>

<script setup lang="ts">
import { placeWordOf, waitingMoment } from "~/domain/todos";
import { standingBlocks, standingLine, standingTip } from "#shared/queue-standing";

import type { QueueReason, TodoItem } from "#shared/types";

interface Props {
  query: string;
  // The reason the agency's standing gives for the row, whose code is the whole of what the line says.
  reason: QueueReason;
  // The row's item, whose wait and waited-on items the tooltip reads; the standing alone knows only its code.
  item: TodoItem;
}

const props = defineProps<Props>();
const { t } = useI18n();

const line = computed(() => standingLine(t, props.reason) ?? "");
const blocking = computed(() => standingBlocks(props.reason));
// Every moment a line of the tooltip names is read the one way the window reads it, to the minute.
const tip = computed(() => standingTip(t, props.reason, props.item.place.wait, props.item.waitingOn ?? [], waitingMoment, (state) => placeWordOf(t, state)));
const speech = computed(() => tip.value.join(", "));
</script>
