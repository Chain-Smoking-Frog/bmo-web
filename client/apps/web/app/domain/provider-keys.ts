import type { SecretList } from "#shared/types";

// Which key files the platform administrator's secret vault holds, read once under one key so every place that
// says whether a provider's key stands shares the read (docs/web.md, 「System and organisation」, the providers tab).
export const PROVIDER_KEYS_KEY = "provider-keys";

// Every read a provider's key being set changes.
export const PROVIDER_KEY_READS = [PROVIDER_KEYS_KEY, "agency-providers", "models:all"];

export function useProviderKeys() {
  const { data: secrets, refresh } = useFetch<SecretList>("/api/secrets", { key: PROVIDER_KEYS_KEY, lazy: true, server: false });

  // The held key by its file's name when the vault holds it; null when it does not or the read has not answered.
  function keyOf(file: string): { changedAt: number } | null {
    return secrets.value?.secrets.find((one) => one.name === file) ?? null;
  }

  return { secrets, keyOf, refresh };
}
