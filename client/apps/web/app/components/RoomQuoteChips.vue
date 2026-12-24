<template>
  <!-- What the next message quotes, one chip each over the box (docs/web.md, the room screen's sections on reply
       quotes and quoting passages): the whole message a reply answers, or a passage chosen from one, the two scopes
       standing in one row. A chip is pressed to go to the message it came from and taken out by its x. -->
  <ul v-if="reply !== null || quotes.length > 0" class="flex flex-wrap gap-2" :aria-label="$t('room.aria.quote_chips')">
    <li
      v-if="reply !== null"
      class="flex max-w-full min-w-0 items-center gap-1 rounded-sm border-s-2 border-primary bg-elevated/60 ps-2 pe-1"
    >
      <button
        type="button"
        class="flex min-w-0 flex-1 items-center gap-2 py-1 text-start text-sm"
        :aria-label="replyLabel"
        @click="emit('jump', reply.messageId)"
      >
        <UIcon name="i-material-symbols-reply" class="size-4 shrink-0 text-primary" />
        <span class="shrink-0 font-medium text-highlighted">{{ quoteLine.name }}</span>
        <span class="min-w-0 flex-1 truncate text-muted">{{ quoteLine.words }}</span>
      </button>
      <UTooltip :text="$t('room.action.cancel_reply')">
        <UButton
          icon="i-material-symbols-close"
          color="neutral"
          variant="ghost"
          size="xs"
          :aria-label="$t('room.action.cancel_reply')"
          @click="emit('cancel-reply')"
        />
      </UTooltip>
    </li>
    <li
      v-for="quote in quotes"
      :key="quote.key"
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
import { quoteText } from "~/domain/room";

import type { ExactMessageId, Quote } from "#shared/types";
import type { PassageQuote } from "~/domain/passage-quotes";

// The passages waiting to go with the next message, and the whole message the next one answers; the reply is null
// where none is being written.
const quotes = defineModel<PassageQuote[]>("quotes", { required: true });
const props = defineProps<{ reply: Quote | null }>();

const emit = defineEmits<{ jump: [messageId: ExactMessageId]; "cancel-reply": [] }>();

const { t } = useI18n();
const quoteLine = computed(() => (props.reply === null ? { name: "", words: "" } : quoteText(t, props.reply)));
const replyLabel = computed(() => t("room.aria.go_to_quote", { name: quoteLine.value.name }));
</script>
