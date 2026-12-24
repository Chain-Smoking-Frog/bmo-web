import { ref, watch } from "vue";

// Which supervisors a dialog is about to stand with a session of their own for the room, held as the ones that differ
// from what they start with, so a switch turned and turned back is no change.
export function useOwnSessionChoices(names: () => readonly string[], initial: () => boolean) {
  const changed = ref<Record<string, boolean>>({});
  const of = (name: string): boolean => changed.value[name] ?? initial();

  function set(name: string, on: boolean): void {
    const { [name]: _, ...rest } = changed.value;

    changed.value = on === initial() ? rest : { ...rest, [name]: on };
  }

  function clear(): void {
    changed.value = {};
  }

  // A supervisor no longer chosen takes its choice with it.
  watch(names, (chosen) => {
    changed.value = Object.fromEntries(Object.entries(changed.value).filter(([name]) => chosen.includes(name)));
  });

  return { changed, of, set, clear };
}
