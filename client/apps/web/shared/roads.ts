import type { Translate } from "./wording";

// What the console calls a chat road the receiver names (docs/web.md, 「A chat road's name」): its own two roads in the
// pack's words, a chat service's in the name the service states as it attaches, and a road nothing attached states by
// the pack's word for a messenger, its key beside it so two such roads stay apart.

// The key the receiver names the road it keeps itself by: the record the console reads a room off, which every room
// stands on and no chat service is.
export const RECORD_ROAD = "record";

// The key of the road a room shared with other servers stands on, which no chat service is either.
export const FEDERATION_ROAD = "federation";

// The pack's words for the two roads that are no chat service.
const ROAD_NAMES: Readonly<Record<string, string>> = {
  [RECORD_ROAD]: "room.label.road_record",
  [FEDERATION_ROAD]: "room.label.road_federation"
};

/** A chat road's name in the reader's language, by its key: `names` are the attached roads' own in that language. */
export function roadName(say: Translate, key: string, names: Readonly<Record<string, string>> = {}): string {
  if (Object.hasOwn(ROAD_NAMES, key)) return say(ROAD_NAMES[key]!);

  return (Object.hasOwn(names, key) ? names[key] : undefined) ?? say("room.label.road_other", { key });
}
