// The shapes of the database screen.

// One table of the console's database, as the DB screen lists them. A table that keeps no row number has no
// hidden number to open a row by.
export interface DbTable {
  name: string;
  rows: number;
  hasRowid: boolean;
}

// One column, as the database describes it, and whether this console withholds its values.
export interface DbColumn {
  name: string;
  type: string;
  required: boolean;
  primaryKey: boolean;
  masked: boolean;
}

// One value in a row. A long one arrives cut, and says how long the whole of it is, so the screen never shows
// a shortened value as though it were the value.
export interface DbCell {
  text: string;
  cut: boolean;
  length: number;
  // A JSON object or list: its shape, how many fields or members it holds, the first of its field names, and the
  // value itself where it was read whole. A screen stands it as what it holds, never as its text.
  shape?: "object" | "list";
  count?: number;
  keys?: string[];
  json?: unknown;
}

// SQL NULL is nothing rather than empty, so it stands as nothing here too.
export type DbValue = DbCell | null;

// One row, with the number the table knows it by where it keeps one; that number is what the whole of a row is
// asked for by.
export interface DbRow {
  rowid: number | null;
  cells: DbValue[];
}

// One page of one table: what the table is made of, what it was created as, the page itself and how many rows
// the whole table has under the same search.
export interface DbPage {
  table: string;
  columns: DbColumn[];
  ddl: string;
  rows: DbRow[];
  total: number;
  page: number;
  pageSize: number;
  ms: number;
}

// What a typed query answered with. The columns are the query's own, so they are names alone; `cut` says the
// answer stopped at the row cap rather than at the end of the answer.
export interface DbResult {
  columns: string[];
  masked: boolean[];
  rows: DbRow[];
  cut: boolean;
  ms: number;
}

// One row of one table with nothing left out: every column the table has, and the whole of each value.
export interface DbRowDetail {
  columns: DbColumn[];
  row: DbRow | null;
}
