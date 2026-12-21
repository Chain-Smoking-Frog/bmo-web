<template>
  <!-- A live talk's stage under the top bar (docs/web.md, 「Live talk」): the sound's spectrum, large, and under it
       what the person said last and what the agent says. -->
  <div data-live-stage class="pe-(--feed-gutter)">
    <UContainer class="flex flex-col items-center gap-3 py-3">
      <canvas ref="canvas" class="h-24 w-full max-w-md text-primary [@media(max-height:40rem)]:h-12" aria-hidden="true" />
      <div class="flex w-full max-w-2xl flex-col gap-2">
        <div v-for="line in lines" :key="line.who" :data-live-caption="line.who" class="flex min-w-0 flex-col">
          <span class="truncate text-sm text-muted">{{ line.name }}</span>
          <!-- Two lines' room, which the words fill from the foot, so the newest stand and nothing below moves. -->
          <div class="flex h-12 flex-col justify-end overflow-hidden">
            <p class="text-base leading-6 break-words" data-live-words>{{ line.words }}</p>
          </div>
        </div>
      </div>
    </UContainer>
  </div>
</template>

<script setup lang="ts">
import { useNarrow } from "bmo-ui/app/domain/screen";

import { stageBars, STAGE_BINS } from "~/domain/live-stage";

import type { Captions, LiveState } from "~/domain/live-talk";
import type { TalkTaps } from "~/domain/live-talk-device";

const props = defineProps<{ state: LiveState; taps: TalkTaps | null; captions: Captions; person: string; agent: string }>();

const lines = computed(() => [
  { who: "person", name: props.person, words: props.captions.person },
  { who: "agent", name: props.agent, words: props.captions.agent }
]);

const BAR_GAP = 0.4;
const canvas = useTemplateRef<HTMLCanvasElement>("canvas");
const still = useNarrow("(prefers-reduced-motion: reduce)");
const spectrum = new Uint8Array(STAGE_BINS);
let frame: number | null = null;

function draw(now: number): void {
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

    const source = props.state === "speaking" ? props.taps?.heard : props.taps?.mic;

    source?.getByteFrequencyData(spectrum);

    const bars = stageBars(props.state, source === undefined ? null : spectrum, now, still.value);
    const slot = width / bars.length;
    const thick = slot * (1 - BAR_GAP);

    painted.clearRect(0, 0, width, height);
    painted.fillStyle = getComputedStyle(element).color;
    painted.beginPath();

    bars.forEach((level, at) => {
      // Silence still reads as a row.
      const tall = Math.max(thick, level * height);

      painted.roundRect(at * slot + (slot - thick) / 2, (height - tall) / 2, thick, tall, thick / 2);
    });
    painted.fill();
  }

  frame = requestAnimationFrame(draw);
}

onMounted(() => (frame = requestAnimationFrame(draw)));
onBeforeUnmount(() => {
  if (frame !== null) cancelAnimationFrame(frame);
});
</script>
