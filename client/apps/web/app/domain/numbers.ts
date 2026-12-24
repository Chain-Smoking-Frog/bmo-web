import type { Translate } from "#shared/wording";

// How a number reads on this console when it is saying how many or how much. Six digits in a row
// is a thing to count rather than read — 116002 has to be walked with a finger to learn whether it
// is a hundred thousand or a million — and the thousands mark is what turns it back into a figure
// read at a glance. Every count of rows the archive holds, every length, every size and every
// tally of tokens goes through here.
//
// A number that names something never does. A message's number, an item's number, a chat's, a
// port, a year, the nth attempt, the nth option: a mark in those is not decoration, it makes the
// value wrong — «item #1,203» is not the item they asked for, and a reader who copies it out has
// copied out something that is not a number any more.
//
// The locale is written down rather than left to the machine. Called with nothing, the browser
// answers in whatever the reader's system says and the server answers in whatever the process
// says, and the two are not obliged to agree — a figure the server drew one way and the browser
// redrew another is a mismatch, and the framework answers a mismatch by throwing that part of the
// page away and drawing it again from nothing.
export const COUNT_LOCALE = "ko-KR";

export function countText(value: number): string {
  return value.toLocaleString(COUNT_LOCALE);
}

// A count standing as a badge beside a label — a room's unread messages, a tab's rows — wears one small
// pill everywhere (docs/web.md, 「Count badges」): the caption size in normal weight and tabular figures
// on a line no taller than the label's, a tint of its colour rather than the colour filled solid,
// rounded whole. The colour is the place's own to say. Written out class and all, since the
// stylesheet is built from the words in this file.
export const COUNT_BADGE = { size: "sm", variant: "soft", class: "select-none py-0 min-w-5 justify-center rounded-full font-normal tabular-nums" } as const;

/** A length of time in seconds to one decimal, as the verdicts, the draft rounds and the calls say it. */
export function secondsText(t: Translate, ms: number): string {
  return t("common.label.seconds", { n: (ms / 1000).toLocaleString(COUNT_LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
}
