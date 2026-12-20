import { wording } from "#shared/wording";

import { untilLetGo } from "../utils/live-request";
import { askTurnEnd } from "../utils/live-talk";
import { spoolForm } from "../utils/streamed-forms";

import type { LiveTurnEnd } from "#shared/live-talk";

// Whether what was said so far in a live talk is finished (docs/web.md, 「Live talk」). It is asked within a pause in
// the speech and shows nothing of any room, so it asks for a session alone and looks up no room.
export default defineEventHandler(async (event): Promise<LiveTurnEnd> => {
  await requireUserSession(event);

  const form = await spoolForm(event, "file", 0);
  const aborted = untilLetGo(event);

  try {
    const file = form.files[0];

    if (file === undefined || file.size === 0) throw fail(400, wording("room.error.no_voice"));

    return await askTurnEnd(file, aborted.signal);
  } finally {
    await form.drop();
  }
});
