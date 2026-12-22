<template>
  <!-- A live talk shrunk to a bar over the input box (docs/web.md, 「Live talk」): a press on the state or the words
       opens the full view again. -->
  <div data-live-status :data-live-state="props.state" class="flex min-w-0 items-center gap-2">
    <button type="button" data-live-latest class="flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-sm text-start text-sm hover:bg-elevated active:bg-accented" @click="emit('enlarge')">
      <UIcon :name="face.icon" class="size-4 shrink-0 text-primary" :class="face.moves" aria-hidden="true" />
      <span role="status" class="shrink-0 text-muted">{{ $t(face.words) }}</span>
      <span v-if="words !== ''" data-live-words class="min-w-0 truncate">{{ words }}</span>
    </button>
    <UTooltip :text="$t('room.action.live_enlarge')">
      <UButton data-live-enlarge icon="i-material-symbols-open-in-full" color="neutral" variant="ghost" size="sm" :aria-label="$t('room.action.live_enlarge')" @click="emit('enlarge')" />
    </UTooltip>
    <UTooltip :text="$t('room.action.live_stop')">
      <UButton data-live-end icon="i-material-symbols-close" color="neutral" variant="ghost" size="sm" :aria-label="$t('room.action.live_stop')" @click="emit('stop')" />
    </UTooltip>
  </div>
</template>

<script setup lang="ts">
import { stateFace } from "~/domain/live-stage";

import type { Captions, LiveState } from "~/domain/live-talk";

const props = defineProps<{ state: LiveState; captions: Captions }>();
const emit = defineEmits<{ enlarge: []; stop: [] }>();

const face = computed(() => stateFace(props.state));
const words = computed(() => props.captions.agent || props.captions.person);
</script>
