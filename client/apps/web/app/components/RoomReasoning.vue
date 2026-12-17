<template>
  <!-- What a round at work says of itself while it works (docs/web.md, 「What it is doing right now」): the
       round's own words in Nuxt UI's reasoning block, standing at the conversation's foot. It is no message: no
       photo, name, time, bubble, meta line or menu stands with it, and only the photo's room is kept, so its
       words line up with the message column's. The block is mounted while the round works and unmounted the
       moment it ends, so it never stands saying it thought. -->
  <div class="flex gap-(--chat-face-gap)" data-reasoning>
    <span class="size-(--chat-face) shrink-0" aria-hidden="true" />
    <UChatReasoning
      class="min-w-0 flex-1"
      streaming
      :text="props.lines.join('\n')"
      :ui="{ body: 'max-h-none overflow-visible whitespace-pre-wrap break-keep wrap-anywhere' }"
    />
  </div>
</template>

<script setup lang="ts">
interface Props {
  // The lines the round wrote as it worked, in the order it wrote them, blank lines and drafts of its answer
  // left out (working.ts, roundSaid).
  lines: readonly string[];
}

const props = defineProps<Props>();
</script>
