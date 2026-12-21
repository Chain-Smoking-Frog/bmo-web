import { nextTick, ref, shallowRef } from "vue";

import type { Ref, ShallowRef } from "vue";
import type { AvatarProps } from "@nuxt/ui";
import type { TextMention } from "#shared/types";

// The mention an @ starts in the input box (docs/web.md, the room screen's section on mentions): the list of the room's people and
// agents a name can be picked from, the keyboard that moves over it, and the words a pick leaves in the box: the
// name behind its @. The @ goes when the words are sent, where each name picked stands as the name alone: an agent
// is reached because its words carry the agent's registered label or a wake word (the receiver's `docs/wake.md`),
// and a person is named by the span the name stands at, which the chat service makes a mention.

// One name the list offers: a person's, or an agent's label, and which of the two it is for the mark beside it.
export type MentionKind = "person" | "agent";

export interface MentionCandidate {
  // The name written into the words, behind its @.
  text: string;
  kind: MentionKind;
  // The person's number in the room's messenger, where the room's members told it; an agent has none.
  person: number | null;
  // The picture the row wears, on a person or an agent given one (docs/web.md, the room screen's mention section).
  avatar?: AvatarProps;
}

// An agent a room offers: the receiver's registration name, the name it is called by, and the picture the catalogue
// gives it.
export interface MentionAgent {
  name: string;
  label: string;
  avatar?: AvatarProps;
}

// A person a room offers: the name the room shows them by, and their number where it is known.
export interface MentionPerson {
  name: string;
  person: number | null;
  avatar?: AvatarProps;
}

// Who a room offers: its people, the reader's own left out, and the agents answering it.
export interface MentionSources {
  people: readonly MentionPerson[];
  agents: readonly MentionAgent[];
}

// What the list reads of the box it stands over: the words, where the caret is, and the way back to the words after a
// pick. A textarea is one, and a test's stand-in need be no more.
export type MentionBox = Pick<HTMLTextAreaElement, "value" | "selectionStart" | "focus" | "setSelectionRange">;

// How much of a name may follow the @ before the list gives up on it: a name is short, and an @ inside a sentence
// that keeps going is a sentence.
const QUERY_MAX = 40;

export interface Mentions {
  open: ShallowRef<boolean>;
  items: ShallowRef<MentionCandidate[]>;
  active: Ref<number>;
  // What the reader typed: opens the list for the @ at the caret, or moves or closes the list that stands.
  track: () => void;
  // Where the caret went without typing: moves or closes the list that stands, and never opens one.
  follow: () => void;
  // A key the open list takes for itself; true means it was taken.
  key: (event: KeyboardEvent) => boolean;
  // The name at a place in the list, written into the words.
  choose: (index?: number) => void;
  aim: (index: number) => void;
  close: () => void;
}

// Who the sources offer, each as a candidate: the agents first, since calling one is what an @ is usually for, and an
// agent's name wins one the people hold, since it is the name the receiver wakes.
export function mentionCandidates({ people, agents }: MentionSources): MentionCandidate[] {
  const held = new Map<string, MentionCandidate>();

  for (const agent of agents) {
    const label = agent.label.trim();

    if (label !== "") held.set(`agent:${label}`, { text: label, kind: "agent", person: null, ...(agent.avatar === undefined ? {} : { avatar: agent.avatar }) });
  }

  const called = new Set([...held.values()].map((one) => one.text));

  for (const { name, person, avatar } of people) {
    if (name.trim() === "" || called.has(name)) continue;

    held.set(person === null ? `name:${name}` : `person:${person}`, { text: name, kind: "person", person, ...(avatar === undefined ? {} : { avatar }) });
  }

  return [...held.values()];
}

// Which name stands at the caret, where the caret is inside an @ and its words: the place the @ starts at, or null.
function tokenAt(value: string, caret: number): { at: number; query: string } | null {
  const before = value.slice(0, caret);
  const found = /(^|\s)@([^\s@]*)$/.exec(before);

  if (found === null || found[2]!.length > QUERY_MAX) return null;

  return { at: before.length - found[2]!.length - 1, query: found[2]! };
}

/**
 * The mention a box offers, over the words and the box they are written in: the names written in `text`, the box read
 * for its caret, and the room's people and agents read when the list is asked for.
 */
export function useMentions(text: Ref<string>, box: () => MentionBox | null, sources: () => MentionSources, enabled: () => boolean): Mentions {
  const open = shallowRef(false);
  const items = shallowRef<MentionCandidate[]>([]);
  const active = ref(0);
  // Where the @ stands in the words and where the caret was when the list was last read; a pick replaces that stretch.
  let at = -1;
  let caret = -1;
  // The @ the reader put the list away from: it stays shut for that @ until the caret leaves it or another is typed.
  let dismissed = -1;

  const close = (): void => {
    open.value = false;
    items.value = [];
    active.value = 0;
    at = -1;
    caret = -1;
  };

  const track = (): void => {
    if (!enabled()) return close();

    const area = box();

    if (area === null) return close();

    const found = tokenAt(area.value, area.selectionStart ?? 0);

    if (found === null) {
      dismissed = -1;

      return close();
    }

    if (found.at === dismissed) return close();

    dismissed = -1;

    const query = found.query.toLowerCase();
    const shown = mentionCandidates(sources()).filter((candidate) => candidate.text.toLowerCase().includes(query));

    if (shown.length === 0) return close();

    at = found.at;
    caret = area.selectionStart ?? 0;
    // A list that was already open keeps the choice it stood on where that name is still offered.
    const held = open.value ? items.value[active.value] : undefined;
    items.value = shown;
    active.value = held === undefined ? 0 : Math.max(0, shown.findIndex((candidate) => candidate.text === held.text && candidate.kind === held.kind && candidate.person === held.person));
    open.value = true;
  };

  const follow = (): void => {
    if (open.value) track();
  };

  const key = (event: KeyboardEvent): boolean => {
    if (!open.value) return false;
    // A key pressed to finish a composition is the letters' own, not the list's.
    if (event.isComposing) return false;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const step = event.key === "ArrowDown" ? 1 : -1;

      active.value = (active.value + step + items.value.length) % items.value.length;

      return true;
    }

    if (event.key === "Escape") {
      const stood = at;

      close();
      dismissed = stood;

      return true;
    }

    // Enter with a modifier is a line of its own, and never a pick.
    if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      choose();

      return true;
    }

    return false;
  };

  const aim = (index: number): void => {
    active.value = index;
  };

  const choose = (index: number = active.value): void => {
    const area = box();
    const candidate = items.value[index];

    if (area === null || candidate === undefined || at < 0 || caret < 0) return close();

    const value = text.value;
    // The words after the @ that were not read as a name stay where they stand; the name takes the @ and its start.
    const after = value.slice(caret);
    const next = `${value.slice(0, at)}@${candidate.text} ${after}`;

    const start = at;

    text.value = next;
    close();

    // The caret goes after the name and the space it left, so typing carries on from there.
    void nextTick(() => {
      const place = start + candidate.text.length + 2;

      area.focus();
      area.setSelectionRange(place, place);
    });
  };

  return { open, items, active, track, follow, key, choose, aim, close };
}


// What a name may be followed by and still end there: anything but a letter, a digit or an underscore.
const NAME_CONTINUES = /[\p{L}\p{N}_]/u;

// The words as they are sent, the @ of each name picked taken off: the trimmed words, and where each person's name
// stands in them. A name is the longest one the candidates hold that starts right after an @ opening a word and ends
// before a character a name goes on with, so a name with a space in it is found whole; an @ followed by no name stays
// as written. An agent loses its @ and names no span, since the receiver wakes it by its label.
export function mentionedWords(words: string, candidates: readonly MentionCandidate[]): { text: string; mentions: TextMention[] } {
  const text = words.trim();
  const longest = [...candidates].sort((one, other) => other.text.length - one.text.length);
  const mentions: TextMention[] = [];
  let written = "";
  let at = 0;

  while (at < text.length) {
    const character = text[at]!;
    const opens = character === "@" && (at === 0 || /\s/u.test(text[at - 1]!));
    const named = opens ? longest.find((one) => text.startsWith(one.text, at + 1) && !NAME_CONTINUES.test(text.charAt(at + 1 + one.text.length))) : undefined;

    if (named === undefined) {
      written += character;
      at += 1;

      continue;
    }

    if (named.person !== null) mentions.push({ offset: written.length, length: named.text.length, person: named.person });

    written += named.text;
    at += 1 + named.text.length;
  }

  return { text: written, mentions };
}
