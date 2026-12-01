// A room's page, asked with `embed=1`, is the one console page a bundle's screen frames (docs/web.md, 「A room
// embedded」).

const ROOM_PAGE = /^\/rooms\/[^/]+\/?$/;

/** Whether a route asks a room's page embedded. */
export function embeddedRoomPage(path: string, embed: unknown): boolean {
  return ROOM_PAGE.test(path) && (embed === "1" || (Array.isArray(embed) && embed.includes("1")));
}
