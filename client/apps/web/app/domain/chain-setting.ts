// A setting of the delegation chain as a screen reads and writes it over one of the console's routes (docs/web.md,
// 「System and organisation」): each write is answered with the setting as it now stands, and a reader refused the link
// is shown nothing.

import { failureText } from "bmo-ui/app/domain/errors";

export interface ChainSetting<V> {
  view: Ref<V | null>;
  busy: Ref<boolean>;
  // What a refused write said.
  failure: Ref<string>;
  // A read that failed, said in place of the row; whether one is under way; and whether the reader is refused the link.
  readFailure: Ref<string>;
  reading: Ref<boolean>;
  hidden: Ref<boolean>;
  read: () => Promise<void>;
  write: (body: Record<string, unknown>) => Promise<void>;
}

/** One setting at the route `path` names; `settle` follows every view the route answers with. */
export function useChainSetting<V>(path: () => string, settle: () => void = () => {}): ChainSetting<V> {
  const { t } = useI18n();

  const view = ref(null) as Ref<V | null>;
  const busy = ref(false);
  const failure = ref("");
  const readFailure = ref("");
  const reading = ref(false);
  const hidden = ref(false);

  async function read(): Promise<void> {
    reading.value = true;
    try {
      view.value = await $fetch<V>(path()) as V;
      readFailure.value = "";
      hidden.value = false;
      settle();
    } catch (error) {
      if ((error as { statusCode?: number } | null)?.statusCode === 403) hidden.value = true;
      else if (view.value === null) readFailure.value = failureText(error, t("supply.error.read_failed"));
    } finally {
      reading.value = false;
    }
  }

  async function write(body: Record<string, unknown>): Promise<void> {
    busy.value = true;
    failure.value = "";
    try {
      view.value = await $fetch<V>(path(), { method: "PUT", body }) as V;
      settle();
    } catch (error) {
      failure.value = failureText(error, t("org_agents.error.forbidden"));
      await read();
    } finally {
      busy.value = false;
    }
  }

  return { view, busy, failure, readFailure, reading, hidden, read, write };
}
