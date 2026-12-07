<template>
  <!-- The passages waiting to go with the next message, one chip each over the box (docs/web.md, the room screen's
       section on quoting passages): the words put on it, or the passage where none were, pressed to go to where it
       was chosen, and an x taking it out. -->
  <ul data-quote-chips class="flex flex-wrap gap-2" :aria-label="$t('room.aria.quote_chips')">
    <li
      v-for="quote in quotes"
      :key="quote.key"
      data-quote-chip
      class="flex max-w-full min-w-0 items-center gap-1 rounded-sm border border-default ps-2"
    >
      <button
        type="button"
        class="flex min-w-0 items-center gap-1.5 py-1 text-start text-sm"
        :aria-label="$t('room.aria.quote_go_to_source', { id: quote.messageId })"
        @click="emit('jump', quote.messageId)"
      >
        <UIcon name="i-material-symbols-format-quote-outline" class="size-4 shrink-0 text-dimmed" />
        <span class="max-w-60 truncate" :class="quote.note === '' ? 'text-muted' : 'text-default'">{{ quote.note === "" ? quote.text : quote.note }}</span>
      </button>
      <UTooltip :text="$t('room.action.quote_remove')">
        <UButton
          icon="i-material-symbols-close"
          color="neutral"
          variant="ghost"
          size="xs"
          :aria-label="$t('room.action.quote_remove')"
          @click="quotes = quotes.filter((one) => one.key !== quote.key)"
        />
      </UTooltip>
    </li>
  </ul>
</template>

<script setup lang="ts">
import type { ExactMessageId } from "#shared/types";
import type { PassageQuote } from "~/domain/passage-quotes";

const quotes = defineModel<PassageQuote[]>("quotes", { required: true });

const emit = defineEmits<{ jump: [messageId: ExactMessageId] }>();
</script>
