<template>
  <!-- A run of a live talk's lines, folded under one head (docs/web.md, 「Live talk」); any other run stands as it
       is. A record is a part of its own to the follower of the end, as a row is, and its folded head stands for its
       last message to the read marks. -->
  <div v-if="props.run.live" :data-row="`live:${props.run.key}`" data-live-record class="flex min-w-0 flex-col">
    <UCollapsible :open="props.open" :ui="{ content: props.instant ? 'animate-none!' : '' }" @update:open="emit('update:open', $event)">
      <div class="my-[calc(var(--chat-message-gap)/4)] flex max-w-[calc(100%-var(--chat-choose-room))]" :class="asideSlide(props.selecting)">
        <UButton
          color="neutral"
          variant="soft"
          block
          class="min-w-0"
          icon="i-material-symbols-graphic-eq"
          :trailing-icon="props.open ? 'i-material-symbols-keyboard-arrow-up' : 'i-material-symbols-keyboard-arrow-down'"
          :data-message-id="props.open ? undefined : lastMessage"
          data-live-record-head
        >
          <span class="min-w-0 flex-1 truncate text-start">{{ $t("room.label.live_record") }}</span>
          <span class="shrink-0 font-normal text-muted tabular-nums">{{ $t("room.label.live_record_count", { n: countText(props.run.rows.length) }) }} · {{ times }}</span>
        </UButton>
      </div>

      <template #content>
        <slot />
      </template>
    </UCollapsible>
  </div>
  <slot v-else />
</template>

<script setup lang="ts">
import { formatClock } from "bmo-ui/app/domain/time";

import { countText } from "~/domain/numbers";
import { asideSlide } from "~/domain/room";

import type { SenderRun } from "~/domain/room";

interface Props {
  run: SenderRun;
  open: boolean;
  // Opened on the way to one of its lines, which then stands at once rather than unfolding under the scroll.
  instant: boolean;
  selecting: boolean;
}

const props = defineProps<Props>();
const emit = defineEmits<{ "update:open": [open: boolean] }>();

const lastMessage = computed(() => props.run.rows.findLast((row) => row.messageId !== null)?.messageId ?? undefined);

const times = computed(() => {
  const from = formatClock(props.run.rows[0]!.sentAt);
  const to = formatClock(props.run.rows[props.run.rows.length - 1]!.sentAt);

  return from === to ? from : `${from}–${to}`;
});
</script>
