import { describe, expect, test } from "bun:test";
import { ref } from "vue";

import { mentionCandidates, mentionedWords, useMentions } from "../../../apps/web/app/domain/mentions";

import type { MentionBox, MentionSources } from "../../../apps/web/app/domain/mentions";

// The mention an @ starts in the input box (docs/web.md, the room screen's section on mentions): which names a room offers, what the
// caret's @ reads as the name's start, the keyboard that moves over the list, the words a pick leaves in the box — the
// name behind its @ — and the words as they are sent, each @ taken off and each person told by the span of their name.

function boxOf(value: string, caret = value.length): MentionBox {
  return {
    value,
    selectionStart: caret,
    focus: () => undefined,
    setSelectionRange: () => undefined
  };
}

function setup(sources: MentionSources, value = "", caret = value.length) {
  const text = ref(value);
  const area = boxOf(value, caret);
  const mentions = useMentions(text, () => area, () => sources, () => true);

  return { text, area, mentions };
}

const SOURCES: MentionSources = {
  people: [
    { name: "person-a", person: 101 },
    { name: "person-b", person: 102 }
  ],
  agents: [
    { name: "agent-a", label: "agent-a" },
    { name: "agent-b", label: "agent-b", avatar: { alt: "agent-b" } }
  ]
};

const key = (name: string, over: Partial<KeyboardEvent> = {}): KeyboardEvent => ({ key: name, ...over }) as KeyboardEvent;

describe("the list an @ opens", () => {
  test("offers the room's agents first and then its people", () => {
    const { area, mentions } = setup(SOURCES, "@");

    mentions.track();

    expect(mentions.open.value).toBe(true);
    expect(mentions.items.value.map((one) => [one.text, one.kind])).toEqual([
      ["agent-a", "agent"],
      ["agent-b", "agent"],
      ["person-a", "person"],
      ["person-b", "person"]
    ]);
    expect(area.value).toBe("@");
  });

  test("filters by what follows the @, the case set aside", () => {
    const { mentions } = setup(SOURCES, "@AGENT-B");

    mentions.track();

    expect(mentions.items.value.map((one) => one.text)).toEqual(["agent-b"]);
  });

  test("stands only where the @ starts a word, and only where a name can follow it", () => {
    for (const value of ["mail@example", "a", "@" + "x".repeat(41), "words"]) {
      const { mentions } = setup(SOURCES, value);

      mentions.track();

      expect({ value, open: mentions.open.value }).toEqual({ value, open: false });
    }
  });

  test("closes where no name the room holds starts that way", () => {
    const { mentions } = setup(SOURCES, "@nobody");

    mentions.track();

    expect(mentions.open.value).toBe(false);
  });

  test("closes once the words go past the name", () => {
    const { mentions } = setup(SOURCES, "@agent-a ");

    mentions.track();

    expect(mentions.open.value).toBe(false);
  });

  test("keeps two people of one name apart, each by their number", () => {
    const twins: MentionSources = { people: [{ name: "twin", person: 1 }, { name: "twin", person: 2 }], agents: [] };
    const { mentions } = setup(twins, "@");

    mentions.track();

    expect(mentions.items.value.map((one) => [one.text, one.person])).toEqual([["twin", 1], ["twin", 2]]);
  });

  test("offers a person the room's members do not number, by their name alone", () => {
    const { mentions } = setup({ people: [{ name: "person-c", person: null }], agents: [] }, "@");

    mentions.track();

    expect(mentions.items.value.map((one) => [one.text, one.person])).toEqual([["person-c", null]]);
  });

  test("stands whether or not the box offers a mention at all", () => {
    const text = ref("@");
    const mentions = useMentions(text, () => boxOf("@"), () => SOURCES, () => false);

    mentions.track();

    expect(mentions.open.value).toBe(false);
  });
});

describe("what a row wears", () => {
  test("an agent stands by its own label and picture, and writes that label into the words", () => {
    const { mentions } = setup(SOURCES, "@");

    mentions.track();

    const agent = mentions.items.value.find((one) => one.kind === "agent" && one.text === "agent-b");

    expect(agent?.avatar).toEqual({ alt: "agent-b" });
    expect(mentions.items.value.find((one) => one.kind === "agent")?.text).toBe("agent-a");
  });

  test("a person keeps their own picture and their number", () => {
    const { mentions } = setup({ people: [{ name: "person-c", person: 7, avatar: { alt: "person-c" } }], agents: [] }, "@");

    mentions.track();

    expect(mentions.items.value.map((one) => [one.person, one.avatar])).toEqual([[7, { alt: "person-c" }]]);
  });
});

describe("the keyboard over the list", () => {
  test("moves the choice both ways, round the ends", () => {
    const { mentions } = setup(SOURCES, "@");

    mentions.track();
    expect(mentions.active.value).toBe(0);

    expect(mentions.key(key("ArrowDown"))).toBe(true);
    expect(mentions.active.value).toBe(1);

    expect(mentions.key(key("ArrowUp"))).toBe(true);
    expect(mentions.active.value).toBe(0);

    expect(mentions.key(key("ArrowUp"))).toBe(true);
    expect(mentions.active.value).toBe(3);
  });

  test("takes the choice on Enter and on Tab, and gives back the keys it does not take", () => {
    const { mentions } = setup(SOURCES, "@");

    mentions.track();
    expect(mentions.key(key("Enter"))).toBe(true);

    const second = setup(SOURCES, "@");

    second.mentions.track();
    expect(second.mentions.key(key("Tab"))).toBe(true);
    expect(second.mentions.key(key("ArrowLeft"))).toBe(false);
  });

  test("a modifier on Enter is a line of its own, never a pick", () => {
    const { mentions } = setup(SOURCES, "@");

    mentions.track();

    expect(mentions.key(key("Enter", { shiftKey: true }))).toBe(false);
    expect(mentions.key(key("Enter", { altKey: true }))).toBe(false);
    expect(mentions.open.value).toBe(true);
  });

  test("a key pressed to finish a composition is the letters' own", () => {
    const { mentions } = setup(SOURCES, "@");

    mentions.track();

    expect(mentions.key({ key: "Enter", isComposing: true } as KeyboardEvent)).toBe(false);
    expect(mentions.open.value).toBe(true);
  });

  test("Esc puts the list away", () => {
    const { mentions } = setup(SOURCES, "@");

    mentions.track();
    expect(mentions.key(key("Escape"))).toBe(true);

    expect(mentions.open.value).toBe(false);
  });

  test("takes no key while the list stands closed", () => {
    const { mentions } = setup(SOURCES, "words");

    expect(mentions.key(key("Enter"))).toBe(false);
  });
});

describe("what a pick leaves in the box", () => {
  test("writes the name behind its @ in place of the @ and its start, and a space after it", () => {
    const { text, mentions } = setup(SOURCES, "hello @agent");

    mentions.track();
    mentions.choose(0);

    expect(text.value).toBe("hello @agent-a ");
    expect(mentions.open.value).toBe(false);
  });

  test("writes a person's name as the room names them", () => {
    const { text, mentions } = setup(SOURCES, "@person-b");

    mentions.track();
    mentions.choose(0);

    expect(text.value).toBe("@person-b ");
  });

  test("keeps the words after the caret where they stand", () => {
    const { text, mentions } = setup(SOURCES, "@agent and more", 6);

    mentions.track();
    mentions.choose(0);

    expect(text.value).toBe("@agent-a  and more");
  });

  test("takes the choice the arrows stand on", () => {
    const { text, mentions } = setup(SOURCES, "@");

    mentions.track();
    mentions.key(key("ArrowDown"));
    mentions.key(key("ArrowDown"));
    mentions.choose();

    expect(text.value).toBe("@person-a ");
  });

  test("puts the caret after the name and its space, wherever the @ stood", () => {
    const places: number[] = [];
    const text = ref("hello @agent");
    const area: MentionBox = { ...boxOf("hello @agent"), setSelectionRange: (place) => void places.push(place ?? 0) };
    const mentions = useMentions(text, () => area, () => SOURCES, () => true);

    mentions.track();
    mentions.choose(0);

    return Promise.resolve().then(() => expect(places).toEqual(["hello @agent-a ".length]));
  });
});

describe("a list put away stays away", () => {
  test("Esc keeps it shut through the key's release, a click and more letters of the same @", () => {
    const { area, mentions } = setup(SOURCES, "@agent");

    mentions.track();
    mentions.key(key("Escape"));
    mentions.follow();
    expect(mentions.open.value).toBe(false);

    mentions.track();
    expect(mentions.open.value).toBe(false);

    area.value = "@agent-";
    mentions.track();
    expect(mentions.open.value).toBe(false);
  });

  test("opens again for the next @ the reader types, and for the same one once the caret has left it", () => {
    const { area, mentions } = setup(SOURCES, "@agent");

    mentions.track();
    mentions.key(key("Escape"));

    area.value = "@agent @agent";
    (area as { selectionStart: number }).selectionStart = area.value.length;
    mentions.track();
    expect(mentions.open.value).toBe(true);

    mentions.close();
    mentions.key(key("Escape"));
    area.value = "words";
    (area as { selectionStart: number }).selectionStart = 5;
    mentions.track();
    area.value = "@agent";
    (area as { selectionStart: number }).selectionStart = 6;
    mentions.track();
    expect(mentions.open.value).toBe(true);
  });

  test("a click or a key's release moves a standing list and never opens one", () => {
    const { area, mentions } = setup(SOURCES, "@agent");

    mentions.follow();
    expect(mentions.open.value).toBe(false);

    mentions.track();
    expect(mentions.open.value).toBe(true);

    area.value = "@agent-b";
    (area as { selectionStart: number }).selectionStart = 8;
    mentions.follow();
    expect(mentions.items.value.map((one) => one.text)).toEqual(["agent-b"]);

    area.value = "words";
    (area as { selectionStart: number }).selectionStart = 5;
    mentions.follow();
    expect(mentions.open.value).toBe(false);
  });
});

describe("the words as they are sent", () => {
  const every = mentionCandidates({
    people: [
      { name: "Ada", person: 11 },
      { name: "Crido Lee", person: 12 },
      { name: "Crido", person: 13 },
      { name: "Ghost", person: null }
    ],
    agents: [{ name: "agent-a", label: "agent-a" }]
  });

  test("takes the @ off a name and tells the person by the span the name stands at", () => {
    expect(mentionedWords("hi @Ada and @Crido Lee!", every)).toEqual({
      text: "hi Ada and Crido Lee!",
      mentions: [{ offset: 3, length: 3, person: 11 }, { offset: 11, length: 9, person: 12 }]
    });
  });

  test("counts spans in UTF-16 units, so a letter past the basic plane counts for two", () => {
    expect(mentionedWords("\u{1F600} @Ada", every)).toEqual({ text: "\u{1F600} Ada", mentions: [{ offset: 3, length: 3, person: 11 }] });
  });

  test("moves the spans to the words trimmed of their blanks", () => {
    expect(mentionedWords("  @Ada  ", every)).toEqual({ text: "Ada", mentions: [{ offset: 0, length: 3, person: 11 }] });
  });

  test("takes the @ off an agent and a person with no number, and names nobody by them", () => {
    expect(mentionedWords("@agent-a and @Ghost", every)).toEqual({ text: "agent-a and Ghost", mentions: [] });
  });

  test("leaves an @ that names nobody, one inside a word and one before a name's own letters as written", () => {
    expect(mentionedWords("@nobody mail@Ada @Adam", every)).toEqual({ text: "@nobody mail@Ada @Adam", mentions: [] });
  });

  test("names the same person each time their name is written", () => {
    expect(mentionedWords("@Ada @Ada", every).mentions).toEqual([{ offset: 0, length: 3, person: 11 }, { offset: 4, length: 3, person: 11 }]);
  });
});
