import { acted, actOnMessage, messageToActOn } from "../../../../../utils/message-acts";

import type { MessageAct } from "#shared/types";

// The signed-in person's own message sent again to each chat service that holds it unsent (the receiver's
// `docs/api.md`, 「Messages」). The message answers at once, the sends going on behind the answer.
export default defineEventHandler(async (event): Promise<MessageAct> => {
  const acted_ = await messageToActOn(event);
  const message = await actOnMessage(acted_, "POST", "/resends");

  return acted(message);
});
