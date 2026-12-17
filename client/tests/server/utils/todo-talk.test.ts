import { expect, test } from "bun:test";

import "../../support/nitro";
import { answer, standIn } from "../../support/units";
import { placeOf } from "../../support/item-place";
import { scratchWebDatabase } from "../../support/web-database";

import type { TodoItem } from "../../../apps/web/shared/types";

// The talk about an item as the console keeps it in its own table (docs/web.md, 「Talking about an item」): the
// owner's words written at once, more refused while they are answered, the message handed to the receiver with the item
// as its topic and the messages said before it, the chat agent's answer written when it comes, and why a message came back
// with nothing where it did; each item's talk read back alone, and every change told as the console's word.

await scratchWebDatabase();

// The receiver's talk, held until the test lets it answer, as a message waits behind a running round.
let release: (reply: Response) => void = () => undefined;

const receiver = standIn("RECEIVER", (one) => {
  if (one.path === "/talks") return new Promise<Response>((resolve) => (release = resolve));

  return answer({ code: "not-found", error: "no route" }, 404);
});

const { onConsoleEvent } = await import("../../../apps/web/server/utils/console-events");
const { itemTopic, readTodoTalk, sayAboutItem } = await import("../../../apps/web/server/utils/todo-talk");
const { wording } = await import("../../../apps/web/shared/wording");

const heard: unknown[] = [];

onConsoleEvent((event) => heard.push(event));

// An item as the board reads it, with only what the talk reads of it set: its place among them, which is what the
// head of a talk says where a hold is winding down.
function item(id: number, over: Partial<TodoItem> = {}): TodoItem {
  return {
    id, title: `Item ${id}`, done: false, mergedInto: null, status: "pending", approved: true,
    stopped: null, place: placeOf(id, "waiting"), ...over
  } as TodoItem;
}

async function handed(count: number): Promise<void> {
  for (let tries = 0; tries < 100 && receiver.asked.filter((one) => one.path === "/talks").length < count; tries += 1) {
    await Bun.sleep(10);
  }
}

async function settled(id: number): Promise<Awaited<ReturnType<typeof readTodoTalk>>> {
  for (let tries = 0; tries < 100; tries += 1) {
    const now = await readTodoTalk(id);

    if (!now.answering) return now;

    await Bun.sleep(10);
  }

  throw new Error("the talk did not settle");
}

test("writes the owner's words at once, refuses more while they are answered, and writes the answer when it comes", async () => {
  heard.length = 0;

  await sayAboutItem(item(41), "Why is this held?");

  const waiting = await readTodoTalk(41);

  expect(waiting.answering).toBe(true);
  expect(waiting.messages.map((message) => [message.todoId, message.speaker, message.text])).toEqual([[41, "owner", "Why is this held?"]]);
  expect(sayAboutItem(item(41), "And then?")).rejects.toMatchObject({ statusCode: 409, message: wording("job.error.talk_busy") });

  await handed(1);
  expect(receiver.asked.at(-1)).toMatchObject({
    path: "/talks",
    body: { topic: { kind: "item", id: 41, title: "Item 41", status: "pending", held: false, hold: null }, messages: [], said: "Why is this held?" }
  });

  release(answer({ answer: "It waits on its deployment." }));

  const done = await settled(41);

  expect(done.messages.map((message) => [message.speaker, message.text])).toEqual([
    ["owner", "Why is this held?"],
    ["bmo", "It waits on its deployment."]
  ]);
  expect(done.failure).toBeNull();
  expect(heard).toEqual([
    { name: "todo-talk", data: { todoId: 41 } },
    { name: "todo-talk", data: { todoId: 41 } }
  ]);
  expect((await readTodoTalk(42)).messages).toEqual([]);
});

test("hands on the earlier messages, and a message refused for a rest writes no answer and says why", async () => {
  await sayAboutItem(item(41), "When does it go live?");
  await handed(2);

  expect(receiver.asked.at(-1)?.body?.messages).toEqual([
    { owner: true, text: "Why is this held?" },
    { owner: false, text: "It waits on its deployment." }
  ]);

  release(answer({ code: "resting", error: "the agent rests" }, 409));

  const done = await settled(41);

  expect(done.messages.at(-1)?.text).toBe("When does it go live?");
  expect(done.failure).toBe(wording("documents.message.unanswered_resting"));
});

test("names a held item's hold, a stopped one as stopped and one still ending as stopping", () => {
  expect(itemTopic(item(5, { status: "held" }))).toMatchObject({ held: true, hold: "pause", stopping: false });
  expect(itemTopic(item(5, { status: "held", stopped: { reason: null, place: null, failures: 0 } as TodoItem["stopped"], place: placeOf(5, "stopping") })))
    .toMatchObject({ held: true, hold: "stop", stopping: true });
  expect(itemTopic(item(6, { mergedInto: 9, done: true }))).toMatchObject({ held: false, hold: null, mergedInto: 9, done: true });
});
