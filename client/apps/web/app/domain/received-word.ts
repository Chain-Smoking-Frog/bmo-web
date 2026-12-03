import type { Translate } from "#shared/wording";

// The one reading of a word taken from a table keyed by what another service answered — a review
// entry's kind, a report's kind, a task's or an order's state, a job's state. What the service
// answers is its own to extend, so a table of the console's words is always a list of what it has
// met so far: the value it has no word for stands under the name it arrived with, which is the one
// thing the screen has that says what the value is. Nothing is left unsaid and nothing thrown over,
// so a new kind or state never takes down the screen drawing it (docs/web.md, the TODO panel's section).
export function receivedWord(t: Translate, words: Readonly<Record<string, string>>, value: string): string {
  const key = words[value];

  return key === undefined ? value : t(key);
}
