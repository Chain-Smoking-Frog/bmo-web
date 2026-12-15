import { markRaw, provide, reactive } from "vue";

import LentTodoRows from "~/components/LentTodoRows.vue";

import type { Component } from "vue";

/** The key a screen a unit brings borrows the TODO panel's rows by (docs/web.md, 「The side panel」). */
export const CONSOLE_TODO_ROWS = "bmo-console-todo-rows";

/** What the console offers: a component that takes `items`, the numbers to list, and `query`, the phrase whose
 *  matches the rows mark. */
export interface ConsoleTodoRowsOffer {
  component: Component;
}

/** The lent lists mounted where each copy of the side panel stands. */
export const lentRowsMounted = reactive({ aside: 0, drawer: 0 });

/** Offers the rows to every screen under the layout. */
export function provideConsoleTodoRows(): void {
  provide<ConsoleTodoRowsOffer>(CONSOLE_TODO_ROWS, { component: markRaw(LentTodoRows) });
}
