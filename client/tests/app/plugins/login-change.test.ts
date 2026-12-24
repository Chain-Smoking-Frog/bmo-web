import { beforeAll, beforeEach, expect, test } from "bun:test";
import { computed, ref, watch } from "vue";

import { heldPinnedRoomsBook } from "../../../apps/web/app/domain/pinned-rooms-book";
import { globalsRestoredAfter } from "../../support/globals";

import type { Ref } from "vue";

// What a tab holds of its reader's pinned rooms as the login changes in it (docs/web.md, 「Access」).

const states = new Map<string, Ref<unknown>>();
const user = ref<{ id: number; name: string } | null>(null);
const accountA = { id: 1, name: "account-a" };
const accountB = { id: 2, name: "account-b" };

globalsRestoredAfter(["computed", "defineNuxtPlugin", "useRuntimeConfig", "useState", "useUserSession", "watch"]);

beforeAll(async () => {
  Object.assign(globalThis, {
    computed,
    watch,
    // The plugin is set up as it is loaded.
    defineNuxtPlugin: (setup: () => void) => setup(),
    useRuntimeConfig: () => ({ app: { buildId: "test" } }),
    useState: (key: string, initial: () => unknown) => {
      const state = states.get(key) ?? ref(initial());

      states.set(key, state);

      return state;
    },
    useUserSession: () => ({ loggedIn: computed(() => user.value !== null), user })
  });

  await import("../../../apps/web/app/plugins/login-change.client");
});

beforeEach(() => {
  user.value = null;
});

// The book the tab holds for the login that stands, over a store that answers the rooms given.
const bookOver = (rooms: number[]) => heldPinnedRoomsBook(user.value?.name ?? "", { read: async () => rooms, change: async () => rooms });

test("an account signed in again in the same tab reads its pinned rooms anew", async () => {
  user.value = accountA;
  await bookOver([1, 2]).read();
  expect(bookOver([1, 2]).rooms.value).toEqual([1, 2]);

  user.value = null;
  user.value = accountA;

  const book = bookOver([3]);

  expect([book.known.value, book.rooms.value]).toEqual([false, []]);
  await book.read();
  expect(book.rooms.value).toEqual([3]);
});

test("another account taking the tab over is shown none of the pinned rooms before it", async () => {
  user.value = accountA;
  await bookOver([1, 2]).read();

  user.value = accountB;

  const book = bookOver([3]);

  expect([book.known.value, book.rooms.value]).toEqual([false, []]);
});
