import { appUrl } from "./urls";

import type { ExactMessageId } from "#shared/types";

// Playing what a room's message carried: a sound in the console's own player and a video in the
// browser's, each where it stands, asked for by the message it belongs to.

// Where a kept file is asked for. The kind is part of the road rather than the file's name, so a
// video kept the same way is served by the same route under its own kind.
/** A voice briefing's sound, as the console serves it from the voice engine. */
export function briefingSoundUrl(id: number): string {
  return appUrl(`/api/briefings/${id}/sound`);
}

export function mediaUrl(kind: string, chatId: number, messageId: ExactMessageId): string {
  return appUrl(`/api/media/${kind}/${chatId}/${messageId}`);
}

// What of a player the rule below touches.
export interface Playing {
  paused: boolean;
  pause: () => void;
}

// One thing plays at a time. The player that has just started takes the sound from every other
// one on the screen, and each stops where it stands, so pressing it again carries on from there.
export function playAlone(started: Playing, players: Iterable<Playing>): void {
  for (const player of players) {
    if (player !== started && !player.paused) {
      player.pause();
    }
  }
}
