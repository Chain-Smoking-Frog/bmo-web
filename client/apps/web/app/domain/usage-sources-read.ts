import { usePolling } from "./polling";
import { USAGE_REFRESH_MS } from "./usage";

import type { UsageSource } from "#shared/types";

// The signed-in person's own usage sources as every place reads them (docs/web.md, 「Usage in the title bar」): one
// read under one key, read again with the accounts' figures once a minute, a failed read keeping what was read last.
export function useUsageSourcesRead() {
  const { data, refresh, status, error } = useFetch<UsageSource[]>("/api/usage-sources", {
    key: "usage-sources",
    lazy: true,
    server: false,
    default: () => []
  });

  const sources = computed<UsageSource[]>(() => data.value ?? []);
  const now = ref(Math.floor(Date.now() / 1000));

  usePolling(() => {
    now.value = Math.floor(Date.now() / 1000);
    void refresh({ dedupe: "defer" });
  }, USAGE_REFRESH_MS);

  return { sources, now, status, error, refresh };
}
