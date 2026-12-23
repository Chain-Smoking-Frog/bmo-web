import { reactive } from "vue";

import type { InjectionKey, Ref } from "vue";
import type { Marked } from "#shared/text-marks";
import type { ArchivedMessage, ExactMessageId, MessagePage } from "#shared/types";

// Where a quote finds the whole text of the message it was taken from (docs/web.md, the room screen's section on
// quoting passages): the room's loaded messages first, then the text read once for a message not loaded.
export interface QuoteOrigins {
  textOf: (messageId: ExactMessageId) => Marked | null;
  load: (messageId: ExactMessageId) => Promise<void>;
}

export const QUOTE_ORIGINS: InjectionKey<QuoteOrigins> = Symbol("quote-origins");

export function useQuoteOrigins(chatId: number, messages: Ref<ArchivedMessage[]>): QuoteOrigins {
  const cached = reactive(new Map<ExactMessageId, Marked>());
  const asking = new Map<ExactMessageId, Promise<void>>();

  function textOf(messageId: ExactMessageId): Marked | null {
    const held = cached.get(messageId);

    if (held !== undefined) return held;

    const message = messages.value.find((one) => one.messageId === messageId);

    return message ?? null;
  }

  async function load(messageId: ExactMessageId): Promise<void> {
    if (textOf(messageId) !== null) return;

    let pending = asking.get(messageId);

    if (pending === undefined) {
      pending = $fetch<MessagePage>(`/api/rooms/${chatId}/messages`, { query: { at: messageId } })
        .then((page) => {
          const message = page.messages[0];

          if (message !== undefined) cached.set(messageId, message);
        })
        .catch(() => undefined)
        .finally(() => {
          asking.delete(messageId);
        });
      asking.set(messageId, pending);
    }

    await pending;
  }

  return { textOf, load };
}
