import { NAMED_MESSAGES_AT_ONCE } from "#shared/config";
import { exactMessageIdOf } from "#shared/message-ids";
import { wording } from "#shared/wording";

import type { ExactMessageId, MessagePage } from "#shared/types";

export default defineEventHandler(async (event): Promise<MessagePage> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireReadableRoom(event, chatId);

  const query = getQuery(event);
  // Three ways to ask, and a reader uses one of them. `before` walks back into the room's past a
  // page at a time and `after` asks only for what stands past a message already held, which is one
  // row on the ordinary round instead of the whole end of the room again; both name a row the reader
  // holds, and read its position in the room's line. `at` names messages by their own numbers, separated
  // by commas, and brings back those rows alone — what the reader wants when messages it holds were
  // changed, and the one question a cursor cannot ask, since the number before a given one names no row
  // at all as often as not. Each names its message by the exact digits the receiver wrote, since a chat service may number
  // its messages past what a JavaScript number holds.
  const at = query.at === undefined || query.at === ""
    ? []
    : typeof query.at === "string" ? query.at.split(",").map((one) => exactMessageIdOf(one.trim())) : [null];

  if (at.length > NAMED_MESSAGES_AT_ONCE || at.includes(null)) {
    throw fail(400, wording("common.error.bad_cursor"));
  }

  const named = at as ExactMessageId[];
  const after = readMessageCursor(query.after);
  const page = named.length === 1
    ? await readOneMessage(chatId, named[0]!)
    : named.length > 1
      ? await readNamedMessages(chatId, named)
      : after === null
        ? await readMessagePage(chatId, readMessageCursor(query.before), readLimit(query.limit))
        : await readMessagesAfter(chatId, after, readLimit(query.limit));

  // A member reads the conversation; the verdicts recorded on it and how its answers were drafted are the
  // administrator's (docs/web.md, 「Access」).
  return (await signedInUser(event)).administrator ? page : { ...page, messages: page.messages.map((message) => ({ ...message, drafts: null })), judgements: [] };
});
