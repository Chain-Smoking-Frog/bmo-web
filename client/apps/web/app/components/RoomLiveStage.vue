<template>
  <!-- A live talk over the whole window (docs/web.md, 「Live talk」). Closing it, by Esc, Back or its button, only
       shrinks it: the talk is the page's and goes on. -->
  <UModal v-model:open="open" fullscreen :title="$t('room.action.live_talk')" :content="{ onCloseAutoFocus }" :ui="{ content: 'divide-y-0' }">
    <template #content>
      <div data-live-stage class="flex min-h-0 flex-1 flex-col">
        <header class="bmo-window-inset flex shrink-0 items-center gap-2 px-4 pt-[calc(var(--bmo-safe-top)+0.75rem)] pb-2">
          <span class="min-w-0 flex-1 truncate text-lg">{{ props.agent }}</span>
          <UButton
            data-live-lines
            icon="i-material-symbols-forum-outline"
            :color="listed ? 'primary' : 'neutral'"
            :variant="listed ? 'soft' : 'ghost'"
            size="lg"
            :aria-pressed="listed"
            :aria-label="$t('room.action.live_lines')"
            @click="listed = !listed"
          />
          <UButton data-live-shrink icon="i-material-symbols-close-fullscreen" color="neutral" variant="ghost" size="lg" :aria-label="$t('room.action.live_shrink')" @click="open = false" />
        </header>

        <div class="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col items-center gap-4 px-4">
          <canvas ref="canvas" class="h-48 min-h-10 w-full max-w-md shrink text-(--chat-mine-voice)" aria-hidden="true" />
          <div :data-live-state="props.state" class="flex shrink-0 items-center gap-2 text-2xl">
            <UIcon :name="face.icon" class="size-7 shrink-0 text-primary" :class="face.moves" aria-hidden="true" />
            <span role="status">{{ $t(face.words) }}</span>
          </div>
          <div ref="scroller" class="min-h-32 w-full flex-1 overflow-y-auto" @scroll.passive="read">
            <div class="flex min-h-full flex-col justify-end gap-3 py-2">
              <template v-if="listed">
                <div v-for="line in props.lines" :key="line.key" data-live-line class="flex min-w-0 flex-col">
                  <span class="truncate text-sm text-muted">{{ line.name }}</span>
                  <p class="break-words whitespace-pre-wrap">{{ line.words }}</p>
                </div>
              </template>
              <template v-else>
                <div v-for="line in latest" :key="line.who" :data-live-caption="line.who" class="flex min-w-0 flex-col">
                  <span class="truncate text-sm text-muted">{{ line.name }}</span>
                  <p class="text-xl break-words" data-live-words>{{ line.words }}</p>
                </div>
              </template>
            </div>
          </div>
        </div>

        <footer class="mx-auto flex w-full max-w-2xl shrink-0 flex-col items-center gap-3 px-4 pt-2 pb-[calc(var(--bmo-safe-bottom)+1rem)]">
          <button
            v-if="props.times !== null"
            type="button"
            data-live-times
            class="flex w-full min-w-0 flex-col gap-1 rounded-sm text-center text-sm text-muted tabular-nums hover:bg-elevated active:bg-accented"
            @click="props.times.messageId !== null && emit('jump', props.times.messageId)"
          >
            <span class="flex flex-wrap items-center justify-center gap-x-1">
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
          <div class="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-4">
            <UButton
              v-if="props.speaker !== null"
              data-live-speaker
              class="justify-self-end rounded-full"
              icon="i-material-symbols-volume-up"
              :color="props.speaker ? 'primary' : 'neutral'"
              :variant="props.speaker ? 'soft' : 'ghost'"
              size="xl"
              :aria-pressed="props.speaker"
              :aria-label="$t('room.action.live_speaker')"
              @click="emit('speaker')"
            />
            <UButton data-live-end class="col-start-2 rounded-full p-4" color="error" :ui="{ leadingIcon: 'size-8' }" icon="i-material-symbols-close" :aria-label="$t('room.action.live_stop')" @click="emit('stop')" />
          </div>
        </footer>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { useNarrow } from "bmo-ui/app/domain/screen";
import { BMO_MINT } from "#shared/bmo-controls";

import { stageBars, stateFace, STAGE_BINS } from "~/domain/live-stage";

import type { Captions, LiveState, LiveTimes } from "~/domain/live-talk";
import type { TalkTaps } from "~/domain/live-talk-device";
import type { ExactMessageId } from "#shared/types";

const props = defineProps<{
  state: LiveState;
  taps: TalkTaps | null;
  captions: Captions;
  person: string;
  agent: string;
  lines: { key: string; name: string; words: string }[];
  times: LiveTimes | null;
  speaker: boolean | null;
}>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ stop: []; speaker: []; jump: [messageId: ExactMessageId] }>();
const { t } = useI18n();

const face = computed(() => stateFace(props.state));
const latest = computed(() =>
  [
    { who: "person", name: props.person, words: props.captions.person },
    { who: "agent", name: props.agent, words: props.captions.agent }
  ].filter((line) => line.words !== "")
);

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

// The words are kept at their end unless the reader scrolled up.
const listed = ref(false);
const scroller = useTemplateRef<HTMLElement>("scroller");
let atEnd = true;

function read(): void {
  const element = scroller.value;

  if (element !== null) atEnd = element.scrollHeight - element.scrollTop - element.clientHeight < 8;
}

function follow(): void {
  const element = scroller.value;

  if (element !== null && atEnd) element.scrollTop = element.scrollHeight;
}

watch([scroller, listed], () => {
  atEnd = true;
  follow();
}, { flush: "post" });
watch([() => props.captions, () => props.lines], follow, { flush: "post" });

// The focus is not handed back, which would raise a phone's keyboard over the room.
function onCloseAutoFocus(event: Event): void {
  event.preventDefault();
}

const BAR_GAP = 0.4;
// The person's bars, drawn over the agent's, are this share as thick, so both show where they overlap.
const OVER_SHARE = 0.5;
const canvas = useTemplateRef<HTMLCanvasElement>("canvas");
const still = useNarrow("(prefers-reduced-motion: reduce)");
const mic = new Uint8Array(STAGE_BINS);
const heard = new Uint8Array(STAGE_BINS);
const elsewhere = new Uint8Array(STAGE_BINS);
let frame: number | null = null;

// One voice's row of bars, each `share` of the drawn thickness, about the middle of its slot.
function paint(painted: CanvasRenderingContext2D, bars: number[], share: number, colour: string): void {
  const { width, height } = painted.canvas;
  const slot = width / bars.length;
  const thick = slot * (1 - BAR_GAP) * share;

  painted.fillStyle = colour;
  painted.beginPath();

  bars.forEach((level, at) => {
    // Silence still reads as a row.
    const tall = Math.max(thick, level * height);

    painted.roundRect(at * slot + (slot - thick) / 2, (height - tall) / 2, thick, tall, thick / 2);
  });
  painted.fill();
}

// The person's voice and the agent's, each moving with its own sound, wherever the agent's is heard.
function draw(): void {
  const element = canvas.value;
  const painted = element?.getContext("2d");

  if (element && painted) {
    const scale = window.devicePixelRatio;
    const width = Math.round(element.clientWidth * scale);
    const height = Math.round(element.clientHeight * scale);

    if (element.width !== width || element.height !== height) {
      element.width = width;
      element.height = height;
    }

    const taps = props.taps;

    taps?.mic.getByteFrequencyData(mic);
    taps?.heard.getByteFrequencyData(heard);
    taps?.elsewhere.getByteFrequencyData(elsewhere);
    elsewhere.forEach((level, at) => (heard[at] = Math.max(heard[at]!, level)));

    painted.clearRect(0, 0, width, height);
    paint(painted, stageBars(taps === null ? null : heard, still.value), 1, BMO_MINT);
    paint(painted, stageBars(taps === null ? null : mic, still.value), OVER_SHARE, getComputedStyle(element).color);
  }

  frame = requestAnimationFrame(draw);
}

// Drawn only while the view stands.
watch(canvas, (element) => {
  if (frame !== null) cancelAnimationFrame(frame);

  frame = element === null ? null : requestAnimationFrame(draw);
});

onBeforeUnmount(() => {
  if (frame !== null) cancelAnimationFrame(frame);
});
</script>
