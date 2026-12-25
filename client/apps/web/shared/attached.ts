// What the console's screens read of the attached services that fill its slots (docs/web.md, 「What fills a slot」).

/** One sentence or name, by language. */
export type ByLanguage = Readonly<Record<string, string>>;

export interface AttachedRoad {
  name: ByLanguage;
  // The sentences the road's service states of its own sign-in, by the ends of their keys.
  words: Readonly<Record<string, ByLanguage>>;
}

export interface Attached {
  // Whether anything speaks and hears.
  speech: boolean;
  // The chat roads, by each road's key.
  roads: Readonly<Record<string, AttachedRoad>>;
}

export const NOTHING_ATTACHED: Attached = { speech: false, roads: {} };

/** A stated sentence in one language, the English one where that language is not stated. */
export function statedIn(stated: ByLanguage | undefined, language: string): string | undefined {
  return stated?.[language] ?? stated?.en;
}

/** The roads' names in one language, by key. */
export function roadNames(attached: Attached, language: string): Record<string, string> {
  return Object.fromEntries(Object.entries(attached.roads).flatMap(([key, road]) => {
    const name = statedIn(road.name, language);

    return name === undefined ? [] : [[key, name]];
  }));
}
