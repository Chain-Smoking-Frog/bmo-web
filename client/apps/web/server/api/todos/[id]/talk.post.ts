import { TALK_LIMIT } from "#shared/config";
import { wording } from "#shared/wording";

interface TalkBody {
  text?: unknown;
}

// One message of the talk about an item: the words are written down at once and the chat agent's answer later, and
// every tab reading the live section hears the talk move. Whoever may write the item talks, as the console's route
// scope judges (docs/web.md, 「Talking about an item」).
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  await requireUserSession(event);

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
