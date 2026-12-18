<template>
  <!-- A message written in markdown stands as its chat shows it, unless an expression sits inside it or the
       metadata carried formatting: an expression and every format are placed by their offset into the text as
       written, and formatting taken out of the text would move every offset after it, so such a bubble reads
       its formatting off the entities instead (docs/web.md, 「Telegram formatting」). A web address in the
       words opens in a new tab, as it does in the markdown. Words chosen with the mouse are copied as the bubble
       shows them (domain/bubble-copy). -->
  <div v-if="pasted" class="flex flex-col gap-1">
    <template v-for="(segment, at) in segments" :key="at">
      <PastedBlock v-if="segment.kind === 'paste'" :text="segment.text" />
      <TelegramText v-else :text="segment.text" :expressions="segment.expressions" :formats="segment.formats" :markdown="markdown" :chat-id="chatId" :message-id="messageId" />
    </template>
  </div>
  <MarkdownText v-else-if="asMarkdown" :text="text" kind="message" @copy="copied" />
  <p v-else-if="!blocked" class="whitespace-pre-wrap" @copy="copied"><TelegramFragment v-for="(fragment, at) in fragments" :key="at" :fragment="fragment" :chat-id="chatId" :message-id="messageId" :state="open" /></p>
  <div v-else class="tg-message whitespace-pre-wrap" @copy="copied"><TelegramFragment v-for="(fragment, at) in fragments" :key="at" :fragment="fragment" :chat-id="chatId" :message-id="messageId" :state="open" /></div>
</template>
<script setup lang="ts">
import { copyBubbleSelection } from "../domain/bubble-copy";
import { pasteSegments } from "../domain/pasted";
import { telegramFragments } from "../domain/telegram-fragments";

import type { ExactMessageId, TelegramExpression, TelegramFormat } from "#shared/types";

const props = defineProps<{ text: string; expressions?: TelegramExpression[]; formats?: TelegramFormat[]; markdown?: boolean; chatId: number; messageId: ExactMessageId }>();

// A text that holds fenced pastes is cut at them: the words between go the way any words do, each paste to its own block.
const segments = computed(() => pasteSegments(props.text, props.formats ?? [], props.expressions ?? []));
const pasted = computed(() => segments.value.some((one) => one.kind === "paste"));
// The words as the formatting sends them: one plain run where no entity stands, fragments nested as they nest.
const fragments = computed(() => telegramFragments(props.text, props.formats ?? [], props.expressions ?? []));
// Markdown draws the bubble when no custom emoji needs the words as they were; where an entity carries
// formatting, the bubble reads it off the entities instead, over the words as written.
const asMarkdown = computed(() => props.markdown === true && (props.formats?.length ?? 0) === 0 && fragments.value.every((one) => one.kind !== "emoji"));
// A block among the fragments — a quote or a pre — stands the whole bubble as a block list rather than one line.
const blocked = computed(() => fragments.value.some((one) => one.kind === "pre" || one.kind === "quote"));
// The slots the reader has opened: spoilers uncovered and expandable quotes unfolded, by their slot in this message.
const open = reactive(new Set<number>());

function copied(event: ClipboardEvent): void {
  if (event.currentTarget instanceof HTMLElement) {
    copyBubbleSelection(event, event.currentTarget);
  }
}
</script>

<style>
/* Inline code, a pre block and a quote inside a bubble stand on surfaces stepped from the bubble's own
   ground, as every surface inside one does (docs/web.md, 「Telegram formatting」, 「The conversation's
   measures」). */
.tg-code {
  padding: 0.1em 0.35em;
  border-radius: var(--ui-radius);
  background-color: var(--ui-bg-elevated);
  font-family: var(--font-mono);
  font-size: max(0.9em, 0.875rem);
  color: var(--ui-text-highlighted);
}

.tg-pre {
  margin: 0.25em 0;
  padding: 0.4em 0.7em;
  border-radius: var(--ui-radius);
  background-color: var(--ui-bg-elevated);
  font-family: var(--font-mono);
  font-size: max(0.9em, 0.875rem);
  color: var(--ui-text-highlighted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* A pre whose fence named a real language is code, which keeps its lines and scrolls sideways, as every
   other code block of the console does. */
.tg-pre[data-language]:not([data-language="text" i], [data-language="txt" i], [data-language="plaintext" i], [data-language="monospace" i], [data-language="md" i], [data-language="markdown" i]) {
  white-space: pre;
  overflow-wrap: normal;
  overflow-x: auto;
}

/* A quoted block under a leading rule, as the console already draws every other quote. */
.tg-quote {
  --tg-quote-ground: var(--bubble, var(--ui-bg));
  position: relative;
  margin: 0.25em 0;
  padding: 0.15em 0.5em 0.15em 0.9em;
  border-inline-start: 2px solid var(--ui-border-accented);
  color: var(--ui-text-muted);
}

/* An expandable quote stands closed to a few lines until pressed, and a press opens it whole (docs/web.md,
   「Telegram formatting」); it and its spoilers take their ground and its changes from the bubble's own
   surfaces. */
.tg-quote--press {
  cursor: pointer;
  border-radius: var(--ui-radius);
}

.tg-quote--press:hover {
  --tg-quote-ground: var(--ui-bg-elevated);
  background-color: var(--ui-bg-elevated);
}

.tg-quote--press:active {
  --tg-quote-ground: var(--ui-bg-accented);
  background-color: var(--ui-bg-accented);
}

/* Three lines, cut by `clip` on both axes: a box that is its own formatting context would narrow beside the meta
   line's float. */
.tg-quote--closed {
  max-height: calc(3lh + 0.3em);
  overflow: clip;
  overflow-clip-margin: content-box;
}

/* A folded quote fades into its own ground at the foot, so folded reads apart from open at a glance; an open
   one has no fade. */
.tg-quote--closed::after {
  content: "";
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 1lh;
  background-image: linear-gradient(to bottom, transparent, var(--tg-quote-ground));
  pointer-events: none;
}

/* The chevron that says a quote may fold rides in its corner, drawn in the quote's own ink, above the fade. */
.tg-quote-mark {
  position: absolute;
  z-index: 1;
  inset-inline-end: 0.5em;
  bottom: 4px;
  color: var(--ui-text-muted);
}

/* A spoiler stands on a ground of the bubble's own surface, its words blurred behind it until pressed; the press
   uncovers them and lets them be selected again. The ground stays under the uncovered words too, as the markdown
   spoiler keeps it, so the press that covers it again has a place to land and a colour of its own. */
.tg-spoiler {
  cursor: pointer;
  border-radius: var(--ui-radius);
  background-color: var(--ui-bg-elevated);
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}

.tg-spoiler-closed .tg-spoiler-words {
  padding: 0 0.25em;
  filter: blur(6px);
  user-select: none;
  pointer-events: none;
}

.tg-spoiler:hover {
  background-color: var(--ui-bg-accented);
}

.tg-spoiler:active {
  background-color: var(--ui-bg-accented);
}
</style>
