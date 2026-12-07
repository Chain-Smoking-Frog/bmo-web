import { afterAll, describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";
import { buildDays, ownSpeaker, pendingItems } from "../../../apps/web/app/domain/room";
import { echoedKeys, outboxOf } from "../../../apps/web/app/domain/outbox";
import { agentKey, avatarKey } from "../../../apps/web/app/domain/avatars";
import { registerChatAgent } from "../../../apps/web/shared/agent-names";
import { globalsRestoredAfter } from "../../support/globals";

import type { FeedItem } from "../../../apps/web/app/domain/room";
import type { ArchivedMessage } from "../../../apps/web/shared/types";

// A line the owner sends from the console stands as their own from the moment it goes until long after it is kept, in
// every kind of room, and the agent's answer stands as the agent's from its first read (docs/web.md, 「Whose a line
// is」). The rooms differ in the one thing that has made this break before: whether the agent speaks under a number of
// its own, under the owner's own number because the room is read through the owner's messenger account, or under none.

registerChatAgent({ name: "agent-a", label: "Agent A" });
afterAll(() => registerChatAgent({ name: "", label: "" }));
globalsRestoredAfter(["useAppConfig"]);
Object.assign(globalThis, { useAppConfig: () => ({ bmoUi: { zone: "Asia/Seoul", locale: "ko-KR", dateLocale: "ko" } }) });

// Every face set: the owner's own picture under each number the owner speaks under, and the agent's under its name.
// Where the room is read through the owner's account the two share a number, so a row that took the agent's face
// for the number would show here.
const OWNER_PICTURE = "/pictures/owner.png";
const AGENT_PICTURE = "/pictures/agent.png";
const imageUrl = (chatId: number, messageId: string): string => `/api/images/${chatId}/${messageId}`;
const SENT_AT = 1_790_000_000;

interface RoomKind {
  name: string;
  chatId: number;
  // The owner's number the console's words stand under there.
  own: number;
  // The number the agent's answers stand under there, null where they stand under none.
  agentNumber: number | null;
  // The name the chat service filed the agent's answer with.
  agentFiledAs: string;
  // The owner's account the console knows the number by, where it knows one.
  personKey?: string;
}

const KINDS: RoomKind[] = [
  { name: "a room the agent answers in its own bot account", chatId: -101, own: 5, agentNumber: 87, agentFiledAs: "agent-bot", personKey: "a9" },
  { name: "a room read through the owner's own messenger account", chatId: -102, own: 56, agentNumber: 56, agentFiledAs: "owner-sent-as", personKey: "a9" },
  { name: "a room read through the owner's account on a second chat service", chatId: -103, own: 9_000_000_000_001, agentNumber: 9_000_000_000_001, agentFiledAs: "owner-sent-as" },
  { name: "the owner's private room on the record road", chatId: -104, own: 5, agentNumber: null, agentFiledAs: "agent-a", personKey: "a9" }
];

// The owner's line as the console server hands it once kept: a person's line, whatever number it stands under.
function ownLine(kind: RoomKind, messageId: number, text: string): ArchivedMessage {
  return {
    chatId: kind.chatId,
    messageId: String(messageId),
    senderId: kind.own,
    senderName: "person-owner",
    ...(kind.personKey === undefined ? {} : { personKey: kind.personKey }),
    agent: false,
    sentAt: SENT_AT + messageId,
    text,
    imagePath: null,
    replyToMessageId: null
  };
}

// The agent's answer as the console server hands it: the agent the receiver named on it, under whatever number and
// name the chat service filed it.
function agentLine(kind: RoomKind, messageId: number, text: string): ArchivedMessage {
  return {
    chatId: kind.chatId,
    messageId: String(messageId),
    senderId: kind.agentNumber,
    senderName: kind.agentFiledAs,
    agent: true,
    voicedBy: "agent-a",
    speaker: "agent-a",
    speakerLabel: "Agent A",
    sentAt: SENT_AT + messageId,
    text,
    imagePath: null,
    replyToMessageId: null
  };
}

// What a reader sees of a row: whose side it stands on, whose name and face it wears, and how it reads.
function seen(row: FeedItem): unknown {
  return { name: row.senderName, side: row.look.side, role: row.look.role, markdown: row.look.markdown, avatar: row.look.avatar };
}

function avatarsOf(kind: RoomKind): Map<string, string> {
  return new Map([
    [avatarKey("person", kind.own), OWNER_PICTURE],
    [agentKey("agent-a"), AGENT_PICTURE]
  ]);
}

function rowsOf(kind: RoomKind, messages: ArchivedMessage[], pending: FeedItem[]): FeedItem[] {
  return buildDays(wording, messages, new Map(), imageUrl, avatarsOf(kind), pending, [kind.own]).flatMap((day) => day.items);
}

describe("a line the owner sends from the console", () => {
  for (const kind of KINDS) {
    test(`stands the same while it goes and once it is kept, in ${kind.name}`, () => {
      // The room's newest line is the agent's answer, under the owner's own number where the room is read through
      // their account: the line on its way must take nothing from it.
      const before = [ownLine(kind, 1, "an earlier line"), agentLine(kind, 2, "an answer")];
      const speaker = ownSpeaker(before, kind.own, "account-name");
      const outbox = outboxOf("a new line", [], SENT_AT + 3);
      const going = pendingItems(outbox, speaker, avatarsOf(kind));
      const kept = [...before, ownLine(kind, 3, "a new line")];

      const goingRow = rowsOf(kind, before, going).at(-1)!;
      const keptRow = rowsOf(kind, kept, []).at(-1)!;

      expect(goingRow.pending).not.toBeNull();
      expect(keptRow.pending).toBeNull();
      expect(seen(goingRow)).toEqual(seen(keptRow));
      expect(seen(keptRow)).toMatchObject({ name: "person-owner", side: "right", role: "user", markdown: false });
      expect(keptRow.look.avatar).toMatchObject({ src: OWNER_PICTURE });
      // The kept line takes the place of the one going, and nothing else does.
      expect(echoedKeys(outbox, kept, speaker.id)).toEqual(new Set([outbox[0]!.key]));
    });

    test(`is never taken for the agent's answer of the same words, in ${kind.name}`, () => {
      const outbox = outboxOf("same words", [], SENT_AT + 3);

      expect(echoedKeys(outbox, [agentLine(kind, 4, "same words")], kind.own).size).toBe(0);
    });

    test(`leaves the agent's answer the agent's from its first read, in ${kind.name}`, () => {
      const answer = agentLine(kind, 5, "an answer");
      const alone = rowsOf(kind, [answer], []).at(-1)!;
      const withRoom = rowsOf(kind, [ownLine(kind, 1, "an earlier line"), answer], []).at(-1)!;

      expect(seen(alone)).toEqual(seen(withRoom));
      expect(seen(alone)).toMatchObject({ name: "Agent A", side: "left", role: "assistant", markdown: true });
      expect(alone.look.avatar).toMatchObject({ src: AGENT_PICTURE });
    });
  }
});
