// The shapes of documents and their versions.

// The document viewer (`docs/documents-viewer.md`). A document is named by its root and its path inside that
// root; the absolute path never leaves the server.

// One root as the viewer's list shows it: its label, who writes the documents under it, and whether it is read
// at all. A root kept by a unit that serves no route for its documents stands in the list unread.
export interface DocumentRootView {
  key: string;
  label: string;
  writer: string;
  available: boolean;
  // Where a root read from nowhere belongs and why it is not read here, the sentence its unread mark is named by;
  // null for a root that is read.
  unread: string | null;
}

// What a document's group is: a person's common book, or one room's books and rules.
export type DocumentGroupKind = "person" | "room";

export interface DocumentGroup {
  key: string;
  kind: DocumentGroupKind;
  name: string;
}

export interface DocumentEntry {
  root: string;
  path: string;
  title: string;
  size: number;
  group: DocumentGroup | null;
}

export interface DocumentList {
  roots: DocumentRootView[];
  documents: DocumentEntry[];
  // Whether a document can be read translated: the translator is a unit's that serves the viewer no route yet.
  translation: boolean;
}

export interface DocumentView {
  root: string;
  path: string;
  label: string;
  writer: string;
  title: string;
  text: string;
  // The SHA-256 of the document's bytes.
  version: string;
  size: number;
  language: DocumentLanguage;
}

// One place a search of the documents found its words: the name, the title, or a line of the body with the
// text around it.
export interface DocumentMatch {
  root: string;
  path: string;
  title: string;
  where: "name" | "title" | "body";
  line: number | null;
  snippet: string | null;
}

// Where a question is answered: a document, and the mark of the heading inside it where one was found.
export interface DocumentSeekPick {
  root: string;
  path: string;
  title: string;
  heading: string | null;
}

export interface DocumentSeekResult {
  picks: DocumentSeekPick[];
}

// The two languages a document is read in; a document is translated into the one it is not in.
export type DocumentLanguage = "ko" | "en";

// One part of a document as its translation stands: the original text of the part, and the
// translation where there is one, or the mark that it could not be translated with the translator's
// sentence saying why, where it said one.
export interface DocumentTranslationPart {
  part: number;
  source: string;
  text: string | null;
  failed: boolean;
  failure: string | null;
}

export interface DocumentTranslationFailure {
  reason: string;
  provider: string | null;
  model: string | null;
}

export interface DocumentTranslation {
  version: string;
  language: DocumentLanguage;
  target: DocumentLanguage;
  parts: DocumentTranslationPart[];
  // How many parts the bot is still translating; null where the bot could not be asked.
  pending: number | null;
  failure: DocumentTranslationFailure | null;
}
