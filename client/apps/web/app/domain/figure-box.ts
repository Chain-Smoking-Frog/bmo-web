import { countText } from "./numbers";

// The number box of a setting the agency holds as a whole figure (docs/web.md, 「System and organisation」, the
// providers tab): what a figure written in it asks of the agency, and the words it shows for the figure in force.

/** A figure written: a number for the agency to take or refuse, null to return to its default, or none to send. */
export type WrittenFigure = { readable: true; figure: number | null } | { readable: false };

// The thousands marks the box shows and the spaces a reader leaves are no part of the figure.
const SEPARATORS = /[,\s]/g;

/** What the words in the box ask: an emptied box returns to the agency's default, a figure is sent as written. */
export function figureWritten(words: string): WrittenFigure {
  const written = words.replace(SEPARATORS, "");

  if (written === "") return { readable: true, figure: null };

  const figure = Number(written);

  return Number.isFinite(figure) ? { readable: true, figure } : { readable: false };
}

/** The box's words for the figure in force, with thousands marks, or empty where the agency answers none. */
export function figureWords(figure: number | null): string {
  return figure === null ? "" : countText(figure);
}
