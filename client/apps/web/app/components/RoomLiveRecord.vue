<template>
  <!-- A run of a live talk's lines, folded under one head (docs/web.md, 「Live talk」); any other run stands as it
       is. A record is a part of its own to the follower of the end, as a row is, and its folded head stands for its
       last message to the read marks. -->
  <div v-if="props.run.live" :data-row="`live:${props.run.key}`" data-live-record class="flex min-w-0 flex-col">
    <div class="my-[calc(var(--chat-message-gap)/4)] flex max-w-[calc(100%-var(--chat-choose-room))]" :class="asideSlide(props.selecting)">
      <UButton
        color="neutral"
        variant="soft"
        block
        class="min-w-0"
        icon="i-material-symbols-graphic-eq"
        :trailing-icon="props.open ? 'i-material-symbols-keyboard-arrow-up' : 'i-material-symbols-keyboard-arrow-down'"
        :aria-expanded="props.open"
        :data-message-id="props.open ? undefined : lastMessage"
        data-live-record-head
        @click="emit('update:open', !props.open)"
      >
        <span class="min-w-0 flex-1 truncate text-start">{{ $t("room.label.live_record") }}</span>
        <span class="shrink-0 font-normal text-muted tabular-nums">{{ $t("room.label.live_record_count", { n: countText(props.run.rows.length) }) }} · {{ times }}</span>
      </UButton>
    </div>

    <!-- Holds under the day mark while the replay stands in the record, so it is in reach as the view follows. -->
    <div
      data-live-replay
      class="flex items-center gap-3 py-1"
      :class="[asideSlide(props.selecting), held ? 'sticky top-12 z-10 -mx-3 bg-default px-3' : 'max-w-[calc(100%-var(--chat-choose-room))]']"
    >
      <UButton
        color="neutral"
        variant="soft"
        class="shrink-0 whitespace-nowrap"
        :icon="sounding ? 'i-material-symbols-pause-rounded' : 'i-material-symbols-play-arrow-rounded'"
        :label="sounding ? $t('room.action.live_replay_pause') : $t('room.action.live_replay')"
        :disabled="props.talking"
        data-live-replay-toggle
        @click="emit('toggle')"
      />
      <div class="min-w-0 flex-1" @pointerup="letGo" @pointercancel="letGo">
        <USlider
          :model-value="place"
          :min="0"
          :max="Math.max(1, props.run.rows.length - 1)"
          :disabled="props.talking || props.run.rows.length < 2"
          :aria-label="$t('room.label.live_replay_place')"
          @update:model-value="dragged = Array.isArray($event) ? $event[0]! : ($event ?? null)"
          @change="nextTick(seek)"
        />
      </div>
      <span data-live-replay-place class="shrink-0 text-sm text-muted tabular-nums">{{ countText(place + 1) }} / {{ countText(props.run.rows.length) }}</span>
    </div>

    <UCollapsible :open="props.open" :ui="{ content: props.instant ? 'animate-none!' : '' }">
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
  // Where the replay stands among the record's lines; -1 where it stands in none of them.
  at: number;
  playing: boolean;
  // A live talk is on, which the replay would be heard into.
  talking: boolean;
}

const props = defineProps<Props>();
const emit = defineEmits<{ "update:open": [open: boolean]; toggle: []; seek: [at: number] }>();

// Where the thumb is held, which the replay's own movement leaves alone until it is let go.
const dragged = ref<number | null>(null);
const place = computed(() => dragged.value ?? Math.max(0, props.at));
const sounding = computed(() => props.playing && props.at >= 0);
// Not while choosing, whose taller bar the day mark steps down under.
const held = computed(() => props.at >= 0 && !props.selecting);

function seek(): void {
  if (dragged.value !== null) emit("seek", dragged.value);

  dragged.value = null;
}

// A thumb let go where it was taken up commits nothing; the clear runs after a commit's own seek.
function letGo(): void {
  void nextTick(() => (dragged.value = null));
}

const lastMessage = computed(() => props.run.rows.findLast((row) => row.messageId !== null)?.messageId ?? undefined);

const times = computed(() => {
  const from = formatClock(props.run.rows[0]!.sentAt);
  const to = formatClock(props.run.rows[props.run.rows.length - 1]!.sentAt);

  return from === to ? from : `${from}–${to}`;
});
</script>
