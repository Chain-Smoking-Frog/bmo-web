import { failureText } from "bmo-ui/app/domain/errors";

import type { Ref } from "vue";
import type { KeptSecret, SecretList } from "#shared/types";

/** The reader's own secret names at the account service's store, read apart from what a section shows: where the store
 * cannot answer, the section still opens and the failure stands only where a name would be picked. Only the first read
 * keeps a place empty for the names; a re-read says itself on the control that asked for it. */
export interface OwnSecretNames {
  names: Ref<string[]>;
  reading: Ref<boolean>;
  failure: Ref<string>;
  read: Ref<boolean>;
  load: () => Promise<void>;
}

export function useOwnSecretNames(failed: string): OwnSecretNames {
  const { t } = useI18n();
  const names = ref<string[]>([]);
  const reading = ref(true);
  const failure = ref("");
  const read = ref(false);

  async function load(): Promise<void> {
    reading.value = true;
    try {
      const kept = await $fetch<SecretList>("/api/secrets");

      names.value = kept.secrets.map((one: KeptSecret) => one.name);
      failure.value = "";
    } catch (error) {
      names.value = [];
      failure.value = failureText(error, t(failed));
    } finally {
      reading.value = false;
      read.value = true;
    }
  }

  return { names, reading, failure, read, load };
}
