// A picture the console sets, on the receiver's kept pictures or on the account service's (docs/web.md, 「Profile
// photos」, a picture set in the console): which kind of subject it is for, and the console's route it is set and
// dropped at, which says the keeping service's refusals in the pack's words.


import type { OwnerChat } from "#shared/types";

export type PictureKind = "room" | "own" | "agent" | "own-bmo" | "unit";

/**
 * Whose picture is one's own: the sender the account's console words stand under, the owner's own sender for his
 * account and its identity on the record road for any other; the first sender linked to the account where that is not
 * known, and none where no sender is.
 */
export function ownSenderOf(owner: OwnerChat): number | null {
  return owner.senderId ?? owner.senders[0] ?? null;
}

/** The console's route a subject's picture is set at (`PUT`) and dropped at (`DELETE`): one's own and one's own BMO's,
 * each kept by the account service, at a route each, a unit's own by the unit, and a room's or an agent's on the
 * receiver's kept pictures. */
export function pictureRoute(kind: PictureKind, subject: number | string): string {
  if (kind === "own-bmo") return "/api/account/agent/picture";
  if (kind === "own") return "/api/account/picture";
  if (kind === "unit") return `/api/organization/units/${encodeURIComponent(String(subject))}/picture`;

  return `/api/avatars/${kind}/${encodeURIComponent(String(subject))}`;
}

/** The words a kind's picture is set and dropped with: what saving does, the way back, and what that did; and whether
 * the way back leads to no picture, so it is offered only while one stands, with the mark it is pressed by. */
export interface PictureWords {
  note: string;
  clear: string;
  cleared: string;
  toNone?: boolean;
  clearIcon?: string;
}

/** The words of a kind: a BMO profile's picture, an agent's and a console user's own drop to none, a unit's to its
 * icon, since nothing stands in for either (docs/web.md, 「Profile photos」), and a room's to
 * the provider's. */
export function pictureWords(kind: PictureKind): PictureWords {
  if (kind === "own-bmo") {
    return { note: "bmo_profile.label.own_picture_note", clear: "picture.action.remove", cleared: "picture.message.removed", toNone: true, clearIcon: "i-material-symbols-delete-outline" };
  }

  if (kind === "unit") {
    return { note: "picture.label.unit_note", clear: "picture.action.remove", cleared: "picture.message.removed", toNone: true, clearIcon: "i-material-symbols-delete-outline" };
  }

  if (kind === "agent" || kind === "own") {
    return { note: "picture.label.face_note", clear: "picture.action.remove", cleared: "picture.message.removed", toNone: true, clearIcon: "i-material-symbols-delete-outline" };
  }

  return { note: "picture.label.preview_note", clear: "picture.action.clear", cleared: "picture.message.cleared" };
}

/** The reads a changed picture makes every screen take again: the receiver's pictures and a BMO profile's own. A unit's
 * picture names none: the units are read again by the screen holding the unit, which writes the answer into the
 * organisation's shared units read in place, so the list standing on that read never goes back to loading under it. */
export function pictureReads(kind: PictureKind): string[] {
  if (kind === "unit") return [];

  return kind === "own-bmo" ? ["avatars", "agent-faces", "bmo-profile"] : ["avatars", "agent-faces"];
}
