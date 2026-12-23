import { messageQuotes, quotedMessage, rewrittenQuote } from "~/domain/passage-quotes";
import type { ArchivedItem, FeedItem } from "~/domain/room";
import type { Quote } from "#shared/types";
import type { PassageQuote, SourceReader } from "~/domain/passage-quotes";
import type { Island } from "bmo-ui/app/domain/island";
import type { ComposerTray } from "~/domain/room-move";
import type { ComposedMessage } from "~/domain/attachments";
import type { Ref } from "vue";
import type { useConfirm } from "~/domain/confirm";

// Answering and quoting: the reply under the box, the passages quoted from messages and Escape taking them back
// (docs/web.md, 「Room screen」).
export function useRoomQuoting(outer: {
  island: Island;
  askFirst: ReturnType<typeof useConfirm>;
  items: Readonly<Ref<FeedItem[]>>;
  replyTarget: Ref<Quote | null>;
  composer: Readonly<Ref<{ focus: () => void; attach: (files: File[]) => void; clear: (options?: { keepPreviews?: boolean }) => void; handOver: () => ComposerTray; takeOver: (tray: ComposerTray) => void } | null>>;
  selecting: Ref<boolean>;
  quotingKey: Ref<string | null>;
  passageQuotes: Ref<PassageQuote[]>;
  quoteSource: Readonly<Ref<SourceReader>>;
  itemOf: (key: string) => ArchivedItem | undefined;
  send: (message: ComposedMessage, fromBox?: boolean, answering?: Quote | null) => Promise<void>;
  removeMessage: (key: string) => Promise<void>;
  editRow: (item: { messageId: string }, text: string) => Promise<void>;
  stopSelecting: () => void;
}) {
  const { island, askFirst, items, replyTarget, composer, selecting, quotingKey, passageQuotes, quoteSource, itemOf, send, removeMessage, editRow, stopSelecting } = outer;
  const { t } = useI18n();

  // The menu's reply: the next send answers this message, and the keyboard goes to the box.
  function startReply(key: string): void {
    const item = itemOf(key);

    if (item === undefined) {
      return;
    }

    replyTarget.value = replyOf(item);
    void nextTick(() => composer.value?.focus());
  }

  // The menu's quote: the message's words are opened to the browser's own selection, so the reader picks the part to
  // quote on any screen; a finger's hold there selects rather than choosing. The hint names the next step, since a
  // selection made on a phone shows nothing until it is read.
  const QUOTE_HINT_KEY = "room-quote-choose-words";

  function startQuote(key: string): void {
    if (selecting.value) stopSelecting();

    quotingKey.value = key;
    island.say({
      key: QUOTE_HINT_KEY,
      title: t("room.status.quote_choose_words"),
      duration: null,
      actions: [{ label: t("common.action.cancel"), press: stopQuote }]
    });
  }

  // The one way out of asking to quote: the row goes back to what it was and the hint comes down with it.
  function stopQuote(): void {
    quotingKey.value = null;
    island.settle(QUOTE_HINT_KEY);
  }

  // A press outside the row asked to quote, the box and the hint, or Esc where no box stands, gives the asking up; a
  // selection standing means words are being chosen, which the press may be adjusting.
  function onQuotePress(event: MouseEvent): void {
    const target = event.target;

    if (
      target instanceof Element &&
      target.closest("[data-quoting], [data-quote-panel], [data-quote-note], [data-quote-menu], [role='status']") === null &&
      (getSelection()?.isCollapsed ?? true)
    ) {
      stopQuote();
    }
  }

  function onQuoteKey(event: KeyboardEvent): void {
    if (event.key === "Escape" && document.querySelector("[data-quote-panel]") === null && document.querySelector("[data-quote-menu]") === null) {
      stopQuote();
    }
  }

  watch(quotingKey, (key, before) => {
    if (key !== null && before === null) {
      document.addEventListener("click", onQuotePress, true);
      document.addEventListener("keydown", onQuoteKey);
    } else if (key === null) {
      document.removeEventListener("click", onQuotePress, true);
      document.removeEventListener("keydown", onQuoteKey);
    }
  });

  onScopeDispose(() => {
    if (import.meta.client) {
      document.removeEventListener("click", onQuotePress, true);
      document.removeEventListener("keydown", onQuoteKey);
    }
  });

  // A passage added to the box ends the asking: the part was chosen, the row goes back to what it was,
  // and the keyboard goes to the composer.
  watch(
    () => passageQuotes.value.length,
    (now, before) => {
      if (now <= before) return;

      stopQuote();
      void nextTick(() => composer.value?.focus());
    }
  );

  // The quote a send answering this message carries.
  function replyOf(item: ArchivedItem): Quote {
    return {
      messageId: item.messageId,
      scope: "message",
      senderName: item.senderName,
      text: item.text,
      ...(item.literal === true ? { literal: true } : {}),
      pictured: item.imageUrl !== null,
      ...(item.stickerPicture === true ? { sticker: true } : {}),
      attachment: item.attachments?.[0] ?? null
    };
  }

  // The message a send of passages answers: the reply the box holds, else the one message every passage came from where
  // they all came from one.
  function quotesReply(quotes: readonly PassageQuote[]): Quote | null {
    if (replyTarget.value !== null) return replyTarget.value;

    const sources = new Set(quotes.map((quote) => quote.messageId));
    const [only] = sources;
    const item = sources.size === 1 ? items.value.find((held): held is ArchivedItem => held.messageId === only) : undefined;

    return item === undefined ? null : replyOf(item);
  }

  // Sending words just chosen as a reply: one or several passages go at once as one message, a reply where they all
  // came from one message, leaving the box and what it holds as they stand.
  function sendQuote(quotes: PassageQuote[]): void {
    if (quotes.length === 0) return;

    stopQuote();
    void send({ text: quotedMessage("", quotes), files: [] }, false, quotesReply(quotes));
  }

  // A passage of the reader's own sent message given new words, or taken out where they are null: the message is
  // edited to the words it would have been sent as, and one left with nothing is deleted as any message is.
  async function rewriteQuote(rowKey: string, at: number, note: string | null): Promise<void> {
    const item = itemOf(rowKey);
    const quoted = item === undefined ? null : messageQuotes(item.text, quoteSource.value);

    if (item === undefined || quoted === null) return;

    const text = rewrittenQuote(quoted, at, note);

    if (text.trim() === "") {
      await removeMessage(rowKey);

      return;
    }

    if (note === null) {
      const taken = await askFirst({
        title: t("room.message.quote_delete_ask"),
        item: quoted.quotes[at]?.text ?? "",
        effect: t("room.message.quote_delete_note"),
        confirm: t("common.action.delete")
      });

      if (!taken) return;
    }

    try {
      await editRow(item, text);
    } catch (error) {
      island.fail(error, t("room.error.edit_failed"));
    }
  }

  function cancelReply(): void {
    replyTarget.value = null;
  }

  // Esc in the box drops the reply, when there is one to drop.
  function onEscape(event: KeyboardEvent): void {
    if (replyTarget.value === null) {
      return;
    }

    event.preventDefault();
    cancelReply();
  }

  return { startReply, startQuote, stopQuote, quotesReply, sendQuote, rewriteQuote, cancelReply, onEscape };
}
