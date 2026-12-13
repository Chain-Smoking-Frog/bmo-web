import { waitEnded } from "./held-items";

import type { HeldItem, OwnerCheck } from "#shared/types";

// Which notices the reader has marked read (docs/web.md, 「The side panel」): a notice is a system notice, named by its
// own key, or a question, a check or a held item that waits on a decision alone, named `q:<id>`, `c:<id>` or `h:<id>`.
// The keys read are kept against the account
// on the server under the screen key `notice-reads`, so every place and every device shows the same count.
const ADDRESS = "/api/tab-states/notice-reads";

/** The keys of the notices the count takes now: every system notice, every open question, every check and the held
 * items whose waits have all ended. */
export function noticeKeys(
  system: readonly { key: string }[],
  questions: readonly { id: number }[],
  checks: readonly OwnerCheck[],
  held: readonly HeldItem[]
): string[] {
  return [
    ...system.map((notice) => notice.key),
    ...questions.map((question) => `q:${question.id}`),
    ...checks.map((check) => `c:${check.id}`),
    ...held.filter(waitEnded).map((item) => `h:${item.id}`)
  ];
}

/** The keys read out of what the server kept; anything of another shape is none. */
export function readKeys(state: unknown): string[] {
  return keysOf((state as { read?: unknown } | null)?.read);
}

/** A kept list of notice keys, each once; anything of another shape is none. */
export function keysOf(kept: unknown): string[] {
  if (!Array.isArray(kept)) return [];

  return [...new Set(kept.filter((key): key is string => typeof key === "string" && key !== ""))];
}

/** How many of the keys the reader has not marked read. */
export function unreadCount(keys: readonly string[], read: readonly string[]): number {
  const seen = new Set(read);

  return keys.filter((key) => !seen.has(key)).length;
}

let queue: Promise<void> = Promise.resolve();

/** The keys marked read as every place reads them: read once for the page and changed only by "read all". The change
 * shows at once and goes back where the server refuses it; a read that fails is none read. */
export function useNoticeReads() {
  const read = useState<string[]>("notice-reads", () => []);
  const settled = useState<boolean>("notice-reads-settled", () => false);
  const reading = useState<boolean>("notice-reads-reading", () => false);

  onMounted(async () => {
    if (settled.value || reading.value) return;

    reading.value = true;

    try {
      read.value = readKeys((await $fetch<{ state: unknown }>(ADDRESS)).state);
    } catch {
      read.value = [];
    }

    settled.value = true;
    reading.value = false;
  });

  /** Keeps exactly these keys as read, in place of what was kept, so a notice that has left the list leaves the store
   * too. Throws the server's refusal, with the state put back. */
  function readAll(keys: readonly string[]): Promise<void> {
    const done = queue.then(async () => {
      const before = read.value;

      read.value = [...keys];

      try {
        await $fetch(ADDRESS, { method: "PUT", body: { state: { read: read.value } } });
      } catch (error) {
        read.value = before;
        throw error;
      }
    });

    queue = done.catch(() => undefined);

    return done;
  }

  return { read, settled, readAll };
}
