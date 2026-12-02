import { roadName } from "./roads";

import type { NotCarried } from "./types";
import type { Translate } from "./wording";

// What the console says of a message, or of an act on one, that a room's chat service did not take (docs/web.md, the room
// screen's section on a message being sent): the service by its name and why in the pack's words, read off the receiver's
// `reason` and `code` (its `docs/api.md`, 「Messages」). The service's own sentence is its English and is never shown.

// The pack's words for each way a thing did not go, by the receiver's reason.
const REASONS: Readonly<Record<string, string>> = {
  "no-copy": "room.error.carry_gone",
  "no-service": "room.error.carry_no_service",
  "no-voice": "room.error.carry_no_account",
  "no-road": "room.error.carry_no_road"
};

// The pack's words for a service's refusal, by the code it gave.
const REFUSALS: Readonly<Record<string, string>> = {
  "account-unavailable": "room.error.carry_account_off",
  gone: "room.error.carry_gone",
  "not-found": "room.error.carry_gone",
  "read-only": "room.error.carry_read_only",
  "speaker-not-allowed": "room.error.carry_no_account",
  "speaker-unnumbered": "room.error.carry_no_account",
  "too-large": "room.error.carry_too_large",
  unchangeable: "room.error.carry_unchangeable",
  unreached: "room.error.carry_unreached",
  "not-ready": "room.error.carry_unreached",
  unavailable: "room.error.carry_unreached",
  "unsupported-capability": "room.error.carry_unsupported"
};

function worded(table: Readonly<Record<string, string>>, key: string | null | undefined): string | undefined {
  return key != null && Object.hasOwn(table, key) ? table[key] : undefined;
}

/** Why one chat service did not take it, in the reader's language. */
export function carryReason(say: Translate, one: NotCarried): string {
  return say(worded(REASONS, one.reason) ?? worded(REFUSALS, one.code) ?? "room.error.carry_refused");
}

/** That a message did not go to a chat service, or to any where no service carries the room. */
export function undeliveredTitle(say: Translate, one: NotCarried): string {
  return one.provider === "" ? say("room.status.undelivered_any") : say("room.status.undelivered", { name: roadName(say, one.provider) });
}

/** The chat services an act on a message did not reach, as one line. */
export function actNotCarried(say: Translate, held: readonly NotCarried[]): string {
  return say("room.error.act_not_carried", { names: held.map((one) => roadName(say, one.provider)).join(", ") });
}
