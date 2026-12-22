import { describe, expect, spyOn, test } from "bun:test";

import { globalsRestoredAfter } from "../../support/globals";
import { asked, routeOf } from "../../support/nitro";
import { answer, standIn } from "../../support/units";

import { wording } from "../../../apps/web/shared/wording";

import type { LiveTalkLine } from "../../../apps/web/shared/live-talk";

// A live talk's routes (docs/web.md, 「Live talk」): the receiver's words and the voice's sound joined sentence by
// sentence, the sentence a handed turn is answered with, the cut to what was heard, what is refused before
// anything is sent on, and the judgement of whether the speaker is done.

const ROOM = -32;
const OWNER = 7;

let supervisor: Record<string, unknown> = { name: "agent-a", ownerAccount: OWNER, voice: "voice-a", liveOn: true, liveModel: "model-a" };
// Set, a speech stream is refused with this code.
let unsaid: string | null = null;
let events: [string, unknown][] = [];
// A turn's answer the test writes itself and holds open, in place of `events`.
let held: ReadableStream<Uint8Array> | null = null;
// The sound each sentence is answered with, by its words.
const sounds: Record<string, number[]> = {};

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function holdOpen() {
  const encoder = new TextEncoder();
  let writer!: ReadableStreamDefaultController<Uint8Array>;
  let letGo!: () => void;
  const gone = new Promise<void>((resolve) => (letGo = resolve));

  held = new ReadableStream<Uint8Array>({ start: (controller) => void (writer = controller), cancel: () => letGo() });

  return { send: (event: string, data: unknown) => writer.enqueue(encoder.encode(frame(event, data))), gone, close: () => writer.close() };
}

// The lines of an answer still being written, read up to the first of a type.
function reading(response: unknown) {
  const reader = (response as Response).body!.getReader();
  const decoder = new TextDecoder();
  let text = "";

  return {
    async until(type: LiveTalkLine["type"]): Promise<void> {
      while (!text.includes(`"type":"${type}"`)) {
        const next = await reader.read();

        if (next.done) throw new Error(`the answer ended with no ${type} line`);

        text += decoder.decode(next.value, { stream: true });
      }
    },
    cancel: () => reader.cancel()
  };
}

const receiver = standIn("RECEIVER", (one) => {
  const path = one.path.split("?")[0] ?? "";

  if (path === `/rooms/${ROOM}`) return answer({ id: ROOM, title: null, privateOf: OWNER, sealed: false });
  if (path === `/rooms/${ROOM}/own-room`) return answer({ supervisor: null });
  if (path === `/rooms/${ROOM}/answerers`) return answer({ default: "agent-a", items: [], more: false, voice: "agent-a" });
  if (path === `/rooms/${ROOM}/live-turns`) {
    return new Response(held ?? events.map(([event, data]) => frame(event, data)).join(""), { headers: { "content-type": "text/event-stream" } });
  }
  if (path === `/rooms/${ROOM}/messages/51`) return answer({ id: 51, agentName: "agent-a", text: "The first one. The second one." });
  if (path === `/rooms/${ROOM}/messages/53`) return answer({ id: 53, agentName: "agent-a", text: "[voice]", transcript: "The first one." });
  if (path === `/rooms/${ROOM}/messages/52`) return answer({ id: 52, agentName: "agent-b", text: "The first one." });
  if (path === `/rooms/${ROOM}/live-turns/41/said`) return answer({ answerId: 43 });
  if (path === `/rooms/${ROOM}/live-turns/40/said`) return answer({ code: "no-turn", error: "No live turn stands." }, 404);

  return answer({ code: "failed", error: "Not served here." }, 500);
});

standIn("AGENCY", (one) => answer(one.path.split("?")[0] === "/supervisors" ? { items: [supervisor], more: false } : {}));

// What the voice engine answers a judgement with, and its status.
let judged: [unknown, number] = [{}, 200];

const voice = standIn("VOICE", (one) => {
  if (one.path === "/turn-ends") return answer(...judged);
  if (unsaid !== null) return answer({ code: unsaid, error: "No." }, 502);

  const sound = sounds[String(one.body?.text)];

  if (sound === undefined) return answer({ code: "bad-request", error: "Nothing to say." }, 400);

  return new Response(new Uint8Array(sound), { headers: { "content-type": "audio/pcm", "speech-timing": '{"device":"card"}' } });
}, { headers: true });

const globals: Record<string, unknown> = globalThis;

globalsRestoredAfter(["requireReadableRoom", "requireUserSession", "signedInUser", "createError"]);
globals.requireUserSession = async () => ({ user: { name: "tester", id: OWNER }, sid: "bmo.sid=tester" });
globals.signedInUser = async () => ({ id: OWNER, name: "tester", administrator: false });
globals.requireReadableRoom = async () => undefined;

const turnRoute = await routeOf<Response>(import("../../../apps/web/server/api/rooms/[chatId]/live-turn.post"));
const cutRoute = await routeOf<{ answerId: string | null }>(import("../../../apps/web/server/api/rooms/[chatId]/live-cut.post"));
const speechRoute = await routeOf<Response>(import("../../../apps/web/server/api/rooms/[chatId]/live-speech.post"));
const microphoneRoute = await routeOf<null>(import("../../../apps/web/server/api/rooms/[chatId]/live-microphone.post"));

const endRoute = await routeOf<{ ended: boolean; ms: number }>(import("../../../apps/web/server/api/live-turn-ends.post"));

const room = { params: { chatId: String(ROOM) }, context: { readableRooms: new Set([ROOM]) } };

const part = (name: string, value: string) => ({ name, data: new TextEncoder().encode(value) });
const recording = () => ({ ...room, parts: [part("since", "1000"), { name: "file", filename: "turn.wav", type: "audio/wav", data: new Uint8Array([1, 2, 3, 4]) }] });

async function lines(response: unknown): Promise<LiveTalkLine[]> {
  const text = await (response as Response).text();

  return text.split("\n").filter((line) => line !== "").map((line) => JSON.parse(line) as LiveTalkLine);
}

const spoken = (found: LiveTalkLine[]) => found.flatMap((line) => (line.type === "sentence" ? [line.text] : []));

describe("a live turn", () => {
  test("joins each sentence's sound to the words, in order, and says what it took", async () => {
    supervisor = { ...supervisor, liveModel: "model-a" };
    events = [
      ["heard", { messageId: 41, text: "test question", hearMs: 12 }],
      ["words", { text: "The first one. The sec" }],
      ["words", { text: "ond is 3.5 long" }],
      ["ended", { answerId: 42, firstWordMs: 5 }]
    ];
    sounds["The first one."] = [1, 0, 2, 0, 3];
    sounds["The second is 3.5 long"] = [4, 0];

    const found = await lines((await asked(turnRoute, recording())).answer);

    expect(voice.asked.map((one) => one.body)).toEqual([
      { voiceName: "voice-a", text: "The first one." },
      { voiceName: "voice-a", text: "The second is 3.5 long" }
    ]);
    expect(spoken(found)).toEqual(["The first one.", "The second is 3.5 long"]);
    // Whole samples alone travel.
    expect(found.flatMap((line) => (line.type === "sound" ? [[line.index, [...Buffer.from(line.data, "base64")]]] : []))).toEqual([
      [0, [1, 0, 2, 0]],
      [1, [4, 0]]
    ]);
    expect(found[0]).toEqual({ type: "heard", messageId: "41", text: "test question", speaker: null, unknown: null });
    expect(found.find((line) => line.type === "timing")).toMatchObject({ hearMs: 12, speech: { device: "card" } });
    expect(found.at(-1)).toEqual({ type: "ended", answerId: "42", handed: false });

    const sent = receiver.asked.find((one) => one.path === `/rooms/${ROOM}/live-turns`)!.raw!;

    for (const part of ['name="account"', 'name="since"', "audio/wav"]) expect(sent).toContain(part);
  });

  test("logs what its microphone was opened with in one line, and passes none of it on", async () => {
    const label = "Microphone Array (Sound® — High Definition™) ".repeat(2);
    const microphone = JSON.stringify({ label: `${label}\nforged`, echoCancellation: true, sampleRate: 48_000, other: "x" });
    const logged: string[] = [];
    const info = spyOn(console, "info").mockImplementation((line: string) => void logged.push(line));

    events = [["ended", { answerId: null }]];

    try {
      const sent = recording();

      sent.parts.push(part("microphone", microphone));
      await lines((await asked(turnRoute, sent)).answer);
    } finally {
      info.mockRestore();
    }

    expect(logged).toEqual([`room ${ROOM}: a live turn's microphone: ${JSON.stringify({ label: `${label}\nforged`, echoCancellation: true, sampleRate: 48_000 })}`]);
    expect(receiver.asked.findLast((one) => one.path === `/rooms/${ROOM}/live-turns`)!.raw!).not.toContain('name="microphone"');
  });

  test("said over an answer goes on with the words that take no turn, and no other turn does", async () => {
    events = [["heard", { messageId: null, text: "", hearMs: 1 }], ["ended", { answerId: null, firstWordMs: null }]];

    for (const over of [true, false]) {
      receiver.asked.length = 0;

      const sent = recording();

      if (over) sent.parts.push(part("over", "1"));
      await lines((await asked(turnRoute, sent)).answer);

      const raw = receiver.asked.find((one) => one.path === `/rooms/${ROOM}/live-turns`)!.raw!;

      expect(raw.includes('name="passing"')).toBe(over);
      expect(raw.includes(wording("room.message.live_agreements"))).toBe(over);
    }
  });

  test("handed on or failed with no word, says nothing and keeps nothing", async () => {
    for (const [last, ending] of [
      [["ended", { answerId: null, firstWordMs: null }], { type: "ended", answerId: null, handed: true }],
      [["failed", { code: "slow" }], { type: "failed", code: "slow", handed: true, answerId: null }]
    ] as const) {
      events = [["heard", { messageId: 41, text: "test work", hearMs: 1 }], ...(last[0] === "ended" ? [["handed", { request: "test work" }] as [string, unknown]] : []), [...last]];
      voice.asked.length = 0;
      receiver.asked.length = 0;

      const found = await lines((await asked(turnRoute, recording())).answer);

      expect(voice.asked).toEqual([]);
      expect(receiver.asked.filter((one) => one.path.endsWith("/said"))).toEqual([]);
      expect(found.find((one) => one.type === "handed")).toBeDefined();
      expect(found.at(-1)).toEqual(ending);
    }
  });

  test("that heard nothing, or kept nothing, says nothing", async () => {
    for (const [first, ending] of [
      [["heard", { messageId: null, text: "", hearMs: 1 }], { type: "ended", answerId: null, handed: false }],
      [["failed", { code: "unheard" }], { type: "failed", code: "unheard", handed: false, answerId: null }]
    ] as const) {
      events = first[0] === "heard" ? [[...first], ["ended", { answerId: null, firstWordMs: null }]] : [[...first]];
      voice.asked.length = 0;

      const found = await lines((await asked(turnRoute, recording())).answer);

      expect(voice.asked).toEqual([]);
      expect(found.at(-1)).toEqual(ending);
    }
  });

  test("handed on by a supervisor answering alone is said no sentence of its own", async () => {
    supervisor = { ...supervisor, liveModel: null };
    events = [["heard", { messageId: 41, text: "test question", hearMs: 1 }], ["handed", { request: "test question" }], ["ended", { answerId: null, firstWordMs: null }]];
    voice.asked.length = 0;
    receiver.asked.length = 0;

    const found = await lines((await asked(turnRoute, recording())).answer);

    expect(voice.asked).toEqual([]);
    expect(receiver.asked.filter((one) => one.path.endsWith("/said"))).toEqual([]);
    expect(found.at(-1)).toEqual({ type: "ended", answerId: null, handed: true });
    supervisor = { ...supervisor, liveModel: "model-a" };
  });

  test("is refused before the recording goes on where the reader may not talk live", async () => {
    for (const change of [{ liveOn: false }, { ownerAccount: OWNER + 1 }, { voice: "" }]) {
      const held = supervisor;

      supervisor = { ...supervisor, ...change };
      receiver.asked.length = 0;

      expect((await asked(turnRoute, recording())).status).toBe(409);
      expect(receiver.asked.filter((one) => one.path.endsWith("/live-turns"))).toEqual([]);
      supervisor = held;
    }
  });

  test("is cut to what was heard, and a turn held no longer keeps its answer", async () => {
    expect((await asked(cutRoute, { ...room, body: { messageId: "41", text: " The first one. " } })).answer).toEqual({ answerId: "43" });
    expect((await asked(cutRoute, { ...room, body: { messageId: "40", text: "" } })).answer).toEqual({ answerId: null });
    expect(receiver.asked.findLast((one) => one.path.endsWith("/41/said"))!.body).toEqual({ account: OWNER, text: "The first one." });
  });

  test("sounds a sentence while the answer is still being written, and lets both go with the browser", async () => {
    sounds["The first one."] = [1, 0];

    const turn = holdOpen();

    // The stand-in's answer starts with its first event.
    turn.send("heard", { messageId: 41, text: "test question", hearMs: 1 });
    voice.asked.length = 0;

    const lines = reading((await asked(turnRoute, recording())).answer);

    turn.send("words", { text: "The first one. And" });
    await lines.until("sound");
    await lines.cancel();
    await turn.gone;

    expect(voice.asked.map((one) => one.body?.text)).toEqual(["The first one."]);
    held = null;
  });

  test("ends on the receiver's last event, not on its stream's end", async () => {
    sounds["And the rest"] = [2, 0];

    const turn = holdOpen();

    turn.send("heard", { messageId: 41, text: "test question", hearMs: 1 });

    const lines = reading((await asked(turnRoute, recording())).answer);

    turn.send("words", { text: "And the rest" });
    turn.send("ended", { answerId: 42, firstWordMs: 1 });
    await lines.until("ended");
    held = null;
  });
});

describe("a talk's word on its microphone", () => {
  async function told(body: unknown, context = room.context) {
    const logged: string[] = [];
    const info = spyOn(console, "info").mockImplementation((line: string) => void logged.push(line));

    try {
      return { status: (await asked(microphoneRoute, { ...room, context, body })).status, logged };
    } finally {
      info.mockRestore();
    }
  }

  test("is logged as one line of the named fields, each cut short", async () => {
    const { logged } = await told({ stage: "failed", error: `NotReadableError\nforged ${"e".repeat(300)}`, peak: 0.5, silence: null, label: { nested: "x" }, other: "x" });

    expect(logged).toEqual([`room ${ROOM}: a live talk's microphone: ${JSON.stringify({ stage: "failed", error: `NotReadableError\nforged ${"e".repeat(300)}`.slice(0, 200), peak: 0.5, silence: null })}`]);
    expect(logged[0]).not.toContain("\n");
  });

  test("of a room the reader may not write in is refused and not logged", async () => {
    const found = await told({ stage: "opened" }, { readableRooms: new Set<number>() });

    expect(found.status).toBe(404);
    expect(found.logged).toEqual([]);
  });
});

describe("a talk with speech services chosen", () => {
  const chosen = async (with_: Record<string, unknown>, run: () => Promise<void>) => {
    const held = supervisor;

    supervisor = { ...supervisor, ...with_ };
    voice.asked.length = 0;
    receiver.asked.length = 0;

    try {
      await run();
    } finally {
      supervisor = held;
      unsaid = null;
    }
  };

  test("is heard and said by them for the speaker, with no voice of the agent's own", async () => {
    sounds["The first one."] = [1, 0];
    events = [["heard", { messageId: 41, text: "test question", hearMs: 1 }], ["words", { text: "The first one." }], ["ended", { answerId: 42 }]];

    await chosen({ voice: "", liveHearing: 3, liveVoice: 4 }, async () => {
      const found = await lines((await asked(turnRoute, recording())).answer);

      expect(receiver.asked.find((one) => one.path === `/rooms/${ROOM}/live-turns`)!.raw!).toContain('name="hearing"\r\n\r\n3');
      expect(voice.asked.map((one) => [one.body, one.headers?.["owner-key"]])).toEqual([[{ text: "The first one.", service: 4 }, String(OWNER)]]);
      expect(found.at(-1)).toEqual({ type: "ended", answerId: "42", handed: false });
    });
  });

  test("says why one did not hear or say it", async () => {
    await chosen({ liveHearing: 3 }, async () => {
      events = [["failed", { code: "unheard", reason: "service-slow" }]];

      expect((await lines((await asked(turnRoute, recording())).answer)).at(-1)).toEqual({ type: "failed", code: "unheard", handed: false, answerId: null, reason: "service-slow" });
    });

    await chosen({ liveVoice: 4 }, async () => {
      unsaid = "service-key-refused";

      expect((await lines((await asked(speechRoute, { ...room, body: { messageId: "51" } })).answer)).at(-1)).toEqual({ type: "failed", code: "voice", handed: false, answerId: null, reason: "service-key-refused" });
      expect(voice.asked[0]!.body).toMatchObject({ voiceName: "voice-a", service: 4 });
    });
  });
});

describe("whether the speaker is done", () => {
  const sound = () => ({ parts: [{ name: "file", filename: "turn.wav", type: "audio/wav", data: new TextEncoder().encode("test sound") }] });

  test("is the voice engine's judgement of the recording itself, with no room looked up", async () => {
    judged = [{ ended: false, probability: 0.2, ms: 34 }, 200];
    voice.asked.length = 0;
    receiver.asked.length = 0;

    expect((await asked(endRoute, sound())).answer).toEqual({ ended: false, ms: 34 });
    expect(voice.asked.map((one) => [one.method, one.path, one.raw])).toEqual([["POST", "/turn-ends", "test sound"]]);
    expect(receiver.asked).toEqual([]);
  });

  test("fails where the engine judges nothing, and is not asked of it without a recording", async () => {
    for (const [status, told] of [[400, 400], [500, 502]] as const) {
      judged = [{ code: "failed", error: "No model." }, status];

      expect((await asked(endRoute, sound())).status).toBe(told);
    }

    voice.asked.length = 0;

    expect((await asked(endRoute, { parts: [] })).status).toBe(400);
    expect(voice.asked).toEqual([]);
  });
});

describe("a handed turn's answer said", () => {
  const message = (messageId: string) => ({ ...room, body: { messageId } });

  test("is said sentence by sentence, in order", async () => {
    sounds["The first one."] = [1, 0];
    sounds["The second one."] = [2, 0];
    voice.asked.length = 0;

    const found = await lines((await asked(speechRoute, message("51"))).answer);

    expect(spoken(found)).toEqual(["The first one.", "The second one."]);
    expect(voice.asked.map((one) => one.body?.text)).toEqual(["The first one.", "The second one."]);
    expect(found.at(-1)).toEqual({ type: "ended", answerId: null, handed: false });
  });

  test("sent as a voice note is said from its transcript", async () => {
    sounds["The first one."] = [1, 0];

    expect(spoken(await lines((await asked(speechRoute, message("53"))).answer))).toEqual(["The first one."]);
  });

  test("is another agent's never, and none where the reader may not talk live", async () => {
    voice.asked.length = 0;

    expect((await asked(speechRoute, message("52"))).status).toBe(404);
    supervisor = { ...supervisor, liveOn: false };
    expect((await asked(speechRoute, message("51"))).status).toBe(409);
    supervisor = { ...supervisor, liveOn: true };
    expect(voice.asked).toEqual([]);
  });
});
