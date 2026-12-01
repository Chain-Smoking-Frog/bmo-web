import { TALK_LIMIT } from "#shared/config";
import { wording } from "#shared/wording";

import { signedInUser } from "../../../utils/accounts";
import { isOwnerLogin } from "../../../utils/owner";

interface TalkBody {
  text?: unknown;
}

// One turn of the talk about an item: the words are written down at once and the chat agent's answer later, and
// every tab of the owner's hears the talk move. The talk is the owner's private chat, so any other account's words
// are refused before anything is written (docs/web.md, 「Talking about an item」).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireUserSession(event);

  if (!(await isOwnerLogin(await signedInUser(event)))) throw fail(403, wording("todo.error.talk_owner_only"));

  const id = requireTodoId(event);
  const body = await readBody<TalkBody>(event);
  const text = typeof body?.text === "string" ? body.text.trim() : "";

  if (text === "") {
    throw fail(400, wording("common.error.say_to_bmo_empty"));
  }

  if (text.length > TALK_LIMIT) {
    throw fail(400, wording("common.error.too_long", { n: TALK_LIMIT }));
  }

  const item = await readTodoItem(id);

  if (item === null) throw fail(404, wording("job.error.talk_item_absent"));

  await sayAboutItem(item, text);

  return { ok: true };
});
