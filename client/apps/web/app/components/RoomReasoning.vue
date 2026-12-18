<template>
  <!-- What a round at work says of itself while it works (docs/web.md, 「What it is doing right now」): the one
       line the round last said of itself in Nuxt UI's reasoning block, standing at the conversation's foot. It wears its
       speaker's photo, which the sender run round it draws into the room kept here, and the bubble's inner room
       (--chat-pad-x, --chat-pad-y) so its words start where an answer's do, and it is still no message: no name,
       time, bubble, meta line or menu stands with it. The block is mounted while the round works and
       unmounted the moment it ends, so it never stands saying it thought. -->
  <!-- It keeps a row's quarter step round itself and takes the slide a row takes while messages are chosen,
       keeping the choosing column clear on its far side so the slide never cuts it. -->
  <div class="my-[calc(var(--chat-message-gap)/4)] flex max-w-[calc(100%-var(--chat-choose-room))] gap-(--chat-face-gap)" :class="asideSlide(props.selecting)" data-reasoning>
    <span class="size-(--chat-face) shrink-0" aria-hidden="true" />
    <UChatReasoning
      class="min-w-0 flex-1 px-(--chat-pad-x) py-(--chat-pad-y)"
      streaming
      :text="props.line"
      :ui="{ body: 'max-h-none overflow-visible whitespace-pre-wrap break-keep wrap-anywhere' }"
    />
  </div>
</template>

<script setup lang="ts">
import { asideSlide } from "~/domain/room";

interface Props {
  // What the round says of itself right now: the one line its stream last brought, blank and answer-marked lines
  // read as nothing said (working.ts, roundSaid).
  line: string;
  selecting: boolean;
}

const props = defineProps<Props>();
</script>
