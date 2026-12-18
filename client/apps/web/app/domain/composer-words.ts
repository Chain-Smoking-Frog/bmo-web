import { pasteMark } from "./pasted";

import type { PastedText } from "./pasted";

// The box's words as the editor holds them, and back. The draft is one string in which a long paste stands as its
// mark token; the editor's document has one paragraph per line, and a `paste` node where a mark of a held paste stands.
// A hard break serializes as a line break, so a draft read back comes out as paragraphs, and the offsets of the string
// and the positions of the document agree on every character but a token, which is one position long.

export interface WordsNode {
  type: string;
  attrs?: { key: string };
  content?: WordsNode[];
  text?: string;
}

export interface WordsDoc {
  type: "doc";
  content: WordsNode[];
}

const TOKEN = /\uE000[^\uE000\uE001\n]*\uE001/g;

// The document a draft stands as: a token whose paste is held becomes a node, any other text stays text.
export function wordsDoc(text: string, pastes: readonly PastedText[]): WordsDoc {
  const held = new Map(pastes.map((entry) => [entry.mark, entry.key]));

  return {
    type: "doc",
    content: text.split("\n").map((line): WordsNode => {
      const content: WordsNode[] = [];
      let from = 0;

      const words = (to: number): void => {
        if (to > from) content.push({ type: "text", text: line.slice(from, to) });
      };

      for (const found of line.matchAll(TOKEN)) {
        const key = held.get(found[0]);

        if (key === undefined) continue;

        words(found.index);
        content.push({ type: "paste", attrs: { key } });
        from = found.index + found[0].length;
      }

      words(line.length);

      return content.length === 0 ? { type: "paragraph" } : { type: "paragraph", content };
    })
  };
}

// The mark a node stands for: the held paste's own, or the one its key makes where the box has not yet been handed the
// paste, as when a chip is made the moment its paste is added.
function markOf(pastes: readonly PastedText[], key: string): string {
  return pastes.find((entry) => entry.key === key)?.mark ?? pasteMark(key);
}

// How long a child stands in the string, and how many positions it takes in the document.
function stringLength(child: WordsNode, pastes: readonly PastedText[]): number {
  if (child.type === "text") return child.text?.length ?? 0;
  if (child.type === "paste") return markOf(pastes, child.attrs?.key ?? "").length;

  return 1;
}

function positionLength(child: WordsNode): number {
  return child.type === "text" ? (child.text?.length ?? 0) : 1;
}

// The draft a document stands for.
export function wordsText(doc: WordsDoc, pastes: readonly PastedText[]): string {
  return (doc.content ?? [])
    .map((paragraph) =>
      (paragraph.content ?? [])
        .map((child) => (child.type === "text" ? (child.text ?? "") : child.type === "paste" ? markOf(pastes, child.attrs?.key ?? "") : "\n"))
        .join("")
    )
    .join("\n");
}

// The string offset at a document position.
export function offsetAt(doc: WordsDoc, position: number, pastes: readonly PastedText[]): number {
  let at = 0;
  let offset = 0;

  for (const paragraph of doc.content ?? []) {
    at += 1;

    for (const child of paragraph.content ?? []) {
      if (position <= at) return offset;

      const size = positionLength(child);

      if (child.type === "text" && position < at + size) return offset + (position - at);

      at += size;
      offset += stringLength(child, pastes);
    }

    if (position <= at) return offset;

    at += 1;
    offset += 1;
  }

  return Math.max(0, offset - 1);
}

// The document position at a string offset; one inside a token stands after it.
export function positionAt(doc: WordsDoc, offset: number, pastes: readonly PastedText[]): number {
  let at = 0;
  let passed = 0;

  for (const paragraph of doc.content ?? []) {
    at += 1;

    for (const child of paragraph.content ?? []) {
      if (offset <= passed) return at;

      const length = stringLength(child, pastes);

      if (child.type === "text" && offset <= passed + length) return at + (offset - passed);

      at += positionLength(child);
      passed += length;
    }

    if (offset <= passed) return at;

    at += 1;
    passed += 1;
  }

  return Math.max(0, at - 1);
}
