import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import {
  agentAvatar,
  archivedRows,
  botAvatar,
  botSpeaker,
  buildDays,
  copyItemOf,
  deletedBody,
  feedReads,
  keptRows,
  mergedMessages,
  reactionViews,
  identitySeed,
  nameColour,
  needsPage,
  pendingItems,
  quoteGroups,
  quoteText,
  RUN_JOIN_SECONDS,
  runPlace,
  answererTypists,
  sendMark,
  senderIdentity,
  senderRuns,
  stickerEmojiOf,
  roundAnswer,
  sideLayout,
  sideOf,
  withoutMediaMark,
  atFoot,
  messageSenderName
} from "../../../apps/web/app/domain/room";
import { typingWords } from "../../../apps/web/app/domain/presence";
import { outboxOf, withChecking, withFailed, withSent } from "../../../apps/web/app/domain/outbox";

import type { ArchivedMessage, Judgement } from "../../../apps/web/shared/types";
import type { TypingEntry } from "../../../apps/web/app/domain/presence";
import { bmoLabel, holdCatalogue } from "../../../apps/web/app/domain/agents";
import { catalogueRow } from "../../support/catalogue";
import { FACE_TONES, hueOf } from "../../../apps/web/app/domain/avatars";
import type { AvatarIndex } from "../../../apps/web/app/domain/avatars";
import type { RunState } from "../../../apps/web/app/domain/events";
import type { PickedFile } from "../../../apps/web/app/domain/attachments";
import { OWNER_ID as owner, MESSAGE_ID, ROOM_ID } from "../../support/ids";
import KO from "../../fixtures/app/domain/room.test.ko.json";
import marks from "../../../apps/web/i18n/data/ko.yaml";
import { registerChatAgent } from "../../../apps/web/shared/agent-names";
import { registerDeployedChatAgent } from "../../support/chat-agent";
import { globalsRestoredAfter } from "../../support/globals";

// The chat agent as the deployment's settings name it, which a room falls back to where no agent has spoken.
registerChatAgent({ name: "agent-a", label: "agent-a" });
afterAll(() => registerDeployedChatAgent());

// The host's zone and locale the days of a feed are read in, as the app's settings carry them.
globalsRestoredAfter(["useAppConfig"]);
Object.assign(globalThis, { useAppConfig: () => ({ bmoUi: { zone: "Asia/Seoul", locale: "ko-KR", dateLocale: "ko" } }) });

const avatars: AvatarIndex = new Map();
const speaker = { id: owner, name: "owner" };
const imageUrl = (chatId: number, messageId: string, place = 0): string => `/api/images/${chatId}/${messageId}${place > 0 ? `?place=${place}` : ""}`;

function archived(messageId: number, text: string, senderName = "owner"): ArchivedMessage {
  return {
    chatId: ROOM_ID,
    messageId: String(messageId),
    senderId: senderName === "agent-a" ? 87 : owner,
    senderName,
    agent: senderName === "agent-a",
    sentAt: 1_788_000_000,
    text,
    imagePath: null,
    replyToMessageId: null
  };
}

// A message somebody other than the owner sent: another person in a group room.
function bySomeoneElse(messageId: number, text: string): ArchivedMessage {
  return { ...archived(messageId, text, "Carol"), senderId: 4_218_991 };
}

function picked(name: string, previewUrl: string | null): PickedFile {
  return { key: `k:${name}`, file: new File(["x"], name, { type: "image/jpeg" }), previewUrl };
}

// The pictures one send put out go on the screen as one album, gathered by the album the sender
// named them into and never by how close together they arrived.
describe("an album of pictures", () => {
  function picture(messageId: number, album: number | null, text = ""): ArchivedMessage {
    return { ...archived(messageId, text, "agent-a"), imagePath: `/kept/${messageId}.jpg`, album: album === null ? null : String(album) };
  }

  test("stands as one row, its caption on it and every picture in the order they went", () => {
    const rows = buildDays(wording, [archived(1, KO.line_82), picture(-2, -2, KO.line_82_2), picture(-3, -2), picture(-4, -2), archived(5, KO.line_82_3)], new Map(), imageUrl, avatars)
      .flatMap((day) => day.items);

    expect(rows.map((row) => row.messageId)).toEqual(["1", "-2", "5"]);
    expect(rows[1]!.shownText).toBe(KO.line_86);
    expect(rows[1]!.album).toEqual(["-2", "-3", "-4"].map((messageId) => ({ messageId, place: 0, src: imageUrl(ROOM_ID, messageId) })));
  });

  test("pictures sent one at a time stay rows of their own, however close together", () => {
    const rows = buildDays(wording, [picture(7, null, KO.line_91), picture(8, null, KO.line_91_2)], new Map(), imageUrl, avatars).flatMap((day) => day.items);

    expect(rows.map((row) => row.messageId)).toEqual(["7", "8"]);
    expect(rows.every((row) => row.album === undefined)).toBe(true);
  });

  test("one message of several pictures stands as an album of each by its place, in a bubble", () => {
    const rows = buildDays(wording, [{ ...picture(20, null, "Both trips."), pictureCount: 3 }], new Map(), imageUrl, avatars).flatMap((day) => day.items);

    expect(rows).toHaveLength(1);
    expect(rows[0]!.album).toEqual([0, 1, 2].map((place) => ({ messageId: "20", place, src: imageUrl(ROOM_ID, "20", place) })));
    expect(rows[0]!.look.variant).toBe("soft");
  });

  test("two albums side by side are two rows", () => {
    const rows = buildDays(wording, [picture(10, 10), picture(11, 10), picture(12, 12), picture(13, 12)], new Map(), imageUrl, avatars).flatMap((day) => day.items);

    expect(rows.map((row) => [row.messageId, row.album?.length])).toEqual([["10", 2], ["12", 2]]);
  });
});

// A round that ends in silence is written down on the message it read and shows nothing in the room.
describe("a message a round ended on in silence", () => {
  function judged(id: number, stage: string): Judgement {
    return { id, chatId: ROOM_ID, messageId: "2", stage, verdict: "SKIP", detail: null, createdAt: 1_788_000_010 };
  }

  test("stays in its sender's run and keeps the ending for a copy to carry", () => {
    const judgements = new Map([["2", [judged(1, "chat"), judged(2, "skipped")]]]);
    const rows = buildDays(wording, [archived(1, KO.line_117), archived(2, KO.line_117_2), archived(3, KO.line_117_3)], judgements, imageUrl, avatars)
      .flatMap((day) => day.items);

    expect(senderRuns(rows, "day:1").map((run) => run.rows.map((row) => row.messageId))).toEqual([["1", "2", "3"]]);
    expect(copyItemOf(rows[1]!).judgements.map((judgement) => judgement.stage)).toEqual(["chat", "skipped"]);
  });
});

// A voice briefing that speaks a line of the room is a part of that line, not a row of its own:
// the voice message never stands by itself, whether or not the line was read with it.
describe("a briefing of a line", () => {
  const sound = { id: 5, kind: "audio" as const, name: "voice.ogg", bytes: 12_000, type: "audio/ogg", available: true };
  const rowsOf = (messages: ArchivedMessage[]) => buildDays(wording, messages, new Map(), imageUrl, avatars).flatMap((day) => day.items).map((row) => row.messageId);

  test("stands on the line it speaks, and the voice message is not a row", () => {
    const line = { ...archived(-41, KO.line_147, "agent-a"), briefing: { state: "ready" as const, source: "voice" as const, voiceMessageId: "9147", sound } };
    const voice = { ...archived(9147, KO.line_148, "agent-a"), briefs: "-41" };
    const rows = buildDays(wording, [archived(1, KO.line_149), line, voice], new Map(), imageUrl, avatars).flatMap((day) => day.items);

    expect(rows.map((row) => row.messageId)).toEqual(["1", "-41"]);
  });

  test("a voice message whose line is not among the rows read stands nothing until it is", () => {
    const voice = { ...archived(9147, KO.line_157, "agent-a"), briefs: "-41" };
    const rows = buildDays(wording, [voice, archived(2, KO.line_158)], new Map(), imageUrl, avatars).flatMap((day) => day.items);

    expect(rows.map((row) => row.messageId)).toEqual(["2"]);
  });

  test("a voice message that speaks no line stands as its own row", () => {
    const rows = buildDays(wording, [{ ...archived(9148, KO.line_164, "agent-a"), briefs: null }], new Map(), imageUrl, avatars).flatMap(
      (day) => day.items
    );

    expect(rows.map((row) => row.messageId)).toEqual(["9148"]);
  });

  // A summary of a notice round and the report it speaks arrive in either order; whichever comes first,
  // the voice is never a row of its own.
  test("a summary whose voice arrives before its report stands as no row while it awaits the line", () => {
    const awaiting = { ...archived(9149, "Job 548 finished.", "agent-a"), briefs: null, awaitsLine: true };
    const line = archived(-42, "Job 548 finished, all tests passed.", "agent-a");

    expect(rowsOf([archived(1, "question"), awaiting])).toEqual(["1"]);
    expect(rowsOf([archived(1, "question"), awaiting, line])).toEqual(["1", "-42"]);
    expect(rowsOf([archived(1, "question"), { ...awaiting, awaitsLine: false, briefs: "-42" }, line])).toEqual(["1", "-42"]);
  });

  test("a summary whose report arrives first stands on it as its voice lands", () => {
    const line = archived(-42, "Job 548 finished, all tests passed.", "agent-a");

    expect(rowsOf([archived(1, "question"), line])).toEqual(["1", "-42"]);
    expect(rowsOf([archived(1, "question"), line, { ...archived(9150, "Job 548 finished.", "agent-a"), briefs: "-42" }])).toEqual(["1", "-42"]);
  });
});

describe("the row that stands while the chat agent is working", () => {
  const bot = 10000001;
  const face: AvatarIndex = new Map([[`person:${bot}`, "/bmo/api/avatars/person/10000001?v=300"]]);

  function bmo(messageId: number): ArchivedMessage {
    return { ...archived(messageId, KO.line_195, "agent-a"), senderId: bot };
  }

  test("wears the very picture the answer it waits for will wear", () => {
    const messages = [archived(1, KO.line_199), bmo(2)];
    const waiting = botAvatar(messages, face);
    const answered = buildDays(wording, messages, new Map(), imageUrl, face)
      .flatMap((day) => day.items)
      .find((item) => item.senderName === "agent-a");

    expect(waiting).toMatchObject({ src: "/bmo/api/avatars/person/10000001?v=300", alt: "agent-a" });
    expect(answered?.look.avatar).toEqual(waiting);
  });

  test("never wears another supervisor's face, whose answer was the room's last", () => {
    const other = 10000002;
    const faces: AvatarIndex = new Map([...face, [`person:${other}`, "/bmo/api/avatars/person/10000002?v=1"]]);
    const kakia: ArchivedMessage = { ...archived(3, KO.line_195, "agent-b"), senderId: other, speaker: "agent-b" };

    expect(botAvatar([archived(1, KO.line_199), bmo(2), kakia], faces).src).toBe("/bmo/api/avatars/person/10000001?v=300");
  });

  test("takes the chat agent's number from what the chat agent has said in this room", () => {
    expect(botSpeaker([archived(1, KO.line_210), bmo(2)])).toEqual({ id: bot, name: "agent-a" });
  });

  test("falls back to the chat agent's face by its name where it has never spoken, and to its letter without one", () => {
    expect(botSpeaker([archived(1, KO.line_214)])).toEqual({ id: null, name: "agent-a" });
    expect(botAvatar([archived(1, KO.line_215)], new Map([["agent:agent-a", "/agent-a.jpg"]]))).toMatchObject({ src: "/agent-a.jpg" });
    expect(botAvatar([archived(1, KO.line_215)], face)).toMatchObject({ text: "A" });
    expect(botAvatar([archived(1, KO.line_215)], face).icon).toBeUndefined();
  });

  test("and its letter too where the chat agent has spoken but has no picture, as everyone's", () => {
    expect(botAvatar([bmo(2)], new Map())).toMatchObject({ text: "A" });
    expect(botAvatar([bmo(2)], new Map()).icon).toBeUndefined();
  });
});

// The agents the answerer typing marks name, as the typing picture draws them beside the people writing.
describe("the agents answering as their typing marks say", () => {
  const mark = (name: string): TypingEntry => ({ who: { kind: "answerer" }, speaker: { id: null, name }, until: null });

  afterAll(() => holdCatalogue([]));

  test("shows the default answerer under the name and face its answer wears in the room", () => {
    holdCatalogue([]);

    const messages = [archived(1, KO.line_195, "agent-a"), { ...archived(2, KO.line_195, "agent-a"), agent: true }];
    const [typist] = answererTypists([mark("agent-a")], messages, avatars, wording);

    expect(typist?.key).toBe("answerer:agent-a");
    expect(typist?.name).toBe(bmoLabel());
    expect(typist?.face).toEqual(botAvatar(messages, avatars));
  });

  test("shows another supervisor under its catalogue label and its own face", () => {
    holdCatalogue([catalogueRow("agent-b", "room", "Supervisor B")]);

    const faces: AvatarIndex = new Map([["agent:agent-b", "/agent-b.jpg"]]);
    const [typist] = answererTypists([mark("agent-b")], [], faces, wording);

    expect(typist).toEqual({ key: "answerer:agent-b", name: "Supervisor B", face: agentAvatar(faces, "agent-b") });
  });

  test("stands two supervisors answering at once as two typists", () => {
    holdCatalogue([catalogueRow("agent-b", "room", "Supervisor B")]);

    const typists = answererTypists([mark("agent-a"), mark("agent-b")], [], avatars, wording);

    expect(typists.map((typist) => typist.name)).toEqual([bmoLabel(), "Supervisor B"]);
    expect(new Set(typists.map((typist) => typist.key)).size).toBe(2);
  });

  test("joins their names under the room's typing words", () => {
    holdCatalogue([catalogueRow("agent-b", "room", "Supervisor B")]);

    const typists = answererTypists([mark("agent-a"), mark("agent-b")], [], avatars, wording);

    expect(typingWords(wording, typists)).toBe(wording("room.label.typing_names", { names: `${bmoLabel()}, Supervisor B` }));
  });
});

// An answer sent in the owner's own account is filed under the owner's number and name; the server names the agent
// whose answer it is, and the row wears that agent's name and face with the account named beside it (docs/web.md,
// 「An answer sent in the owner's own account wears the agent's face」).
describe("an answer sent in the owner's own account", () => {
  const voiced = (messageId: number): ArchivedMessage => ({ ...archived(messageId, KO.line_195, "person-owner"), agent: true, round: "round:1", voicedBy: "agent-a" });

  afterAll(() => holdCatalogue([]));

  test("wears the agent's label from the agents table and its face, and names the account it went out in", () => {
    holdCatalogue([catalogueRow("agent-a", "chat", "Agent A")]);

    const [row] = buildDays(wording, [voiced(1)], new Map(), imageUrl, avatars).flatMap((day) => day.items);

    expect(row).toMatchObject({ senderName: "Agent A", voice: "person-owner", senderId: owner });
    expect(row?.look).toMatchObject({ role: "assistant", avatar: { text: "A", alt: "Agent A" } });
  });

  test("and the row standing for the agent's next round wears the same", () => {
    holdCatalogue([catalogueRow("agent-a", "chat", "Agent A")]);

    expect(botSpeaker([voiced(1)])).toEqual({ id: owner, name: "Agent A" });
    expect(botAvatar([voiced(1)], new Map([[`person:${owner}`, "/owner.jpg"]]))).toMatchObject({ text: "A", alt: "Agent A" });
    expect(botAvatar([voiced(1)], new Map([["agent:agent-a", "/agent-a.jpg"]]))).toMatchObject({ src: "/agent-a.jpg", alt: "Agent A" });
  });

  test("an answer filed under its own name wears no account mark", () => {
    const [row] = buildDays(wording, [{ ...archived(2, KO.line_195, "agent-a"), round: "round:2" }], new Map(), imageUrl, avatars).flatMap((day) => day.items);

    expect(row?.voice).toBeUndefined();
    expect(row?.senderName).toBe("agent-a");
  });
});

// A person's own BMO answering in its room, read by a member who holds no agents table: the row carries the label the
// agency holds for the agent, and stands under it (docs/web.md, 「A message stands under the agent that said it」).
describe("an agent's row read without the agents table", () => {
  const answer = (over: Partial<ArchivedMessage> = {}): ArchivedMessage => ({
    ...archived(1, "an answer in its own room", "agent-b"),
    agent: true,
    senderId: 4_218_991,
    voicedBy: "agent-b",
    speaker: "agent-b",
    ...over
  });

  test("stands under the label the agency holds for the agent, in the feed and its face", () => {
    holdCatalogue([]);

    const labelled = answer({ speakerLabel: "Person B's BMO" });
    const [row] = buildDays(wording, [labelled], new Map(), imageUrl, avatars).flatMap((day) => day.items);

    expect(messageSenderName(labelled)).toBe("Person B's BMO");
    expect(row).toMatchObject({ senderName: "Person B's BMO" });
    expect(row?.look.avatar).toMatchObject({ alt: "Person B's BMO" });
  });

  test("stands under the agent's own name where the agency gives it no label", () => {
    holdCatalogue([]);

    expect(messageSenderName(answer())).toBe("agent-b");
  });
});

describe("which side a row is laid out from", () => {
  test("every kind of row takes the side it stands on", () => {
    const days = buildDays(
      wording,
      [archived(1, KO.line_257), archived(2, KO.line_257_2, "agent-a")],
      new Map(),
      imageUrl,
      avatars,
      pendingItems(outboxOf(KO.line_261, [], 1_788_000_100), speaker, avatars),
      [owner]
    );
    const rows = days.flatMap((day) => day.items);

    expect(rows.map((row) => row.look.side)).toEqual(["right", "left", "right"]);
    expect(rows.map((row) => sideLayout(row.look.side).container.includes("flex-row-reverse"))).toEqual([true, false, true]);
  });

  // The console is read by the owner, so the right is their own side and nothing else earns it.
  test("only the owner's own messages stand on the right, in a group as in their own chat", () => {
    const rows = buildDays(
      wording,
      [bySomeoneElse(1, KO.line_274), archived(2, KO.line_274_2), archived(3, KO.line_274_3, "agent-a")],
      new Map(),
      imageUrl,
      avatars,
      [],
      [owner]
    ).flatMap((day) => day.items);

    expect(rows.map((row) => row.look.side)).toEqual(["left", "right", "left"]);
  });

  test("every sender linked to the signed-in person is theirs, in a room a chat service carries or one the console made", () => {
    const linked = 4_218_991;
    const rows = buildDays(
      wording,
      [bySomeoneElse(1, "words from a linked sender"), archived(2, "words under the owner's sender"), { ...archived(3, "a record room's agent", "agent-a"), senderId: null }],
      new Map(),
      imageUrl,
      avatars,
      [],
      [owner, linked]
    ).flatMap((day) => day.items);

    expect(rows.map((row) => row.look.side)).toEqual(["right", "right", "left"]);
    expect(sideOf(null, [owner])).toBe("left");
  });

  test("an agent's answer sent in the owner's own account stands on the left with its own face, apart from his lines under the same number", () => {
    const faces: AvatarIndex = new Map([["agent:agent-a", "/api/avatars/agent-a.jpg"]]);
    const said = [
      archived(1, "the owner's line"),
      { ...archived(2, "the agent's answer through his account", "sent-as"), agent: true, voicedBy: "agent-a", speaker: "agent-a", speakerLabel: "Agent A" },
      archived(3, "the owner's next line")
    ];
    const rows = buildDays(wording, said, new Map(), imageUrl, faces, [], [owner]).flatMap((day) => day.items);

    expect(rows.map((row) => [row.look.side, row.senderName])).toEqual([
      ["right", "owner"],
      ["left", "Agent A"],
      ["right", "owner"]
    ]);
    expect(rows[1]?.look.avatar).toMatchObject({ src: "/api/avatars/agent-a.jpg" });
    expect(rows[0]?.look.avatar).not.toMatchObject({ src: "/api/avatars/agent-a.jpg" });

    // Read by someone else, every line stands on the left, and the agent's answer still never joins the owner's run.
    const elsewhere = buildDays(wording, said, new Map(), imageUrl, faces, [], [4_218_991]).flatMap((day) => day.items);

    expect(senderRuns(elsewhere, "day:1").map((run) => run.rows.map((row) => row.messageId))).toEqual([["1"], ["2"], ["3"]]);
  });

  test("an agent's words wear its own face, wherever they stand under no number of their own", () => {
    const faces: AvatarIndex = new Map([["agent:agent-a", "/api/avatars/agent-a.jpg"]]);
    const [row] = buildDays(wording, [{ ...archived(1, "an answer on the record road", "agent-a"), senderId: null, speaker: "agent-a" }], new Map(), imageUrl, faces, [], [owner])
      .flatMap((day) => day.items);

    expect(row?.look.avatar).toMatchObject({ src: "/api/avatars/agent-a.jpg" });
  });

  test("an agent's words under no number of their own stand under that agent's name, whatever name they were filed with", () => {
    const [row] = buildDays(wording, [{ ...archived(1, "another supervisor's answer", "BMO"), agent: true, senderId: null, speaker: "agent-a" }], new Map(), imageUrl, avatars, [], [owner])
      .flatMap((day) => day.items);

    expect(row?.senderName).not.toBe("BMO");
  });

  test("a side is decided by who sent it and never by the look the bubble wears", () => {
    const rows = buildDays(wording, [bySomeoneElse(1, KO.line_286)], new Map(), imageUrl, avatars, [], [owner])
      .flatMap((day) => day.items);

    // Another person is still a person: the bubble and the plain characters are what the chat agent's own
    // answer is told apart by, and the side says only whose message it is.
    expect(rows[0]?.look).toMatchObject({ side: "left", role: "user", variant: "soft", markdown: false });
  });

  test("with no owner to know, the whole room reads down the left rather than guessing", () => {
    const rows = buildDays(wording, [archived(1, KO.line_295)], new Map(), imageUrl, avatars, [], [])
      .flatMap((day) => day.items);

    expect(rows.map((row) => row.look.side)).toEqual(["left"]);
    expect(sideOf(owner, [])).toBe("left");
    expect(sideOf(null, [])).toBe("left");
  });

  test("only what the server says an agent sent stands as markdown, whatever the agent is called", () => {
    const days = buildDays(
      wording,
      [archived(1, KO.line_306), { ...archived(2, KO.line_306_2, KO.line_306_3), agent: true }],
      new Map(),
      imageUrl,
      avatars,
      pendingItems(outboxOf(KO.line_310, [], 1_788_000_100), speaker, avatars)
    );

    expect(days.flatMap((day) => day.items).map((row) => row.look.markdown)).toEqual([false, true, false]);
  });

  test("only what the server says the bot sent as the service stands as a system notice", () => {
    const days = buildDays(
      wording,
      [{ ...archived(1, KO.line_319, "agent-a"), agent: true, notice: true }, { ...archived(2, KO.line_319_2, KO.line_319_3), agent: true }],
      new Map(),
      imageUrl,
      avatars,
      pendingItems(outboxOf(KO.line_323, [], 1_788_000_100), speaker, avatars)
    );

    expect(days.flatMap((day) => day.items).map((row) => row.notice)).toEqual([true, false, false]);
  });
});

describe("a message that is still on its way", () => {
  test("stands in the owner's own name and on their own side, marked as going", () => {
    const [row] = pendingItems(outboxOf(KO.line_332, [], 1_788_000_100), speaker, avatars);

    expect(row).toMatchObject({
      senderId: owner,
      senderName: "owner",
      text: KO.line_337,
      sentAt: 1_788_000_100,
      pending: { state: "sending", reason: null }
    });
    expect(row?.look.side).toBe("right");
  });

  test("shows the picture that is going with it", () => {
    const [row] = pendingItems(outboxOf(KO.line_345, [picked("a.jpg", "blob:a")], 1), speaker, avatars);

    expect(row?.imageUrl).toBe("blob:a");
  });

  test("the pictures of one press stand as one row, the album with the words once under it", () => {
    const items = outboxOf(KO.line_351, [picked("a.jpg", "blob:a"), picked("b.jpg", "blob:b")], 1);
    const rows = pendingItems(withSent(items, items[0]?.key ?? "", "9"), speaker, avatars);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ key: items[0]?.key, text: KO.line_355, pending: { state: "sending", sent: false } });
    expect(rows[0]?.album).toEqual([{ messageId: null, place: 0, src: "blob:a" }, { messageId: null, place: 1, src: "blob:b" }]);
  });

  test("a picture of the press that failed stands on its own, to be sent again alone", () => {
    const items = outboxOf(KO.line_360, [picked("a.jpg", "blob:a"), picked("b.jpg", "blob:b")], 1);
    const rows = pendingItems(withFailed(items, items[1]?.key ?? "", KO.line_361), speaker, avatars);

    expect(rows.map((row) => [row.album?.length, row.pending?.state])).toEqual([[1, "sending"], [undefined, "failed"]]);
  });

  test("stands a file the browser cannot draw as an awaited file line, a voice note as a sound's", () => {
    const file = { key: "k", file: new File(["x"], KO.line_367, { type: "application/pdf" }), previewUrl: null };
    const voice = { key: "v", file: new File(["xx"], "note.ogg", { type: "audio/ogg" }), previewUrl: "blob:v", voice: { seconds: 2 } };
    const [row] = pendingItems(outboxOf("", [file], 1), speaker, avatars);
    const [note] = pendingItems(outboxOf("", [voice], 1), speaker, avatars);

    expect(row?.attachments).toEqual([{ id: 0, kind: "document", name: KO.line_370, bytes: 1, type: "application/pdf", available: false, awaiting: true }]);
    expect(row?.imageUrl).toBeNull();
    expect(note?.attachments).toEqual([{ id: 0, kind: "audio", name: "note.ogg", bytes: 2, type: "audio/ogg", available: false, awaiting: true }]);
    expect(note?.imageUrl).toBeNull();
  });

  test("the pictures and the other files of one press stand as one row, the words once on it", () => {
    const pdf = { key: "pdf", file: new File(["x"], "plan.pdf", { type: "application/pdf" }), previewUrl: null };
    const notes = { key: "txt", file: new File(["x"], "notes.txt", { type: "text/plain" }), previewUrl: null };
    const items = outboxOf("Both trips.", [pdf, picked("a.jpg", "blob:a"), notes, picked("b.jpg", "blob:b")], 1);
    const rows = pendingItems(items, speaker, avatars);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ key: items[0]?.key, text: "Both trips.", imageUrl: "blob:a" });
    expect(rows[0]?.attachments?.map(({ id, name }) => [id, name])).toEqual([[0, "plan.pdf"], [2, "notes.txt"]]);
    expect(rows[0]?.album).toEqual([{ messageId: null, place: 0, src: "blob:a" }, { messageId: null, place: 1, src: "blob:b" }]);
    expect(rows[0]?.look.variant).toBe("soft");
  });

  test("carries the reason when it failed", () => {
    const items = outboxOf(KO.line_375, [], 1);
    const [row] = pendingItems(withFailed(items, items[0]?.key ?? "", KO.line_376), speaker, avatars);

    expect(row?.pending).toEqual({ state: "failed", reason: KO.line_378, sent: false });
  });

  test("carries one mark beside its time from going to sent, which an archived message of theirs keeps", () => {
    const items = outboxOf(KO.line_382, [], 1);
    const key = items[0]?.key ?? "";
    const marks = [items, withChecking(items, key), withSent(items, key, "9"), withFailed(items, key, KO.line_384)].map(
      (held) => sendMark(pendingItems(held, speaker, avatars)[0]!)
    );
    const days = buildDays(wording, [archived(1, KO.line_387), archived(2, KO.line_387_2, "agent-a")], new Map(), imageUrl, avatars, [], [owner]);

    expect(marks).toEqual(["sending", "checking", "sent", "failed"]);
    expect(days.flatMap((day) => day.items).map(sendMark)).toEqual(["sent", null]);

    const refused = { ...archived(1, KO.line_387), undelivered: [{ provider: "telegram", reason: "refused", code: "read-only" }] };

    expect(buildDays(wording, [refused], new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items).map(sendMark)).toEqual(["undelivered"]);
  });

  test("marks a message as being sent again only while no chat service holds it for its writer", () => {
    const mark = (...states: ("waiting" | "sending" | "held")[]) => {
      const one = { ...archived(1, KO.line_387), undelivered: states.map((state) => ({ provider: "telegram", reason: "refused", state })) };

      return buildDays(wording, [one], new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items).map(sendMark);
    };

    expect([mark("waiting", "sending"), mark("waiting", "held")]).toEqual([["resending"], ["undelivered"]]);
  });

  test("turns a sent message read once anyone but its sender read it, and keeps it sent where nobody did or none told", () => {
    const told = [{ ...archived(1, KO.line_387), readCount: 1 }, { ...archived(2, KO.line_387), readCount: 0 }, archived(3, KO.line_387)];
    const items = buildDays(wording, told, new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items);

    expect(items.map(sendMark)).toEqual(["read", "sent", "sent"]);
    expect(items[0]?.readCount).toBe(1);

    const refused = { ...archived(4, KO.line_387), readCount: 3, undelivered: [{ provider: "telegram", reason: "refused", code: "read-only" }] };

    expect(buildDays(wording, [refused], new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items).map(sendMark)).toEqual(["undelivered"]);
  });

  // The news that one message changed re-reads that message alone and hands it to the line the room already holds,
  // so a message the room held unread can turn read without the feed moving around it.
  test("turns a message it holds read when that message comes back with a count, and keeps every line where it stands", () => {
    const held = [archived(1, KO.line_387), archived(2, KO.line_387), archived(3, KO.line_387)];
    const feed = (messages: ArchivedMessage[]) => buildDays(wording, messages, new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items);
    const before = feed(held);
    const after = feed(mergedMessages(held, [{ ...held[1]!, readCount: 1 }], "newer"));

    expect(before.map(sendMark)).toEqual(["sent", "sent", "sent"]);
    expect(after.map(sendMark)).toEqual(["sent", "read", "sent"]);
    expect(after.map((item) => item.readCount ?? null)).toEqual([null, 1, null]);
    expect(after.map((item) => item.messageId)).toEqual(["1", "2", "3"]);
    expect(after).toHaveLength(before.length);
  });
});

describe("the feed the room walks", () => {
  test("puts what is on its way after what the archive holds", () => {
    const pending = pendingItems(outboxOf(KO.line_396, [], 1_788_000_100), speaker, avatars);
    const days = buildDays(wording, [archived(1, KO.line_397)], new Map(), imageUrl, avatars, pending);
    const items = days.flatMap((day) => day.items);

    expect(items.map((item) => item.text)).toEqual([KO.line_400, KO.line_400_2]);
  });

  test("marks nothing the archive holds as on its way", () => {
    const days = buildDays(wording, [archived(1, KO.line_404), archived(2, KO.line_404_2, "agent-a")], new Map(), imageUrl, avatars);

    expect(days.flatMap((day) => day.items).every((item) => item.pending === null)).toBe(true);
  });
});

// A word typed into the web console is numbered below zero and one from Telegram above it, so the
// numbers say nothing about which was said first. The archive hands every page back in the room's
// own order — by the moment each was said, and by the order it stored the two said in one second —
// and the feed's job is to keep that order rather than to invent one.
describe("the order a page keeps", () => {
  const said = (messageId: number, sentAt: number, text: string): ArchivedMessage => ({
    ...archived(messageId, text),
    sentAt
  });

  test("keeps console and Telegram words in the order the archive gave them, even in one second", () => {
    const page = [
      said(900_058, 1_788_000_896, KO.line_432),
      said(-998_950_458, 1_788_000_896, KO.line_433),
      said(900_059, 1_788_000_897, KO.line_434)
    ];

    expect(mergedMessages([], page, "newer").map((message) => message.messageId)).toEqual([
      "900058",
      "-998950458",
      "900059"
    ]);
  });

  test("stands an older page before what the room holds, and a newer page after it", () => {
    const held = [said(900_059, 1_788_000_897, KO.line_460)];
    const older = [said(-998_950_458, 1_788_000_896, KO.line_461)];
    const newer = [said(-998_950_460, 1_788_000_898, KO.line_462)];

    expect(mergedMessages(held, older, "older").map((message) => message.messageId)).toEqual([
      "-998950458",
      "900059"
    ]);
    expect(mergedMessages(held, newer, "newer").map((message) => message.messageId)).toEqual([
      "900059",
      "-998950460"
    ]);
  });

  test("replaces a row it already holds where it stands, which is what an edited message is", () => {
    const held = [
      said(900_058, 1_788_000_896, KO.line_476),
      said(-998_950_458, 1_788_000_896, KO.line_477),
      said(900_059, 1_788_000_897, KO.line_478)
    ];
    const again = [said(900_058, 1_788_000_896, KO.line_480)];
    const merged = mergedMessages(held, again, "newer");

    expect(merged.map((message) => message.messageId)).toEqual(["900058", "-998950458", "900059"]);
    expect(merged[0]?.text).toBe(KO.line_484);
  });

  test("stands the room's end read over a stretch opened at an unread message where its rows stand", () => {
    // The stretch opened at an unread message starts later than the end page does: the end's earlier
    // rows go above it, never under the newest row with their day's date mark again.
    const stretch = [said(107_738, 1_791_450_943, KO.line_490), said(107_793, 1_791_482_960, KO.line_490_2)];
    const end = [
      said(107_736, 1_791_450_923, KO.line_492),
      said(-998_950_470, 1_791_450_928, KO.line_493),
      said(107_738, 1_791_450_943, KO.line_494),
      said(107_750, 1_791_455_000, KO.line_495),
      said(107_793, 1_791_482_960, KO.line_496),
      said(107_794, 1_791_483_335, KO.line_497)
    ];

    expect(mergedMessages(stretch, end, "newer").map((message) => message.messageId)).toEqual([
      "107736",
      "-998950470",
      "107738",
      "107750",
      "107793",
      "107794"
    ]);
  });
});

describe("a reply and the message it answers", () => {
  test("an archived reply carries its quote, and a reply on its way carries the one it was sent with", () => {
    const quote = { messageId: "1", scope: "message" as const, senderName: KO.line_513, text: KO.line_513_2 };
    const reply = { ...archived(2, KO.line_514), replyToMessageId: "1", replyQuote: quote };
    const pending = pendingItems(outboxOf(KO.line_515, [], 1_788_000_100, quote), speaker, avatars);
    const rows = buildDays(wording, [archived(1, KO.line_516), reply], new Map(), imageUrl, avatars, pending).flatMap((day) => day.items);

    expect(rows.map((row) => row.quote?.messageId ?? null)).toEqual([null, "1", "1"]);
    expect(quoteText(wording, quote)).toEqual({ name: KO.line_519, words: KO.line_519_2, media: null });
  });

  test("gathers the quotes taken from one message under it, in the order they stand", () => {
    const first = { messageId: "1", scope: "passage" as const, senderName: null, source: "from agent-a message #1", text: "alpha", note: "" };
    const other = { messageId: "2", scope: "passage" as const, senderName: null, source: "from agent-a message #2", text: "beta", note: "" };
    const again = { messageId: "1", scope: "passage" as const, senderName: null, source: "from agent-a message #1", text: "gamma", note: "" };

    expect(quoteGroups([first, other, again])).toEqual([
      { messageId: "1", quotes: [first, again] },
      { messageId: "2", quotes: [other] }
    ]);
  });

  test("a quote of a message the archive does not hold says so and nothing else", () => {
    expect(quoteText(wording, { messageId: String(MESSAGE_ID), scope: "message", senderName: null, text: "" })).toEqual({ name: wording("room.label.unknown_message"), words: "", media: null });
  });

  test("a quote of what a message carried stands a preview of it, with its caption or what it is", () => {
    const voice = { id: 3, kind: "audio" as const, name: "voice.ogg", bytes: 10, type: "audio/ogg", available: true };
    const sheet = { id: 4, kind: "document" as const, name: KO.line_528, bytes: 10, type: null, available: true };

    expect(quoteText(wording, { messageId: "1", scope: "message", senderName: KO.line_530, text: KO.line_530_2, pictured: true })).toEqual({ name: KO.line_530, words: KO.line_530_3, media: { kind: "picture", sticker: false } });
    expect(quoteText(wording, { messageId: "1", scope: "message", senderName: KO.line_531, text: KO.line_531_2, pictured: true }).words).toBe(KO.line_531_3);
    expect(quoteText(wording, { messageId: "2", scope: "message", senderName: KO.line_532, text: KO.line_532_2, attachment: voice })).toEqual({ name: KO.line_532, words: KO.line_532_3, media: { kind: "voice", attachment: voice } });
    expect(quoteText(wording, { messageId: "3", scope: "message", senderName: KO.line_533, text: KO.line_533_2, attachment: sheet }).words).toBe(KO.line_533_3);
  });
});

describe("the mark a kept file or picture leaves in the words", () => {
  const document = { id: 1, kind: "document" as const, name: KO.line_538, bytes: 3, type: null, available: true };
  const filed = { attachments: [document], pictured: false };

  test("is not said again above the file's own line, and a caption after it stays", () => {
    const none = { expressions: [], formats: [] };
    const pictured = { attachments: [], pictured: true };
    const sound = { attachments: [{ ...document, kind: "audio" as const, name: "a.mp3" }], pictured: false };
    const video = { attachments: [{ ...document, kind: "video" as const, name: "video.mp4" }], pictured: false };
    const cases: [string, Parameters<typeof withoutMediaMark>[1], string][] = [
      [KO.line_542, filed, ""],
      [KO.line_543, filed, KO.line_543_2],
      [KO.line_549, pictured, ""],
      [KO.line_550, pictured, KO.line_550_2],
      [KO.line_554, filed, ""],
      [KO.line_555, { attachments: [], pictured: false }, ""],
      [KO.line_561, sound, KO.line_561_2],
      [KO.line_562, sound, ""],
      [KO.line_563, sound, ""],
      [KO.line_564, sound, ""],
      [KO.line_565, sound, KO.line_565_2],
      [KO.line_566, filed, ""],
      [KO.line_572, sound, ""],
      [KO.line_578, video, ""],
      [KO.line_579, video, ""],
      [KO.line_580, video, KO.line_580_2],
      [KO.line_581, video, KO.line_581_2],
      [KO.line_582, filed, ""]
    ];

    expect(withoutMediaMark({ text: KO.line_542 }, filed, none)).toEqual({ text: "", ...none });
    for (const [text, kept, left] of cases) expect(withoutMediaMark({ text }, kept, none).text).toBe(left);
  });
  test("is not shown where the words are only the label a chat client keeps for what the message carried", () => {
    const none = { expressions: [], formats: [] };
    const pictured = { attachments: [], pictured: true };
    const video = { attachments: [{ ...document, kind: "video" as const, name: "1-0.mp4" }], pictured: false };
    const clip = { attachments: [{ ...document, name: "20261118_071900.mp4" }], pictured: false };

    expect(withoutMediaMark({ text: KO.label_picture }, pictured, none).text).toBe("");
    expect(withoutMediaMark({ text: KO.label_pictures }, pictured, none).text).toBe("");
    expect(withoutMediaMark({ text: "photo" }, pictured, none).text).toBe("");
    expect(withoutMediaMark({ text: "Photo" }, pictured, none).text).toBe("");
    expect(withoutMediaMark({ text: KO.label_marked_picture }, pictured, none).text).toBe("");
    expect(withoutMediaMark({ text: KO.label_video }, video, none).text).toBe("");
    expect(withoutMediaMark({ text: KO.label_sticker }, { attachments: [], pictured: true, sticker: true }, none).text).toBe("");
    expect(withoutMediaMark({ text: "20261118_071900.mp4" }, clip, none).text).toBe("");
  });

  test("of a chat client stays where the message carries no such thing, and a caption stays", () => {
    const none = { expressions: [], formats: [] };
    const pictured = { attachments: [], pictured: true };

    expect(withoutMediaMark({ text: KO.label_picture }, { attachments: [], pictured: false }, none).text).toBe(KO.label_picture);
    expect(withoutMediaMark({ text: KO.label_video }, pictured, none).text).toBe(KO.label_video);
    expect(withoutMediaMark({ text: KO.label_sticker }, { attachments: [], pictured: false }, none).text).toBe(KO.label_sticker);
    expect(withoutMediaMark({ text: KO.label_caption }, pictured, none).text).toBe(KO.label_caption);
    expect(withoutMediaMark({ text: KO.label_marked_caption }, pictured, none).text).toBe(KO.label_caption);
    expect(withoutMediaMark({ text: "plan.pdf" }, filed, none).text).toBe("plan.pdf");
  });

  test("moves the expressions back by what it took off", () => {
    const expression = { offset: 16, length: 2, attachment: { ...document, kind: "sticker" as const } };
    const shown = withoutMediaMark({ text: KO.line_587 }, filed, { expressions: [expression], formats: [] });

    expect(shown.text).toBe(KO.line_589);
    expect(shown.expressions.map((one) => one.offset)).toEqual([1]);
  });

  test("the row stands the words without it and copies the words as the archive holds them", () => {
    const message = { ...archived(3, KO.line_594), attachments: [document] };
    const [row] = buildDays(wording, [message], new Map(), imageUrl, avatars).flatMap((day) => day.items);

    expect(row?.shownText).toBe("");
    expect(row === undefined ? null : copyItemOf(row).text).toBe(KO.line_598);
  });
});

describe("a message that is only what it carried", () => {
  const document = { id: 1, kind: "document" as const, name: "palette.html", bytes: 3, type: null, available: true };
  const sticker = { id: 2, kind: "sticker" as const, name: "sticker.webp", bytes: 3, type: null, available: true };

  function rowOf(message: ArchivedMessage) {
    return buildDays(wording, [message], new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items)[0];
  }

  test("stands a file in a bubble, and a sticker or a picture sent alone with none", () => {
    expect(rowOf({ ...archived(1, KO.line_611), attachments: [document] })?.look.variant).toBe("soft");
    expect(rowOf({ ...archived(2, KO.line_612), imagePath: "/kept/2.jpg" })?.look.variant).toBe("naked");
    expect(rowOf({ ...archived(3, ""), attachments: [sticker] })?.look.variant).toBe("naked");
    expect(rowOf({ ...archived(4, ""), imagePath: "/kept/4.jpg" })?.look.variant).toBe("naked");
  });

  test("stands an animation sent alone with none, its mark left out, and one not kept in a bubble with its mark", () => {
    const animation = { id: 3, kind: "animation" as const, name: "clip.mp4", bytes: 3, type: "video/mp4", available: true };
    const alone = rowOf({ ...archived(1, "[GIF 0:01]"), attachments: [animation] });
    const lost = rowOf({ ...archived(2, "[GIF 0:01]"), attachments: [{ ...animation, available: false }] });
    const captioned = rowOf({ ...archived(3, "[GIF 0:01] look"), attachments: [animation] });

    expect(alone?.look.variant).toBe("naked");
    expect(alone?.shownText).toBe("");
    expect(lost?.look.variant).toBe("soft");
    expect(captioned?.look.variant).toBe("soft");
    expect(captioned?.shownText).toBe("look");
  });

  test("keeps the bubble round a picture answering a message, forwarded, beside a file or one of an album", () => {
    const quote = { messageId: "1", scope: "message" as const, senderName: "agent-a", text: "earlier words" };
    const forwarded = { room: ROOM_ID, messageId: "1", senderName: "agent-a" };

    expect(rowOf({ ...archived(5, ""), imagePath: "/kept/5.jpg", replyToMessageId: "1", replyQuote: quote })?.look.variant).toBe("soft");
    expect(rowOf({ ...archived(6, ""), imagePath: "/kept/6.jpg", forwardedFrom: forwarded })?.look.variant).toBe("soft");
    expect(rowOf({ ...archived(7, ""), imagePath: "/kept/7.jpg", attachments: [document] })?.look.variant).toBe("soft");

    const album = buildDays(wording, [8, 9].map((id) => ({ ...archived(id, ""), imagePath: `/kept/${id}.jpg`, album: "8" })), new Map(), imageUrl, avatars, [], [owner])
      .flatMap((day) => day.items);

    expect(album).toHaveLength(1);
    expect(album[0]?.look.variant).toBe("soft");
  });

  test("carries the shape the server read of its picture onto the row", () => {
    expect(rowOf({ ...archived(1, ""), imagePath: "/kept/1.jpg", imageShape: { width: 1280, height: 960 } })?.imageShape).toEqual({ width: 1280, height: 960 });
    expect(rowOf({ ...archived(2, ""), imageShape: { width: 1280, height: 960 } })?.imageShape).toBeUndefined();
  });

  test("stands a drawn sticker without the archive's mark for it, which a sticker not kept keeps", () => {
    const mark = "[sticker 😊 (sample_set)]";
    const drawn = rowOf({ ...archived(4, mark), attachments: [sticker] });
    const missing = rowOf({ ...archived(5, mark), attachments: [{ ...sticker, available: false }] });

    expect(drawn?.look.variant).toBe("naked");
    expect(drawn?.shownText).toBe("");
    expect(drawn === undefined ? null : copyItemOf(drawn).text).toBe(mark);
    expect(missing?.look.variant).toBe("soft");
    expect(missing?.shownText).toBe(mark);
  });

  // A chat service may hand a sticker over before its file, which follows; until it is kept, and where it never is,
  // the sticker stands as the emoji its chat service named.
  test("stands a sticker nothing of which is kept to draw as its emoji, and a kept one as its file", () => {
    const mark = "[Sticker 💭]";
    const gathering = rowOf({ ...archived(6, mark), stickerEmoji: "💭" });
    const unkept = rowOf({ ...archived(7, mark), stickerEmoji: "💭", attachments: [{ ...sticker, available: false }] });
    const kept = rowOf({ ...archived(8, mark), stickerEmoji: "💭", sticker: true, attachments: [sticker] });
    const pictured = rowOf({ ...archived(9, mark), stickerEmoji: "💭", sticker: true, imagePath: "/kept/9.webp" });
    const deleted = rowOf({ ...archived(10, mark), stickerEmoji: "💭", deletedAt: 1 });

    for (const row of [gathering, unkept]) {
      expect(row?.stickerEmoji).toBe("💭");
      expect(row?.look.variant).toBe("naked");
      expect(row?.shownText).toBe("");
      expect(row === undefined ? null : copyItemOf(row).text).toBe(mark);
    }

    expect(kept?.stickerEmoji).toBeUndefined();
    expect(kept?.look.variant).toBe("naked");
    expect(pictured?.stickerEmoji).toBeUndefined();
    expect(pictured?.stickerPicture).toBe(true);
    expect(deleted?.stickerEmoji).toBeUndefined();
  });

  test("hands a row the place its message shares, its words kept for copying, and none once it is deleted", () => {
    const place = { latitude: 37.5665, longitude: 126.978, live: false };
    const shared = rowOf({ ...archived(14, "[Location] 37.5665, 126.978"), place });
    const gone = rowOf({ ...archived(15, "[Location] 37.5665, 126.978"), place, deletedAt: 1 });

    expect(shared?.place).toEqual(place);
    expect(shared === undefined ? null : copyItemOf(shared).text).toBe("[Location] 37.5665, 126.978");
    expect(gone?.place).toBeUndefined();
  });

  test("carries its inline URL buttons in a bubble and drops them once it is deleted", () => {
    const buttons = [{ text: "the page", url: "https://example.org/page" }];
    const worded = rowOf({ ...archived(1, "see the page"), buttons });
    const pictured = rowOf({ ...archived(2, ""), imagePath: "/kept/2.jpg", buttons });
    const deleted = rowOf({ ...archived(3, "see the page"), buttons, deletedAt: 1 });

    expect(worded?.buttons).toEqual(buttons);
    expect(worded?.look.variant).toBe("soft");
    expect(pictured?.buttons).toEqual(buttons);
    expect(pictured?.look.variant).toBe("soft");
    expect(deleted?.buttons).toBeUndefined();
  });

  test("names a sticker's emoji only where nothing of it is kept to draw", () => {
    const file = { kind: "sticker", available: true } as const;

    expect(stickerEmojiOf("💭", false, [])).toBe("💭");
    expect(stickerEmojiOf("💭", false, [{ ...file, available: false }])).toBe("💭");
    expect(stickerEmojiOf("💭", false, [file])).toBeNull();
    expect(stickerEmojiOf("💭", true, [])).toBeNull();
    expect(stickerEmojiOf(undefined, false, [])).toBeNull();
  });

  // A provider may hand a sticker over as a picture, which the receiver keeps as the message's picture under the
  // sticker kind.
  test("stands a sticker kept as its picture as a sticker, its mark left out and the words sent with it kept", () => {
    const alone = rowOf({ ...archived(11, "[Emoticon: a waving cat]"), imagePath: "/kept/11.webp", sticker: true });
    const worded = rowOf({ ...archived(12, "[Emoticon] see you"), imagePath: "/kept/12.webp", sticker: true });
    const lost = rowOf({ ...archived(13, "[Emoticon]"), sticker: true });

    expect(alone?.look.variant).toBe("naked");
    expect(alone?.stickerPicture).toBe(true);
    expect(alone?.shownText).toBe("");
    expect(alone === undefined ? null : copyItemOf(alone).text).toBe("[Emoticon: a waving cat]");
    expect(worded?.look.variant).toBe("soft");
    expect(worded?.stickerPicture).toBe(true);
    expect(worded?.shownText).toBe("see you");
    expect(lost?.look.variant).toBe("soft");
    expect(lost?.shownText).toBe("");
  });

  test("quotes a sticker kept as its picture as a sticker", () => {
    expect(quoteText(wording, { messageId: "1", scope: "message", senderName: "agent-a", text: "[Sticker]", pictured: true, sticker: true })).toEqual({
      name: "agent-a",
      words: wording("room.label.quote_sticker"),
      media: { kind: "picture", sticker: true }
    });
  });

  // A chat service marks what a message carried in the words of its own policy, which are not the pack's language,
  // and the archive keeps rows marked either way.
  test("stands a picture marked in a chat service's own words as the picture alone, its caption under it", () => {
    const alone = rowOf({ ...archived(6, "[Photo]"), imagePath: "/kept/6.jpg" });
    const captioned = rowOf({ ...archived(7, "[Photo]\nlook at this"), imagePath: "/kept/7.jpg" });
    const file = rowOf({ ...archived(8, "[File palette.html]"), attachments: [document] });
    const sound = rowOf({ ...archived(9, "[Audio 0:12]"), attachments: [{ ...document, kind: "audio" as const, name: "a.mp3" }] });

    expect(alone?.shownText).toBe("");
    expect(alone?.imageUrl).not.toBeNull();
    expect(alone === undefined ? null : copyItemOf(alone).text).toBe("[Photo]");
    expect(captioned?.shownText).toBe("look at this");
    expect(file?.shownText).toBe("");
    expect(sound?.shownText).toBe("");
  });

  test("never shows the mark at the head of a message, whatever is kept behind it", () => {
    const other = { ...document, kind: "audio" as const, name: "a.mp3" };
    const shownOf = (text: string, attachments: (typeof other)[] = []) => rowOf({ ...archived(10, text), attachments })?.shownText;

    expect(shownOf("[Photo]")).toBe("");
    expect(shownOf("[File attachment]")).toBe("");
    expect(shownOf("[File attachment] hi")).toBe("hi");
    expect(shownOf("[File]")).toBe("");
    expect(shownOf("[File: x]")).toBe("");
    expect(shownOf("[File c [1].pdf] see")).toBe("see");
    expect(shownOf("[Voice 0:05] hello")).toBe("hello");
    expect(shownOf("[Video note 1:02:03]")).toBe("");
    expect(shownOf("[Audio notes.m4a 0:05]\nafter")).toBe("after");
    expect(shownOf("[File x.wav]", [other])).toBe("");
    // A forward's own mark stays ahead of the words.
    expect(shownOf("[Forwarded: person-a] [File a.pdf] see")).toBe("[Forwarded: person-a] see");
    expect(shownOf("[Forwarded] [Photo]")).toBe("[Forwarded]");
    expect(shownOf("[Forwarded] hello")).toBe("[Forwarded] hello");
    // Every language's word is read from the data file.
    for (const word of marks.marks.file) expect(shownOf(`[${word} a.pdf]`)).toBe("");
    expect(shownOf("[Photo]graphy is a word")).toBe("[Photo]graphy is a word");
    expect(shownOf("[Filed under notes]")).toBe("[Filed under notes]");
    expect(shownOf("[Video of the sea]")).toBe("[Video of the sea]");
  });

  test("quotes a sticker nothing of which is kept by the word for one", () => {
    expect(quoteText(wording, { messageId: "1", scope: "message", senderName: "agent-a", text: "[Sticker 💭]" }).words).toBe(wording("room.label.quote_sticker"));
  });

  test("stands a file not yet received as its file line alone, without its mark", () => {
    const awaited = { ...document, kind: "audio" as const, name: "a.wav", type: null, available: false, awaiting: true };

    expect(rowOf({ ...archived(10, "[File a.wav]"), attachments: [awaited] })?.shownText).toBe("");
  });

  // "pressing it opens what it held under the line ... its words with the media mark taken off as a live message's
  // are, and the picture it carried"
  test("opens a message deleted on its messenger with its picture and its words without the media mark", () => {
    const alone = rowOf({ ...archived(11, "[Photo]"), imagePath: "/kept/11.jpg", deletedAt: 1 });
    const captioned = rowOf({ ...archived(12, "[Photo]\nlook at this"), imagePath: "/kept/12.jpg", deletedAt: 1 });

    expect(alone?.deleted).toBe(true);
    expect(alone?.deletedImageUrl).toBeDefined();
    expect(alone?.deletedText).toBeUndefined();
    expect(alone?.imageUrl).toBeNull();
    expect(captioned?.deletedText).toBe("look at this");
    expect(captioned?.deletedImageUrl).toBeDefined();
  });

  // A sticker deleted on its messenger is opened as the sticker it was: its kept file, or its emoji where nothing of it
  // is kept to draw.
  test("opens a sticker deleted on its messenger as its file or its emoji", () => {
    const file = { id: 3, kind: "sticker" as const, name: "sticker.webp", bytes: 3, type: null, available: true };
    const kept = rowOf({ ...archived(13, "[Sticker]"), attachments: [file], sticker: true, deletedAt: 1 });
    const bare = rowOf({ ...archived(14, "[Sticker]"), stickerEmoji: "\u{1F600}", deletedAt: 1 });

    expect(kept?.deleted).toBe(true);
    expect(kept?.deletedSticker).toEqual(file);
    expect(kept?.attachments).toEqual([]);
    expect(bare?.deletedStickerEmoji).toBe("\u{1F600}");
    expect(bare?.deletedSticker).toBeUndefined();
  });

  test("keeps the bubble where it has words, and where it carried nothing at all", () => {
    expect(rowOf({ ...archived(1, KO.line_629), attachments: [document] })?.look.variant).toBe("soft");
    expect(rowOf({ ...archived(2, KO.line_630), imagePath: "/kept/2.jpg" })?.look.variant).toBe("soft");
    expect(rowOf(archived(3, ""))?.look.variant).toBe("soft");
  });

  test("keeps its side, whoever sent it", () => {
    expect(rowOf({ ...archived(1, KO.line_635), imagePath: "/kept/1.jpg" })?.look.side).toBe("right");
  });

  test("going out, a picture stands alone with no caption and in its bubble with one", () => {
    const [bare] = pendingItems(outboxOf("", [picked("a.jpg", "blob:a")], 1), speaker, avatars);
    const [captioned] = pendingItems(outboxOf(KO.line_640, [picked("a.jpg", "blob:a")], 1), speaker, avatars);
    const album = pendingItems(outboxOf("", [picked("a.jpg", "blob:a"), picked("b.jpg", "blob:b")], 1), speaker, avatars);

    expect(bare?.look.variant).toBe("naked");
    expect(album).toHaveLength(1);
    expect(album[0]?.look.variant).toBe("soft");
    expect(captioned?.look.variant).toBe("soft");
  });
});

describe("what a delete question shows of the message it would delete", () => {
  const bare = { shownText: "", stickerEmoji: undefined as string | undefined, imageUrl: null as string | null };

  test("is its words whole, line breaks kept, before anything it carried", () => {
    const words = "first line\nsecond line";
    const cases = [
      [{ ...bare, shownText: words, stickerEmoji: "💭", imageUrl: "/kept/1.jpg" }, words],
      [{ ...bare, stickerEmoji: "💭", imageUrl: "/kept/1.jpg" }, "💭"],
      [{ ...bare, imageUrl: "/kept/1.jpg" }, wording("room.label.quote_picture")],
      [bare, wording("room.label.empty_message")]
    ] as const;

    for (const [message, body] of cases) expect(deletedBody(wording, message)).toBe(body);
  });
});

describe("what a row hands over when it is copied", () => {
  const judgement: Judgement = {
    id: 3,
    chatId: ROOM_ID,
    messageId: "1",
    stage: "content-judge",
    verdict: KO.line_653,
    detail: null,
    createdAt: 1_788_000_050
  };

  test("who said it, when, which message, its words and every judgement on it", () => {
    const byMessage = new Map([["1", [judgement]]]);
    const [item] = buildDays(wording, [archived(1, KO.line_660)], byMessage, imageUrl, avatars).flatMap((day) => day.items);

    expect(item === undefined ? null : copyItemOf(item)).toEqual({
      senderName: "owner",
      senderId: owner,
      messageId: "1",
      sentAt: 1_788_000_000,
      text: KO.line_667,
      judgements: [judgement]
    });
  });
});

// A room screen used to read the newest hundred messages again every time the bot said one
// message had landed. In a fast room that is a hundred rows a minute at the screen for the sake
// of one, and worse than the clock it replaced. The news names the messages, so the news is
// answered by reading those alone.
describe("what the news of messages is worth reading", () => {
  const page = 100;
  // What the room is holding, oldest last — which is the order a page arrives in.
  const holding = (...ids: number[]) => ids.map((messageId) => ({ messageId: String(messageId) }));
  const rows = (...messageIds: string[]) => ({ kind: "rows" as const, messageIds });
  const after = (held: string) => ({ kind: "after" as const, after: held, limit: page });

  test("everything past the newest row the room holds, once, however much landed", () => {
    expect(feedReads(holding(8999, 9000), ["9001"], page)).toEqual([after("9000")]);
    expect(feedReads(holding(8999, 9000), ["9001", "9004", null], page)).toEqual([after("9000")]);
  });

  // An edit leaves the number where it was, so the number arriving is one the room already holds.
  test("the held rows named, each once and in the order they stand", () => {
    expect(feedReads(holding(8700, 8800, 9000), ["9000", "8700", "9000"], page)).toEqual([rows("8700", "9000")]);
  });

  test("and new messages beside changed ones are read after them", () => {
    expect(feedReads(holding(8700, 9000), ["9001", "9000", "9002"], page)).toEqual([rows("9000"), after("9000")]);
  });

  test("more rows than one read may name are read in further reads", () => {
    const ids = Array.from({ length: 101 }, (_, at) => at + 1);

    expect(feedReads(holding(...ids), ids.map(String), page)).toEqual([rows(...ids.slice(0, 100).map(String)), rows("101")]);
  });

  // The two numberings of one room. A word said from the console is numbered below zero and still
  // stands after the Telegram messages it was said after, so a number of one ranks against a
  // number of the other by nothing at all: what tells a new message from an edited one is whether
  // the room is holding that number, and nothing else.
  test("a console number announced into a room of Telegram numbers is new, not an edit", () => {
    const exact = [{ messageId: "3973718726668978177" }, { messageId: "3973737757693106177" }];
    const cases = [
      [holding(900012, 900013), "-9001", after("900013")],
      [holding(900013, -9000), "-9000", rows("-9000")],
      [holding(900013, -9000), "900014", after("-9000")],
      [exact, "3973718726668978177", rows("3973718726668978177")],
      [exact, "3973718726668978178", after("3973737757693106177")]
    ] as const;

    for (const [held, news, read] of cases) expect(feedReads(held, [news], page)).toEqual([read]);
  });

  // A chat service may number its messages past 2^53, where neighbours read as one JavaScript number. The news names
  // the row by its digits, so an edit of a held row and a neighbour landing past it are told apart.

  test("the page where the room holds nothing to read past", () => {
    expect(feedReads(holding(), ["9001", null], page)).toEqual([{ kind: "page" }]);
  });

  test("nothing where there is no news, and past the newest row where the news carried no number", () => {
    expect(feedReads(holding(9000), [], page)).toEqual([]);
    expect(feedReads(holding(9000), [null], page)).toEqual([after("9000")]);
  });

  // The one shape that cannot be appended: what came back is the oldest of the gap and the room
  // wants its end. Rows read by number are never turned into a page read.
  test("a gap wider than a page is read as a page instead", () => {
    expect(needsPage(after("9000"), true)).toBe(true);
    expect(needsPage(after("9000"), false)).toBe(false);
    expect(needsPage(rows("9000"), true)).toBe(false);
    expect(needsPage({ kind: "page" }, true)).toBe(false);
  });
});

// A line on its way stands at the feed's foot (docs/web.md, 「The line's day」).
describe("the rows standing at the feed's foot", () => {
  test("stand in their own day, or the last day where that is later", () => {
    const days = buildDays(wording, [archived(1, "hello")], new Map(), imageUrl, avatars, [], [owner]);
    const said = days[0]!.items[0]!.sentAt;
    const today = pendingItems(outboxOf("today", [], said), speaker, avatars)[0]!;
    const earlier = pendingItems(outboxOf("earlier", [], said - 86_400), speaker, avatars)[0]!;
    const later = pendingItems(outboxOf("later", [], said + 86_400), speaker, avatars)[0]!;

    expect(atFoot(wording, days, [later]).map((day) => day.items.map((row) => row.key))).toEqual([["m1"], [later.key]]);
    expect(atFoot(wording, days, [earlier, today]).map((day) => day.items.map((row) => row.key))).toEqual([["m1", earlier.key, today.key]]);
    expect(atFoot(wording, [], [today]).map((day) => day.items)).toEqual([[today]]);
    expect(days[0]?.items).toHaveLength(1);
  });
});

// A message said aloud keeps its recording apart for the bubble's chip.
describe("a voice message", () => {
  const rows = (messages: ArchivedMessage[]) => buildDays(wording, messages, new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items);
  const sound = (over: Partial<NonNullable<ArchivedMessage["attachments"]>[number]> = {}) => ({
    attachments: [{ id: 1, kind: "audio" as const, name: "", bytes: null, type: "audio/ogg", available: true, ...over }]
  });
  const agent = (id: number, text: string) => ({ ...archived(id, text, "agent-a"), ...sound() });

  test("is one said by a person or one an agent's line marks as voice", () => {
    const said = rows([{ ...archived(1, ""), ...sound(), voiceSeconds: 3 }, agent(2, "[Voice] an answer"), { ...archived(3, "a live line"), ...sound(), live: true }]);

    expect(said.map((row) => row.voiceNote?.id)).toEqual([1, 1, 1]);
    expect(said[1]!.shownText).toBe("an answer");
  });

  test("is not a written line that only opens with a mark, which shows as it was typed, quoted or not", () => {
    const written = { ...agent(1, "[Voice] typed"), attachments: [], literal: true };
    const [row] = rows([written]);

    expect([row!.shownText, row!.voiceNote]).toEqual(["[Voice] typed", undefined]);
    expect(quoteText(wording, { messageId: "1", scope: "message", senderName: "agent-a", text: "[Photo] typed", literal: true }).words).toBe("[Photo] typed");
  });

  test("is no sound sent as a file, none the browser cannot play and no deleted one", () => {
    const none = rows([
      agent(1, "[File song.mp3]"),
      { ...archived(2, "[Voice] unplayable"), ...sound({ type: "application/octet-stream" }) },
      { ...agent(3, "[Voice] gone"), deletedAt: 1_788_000_100 }
    ]);

    expect(none.map((row) => row.voiceNote)).toEqual([undefined, undefined, undefined]);
  });
});

// One sender's messages one after another stand as one block beside one photo.
describe("a sender's run", () => {
  const rows = (messages: ArchivedMessage[]) => buildDays(wording, messages, new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items);

  test("gathers one sender's messages in a row and parts at the next sender or a notice", () => {
    const said = rows([archived(1, KO.line_836), archived(2, KO.line_836_2), { ...archived(3, KO.line_836_3, "agent-a"), agent: true }, archived(4, KO.line_836_4)]);
    const runs = senderRuns(said, "day:1");

    expect(runs.map((run) => run.rows.map((row) => row.messageId))).toEqual([["1", "2"], ["3"], ["4"]]);
    expect(runs.map((run) => run.side)).toEqual(["right", "left", "right"]);

    const notice = senderRuns([said[0]!, { ...said[1]!, notice: true }], "day:1");

    expect(notice.map((run) => run.notice)).toEqual([false, true]);
  });

  test("keeps a row above out of the last place while the sent line turns into the archived one", () => {
    const first = archived(1, KO.line_836);
    const sent = pendingItems(outboxOf(KO.line_836_2, [], 1_788_000_100), speaker, avatars);
    const sending = buildDays(wording, [first], new Map(), imageUrl, avatars, sent, [owner]).flatMap((day) => day.items);
    const kept = buildDays(wording, [first, { ...archived(2, KO.line_836_2), sentAt: 1_788_000_100 }], new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items);

    for (const said of [sending, kept]) {
      expect(senderRuns(said, "day:1").map((run) => run.rows.length)).toEqual([2]);
    }
  });

  test("parts a live talk's lines by sender alone, as typed ones", () => {
    const live = (message: ArchivedMessage): ArchivedMessage => ({ ...message, live: true });
    const said = rows([archived(1, "typed"), live(archived(2, "said")), live({ ...archived(3, "answered", "agent-a"), agent: true }), live(archived(4, "said again"))]);

    expect(senderRuns(said, "day:1").map((run) => run.rows.map((row) => row.messageId))).toEqual([["1", "2"], ["3"], ["4"]]);
  });

  test("takes whatever each message carries, and ends where ten minutes pass between two", () => {
    const [words, picture, later] = rows([
      archived(1, KO.line_886),
      { ...archived(2, KO.line_887), imagePath: "a.jpg", sentAt: 1_788_000_000 + 60 },
      { ...archived(3, KO.line_888), sentAt: 1_788_000_000 + 60 + RUN_JOIN_SECONDS + 1 }
    ]);

    expect(senderRuns([words!, picture!, later!], "day:1").map((run) => run.rows.length)).toEqual([2, 1]);
  });
});

// The answer a round sent, found as the round's own line in the feed.
describe("the answer a turn sent", () => {
  const writing: NonNullable<RunState["progress"]> = {
    phase: "writing",
    tool: null,
    thinkingTokens: null,
    contextTokens: null,
    cacheReadTokens: null,
    requestId: null,
    spent: null,
    writtenTokens: null,
    actions: [],
    droppedActions: 0,
    droppedContext: 0
  };
  const run: RunState = { messageId: "1", startedAt: 1_788_000_010, received: null, progress: writing };
  const answer = { ...archived(2, KO.line_921, "agent-a"), sentAt: 1_788_000_020, agent: true };

  // The record road files an agent's words under no number: only the agent the receiver names on the line says whose.
  test("a line under no number is the answer of the agent the receiver names on it, and no other agent's", () => {
    const named = { ...run, speaker: { id: -1, name: "agent-a" } };
    const line = { ...answer, senderId: null, speaker: "agent-a" };
    const another = { ...line, messageId: "3", speaker: "agent-b" };

    expect(roundAnswer(named, null, [line, another])).toBe(line);
    expect(roundAnswer(named, null, [archived(1, KO.line_924), another])).toBeUndefined();
  });

  // A round answers and goes on: a message pushed into it after its first answer is what its later send reads, and
  // that send began with the round, before the first answer.
  test("a later send of a round that already answered reads past that answer, which is not its own", () => {
    const later = { ...run, messageId: "3" };
    const first = { ...answer, sentAt: 1_788_000_020 };
    const asked = { ...archived(3, KO.line_924), sentAt: 1_788_000_030 };
    const second = { ...answer, messageId: "4", sentAt: 1_788_000_040 };

    expect(roundAnswer(later, 87, [archived(1, KO.line_925), first, asked])).toBeUndefined();
    expect(roundAnswer(later, 87, [archived(1, KO.line_925), first, asked, second])).toBe(second);
  });

  test("a system notice and a voice briefing are never the answer", () => {
    const notice = { ...answer, messageId: "3", notice: true };
    const briefing = { ...answer, messageId: "4", briefs: "2" };
    const awaiting = { ...answer, messageId: "5", awaitsLine: true };

    expect(roundAnswer(run, 87, [notice, briefing, awaiting])).toBeUndefined();
    expect(roundAnswer(run, 87, [answer, notice, briefing, awaiting])).toBe(answer);
  });

  test("the message the round's ending named is its answer, whoever it stands under", () => {
    const sent = { ...answer, messageId: "6", senderId: 4_218_991, speaker: "agent-b" };

    expect(roundAnswer({ ...run, answer: "6" }, 87, [sent, answer])).toBe(sent);
    // Until it is in the feed, the round's own line stands for it.
    expect(roundAnswer({ ...run, answer: "6" }, 87, [answer])).toBe(answer);
  });
});

// A row the feed already stands is handed back as that very row while it says the same, so only a
// row that changed is drawn again: by a read of the archive, which brings every message it covers as
// a new object, and by the owner's own sending, which changes no archived row at all (docs/web.md,
// 「What arrives comes in at the end」).
describe("the rows kept between changes", () => {
  const read = (messages: ArchivedMessage[], judgements = new Map<string, Judgement[]>()) => archivedRows(messages, judgements, imageUrl, avatars, [owner]);
  const skipped: Judgement = { id: 9, chatId: ROOM_ID, messageId: "2", stage: "skipped", verdict: "SKIP", detail: null, createdAt: 1_788_000_010 };

  test("a read of the archive hands back each row that says the same, and a new row for one that changed", () => {
    const standing = keptRows(undefined, read([archived(1, KO.line_967), archived(2, KO.line_967_2)]));
    const again = keptRows(standing, read([archived(1, KO.line_968), archived(2, KO.line_968_2), archived(3, KO.line_968_3)]));

    expect(again[0]).toBe(standing[0]!);
    expect(again[1]).not.toBe(standing[1]!);
    expect(again.map((row) => row.text)).toEqual([KO.line_972, KO.line_972_2, KO.line_972_3]);
  });

  test("a judgement arriving makes its own row new and leaves the others", () => {
    const standing = keptRows(undefined, read([archived(1, KO.line_976), archived(2, KO.line_976_2)]));
    const judged = keptRows(standing, read([archived(1, KO.line_977), archived(2, KO.line_977_2)], new Map([["2", [skipped]]])));

    expect(judged[0]).toBe(standing[0]!);
    expect(judged[1]).not.toBe(standing[1]!);
  });

  test("a row's place in its run is one object for each place", () => {
    expect(runPlace(true, false)).toBe(runPlace(true, false));
    expect(runPlace(false, true)).toEqual({ first: false, last: true });
  });
});

// What the room's record keeps done to a message stands on its row (docs/web.md, 「What was done to a message」).
describe("what was done to a message", () => {
  test("reactions gather by emoji in the order they came, each reactor named and the reader's own marked", () => {
    const views = reactionViews(
      [
        { emoji: "\u{1F44D}", by: "1", name: null },
        { emoji: "\u{2764}", by: "7", name: null },
        { emoji: "\u{1F44D}", by: "agent-a", name: null },
        { emoji: "", by: "9", name: null }
      ],
      new Map([["7", "person-b"]]),
      [1]
    );

    expect(views.map((view) => [view.emoji, view.count, view.mine])).toEqual([
      ["\u{1F44D}", 2, true],
      ["\u{2764}", 1, false]
    ]);
    expect(views[1]?.who).toEqual(["person-b"]);
    expect(views[0]?.who[0]).toBe("1");
  });

  test("a person's reaction wears the face kept for their number, and an agent's the agent's own", () => {
    const avatars = new Map([
      ["person:1", "/person-1.jpg"],
      ["agent:agent-a", "/agent-a.jpg"]
    ]);
    const [view] = reactionViews(
      [
        { emoji: "\u{1F44D}", by: "1", name: null },
        { emoji: "\u{1F44D}", by: "agent-a", name: null }
      ],
      new Map([["1", "person-a"]]),
      [1],
      avatars
    );

    expect(view?.who).toEqual(["person-a", "agent-a"]);
    expect(view?.faces.map((face) => face.src)).toEqual(["/person-1.jpg", "/agent-a.jpg"]);
  });

  test("a reactor the loaded line does not name stands under the name the receiver gave, the line's own name first", () => {
    const views = reactionViews(
      [
        { emoji: "\u{1F44D}", by: "90000001", name: "person-c" },
        { emoji: "\u{1F44D}", by: "7", name: "person-b elsewhere" }
      ],
      new Map([["7", "person-b"]]),
      []
    );

    expect(views[0]?.who).toEqual(["person-c", "person-b"]);
    expect(views[0]?.faces[0]?.alt).toBe("person-c");
  });
});

// A person the console knows by one account stands as one sender, whichever chat service their words came in on
// (docs/web.md, 「Profile photos」).
describe("one account's person in the room's line", () => {
  const rows = (messages: ArchivedMessage[]) => buildDays(wording, messages, new Map(), imageUrl, avatars, [], [owner]).flatMap((day) => day.items);

  test("joins one run and wears one name and one colour though their numbers are two", () => {
    const here = { ...bySomeoneElse(1, KO.line_836), personKey: "a7" };
    const elsewhere = { ...bySomeoneElse(2, KO.line_836_2), senderId: 4_218_992, senderName: "Carol elsewhere", personKey: "a7" };
    const said = rows([here, elsewhere]);

    expect(senderRuns(said, "day:1").map((run) => run.rows.map((row) => row.messageId))).toEqual([["1", "2"]]);
    expect(nameColour(senderIdentity(said[0]!))).toBe(nameColour(senderIdentity(said[1]!)));

    // With no picture to wear, the letter each row stands as is drawn in that same colour, of either number.
    const letter = (message: (typeof said)[number]) => String(message.look?.avatar?.class ?? "");

    expect(letter(said[0]!)).toBe(letter(said[1]!));
    expect(letter(said[0]!)).toStartWith(FACE_TONES[hueOf(identitySeed(senderIdentity(said[0]!)), "Carol")]!);

    // Two numbers no account holds are still two people: the account's key is what joins them, not the name.
    const apart = rows([bySomeoneElse(3, KO.line_836_3), { ...bySomeoneElse(4, KO.line_836_4), senderId: 4_218_993 }]);

    expect(senderRuns(apart, "day:1").map((run) => run.rows.length)).toEqual([1, 1]);
  });
});
