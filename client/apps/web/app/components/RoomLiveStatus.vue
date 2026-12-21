<template>
  <!-- What a live talk is doing, and what its last turn took to its first sound, part by part (docs/web.md,
       「Live talk」). A press on the times goes to the words they were measured on. -->
  <div data-live-status :data-live-state="props.state" class="flex min-w-0 flex-col gap-1">
    <div class="flex min-w-0 items-center gap-2">
      <!-- A press on the state goes to the newest words, where the talk is written down. -->
      <button type="button" data-live-latest class="flex h-6 min-w-0 items-center gap-2 rounded-sm text-sm text-muted hover:bg-elevated active:bg-accented" @click="emit('latest')">
        <UIcon :name="shown.icon" class="size-4 shrink-0 text-primary" :class="shown.moves" aria-hidden="true" />
        <span role="status" class="truncate">{{ shown.words }}</span>
      </button>
      <span class="flex-1" />
      <UButton
        v-if="props.speaker !== null"
        data-live-speaker
        icon="i-material-symbols-volume-up"
        :color="props.speaker ? 'primary' : 'neutral'"
        :variant="props.speaker ? 'soft' : 'ghost'"
        size="xs"
        :aria-pressed="props.speaker"
        :aria-label="$t('room.action.live_speaker')"
        @click="emit('speaker')"
      />
      <UTooltip :text="$t('room.action.live_stop')">
        <UButton icon="i-material-symbols-close" color="neutral" variant="ghost" size="xs" :aria-label="$t('room.action.live_stop')" @click="emit('stop')" />
      </UTooltip>
    </div>
    <button
      v-if="props.times !== null"
      type="button"
      data-live-times
      class="flex min-w-0 flex-col gap-1 rounded-sm text-start text-sm text-muted tabular-nums hover:bg-elevated active:bg-accented"
      @click="props.times.messageId !== null && emit('jump', props.times.messageId)"
    >
      <span class="flex flex-wrap items-center gap-x-1">
        <template v-for="(part, index) in parts" :key="part.name">
          <span v-if="index > 0" aria-hidden="true">·</span>
          <span :data-live-time="part.name" class="whitespace-nowrap">{{ part.words }}</span>
        </template>
        <span aria-hidden="true">·</span>
        <span data-live-time="total" class="whitespace-nowrap text-highlighted">{{ $t("room.label.live_total", { seconds: seconds(props.times.totalMs) }) }}</span>
      </span>
      <span class="flex h-1 w-full gap-px overflow-hidden rounded-full" aria-hidden="true">
        <span v-for="(part, index) in parts" :key="part.name" :style="{ flexGrow: part.ms }" :class="index % 2 === 0 ? 'bg-primary' : 'bg-primary/50'" />
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import type { LiveState, LiveTimes } from "~/domain/live-talk";
import type { ExactMessageId } from "#shared/types";

const props = defineProps<{ state: Exclude<LiveState, "off">; times: LiveTimes | null; speaker: boolean | null }>();
const emit = defineEmits<{ stop: []; speaker: []; latest: []; jump: [messageId: ExactMessageId] }>();
const { t } = useI18n();

const shown = computed(() => {
  if (props.state === "listening") return { icon: "i-material-symbols-mic", moves: "motion-safe:animate-pulse", words: t("room.status.live_listening") };
  if (props.state === "thinking") return { icon: "i-material-symbols-progress-activity", moves: "motion-safe:animate-spin", words: t("room.status.live_thinking") };

  return { icon: "i-material-symbols-volume-up", moves: "motion-safe:animate-pulse", words: t("room.status.live_speaking") };
});

const seconds = (ms: number): string => (ms / 1000).toFixed(1);

const parts = computed(() => {
  const times = props.times;

  if (times === null) return [];

  // The judging stands within the silence, so each is shown apart and the total counts it once.
  const silenceMs = times.silenceMs - (times.judgeMs ?? 0);
  const judged = times.judgeMs === null ? [] : [{ name: "judge", ms: times.judgeMs, words: t("room.label.live_judge", { seconds: seconds(times.judgeMs) }) }];

  return [
    { name: "silence", ms: silenceMs, words: t("room.label.live_silence", { seconds: seconds(silenceMs) }) },
    ...judged,
    { name: "hear", ms: times.hearMs, words: t("room.label.live_hear", { seconds: seconds(times.hearMs) }) },
    { name: "sentence", ms: times.sentenceMs, words: t("room.label.live_sentence", { seconds: seconds(times.sentenceMs) }) },
    { name: "voice", ms: times.voiceMs, words: t("room.label.live_voice", { seconds: seconds(times.voiceMs) }) },
    { name: "play", ms: times.playMs, words: t("room.label.live_play", { seconds: seconds(times.playMs) }) }
  ];
});
</script>
