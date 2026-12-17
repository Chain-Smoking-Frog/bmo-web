import { wording } from "#shared/wording";

import { publishConsoleEvent } from "./console-events";
import { useWebSql } from "./db";
import { fail } from "./fail";
import { receiver, receiverCall } from "./receiver";
import { unansweredWords } from "./talk-unanswered";

import type { TalkSpeaker, TodoItem, TodoTalk, TodoTalkMessage } from "#shared/types";

// The talk about each item (docs/web.md, 「Talking about an item」): the console's own `todo_talk` table, tied to the
// item's number, since bmo-job keeps no talk of an item. The receiver's talk takes the earlier messages from its caller,
// so the thread is kept here: the owner's words as soon as they are sent, and the chat agent's answer when the talk
// answers. A second is the time a message keeps.

/** The console's word that an item's talk moved, the owner's alone as the talk is his private chat. */
export const TODO_TALK_WORD = "todo-talk";

// A row as the database answers it, its whole numbers as the text of the number.
interface TalkRow {
  id: number | string;
  todoId: number | string;
  speaker: string;
  text: string;
  saidAt: number | string;
}

/** The messages one item's talk carries, oldest first. */
export async function readTodoTalkMessages(todo: number): Promise<TodoTalkMessage[]> {
  const rows = await useWebSql().all(`SELECT id, todo_id AS "todoId", speaker, text, said_at AS "saidAt"
       FROM todo_talk WHERE todo_id = $1 ORDER BY id`, todo) as TalkRow[];

  return rows.map((row) => ({
    id: Number(row.id),
    todoId: Number(row.todoId),
    speaker: row.speaker as TalkSpeaker,
    text: row.text,
    saidAt: Number(row.saidAt)
  }));
}

async function say(todo: number, speaker: TalkSpeaker, text: string, now: number = Date.now()): Promise<void> {
  await useWebSql().run(`INSERT INTO todo_talk (todo_id, speaker, text, said_at) VALUES ($1, $2, $3, $4)`,
    todo, speaker, text, Math.floor(now / 1000));
}

// A message of the talk is the receiver's (its `docs/api.md`, 「Talks」): a round of the owner's private chat on the
// default answerer's session, which reads the item itself with its TODO verb. One message of an item's talk is answered
// at a time; where each talk stands is this process's to hold, and every tab of the owner's hears that it moved.

const answering = new Set<number>();
const failures = new Map<number, string>();

/** The talk as the panel reads it: its messages, and where the chat agent stands on it. */
export async function readTodoTalk(todo: number): Promise<TodoTalk> {
  return { messages: await readTodoTalkMessages(todo), answering: answering.has(todo), failure: failures.get(todo) ?? null };
}

/** The item as the receiver's item topic names it: its number, title and the state its talk's head says. */
export function itemTopic(item: TodoItem): Record<string, unknown> {
  const held = item.status === "held";

  return {
    kind: "item",
    id: item.id,
    title: item.title,
    done: item.done,
    mergedInto: item.mergedInto,
    held,
    hold: held ? (item.stopped === null ? "pause" : "stop") : null,
    // A hold whose place says the item's job still ends is winding down, which is what the head of the talk says.
    stopping: item.place.state === "stopping",
    approved: item.approved,
    status: item.status
  };
}

async function answer(item: TodoItem, earlier: TodoTalkMessage[], said: string): Promise<void> {
  const messages = earlier.map((message) => ({ owner: message.speaker === "owner", text: message.text }));

  try {
    const answered = await receiverCall(
      receiver().POST("/talks", { body: { topic: itemTopic(item), messages, said } })
    );
    const words = answered.answer?.trim() ?? "";

    if (words === "") {
      failures.set(item.id, wording("documents.message.unanswered_silent"));
    } else {
      await say(item.id, "bmo", words);
    }
  } catch (error) {
    failures.set(item.id, unansweredWords(error));
  } finally {
    answering.delete(item.id);
    publishConsoleEvent(TODO_TALK_WORD, { todoId: item.id });
  }
}

/**
 * The owner's words about an item: written down at once, and the message handed to the receiver, whose answer is
 * written when it comes. Words said while the last are still being answered are refused.
 */
export async function sayAboutItem(item: TodoItem, said: string): Promise<void> {
  if (answering.has(item.id)) {
    throw fail(409, wording("job.error.talk_busy"));
  }

  answering.add(item.id);
  failures.delete(item.id);

  let earlier: TodoTalkMessage[];

  try {
    earlier = await readTodoTalkMessages(item.id);
    await say(item.id, "owner", said);
  } catch (error) {
    answering.delete(item.id);
    throw error;
  }

  publishConsoleEvent(TODO_TALK_WORD, { todoId: item.id });
  void answer(item, earlier, said);
}
