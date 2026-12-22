<template>
  <!-- A bubble's tail off its foot on the photo's side, in the bubble's own colour (docs/web.md,
       「The run's last bubble carries the tail」). Every bubble carries it, drawn out as far as the
       bubble's `--chat-tail` says, so one that stops being its run's last can draw it back in. -->
  <span
    aria-hidden="true"
    class="bubble-tail pointer-events-none absolute bottom-0"
    :class="props.side === 'right' ? '-scale-x-100' : ''"
    :data-side="props.side"
  />
</template>

<script setup lang="ts">
import type { MessageSide } from "~/domain/room";

interface Props {
  side: MessageSide;
}

const props = defineProps<Props>();
</script>

<style scoped>
/* Every measure of the tail is read off the photo, its step from the bubble and the bubble's small
   corner. At rest its concave edge is an arc on the photo circle's centre, a photo's radius and the
   step together, which meets the bubble's side running straight down it; the mask cuts that arc out of
   the bubble's own ground. The clip is one outline that runs, with `--chat-tail`, from the bubble's own
   small corner to that tail, its points matched one to one, so body and tail stay one shape on the way.
   It reaches the corner's radius into the bubble, under the bubble's content. The right side's tail is
   the left one turned about. */
.bubble-tail {
  --tail-face-radius: calc(var(--chat-face) / 2);
  --tail-arc-radius: calc(var(--tail-face-radius) + var(--chat-face-gap));
  --tail-arc-end: asin(tan(atan2(calc(var(--tail-face-radius) + 1px), var(--tail-arc-radius))));
  --tail-tuck: max(0px, 0.5px - 5px * var(--chat-tail));
  --tail-spare: max(0px, 10px * var(--chat-tail) - 9px);
  --tail-arc: radial-gradient(
    circle var(--tail-arc-radius) at calc(var(--tail-face-radius) * -1) 0,
    transparent calc(100% - 0.5px),
    #000 calc(100% + 0.5px)
  );
  width: calc(var(--chat-face-gap) + var(--chat-radius-joined));
  height: var(--tail-face-radius);
  background-color: var(--bubble);
  -webkit-mask-image: var(--tail-arc);
  mask-image: var(--tail-arc);
  clip-path: polygon(
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(0deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + (var(--tail-arc-radius) * (cos(var(--tail-arc-end) * 0) - 1) - var(--tail-spare)) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(0deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (var(--tail-face-radius) - var(--tail-arc-radius) * sin(var(--tail-arc-end) * 0)) * var(--chat-tail)),
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(7.5deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + (var(--tail-arc-radius) * (cos(var(--tail-arc-end) * 0.1667) - 1) - var(--tail-spare)) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(7.5deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (var(--tail-face-radius) - var(--tail-arc-radius) * sin(var(--tail-arc-end) * 0.1667)) * var(--chat-tail)),
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(15deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + (var(--tail-arc-radius) * (cos(var(--tail-arc-end) * 0.3333) - 1) - var(--tail-spare)) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(15deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (var(--tail-face-radius) - var(--tail-arc-radius) * sin(var(--tail-arc-end) * 0.3333)) * var(--chat-tail)),
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(22.5deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + (var(--tail-arc-radius) * (cos(var(--tail-arc-end) * 0.5) - 1) - var(--tail-spare)) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(22.5deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (var(--tail-face-radius) - var(--tail-arc-radius) * sin(var(--tail-arc-end) * 0.5)) * var(--chat-tail)),
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(30deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + (var(--tail-arc-radius) * (cos(var(--tail-arc-end) * 0.6667) - 1) - var(--tail-spare)) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(30deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (var(--tail-face-radius) - var(--tail-arc-radius) * sin(var(--tail-arc-end) * 0.6667)) * var(--chat-tail)),
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(37.5deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + (var(--tail-arc-radius) * (cos(var(--tail-arc-end) * 0.8333) - 1) - var(--tail-spare)) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(37.5deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (var(--tail-face-radius) - var(--tail-arc-radius) * sin(var(--tail-arc-end) * 0.8333)) * var(--chat-tail)),
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(45deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + (var(--tail-arc-radius) * (cos(var(--tail-arc-end) * 1) - 1) - var(--tail-spare)) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(45deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (var(--tail-face-radius) - var(--tail-arc-radius) * sin(var(--tail-arc-end) * 1)) * var(--chat-tail)),
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(60deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + ((var(--tail-arc-radius) * (cos(var(--tail-arc-end)) - 1) - var(--tail-spare)) * 0.6667) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(60deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (-1px) * var(--chat-tail)),
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(75deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + ((var(--tail-arc-radius) * (cos(var(--tail-arc-end)) - 1) - var(--tail-spare)) * 0.3333) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(75deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (-1px) * var(--chat-tail)),
    calc(var(--chat-face-gap) + (var(--chat-radius-joined) * (1 - cos(90deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) + ((var(--tail-arc-radius) * (cos(var(--tail-arc-end)) - 1) - var(--tail-spare)) * 0) * var(--chat-tail)) calc(100% - (var(--chat-radius-joined) * (1 - sin(90deg)) + var(--tail-tuck)) * (1 - var(--chat-tail)) - (-1px) * var(--chat-tail)),
    100% 100%,
    100% calc(100% - var(--chat-radius-joined) * (1 - var(--chat-tail)) - var(--tail-face-radius) * var(--chat-tail))
  );
}

.bubble-tail[data-side="left"] {
  inset-inline-start: calc(var(--chat-face-gap) * -1);
}

.bubble-tail[data-side="right"] {
  inset-inline-end: calc(var(--chat-face-gap) * -1);
}
</style>
