import type { Translate } from "./wording";

// The line a send of quoted passages writes over each passage, as a shape (docs/web.md, the room screen's section on
// quoting passages): the pack's own line with placeholders where the name and the id go. A message is read back by
// the shapes of every pack, so a passage sent in one language still reads as one after the reader changes language.

// The placeholders the shape is written with; no name or id a message carries holds them.
export const SOURCE_NAME_HOLE = "\u0001";
export const SOURCE_ID_HOLE = "\u0002";

// The source line's shape in the language `t` speaks.
export function sourceShape(t: Translate): string {
  return t("room.message.quote_source", { name: SOURCE_NAME_HOLE, id: SOURCE_ID_HOLE });
}
