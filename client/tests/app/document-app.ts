import { createRenderer } from "vue";

// A component mounted over the test's document by a renderer of its own: the library's takes the document there was
// when it was first imported, which under one test run is none.

export const { createApp } = createRenderer<Node, Element>({
  createElement: (tag) => document.createElement(tag),
  createText: (text) => document.createTextNode(text),
  createComment: (text) => document.createComment(text),
  setText: (node, text) => {
    node.nodeValue = text;
  },
  setElementText: (element, text) => {
    element.textContent = text;
  },
  insert: (child, parent, anchor) => {
    parent.insertBefore(child, anchor ?? null);
  },
  remove: (child) => {
    child.parentNode?.removeChild(child);
  },
  parentNode: (node) => node.parentNode as Element | null,
  nextSibling: (node) => node.nextSibling,
  patchProp: (element, key, previous, next) => {
    if (key.startsWith("on")) {
      const capture = key.endsWith("Capture");
      const event = key.slice(2, capture ? -"Capture".length : undefined).toLowerCase();

      if (previous) element.removeEventListener(event, previous as EventListener, capture);
      if (next) element.addEventListener(event, next as EventListener, capture);
    } else if (key === "value") {
      Reflect.set(element, key, next);
    } else if (next === null || next === undefined || next === false) {
      element.removeAttribute(key);
    } else {
      element.setAttribute(key, String(next));
    }
  }
});
