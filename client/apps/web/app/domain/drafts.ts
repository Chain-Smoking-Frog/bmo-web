import { composedText, pastedOf, readPasted, standingPastes } from "./pasted";

import type { Translate } from "#shared/wording";
import type { PastedText } from "./pasted";
import type { Ref } from "vue";

// Where one page's draft is kept, under the same prefix the browser's other choices use.
const DRAFT_PREFIX = "bmo-web.draft.";

// The three prompts a person writes into: the room's, the gate test's, and the one that
// launches a runner or the worker. Credentials are not drafts and are kept nowhere.
export type DraftKind = "room" | "gate" | "launch";

// A draft belongs to the page it was typed on — the room to its chat number, the gate to its
// stage, the launch to the agent it speaks to — so no two prompts read each other's words.
export function draftKey(kind: DraftKind, id: string | number): string {
  return `${DRAFT_PREFIX}${kind}.${id}`;
}

// Where the long pastes of a draft are kept, beside it.
function pastesKey(kind: DraftKind, id: string | number): string {
  return `${draftKey(kind, id)}.pasted`;
}

// What a stored draft reads back as. A key the browser holds nothing under is no draft.
export function draftText(raw: string | null): string {
  return raw ?? "";
}

// What was typed into one prompt and not sent yet. It follows the text as it is written and
// is let go the moment the text goes out, so a send that failed keeps the words and a send
// that landed leaves nothing standing. The draft belongs to the browser it was typed in.
export function useDraft(kind: DraftKind, id: string | number): Ref<string> {
  const key = draftKey(kind, id);
  const draft = useState<string>(key, () => "");

  if (import.meta.client) {
    watch(draft, (next) => {
      writeDraft(key, next);
    });

    // The server has no browser to read and renders an empty prompt, so the draft is put back
    // once the page stands rather than while it is being rendered into place.
    onMounted(() => {
      draft.value = draftText(readDraft(key));
    });
  }

  return draft;
}

/** A draft with a line put at its head: the line once, ahead of the words already typed, so pressing the same reply
 * twice leaves one. */
export function seededText(held: string, line: string): string {
  return held.startsWith(line) ? held : `${line}${held}`;
}

/** Puts a line at the head of one prompt's draft from outside the prompt (docs/web.md, 「The side panel」): into the
 * draft the box holds where it stands, and into the browser's copy it reads back when it is drawn, so a box drawn
 * after the press still opens on the line. Asked for while a component is set up; the seeding is done later, on a
 * press. */
export function useDraftSeed(kind: DraftKind): (id: string | number, line: string) => void {
  const nuxt = useNuxtApp();

  return (id, line) =>
    nuxt.runWithContext(() => {
      const key = draftKey(kind, id);
      const draft = useState<string>(key, () => "");
      const held = draft.value === "" ? draftText(import.meta.client ? readDraft(key) : null) : draft.value;
      const next = seededText(held, line);

      draft.value = next;
      if (import.meta.client) writeDraft(key, next);
    });
}

/** The room whose box is asked to take the keyboard once it stands, the press that seeded its draft having asked;
 * null where none is. The room screen takes the ask and lets it go. */
export function useComposerCall(): Ref<number | null> {
  return useState<number | null>("room-composer-call", () => null);
}

function readDraft(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeDraft(key: string, text: string): void {
  try {
    // An emptied prompt is no draft, and the sent one is emptied, so nothing is left behind.
    if (text === "") {
      window.localStorage.removeItem(key);

      return;
    }

    window.localStorage.setItem(key, text);
  } catch {
    // A browser that refuses storage still keeps what was typed for this visit.
  }
}

// The long pastes beside a draft, kept with it: the draft holds their marks, and a mark whose words
// were lost with the page would go out as the mark alone.
export function useDraftPastes(kind: DraftKind, id: string | number): Ref<PastedText[]> {
  const key = pastesKey(kind, id);
  const pasted = useState<PastedText[]>(key, () => []);

  if (import.meta.client) {
    watch(pasted, (next) => {
      writeDraft(key, next.length === 0 ? "" : JSON.stringify(next));
    });

    onMounted(() => {
      pasted.value = pastesIn(readDraft(key));
    });
  }

  return pasted;
}

// The pastes a stored text holds, none where it does not read.
function pastesIn(raw: string | null): PastedText[] {
  try {
    return readPasted(raw === null ? null : JSON.parse(raw));
  } catch {
    return [];
  }
}

/** A draft whole: the words in the box and the pastes its marks stand for. */
export interface WholeDraft {
  text: string;
  pasted: PastedText[];
}

/**
 * The draft standing in a room with the draft of the room that became it behind its words. A paste of the moved draft
 * whose number or mark the standing one holds takes the next free number, and its mark in the words with it, so each
 * mark still stands for its own words. Words the standing draft already ends in are not put there again.
 */
export function joinedDrafts(t: Translate, standing: WholeDraft, moved: WholeDraft): WholeDraft {
  if (moved.text.trim() === "") return standing;
  if (standing.text.trim() === "") return moved;

  const said = composedText(standing.text, standing.pasted);
  const more = composedText(moved.text, moved.pasted);

  if (said === more || said.endsWith(`\n${more}`)) return standing;

  const coming = standingPastes(moved.text, moved.pasted);
  let { text } = moved;
  let pasted = [...standing.pasted];

  coming.forEach((entry, at) => {
    const taken = pasted.some((held) => held.key === entry.key || held.mark === entry.mark);
    const kept = taken ? pastedOf(t, entry.text, [...pasted, ...coming.slice(at)]) : entry;

    text = text.split(entry.mark).join(kept.mark);
    pasted = [...pasted, kept];
  });

  return { text: `${standing.text}\n${text}`, pasted };
}

/** The draft kept for a room made the draft of the room it became. The old one is let go only once the new one is
 * kept, so a browser that refuses the write loses nothing, and done again it moves nothing. */
export function moveRoomDraft(t: Translate, from: number, to: number, storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = window.localStorage): void {
  try {
    const draftOf = (room: number): WholeDraft => ({ text: draftText(storage.getItem(draftKey("room", room))), pasted: pastesIn(storage.getItem(pastesKey("room", room))) });
    const moved = draftOf(from);

    if (moved.text === "") return;

    const { text, pasted } = joinedDrafts(t, draftOf(to), moved);

    if (pasted.length > 0) storage.setItem(pastesKey("room", to), JSON.stringify(pasted));

    storage.setItem(draftKey("room", to), text);
    storage.removeItem(draftKey("room", from));
    storage.removeItem(pastesKey("room", from));
  } catch {
    // What could not be kept under the new number stands under the old one as it did.
  }
}
