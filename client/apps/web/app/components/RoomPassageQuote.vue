<template>
  <!-- One passage a message quoted, inside its bubble (docs/web.md, the room screen's section on quoting passages):
       the line naming the message it came from, pressed to go there, the passage under a bar, and the words put on
       it after. -->
  <div data-passage-quote class="mt-2 flex min-w-0 flex-col gap-1 first:mt-0">
    <button
      type="button"
      class="flex min-w-0 flex-col gap-0.5 rounded-md border-s-2 border-primary bg-default/60 py-1 ps-2 pe-3 text-start text-sm transition-colors hover:bg-default active:bg-accented"
      :aria-label="$t('room.aria.quote_go_to_source', { id: props.quote.messageId })"
      @click.stop="emit('jump', props.quote.messageId)"
    >
      <span class="truncate text-muted">{{ props.quote.source }}</span>
      <span class="line-clamp-4 whitespace-pre-wrap text-default">{{ props.quote.text }}</span>
    </button>
    <p v-if="props.quote.note !== ''" class="whitespace-pre-wrap">{{ props.quote.note }}</p>
  </div>
</template>

<script setup lang="ts">
import type { ExactMessageId } from "#shared/types";
import type { MessageQuote } from "~/domain/passage-quotes";

const props = defineProps<{ quote: MessageQuote }>();

const emit = defineEmits<{ jump: [messageId: ExactMessageId] }>();
</script>
