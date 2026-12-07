// What a mouse selection inside a bubble puts on the clipboard (docs/web.md, 「What a copy holds」): the words as
// the bubble shows them, in both of the clipboard's forms. A bubble keeps its line breaks as characters under a
// pre-wrap style, which the browser's own copy hands a rich paste only as an inline style that most editors drop,
// folding every line into one; and the browser's copy carries the code box's language name and the bubble's look.
// So the selection is copied here instead: its plain form is the browser's own reading of the selection as drawn,
// and its HTML form is the selection's elements bare of the console's look, every line break a `<br>`.

// What stands in a bubble without being its words: a code box's language name and copy button, a covered
// spoiler, a mark hidden from a screen reader.
const NOT_WORDS = ".markdown-code-head, .markdown-copy, .markdown-spoiler:not([data-shown]), .tg-spoiler-closed, [aria-hidden='true']";

// A run of words a bubble draws bold, italic, underlined, struck or as code by its look alone, as the words of a
// message's formatting entities stand, carries that formatting as its tag, so it outlives the look a paste drops.
function formattingTags(root: HTMLElement): void {
  const mono = getComputedStyle(root).getPropertyValue("--font-mono").replace(/\s/g, "");

  for (const span of root.querySelectorAll("span")) {
    const own = getComputedStyle(span);
    const around = getComputedStyle(span.parentElement ?? root);
    const lines = own.textDecorationLine;
    const tags = [
      Number(own.fontWeight) >= 600 && Number(around.fontWeight) < 600 ? "b" : "",
      own.fontStyle === "italic" && around.fontStyle !== "italic" ? "i" : "",
      lines.includes("underline") ? "u" : "",
      lines.includes("line-through") ? "s" : "",
      mono !== "" && own.fontFamily.replace(/\s/g, "") === mono && around.fontFamily.replace(/\s/g, "") !== mono ? "code" : ""
    ].filter((tag) => tag !== "");

    for (const tag of tags) {
      const wrap = document.createElement(tag);

      wrap.append(...span.childNodes);
      span.appendChild(wrap);
    }
  }
}

// The attributes that carry the console's look or its own state, none of which is the words' formatting, and
// the notes a page's markup carries for its makers.
function bare(root: HTMLElement): void {
  const notes = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const found: Node[] = [];

  for (let node = notes.nextNode(); node !== null; node = notes.nextNode()) found.push(node);
  found.forEach((node) => node.parentNode?.removeChild(node));

  for (const element of root.querySelectorAll("*")) {
    for (const name of element.getAttributeNames()) {
      if (name === "class" || name === "style" || name.startsWith("data-") || name.startsWith("aria-") || name === "role" || name === "tabindex") {
        element.removeAttribute(name);
      }
    }
  }
}

// Whether an element stands inside a line rather than as a block of its own, as drawn.
function inline(element: Element): boolean {
  return getComputedStyle(element).display.startsWith("inline");
}

// A line break that ends the words before a block, or the last words of a block, draws no line: the code's own
// last line break, the one a run of words carries into a code box or a quote. The browser's reading of the words
// counts it all the same, so it is taken out before the words are read, and a copy holds the lines the bubble
// draws and no more.
function undrawnBreaks(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];

  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.nodeValue?.endsWith("\n")) texts.push(node as Text);
  }

  for (const text of texts) {
    let at: Node = text;

    while (at.nextSibling === null && at.parentElement !== null && at.parentElement !== root && inline(at.parentElement)) {
      at = at.parentElement;
    }

    const next = at.nextSibling;

    if (next === null || (next instanceof Element && !inline(next))) {
      text.nodeValue = text.nodeValue!.slice(0, -1);
    }
  }
}

// Every line break outside a code block becomes a `<br>`, so a paste keeps the lines whatever style it drops.
function brokenLines(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];

  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node.parentElement?.closest("pre") === null && node.nodeValue?.includes("\n")) {
      texts.push(node as Text);
    }
  }

  for (const text of texts) {
    const lines = text.nodeValue!.split("\n");
    const parts: Node[] = [];

    lines.forEach((line, at) => {
      if (at > 0) parts.push(document.createElement("br"));
      if (line !== "") parts.push(document.createTextNode(line));
    });
    text.replaceWith(...parts);
  }
}

// The selection's contents inside the elements it stands in up to the bubble's words, so a run chosen inside a
// code block or a bold word is still code or bold, and the words' own reading still applies to it.
function selectedTree(range: Range, words: HTMLElement): DocumentFragment {
  let tree: Node = range.cloneContents();
  let at: Node | null = range.commonAncestorContainer;

  if (at.nodeType !== Node.ELEMENT_NODE) at = at.parentNode;

  while (at !== null && at !== words) {
    const shell = at.cloneNode(false);

    shell.appendChild(tree);
    tree = shell;
    at = at.parentNode;
  }

  // The bubble's own element is carried too, bare of what places it, so the words keep their line-break style.
  const outer = words.cloneNode(false) as HTMLElement;

  outer.removeAttribute("id");
  outer.appendChild(tree);

  const fragment = document.createDocumentFragment();

  fragment.appendChild(outer);

  return fragment;
}

/**
 * Puts a mouse selection lying wholly inside `words`, a bubble's words, on the clipboard as the bubble shows it.
 * A selection reaching outside them is left to the browser. Says whether it took the copy.
 */
export function copyBubbleSelection(event: ClipboardEvent, words: HTMLElement): boolean {
  const selection = document.getSelection();

  if (event.clipboardData === null || selection === null || selection.rangeCount !== 1 || selection.isCollapsed) {
    return false;
  }

  const range = selection.getRangeAt(0);

  if (!words.contains(range.commonAncestorContainer)) {
    return false;
  }

  // The plain form is read while the copy stands drawn, out of sight, since a text's reading as drawn is only
  // given for what is drawn.
  const holder = document.createElement("div");

  holder.setAttribute("aria-hidden", "true");
  holder.style.cssText = `position: fixed; top: 0; left: -100000px; width: ${Math.max(words.clientWidth, 1)}px; pointer-events: none;`;
  holder.appendChild(selectedTree(range, words));
  holder.querySelectorAll(NOT_WORDS).forEach((element) => element.remove());
  document.body.appendChild(holder);

  try {
    undrawnBreaks(holder);

    const plain = holder.innerText;

    formattingTags(holder);
    bare(holder);
    brokenLines(holder);
    event.clipboardData.setData("text/plain", plain);
    event.clipboardData.setData("text/html", holder.innerHTML);
  } finally {
    holder.remove();
  }

  event.preventDefault();

  return true;
}
