// Where a quoted passage stands in the words a bubble draws (docs/web.md, the room screen's section on quoting
// passages). A passage is kept as the browser's selection read it, and a bubble draws its words in blocks whose
// breaks and spaces the selection and the page say differently, so the passage is found with every blank left out
// on both sides and stood as a range over the page's own text again.
export function passageRange(root: Node, passage: string): Range | null {
  const needle = passage.replace(/…$/u, "").replace(/\s+/gu, "");

  if (needle === "") return null;

  const nodes: Text[] = [];
  const offsets: number[] = [];
  let hay = "";
  const walker = root.ownerDocument?.createTreeWalker(root, NodeFilter.SHOW_TEXT) ?? null;

  for (let node = walker?.nextNode() ?? null; node !== null; node = walker!.nextNode()) {
    const text = node.nodeValue ?? "";

    for (let at = 0; at < text.length; at += 1) {
      if (/\s/u.test(text[at]!)) continue;

      nodes.push(node as Text);
      offsets.push(at);
      hay += text[at];
    }
  }

  const start = hay.indexOf(needle);

  if (start < 0) return null;

  const end = start + needle.length - 1;
  const range = root.ownerDocument!.createRange();

  range.setStart(nodes[start]!, offsets[start]!);
  range.setEnd(nodes[end]!, offsets[end]! + 1);

  return range;
}
