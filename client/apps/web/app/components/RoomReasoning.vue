<template>
  <!-- What a round at work says of itself while it works (docs/web.md, 「What it is doing right now」): the one
       line the round says of itself now, in Nuxt UI's reasoning block standing at the conversation's foot. It wears its
       speaker's photo, which the sender run round it draws into the room kept here, and the bubble's inner room
       (--chat-pad-x, --chat-pad-y) so its words start where an answer's do, and it is still no message: no name,
       time, bubble, meta line or menu stands with it. It stands while the round has a line to say and folds to
       nothing once it has none, so it never stands saying it thought. -->
  <!-- The words stand in a moving list of their own, its one item keyed by the line and the list filling by
       unfolding (docs/web.md, 「Motion」): when the round says a new one the old folds to nothing as the new
       unfolds from nothing, so the block changes its word without the screen jumping. The line a block first
       stands is laid out at its full size from the first frame, the list moving nothing as it is first drawn.
       The fold a reader left it at is kept by the screen against the round, not here, so it outlives every line
       and every remount, and the block never opens itself on a reader who folded it. -->
  <!-- It keeps a row's quarter step round itself and takes the slide a row takes while messages are chosen,
       keeping the choosing column clear on its far side so the slide never cuts it. -->
  <div class="my-[calc(var(--chat-message-gap)/4)] flex max-w-[calc(100%-var(--chat-choose-room))] gap-(--chat-face-gap)" :class="asideSlide(props.selecting)" data-reasoning>
    <span class="size-(--chat-face) shrink-0" aria-hidden="true" />
    <UChatReasoning
      class="min-w-0 flex-1 px-(--chat-pad-x) py-(--chat-pad-y)"
      streaming
      :auto-open="false"
      :open="props.open"
      :text="props.line"
      :ui="{ body: 'max-h-none overflow-visible whitespace-pre-wrap break-keep wrap-anywhere' }"
      @update:open="emit('update:open', $event)"
    >
      <MovingList tag="div" filling="unfolds">
        <p :key="props.line">{{ props.line }}</p>
      </MovingList>
    </UChatReasoning>
  </div>
</template>

<script setup lang="ts">
import { asideSlide } from "~/domain/room";

interface Props {
  // What the round says of itself right now: the one line its stream last brought, blank and answer-marked lines
  // read as nothing said (working.ts, roundSaid).
  line: string;
  // Whether the block stands open, as the screen keeps it for this round.
  open: boolean;
  selecting: boolean;
}

const props = defineProps<Props>();
const emit = defineEmits<{ "update:open": [open: boolean] }>();
</script>
