import type { RosterPage } from "#shared/roster";
import type { SpeechKind } from "#shared/speech-services";
import type { UnitRow } from "@web/server-client";

// What the screens of a live talk's speech services share (docs/web.md, 「Live talk」).

export const SPEECH_KIND_WORDS: Readonly<Record<SpeechKind, string>> = { hearing: "speech.label.hearing", speech: "speech.label.voice" };

/** One a platform registration may be opened to: a unit or a person, by the key the voice engine takes. */
export interface SpeechSubject {
  value: string;
  label: string;
  unit: boolean;
  description?: string;
}

/** Every unit and every person, which the administrator alone reads; the roster is paged to its end, so that no one
 * already chosen reads as gone. */
export async function speechSubjects(): Promise<SpeechSubject[]> {
  const units = await $fetch<UnitRow[]>("/api/organization/units");
  const people: SpeechSubject[] = [];
  let after: string | null = null;

  do {
    const page: RosterPage = await $fetch<RosterPage>("/api/organization/people", { query: after === null ? {} : { after } });

    people.push(...page.people.map((one) => ({ value: `user:${one.user}`, label: one.name, unit: false, description: one.unit.name })));
    after = page.next;
  } while (after !== null);

  return [...units.map((one) => ({ value: `unit:${one.id}`, label: one.name, unit: true })), ...people];
}
