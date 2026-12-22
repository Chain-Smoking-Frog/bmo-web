import { LIVE_MICROPHONE_FIELDS } from "#shared/live-talk";

import { requireWritableRoom } from "../../../utils/room-reach";

const TEXT_CHARS = 200;

// The named fields alone, each a plain value, so that what a browser says stays one line of the log.
function reportLine(said: unknown): string {
  const read = Object(said) as Record<string, unknown>;
  const kept: Record<string, unknown> = {};

  for (const name of LIVE_MICROPHONE_FIELDS) {
    const value = read[name];

    if (typeof value === "string") kept[name] = value.slice(0, TEXT_CHARS);
    else if (typeof value === "number" || typeof value === "boolean" || value === null) kept[name] = value;
  }

  return JSON.stringify(kept);
}

// A talk's word on its microphone, logged for the operator alone: it reaches the log where no turn did
// (docs/web.md, 「Live talk」).
export default defineEventHandler(async (event): Promise<null> => {
  await requireUserSession(event);

  const chatId = requireChatId(event);

  await requireWritableRoom(event, chatId);
  console.info(`room ${chatId}: a live talk's microphone: ${reportLine(await readBody(event))}`);

  // Answered 204.
  return null;
});
