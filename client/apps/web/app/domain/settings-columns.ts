// How a settings table lays its columns out (docs/web.md, 「Agent management screen」): as a spreadsheet does. Every
// column stands at its own width — what its content asks, up to a ceiling of its own where its cells vary in length —
// and no column takes the room left over, which stands as one empty column at the table's right edge, no column of
// the table's own, so the table fills its box.

import type { TableColumn } from "@nuxt/ui";

// A settings table's column: the shared table's column, one whose cells vary in length carrying the ceiling it stands
// at most at, and one a fitting table may leave out carrying its fold: the lowest folds first.
export type SettingsColumn<T> = TableColumn<T> & { ceiling?: number; fold?: number };

// What one column asks: the width its name and its widest cell take whole, and its ceiling.
export interface ColumnAsk {
  id: string;
  content: number;
  ceiling?: number;
}

/** The width of every column in whole pixels: its content's, up to its ceiling. */
export function columnWidths(asks: readonly ColumnAsk[]): Record<string, number> {
  return Object.fromEntries(asks.map((ask) => [ask.id, Math.min(Math.max(0, Math.ceil(ask.content)), ask.ceiling ?? Number.POSITIVE_INFINITY)]));
}

/** The columns a table fitting `room` leaves out: those with a fold, lowest first, until the rest fit or none is left. */
export function foldedColumns(widths: Readonly<Record<string, number>>, folds: readonly { id: string; fold?: number }[], room: number): string[] {
  let total = Object.values(widths).reduce((sum, width) => sum + width, 0);
  const folded: string[] = [];

  for (const column of folds.filter((one) => one.fold !== undefined).toSorted((a, b) => a.fold! - b.fold!)) {
    if (total <= room) break;
    folded.push(column.id);
    total -= widths[column.id] ?? 0;
  }

  return folded;
}

// The narrowest a column a fitting table narrows is left at: room for a few words and the ellipsis after them.
const NARROWEST = 96;

/**
 * The widths of a table fitting `room` once its folded columns are left out: where what stays is still wider, the
 * columns that may narrow — those with a ceiling, whose cells end in an ellipsis — give up the difference, the widest
 * first and none below the narrowest a column stands at.
 */
export function fittedWidths(widths: Readonly<Record<string, number>>, folded: readonly string[], narrowing: readonly string[], room: number): Record<string, number> {
  const fitted = Object.fromEntries(Object.entries(widths).filter(([id]) => !folded.includes(id)));
  let over = Object.values(fitted).reduce((sum, width) => sum + width, 0) - room;

  for (const id of narrowing.filter((one) => fitted[one] !== undefined).toSorted((a, b) => fitted[b]! - fitted[a]!)) {
    if (over <= 0) break;

    const given = Math.min(over, Math.max(0, fitted[id]! - NARROWEST));

    fitted[id] = fitted[id]! - given;
    over -= given;
  }

  return { ...widths, ...fitted };
}
