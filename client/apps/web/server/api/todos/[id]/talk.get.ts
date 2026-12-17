import type { TodoTalk } from "#shared/types";

// Where the talk about one item stands: its messages, kept by the console, and whether the chat agent is answering
// (docs/web.md, 「Talking about an item」).
export default defineEventHandler(async (event): Promise<TodoTalk> => {
  await requireUserSession(event);

  return await readTodoTalk(requireTodoId(event));
});
