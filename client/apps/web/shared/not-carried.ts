import { roadName } from "./roads";
import { fileSizeText } from "./file-sizes";

import type { NotCarried } from "./types";
import type { Translate } from "./wording";

// What the console says of a message, or of an act on one, that a room's chat service did not take (docs/web.md, the room
// screen's section on a message being sent): the service by its name and why in the pack's words, read off the receiver's
// `reason` and `code` (its `docs/api.md`, 「Messages」), and which of the message's files did not go, named and measured.
// The service's own sentence is its English and is never shown.

// How many of the files that did not go are named before the rest are counted, so the line a phone shows stays one
// line's length however many files a message carried.
const NAMED_MOST = 3;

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
  "no-picture-sent": "room.error.carry_no_files",
  "not-found": "room.error.carry_gone",
  partly: "room.error.carry_partly",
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

// What one service says under a shared code, where its own refusals under that code mean something the common
// words would tell wrongly: `provider.code` is read before the bare code. A send through a person's own client
// page answers under the code whose state the page is in, so Teams' held box, the room its account could not
// send into (chat unopened or box uncarrying, told as one true thing) and unproven send each stand under words
// of their own, and every other service keeps the common ones.
const PROVIDER_REFUSALS: Readonly<Record<string, string>> = {
  "teams.account-unavailable": "room.error.carry_box_held",
  "teams.failed": "room.error.carry_send_unconfirmed",
  "teams.read-only": "room.error.carry_chat_unready"
};

function worded(table: Readonly<Record<string, string>>, key: string | null | undefined): string | undefined {
  return key != null && Object.hasOwn(table, key) ? table[key] : undefined;
}

/** Why one chat service did not take it, in the reader's language. A send that got no answer is told as one that may
 * have gone, unless the service has its own words for it. */
export function carryReason(say: Translate, one: NotCarried): string {
  return say(
    worded(REASONS, one.reason) ??
      worded(PROVIDER_REFUSALS, one.code === null ? null : `${one.provider}.${one.code}`) ??
      (one.unsure ? "room.error.carry_unsure" : undefined) ??
      worded(REFUSALS, one.code) ??
      "room.error.carry_refused"
  );
}

/** Which files of the message did not go, in the reader's language: each named, with its size where one is known,
 * the first few by name and the rest counted. Undefined where the service named no file. */
export function carryFiles(say: Translate, one: NotCarried): string | undefined {
  const held = one.files ?? [];

  if (held.length === 0) {
    return undefined;
  }

  const named = held.slice(0, NAMED_MOST).map((file) => (file.bytes === undefined || file.bytes === null ? file.name : `${file.name} (${fileSizeText(file.bytes)})`));
  const left = held.length - named.length;

  if (left > 0) {
    named.push(say("room.error.carry_files_more", { n: left }));
  }

  return say("room.error.carry_files", { names: named.join(", ") });
}

/** That a message did not go to a chat service, or to any where no service carries the room. Where the service took
 * the message and left files of it out, the mark says so, since the words did go; a send that may have gone is
 * told as unknown. */
export function undeliveredTitle(say: Translate, one: NotCarried, names: Readonly<Record<string, string>> = {}): string {
  if (one.provider === "") {
    return say("room.status.undelivered_any");
  }

  const name = roadName(say, one.provider, names);

  if (one.unsure) {
    return say("room.status.undelivered_unsure", { name });
  }

  return say(one.code === "partly" ? "room.status.undelivered_partly" : "room.status.undelivered", { name });
}

/** The chat services an act on a message did not reach, as one line. */
export function actNotCarried(say: Translate, held: readonly NotCarried[], names: Readonly<Record<string, string>> = {}): string {
  return say("room.error.act_not_carried", { names: held.map((one) => roadName(say, one.provider, names)).join(", ") });
}
