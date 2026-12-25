import { NOTHING_ATTACHED, roadNames } from "#shared/attached";

import type { Attached } from "#shared/attached";

/** What fills the console's slots as the page last read it; nothing does until it is read. */
export function useAttached() {
  return useState<Attached>("attached", () => NOTHING_ATTACHED);
}

/** The attached chat roads' names in the reader's language, by key. */
export function useRoadNames() {
  const attached = useAttached();
  const { locale } = useI18n();

  return computed(() => roadNames(attached.value, locale.value));
}

/** Reads the slots again into the page's state; a read that fails leaves every slot empty. */
export async function readAttached(): Promise<void> {
  const attached = useAttached();
  const fetching = useRequestFetch();

  attached.value = await fetching<Attached>("/api/attached").catch(() => NOTHING_ATTACHED);
}
