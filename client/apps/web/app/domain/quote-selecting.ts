import type { InjectionKey, Ref } from "vue";

// Whether the reader is choosing several passages for one quote with Ctrl (or Meta): true while a Ctrl drag is under
// way and while more than one passage waits in the selection menu. A message row reads it to keep its context menu and
// the browser's own menu away (docs/web.md, the room screen's section on quoting passages).
export const QUOTE_SELECTING: InjectionKey<Ref<boolean>> = Symbol("quote-selecting");
