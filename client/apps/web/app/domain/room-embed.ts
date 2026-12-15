// A console page asked with `embed=1` stands bare in a frame of the console's own: a room's page a bundle's screen
// frames, or a page the side panel frames (docs/web.md, 「A room embedded」).

/** The message an embedded room's back button hands the window framing it (docs/web.md, 「A room embedded」). */
export const ROOM_BACK_MESSAGE = "bmo-room-back";

/** The message an embedded page hands the window framing it for an item link pressed in it, `item` beside it
 * (docs/web.md, 「A room embedded」). */
export const TODO_MESSAGE = "bmo-todo-open";

/** The message the framing window moves an embedded page with (docs/web.md, 「A room embedded」). */
export const EMBED_GO_MESSAGE = "bmo-embed-go";

/** The message an embedded page tells the framing window with once it takes such a move (the same section). */
export const EMBED_READY_MESSAGE = "bmo-embed-ready";

function set(value: unknown): boolean {
  return value === "1" || (Array.isArray(value) && value.includes("1"));
}

/** Whether a query's `embed` asks a page embedded. */
export function asksEmbedded(embed: unknown): boolean {
  return set(embed);
}

/** Whether a query's `back` asks an embedded room for its back button. */
export function asksBack(back: unknown): boolean {
  return set(back);
}
