import { describe, expect, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";

import { wording } from "../../../apps/web/shared/wording";
import { computed, ref } from "vue";

import type { ArchivedMessage, MessagePage } from "../../../apps/web/shared/types";
import KO from "../../fixtures/app/domain/room-feed.test.ko.json";

// A read of the room's end — the news of a message, the stream coming back, the clock — that is
// still on its way when a go to a message replaces the feed must not land on the stretch shown
// instead (docs/web.md, 「Room screen」). Every read here waits on the test's own hand, so which
// answer lands first is the test's to say.

// The framework's own, which a test of the module alone does not bring with it.
const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["computed", "ref"]);
globals.ref = ref;
globals.computed = computed;

interface Asked {
  query: Record<string, unknown>;
  answer: (page: MessagePage) => void;
  refuse: (error: Error) => void;
}

const asked: Asked[] = [];

globals.$fetch = (_url: string, options?: { query?: Record<string, unknown> }) =>
  new Promise<MessagePage>((resolve, reject) => asked.push({ query: options?.query ?? {}, answer: resolve, refuse: reject }));

const { useRoomFeed } = await import("../../../apps/web/app/domain/room");

const CHAT = 7;

function said(messageId: number): ArchivedMessage {
  return { chatId: CHAT, messageId: String(messageId), senderId: 1, senderName: "tester", sentAt: 1_788_000_000 + messageId, text: `${KO.line_34}${messageId}`, imagePath: null, replyToMessageId: null };
}

function page(ids: number[], hasMore = false): MessagePage {
  return { messages: ids.map(said), judgements: [], hasMore };
}

// Lets every answer handed so far be taken in.
async function settled(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) {
    await Promise.resolve();
  }
}

// The one read asked for that matches, taken off the list.
function takeAsked(match: (query: Record<string, unknown>) => boolean): Asked {
  const at = asked.findIndex((one) => match(one.query));

  expect(at).not.toBe(-1);

  return asked.splice(at, 1)[0]!;
}

const endPage = (query: Record<string, unknown>) => query.before === undefined && query.after === undefined && query.at === undefined;

// A feed holding the room's end, rows 1 to 100, with the room going on to 150 since.
async function feedAtEnd(): Promise<ReturnType<typeof useRoomFeed>> {
  asked.length = 0;

  const feed = useRoomFeed(wording, CHAT);
  const loading = feed.load();

  takeAsked(endPage).answer(page(Array.from({ length: 100 }, (_, at) => at + 1), true));
  await loading;

  return feed;
}

// Going to message 20: the stretch around it, which stops short of the room's end.
async function goTo20(feed: ReturnType<typeof useRoomFeed>): Promise<void> {
  const going = feed.loadAround("20");

  takeAsked((query) => query.at === "20").answer(page([20]));
  takeAsked((query) => query.before === "20").answer(page([18, 19], true));
  takeAsked((query) => query.after === "20").answer(page([21, 22], true));
  await going;
}

describe("a read of the room's end and a go to a message crossing", () => {
  test("the stream coming back reads the end, and the end lands under what is held", async () => {
    const feed = await feedAtEnd();
    const reading = feed.refresh();

    takeAsked(endPage).answer(page([99, 100, 101]));
    await reading;

    expect(feed.messages.value.at(-1)?.messageId).toBe("101");
  });

  test("an end read asked before the go lands on nothing", async () => {
    const feed = await feedAtEnd();
    const reading = feed.refresh();
    const end = takeAsked(endPage);

    await goTo20(feed);
    end.answer(page([148, 149, 150]));
    await reading;
    await settled();

    expect(feed.messages.value.map((message) => message.messageId)).toEqual(["18", "19", "20", "21", "22"]);
    expect(feed.newer.value).toBe(true);
  });

  test("news read past the old end before the go lands on nothing", async () => {
    const feed = await feedAtEnd();
    const catching = feed.catchUp("150");
    const past = takeAsked((query) => query.after === "100");

    await goTo20(feed);
    past.answer(page([150]));
    await catching;
    await settled();

    expect(feed.messages.value.map((message) => message.messageId)).toEqual(["18", "19", "20", "21", "22"]);
  });
});

// The room's end read after messages were missed — a stream down across a restart, a tab asleep —
// shares no row with what is held, and joins on only once the missed stretch is read
// (docs/web.md, 「A page joins the room's line where its rows stand」).
describe("a read of the room's end past a gap", () => {
  const ids = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, at) => from + at);

  test("reads what was missed past the newest row held, and the end joins on after it", async () => {
    const feed = await feedAtEnd();
    const reading = feed.refresh();

    takeAsked(endPage).answer(page(ids(141, 150), true));
    await settled();
    takeAsked((query) => query.after === "100").answer(page(ids(101, 150)));
    await reading;

    expect(feed.messages.value.map((message) => message.messageId)).toEqual(ids(1, 150).map(String));
  });

  test("a gap wider than one read leaves the feed the room's end alone", async () => {
    const feed = await feedAtEnd();
    const reading = feed.refresh();

    takeAsked(endPage).answer(page(ids(941, 950), true));
    await settled();
    takeAsked((query) => query.after === "100").answer(page(ids(101, 600), true));
    await reading;

    expect(feed.messages.value.map((message) => message.messageId)).toEqual(ids(941, 950).map(String));
    expect(feed.older.value).toBe(true);
  });
});

describe("a line that lands earlier than the newest row", () => {
  const timed = (messageId: number, sentAt: number): ArchivedMessage => ({ ...said(messageId), sentAt: said(sentAt).sentAt });
  const shown = (feed: ReturnType<typeof useRoomFeed>): string[] => feed.messages.value.slice(-3).map((message) => message.messageId);
  const end = (rows: ArchivedMessage[]): MessagePage => ({ messages: rows, judgements: [], hasMore: true });

  test("is read with the room's end where the read past the newest row leaves it out", async () => {
    const feed = await feedAtEnd();
    const catching = feed.catchUp("101");

    takeAsked((query) => query.after === "100").answer(page([]));
    await settled();
    takeAsked(endPage).answer(end([said(99), timed(101, 99), said(100)]));
    await catching;

    expect(shown(feed)).toEqual(["99", "101", "100"]);
  });

  test("stands in the end's order where the whole second it was sent in tells no change", async () => {
    const feed = await feedAtEnd();
    const reading = feed.refresh();

    takeAsked(endPage).answer(end([said(98), said(100), said(99)]));
    await reading;

    expect(shown(feed)).toEqual(["98", "100", "99"]);
  });

  test("moves where the end has it once its time is told anew", async () => {
    const feed = await feedAtEnd();
    const catching = feed.catchUp("99");

    takeAsked((query) => query.after === undefined && !endPage(query)).answer(end([timed(99, 101)]));
    await settled();
    takeAsked(endPage).answer(end([said(98), said(100), timed(99, 101)]));
    await catching;

    expect(shown(feed)).toEqual(["98", "100", "99"]);
  });
});

describe("news of several messages at once", () => {
  const ids = (messages: ArchivedMessage[]) => messages.map((message) => message.messageId);
  const read = (id: number): ArchivedMessage => ({ ...said(id), text: "read" });
  const news = ["40", "10", "30", "20", "50", "101", "102"];
  const upTo = (last: number) => Array.from({ length: last }, (_, at) => String(at + 1));

  test("is answered by one read of the held rows and one past the end, and every row changes", async () => {
    const feed = await feedAtEnd();
    const catching = feed.catchUp(news);

    takeAsked((query) => query.at === "10,20,30,40,50").answer({ messages: [10, 20, 30, 40, 50].map(read), judgements: [], hasMore: false });
    await settled();
    takeAsked((query) => query.after === "100").answer(page([101, 102]));
    await catching;

    expect(asked).toHaveLength(0);
    expect(ids(feed.messages.value)).toEqual(upTo(102));
    expect(ids(feed.messages.value.filter((message) => message.text === "read"))).toEqual(["10", "20", "30", "40", "50"]);
  });

  test("still brings the new messages where the read of the held rows fails, and says it failed", async () => {
    const feed = await feedAtEnd();
    const catching = feed.catchUp(news);

    takeAsked((query) => query.at !== undefined).refuse(new Error("refused"));
    await settled();
    takeAsked((query) => query.after === "100").answer(page([101, 102]));
    await catching;

    expect(ids(feed.messages.value)).toEqual(upTo(102));
    expect(feed.failure.value).not.toBeNull();
  });

  test("reads only the held rows in a feed standing back in the room", async () => {
    const feed = await feedAtEnd();

    await goTo20(feed);

    const catching = feed.catchUp(["21", "150", "18"]);

    takeAsked((query) => query.at === "18,21").answer(page([18, 21]));
    await catching;

    expect(asked).toHaveLength(0);
    expect(ids(feed.messages.value)).toEqual(["18", "19", "20", "21", "22"]);
  });
});

// A room whose chat service numbers its messages past 2^53, neighbours a JavaScript number reads as one (docs/web.md,
// 「A message's id」): every row stands under its own id, and every read past, before or at a row names it by its digits.
describe("a room numbered past 2^53", () => {
  const high = (at: number) => String(3_973_025_898_369_060_353n + BigInt(at));
  const highPage = (ats: number[], hasMore = false): MessagePage => ({
    messages: ats.map((at) => ({ ...said(at), messageId: high(at) })),
    judgements: [],
    hasMore
  });

  test("pages back, reads past its end and reads one row by each row's digits", async () => {
    asked.length = 0;

    const feed = useRoomFeed(wording, CHAT);
    const loading = feed.load();

    takeAsked(endPage).answer(highPage([3, 4, 5], true));
    await loading;

    const older = feed.loadOlder();

    takeAsked((query) => query.before === high(3)).answer(highPage([0, 1, 2]));
    await older;

    const edited = feed.catchUp(high(4));

    takeAsked((query) => query.at === high(4)).answer(highPage([4]));
    await edited;

    const landed = feed.catchUp(high(6));

    takeAsked((query) => query.after === high(5)).answer(highPage([6]));
    await landed;

    expect(feed.messages.value.map((message) => message.messageId)).toEqual([0, 1, 2, 3, 4, 5, 6].map(high));
  });
});

// A read refused as one of a room that does not stand is what takes a screen to the room's new number (docs/web.md,
// 「A room given another number」); any other failure says nothing of the room.
test("a room's feed says a read was refused as a room that does not stand, and says it of no other failure", async () => {
  const held = globals.$fetch;
  let status = 503;
  let missing = 0;

  globals.$fetch = async () => await Promise.reject(Object.assign(new Error("refused"), { statusCode: status }));

  try {
    const feed = useRoomFeed(wording, CHAT, () => (missing += 1));

    await feed.load();
    expect(missing).toBe(0);

    status = 404;
    await feed.load();
    expect(await feed.loadAround("20")).toBe(false);
    expect(missing).toBe(2);
  } finally {
    globals.$fetch = held;
  }
});

// The saved copy standing while the room is read (docs/web.md, 「Room screen」, the saved copy).
describe("a saved copy standing in the feed", () => {
  const saved = () => ({ messages: [1, 2, 3].map(said), hasMore: true });

  function standing(): ReturnType<typeof useRoomFeed> {
    asked.length = 0;

    const feed = useRoomFeed(wording, CHAT);

    expect(feed.stand(saved())).toBe(true);

    return feed;
  }

  const ids = (feed: ReturnType<typeof useRoomFeed>) => feed.messages.value.map((message) => message.messageId);

  test("gives its place to the page read, which shares no row with it", async () => {
    const feed = standing();

    expect(await feed.loadOlder()).toBe(0);

    const loading = feed.load();

    takeAsked(endPage).answer(page([80, 81], true));
    await loading;

    expect([ids(feed), feed.kept.value, feed.fresh.value]).toEqual([["80", "81"], false, true]);
  });

  test("is replaced by the end when news arrives before the first read lands", async () => {
    const feed = standing();
    const catching = feed.catchUp("90");

    expect(asked.map((one) => one.query.after)).toEqual([undefined]);
    takeAsked(endPage).answer(page([89, 90]));
    await catching;

    expect([ids(feed), feed.older.value]).toEqual([["89", "90"], false]);
  });

  test("is replaced by the end of a read of news begun before it stood", async () => {
    asked.length = 0;

    const feed = useRoomFeed(wording, CHAT);
    const catching = feed.catchUp("90");

    expect(feed.stand(saved())).toBe(true);
    takeAsked(endPage).answer(page([89, 90]));
    await catching;

    expect(ids(feed)).toEqual(["89", "90"]);
  });

  test("is taken off a room that does not stand, and stays where the read fails otherwise", async () => {
    const feed = standing();
    const failing = feed.load();

    takeAsked(endPage).refuse(Object.assign(new Error("down"), { statusCode: 500 }));
    await failing;
    expect([ids(feed), feed.kept.value, feed.fresh.value]).toEqual([["1", "2", "3"], true, false]);

    const missing = feed.load();

    takeAsked(endPage).refuse(Object.assign(new Error("gone"), { statusCode: 404 }));
    await missing;
    expect([ids(feed), feed.kept.value, feed.fresh.value]).toEqual([[], false, false]);
  });

  test("does not stand once a read of the room has begun", () => {
    asked.length = 0;

    const feed = useRoomFeed(wording, CHAT);

    void feed.load();

    expect(feed.stand(saved())).toBe(false);
  });
});
