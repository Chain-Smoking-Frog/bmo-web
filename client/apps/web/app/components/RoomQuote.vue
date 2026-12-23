<template>
  <!-- The quotes taken from one message, in one card (docs/web.md, the room screen's sections on reply quotes and
       quoting passages): the bar on the leading edge, a small preview of what the message carried, who said it and the
       quoted part of the original text with a highlighter mark around it and the words put on it after. A passage's
       original is cut to the context length with an ellipsis on each side cut; where the original cannot be found the
       passage itself stands marked. A message quoted several times, or one several passages were chosen from, names
       that source once. Pressing the card goes to that message; one the archive does not hold goes nowhere. One title
       on the card's button carries the whole original text, so hovering shows a single tooltip. -->
  <div
    data-quote
    :data-passage-quote="passaged ? '' : undefined"
    class="flex max-w-full min-w-0 flex-col gap-1"
  >
    <button
      type="button"
      class="flex max-w-full min-w-0 flex-col gap-1 rounded-md border-s-2 border-primary bg-default/60 py-1 ps-2 pe-3 text-start text-sm transition-colors hover:bg-default active:bg-accented disabled:cursor-default disabled:hover:bg-default/60"
      :disabled="!jumpable"
      :aria-label="label"
      :title="title"
      @click.stop="emit('jump', first.messageId)"
    >
      <span class="flex min-w-0 items-center gap-2">
        <img
          v-if="media?.kind === 'picture'"
          :src="media.sticker ? framedAddress(imageUrl(props.chatId, first.messageId), frames) : imageUrl(props.chatId, first.messageId)"
          alt=""
          loading="lazy"
          class="size-10 shrink-0"
          :class="media.sticker ? 'object-contain' : 'rounded-sm object-cover'"
        />
        <TelegramAsset
          v-else-if="media?.kind === 'sticker'"
          class="size-10 shrink-0 object-contain"
          :attachment="media.attachment"
          :chat-id="props.chatId"
          :message-id="first.messageId"
          :fallback="found.words"
        />
        <!-- A video's first frame, as its player stands it. -->
        <video
          v-else-if="media?.kind === 'video' && media.attachment.available"
          :src="`${mediaUrl('video', props.chatId, first.messageId)}?item=${media.attachment.id}#t=0.1`"
          preload="metadata"
          muted
          playsinline
          aria-hidden="true"
          class="pointer-events-none size-10 shrink-0 rounded-sm bg-black object-cover"
        />
        <UIcon v-else-if="media !== null" :name="mediaIcon(media.kind)" class="size-5 shrink-0 text-dimmed" />

        <span class="flex min-w-0 flex-col gap-0.5">
          <span v-if="name !== ''" class="truncate font-medium" :class="jumpable ? 'text-highlighted' : 'text-muted'">{{ name }}</span>
        </span>
      </span>

      <!-- What each quote stands: a passage against its original text with the quoted part marked, a whole reply's
           own words with the line breaks it was said with, and the words put on a passage after. -->
      <template v-for="(quote, at) in props.quotes" :key="at">
        <span v-if="quote.scope === 'passage'" class="line-clamp-4 whitespace-pre-wrap text-default">
          <template v-if="snippets[at] !== null">{{ snippets[at]!.prefix }}<mark data-quote-mark class="rounded-sm bg-warning/25 text-default">{{ snippets[at]!.match }}</mark>{{ snippets[at]!.suffix }}</template>
          <mark v-else data-quote-mark class="rounded-sm bg-warning/25 text-default">{{ quote.text }}</mark>
        </span>
        <span v-else-if="phraseOf(quote) !== ''" class="line-clamp-4 whitespace-pre-wrap text-default">{{ phraseOf(quote) }}</span>
        <span v-if="(quote.note ?? '') !== ''" class="whitespace-pre-wrap text-default">{{ quote.note }}</span>
      </template>
    </button>
  </div>
</template>

<script setup lang="ts">
import { QUOTE_ORIGINS } from "~/domain/quote-origins";
import { quoteSnippet } from "~/domain/quote-context";
import { mediaUrl } from "~/domain/player";
import { quoteText } from "~/domain/room";
import { useStickerFrames } from "~/domain/sticker-play";
import { imageUrl } from "~/domain/urls";

import { framedAddress } from "#shared/sticker-frames";
import { withoutMark } from "#shared/text-marks";

import type { ExactMessageId, Quote } from "#shared/types";
import type { QuoteMedia } from "~/domain/room";

const props = defineProps<{ quotes: Quote[]; chatId: number }>();

const emit = defineEmits<{ jump: [messageId: ExactMessageId] }>();

const { t } = useI18n();
const origins = inject(QUOTE_ORIGINS, null);
const first = computed(() => props.quotes[0]!);
// The sender stands over the card the same for a whole reply and for passages. A line of the older shape names the
// id alone, so only the sender stands.
const name = computed(() => first.value.senderName ?? (first.value.source === undefined ? t("room.label.unknown_message") : ""));
const passaged = computed(() => first.value.scope === "passage");
const jumpable = computed(() => first.value.senderName !== null || first.value.source !== undefined);
const label = computed(() => (name.value !== "" ? t("room.aria.go_to_quote", { name: name.value }) : t("room.aria.quote_go_to_source", { id: first.value.messageId })));
const found = computed(() => quoteText(t, first.value));
// What the answered message carried stands as a small preview only where the quote stands the whole message.
const media = computed(() => (passaged.value ? null : found.value.media));
// A sticker the answered message was sent as plays as it does in its own row (docs/web.md, the room screen's wordless messages).
const frames = useStickerFrames();

// The whole text of the message a quote was taken from: the archive's copy for a passage first, then a loaded room
// message or one already read, and a read asked for once where neither holds it.
function originOf(quote: Quote): string | null {
  const source = quote.sourceText !== undefined && quote.sourceText !== "" ? { text: quote.sourceText, literal: quote.literal } : (origins?.textOf(quote.messageId) ?? null);

  return source === null ? null : withoutMark(source).words;
}

const snippets = computed(() =>
  props.quotes.map((quote) => {
    if (quote.scope !== "passage") return null;

    const original = originOf(quote);

    return original === null ? null : quoteSnippet(original, quote.text);
  })
);

const title = computed(() => {
  const quote = first.value;
  const original = originOf(quote);

  return original === null || original === "" ? (quote.scope === "passage" ? quote.text : quoteText(t, quote).words) : original;
});

watchEffect(() => {
  if (!import.meta.client || origins === null) return;

  for (const quote of props.quotes) {
    if (quote.scope !== "passage" || (quote.sourceText !== undefined && quote.sourceText !== "")) continue;
    if (origins.textOf(quote.messageId) === null) void origins.load(quote.messageId);
  }
});

// What a quote stands as its phrase: the passage as it was chosen, or the answered message's words.
function phraseOf(quote: Quote): string {
  return quote.scope === "passage" ? quote.text : quoteText(t, quote).words;
}

// The mark a carried thing with no picture of its own stands as.
function mediaIcon(kind: Exclude<QuoteMedia["kind"], "picture">): string {
  switch (kind) {
    case "voice":
      return "i-material-symbols-mic-outline";
    case "video":
      return "i-material-symbols-video-file-outline";
    case "sticker":
      return "i-material-symbols-add-reaction-outline";
    case "file":
      return "i-material-symbols-draft-outline";
  }
}
</script>
