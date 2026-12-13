import { keysOf } from "./notice-reads";

// Which notices the reader has marked important (docs/web.md, 「The side panel」), under the keys the read marks use.
// The marks are kept against the account on the server under the screen key `notice-marks`.
const ADDRESS = "/api/tab-states/notice-marks";

/** The keys marked out of what the server kept; anything of another shape is none. */
export function readMarks(state: unknown): string[] {
  return keysOf((state as { important?: unknown } | null)?.important);
}

/** The marks with one key put on or taken off. */
export function withMark(marks: readonly string[], key: string, on: boolean): string[] {
  const others = marks.filter((one) => one !== key);

  return on ? [...others, key] : others;
}

/** The rows with the marked ones first, each half in the order it came. */
export function markedFirst<T>(rows: readonly T[], marked: (row: T) => boolean): T[] {
  return [...rows].sort((one, other) => Number(marked(other)) - Number(marked(one)));
}

let queue: Promise<void> = Promise.resolve();

/** The keys marked important, read once for the page. A change shows at once and goes back where the server refuses
 * it. Nothing is changed before the kept marks have been read, so a read that failed never writes over them. */
export function useNoticeMarks() {
  const marks = useState<string[]>("notice-marks", () => []);
  const settled = useState<boolean>("notice-marks-settled", () => false);
  const reading = useState<boolean>("notice-marks-reading", () => false);

  onMounted(async () => {
    if (settled.value || reading.value) return;

    reading.value = true;

    try {
      marks.value = readMarks((await $fetch<{ state: unknown }>(ADDRESS)).state);
      settled.value = true;
    } catch {
      // The next place that mounts asks again.
    }

    reading.value = false;
  });

  /** Marks or unmarks a key, keeping of the marks those of the notices `listed` alone, so a notice that has left the
   * list leaves the store too. Throws the server's refusal, with the key put back. */
  function toggle(key: string, listed: readonly string[]): Promise<void> {
    const on = !marks.value.includes(key);

    marks.value = withMark(marks.value.filter((one) => listed.includes(one)), key, on);

    const done = queue.then(async () => {
      try {
        await $fetch(ADDRESS, { method: "PUT", body: { state: { important: marks.value } } });
      } catch (error) {
        marks.value = withMark(marks.value, key, !on);
        throw error;
      }
    });

    queue = done.catch(() => undefined);

    return done;
  }

  return { marks, settled, toggle };
}
