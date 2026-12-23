<template>
  <!-- One provider's settings, opened from its row's settings button on the providers tab (docs/web.md, 「System and
       organisation」, the providers tab), in tabs: the owner's switch, taking effect as it is thrown, with why the provider
       cannot answer now under it, for a provider naming a plain key file whether that key stands and the way to the table
       that takes it, its workspace and the secrets its tools read; its peak hours; and for a custom provider its addresses
       and the models it lists, with the way to its own form. -->
  <SettingsDialog v-model:open="open" :title="props.provider?.label ?? ''">
    <div v-if="props.provider !== null" class="flex min-w-0 flex-col gap-4" :data-provider-settings="props.provider.name">
      <DialogTabs v-model="tab" :tabs="tabs">
        <template #general>
          <div class="flex min-w-0 flex-col gap-4 pt-4">
            <SettingsRow class="py-0!" :label="$t('agents.label.column_enabled')" :description="props.provider.reason ?? undefined">
              <USwitch :aria-label="$t('agents.label.column_enabled')" :model-value="props.provider.enabled" :loading="props.switching" :disabled="props.switching" data-provider-switch @update:model-value="(on: boolean) => emit('switch', on)" />
            </SettingsRow>

            <SettingsRow v-if="keyFile !== null" class="py-0!" :label="$t('agents.label.provider_key')" :description="keyWords" data-provider-key>
              <UButton color="neutral" variant="outline" trailing-icon="i-material-symbols-arrow-forward" :label="$t('organization.label.supply_credentials')" :to="ACCOUNTS_ADDRESS" data-provider-key-table @click="open = false" />
            </SettingsRow>

            <ProviderWorkspace v-if="props.provider.takesWorkspace" :provider="props.provider" @changed="(answered: ProviderView) => emit('changed', answered)" />

            <ProviderSecretSettings v-if="hasSecretSettings(props.provider.name)" :provider="props.provider.name" />
          </div>
        </template>

        <template #rest>
          <div class="pt-4">
            <ProviderPeakHours :key="props.provider.name" :provider="props.provider" :providers="props.providers" :reread="props.reread" />
          </div>
        </template>

        <template #addresses>
          <div class="flex min-w-0 flex-col gap-2 pt-4" data-provider-custom>
            <dl v-for="address in props.provider.addresses ?? []" :key="address.node" class="pair-list gap-x-4 gap-y-1 text-sm" data-provider-address>
              <dt class="text-muted">{{ $t("agents.label.address_node") }}</dt>
              <dd class="min-w-0 break-words font-mono text-toned">{{ address.node }}</dd>
              <dt class="text-muted">{{ $t("agents.label.address_url") }}</dt>
              <dd class="min-w-0 break-all font-mono">{{ address.url }}</dd>
              <dt class="text-muted">{{ $t("agents.label.address_most_runs") }}</dt>
              <dd class="min-w-0">{{ mostRunsValue($t, address.mostRuns) }}</dd>
            </dl>
            <span class="text-sm text-muted" data-provider-models>{{ props.modelsLine }}</span>
            <div class="flex justify-end">
              <UButton color="neutral" variant="outline" icon="i-material-symbols-edit-outline" :label="$t('common.action.edit')" data-provider-edit @click="emit('edit')" />
            </div>
          </div>
        </template>
      </DialogTabs>
    </div>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { formatStamp } from "bmo-ui/app/domain/time";

import { secretNameIsPlain } from "#shared/secrets";
import { hasSecretSettings } from "#shared/secret-settings";
import { mostRunsValue } from "~/domain/provider-forms";
import { useProviderKeys } from "~/domain/provider-keys";
import { ACCOUNTS_ADDRESS } from "#shared/paths";

import type { ProviderFormView, ProviderView } from "#shared/axes";
import type { RestProviderView } from "#shared/rest-hours";

interface Props {
  provider: ProviderFormView | null;
  // Whether its switch is being thrown.
  switching: boolean;
  // The models a custom provider lists, as one line.
  modelsLine: string;
  // Every provider a window of peak hours may name, and the read of them all again.
  providers: RestProviderView[];
  reread: () => Promise<void>;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { default: false });

// The switch thrown, the provider as it stands after its workspace changed, and its own form asked for.
const emit = defineEmits<{ switch: [on: boolean]; changed: [provider: ProviderView]; edit: [] }>();

const { t } = useI18n();
const { secrets, keyOf } = useProviderKeys();

const tab = ref("general");
const tabs = computed(() => [
  { value: "general", label: t("supply.title.tab_general") },
  { value: "rest", label: t("agents.label.provider_tab_rest") },
  ...(props.provider?.builtIn === false ? [{ value: "addresses", label: t("common.label.tab_addresses") }] : [])
]);

watch([open, () => props.provider?.name], () => (tab.value = "general"));

const keyFile = computed(() => {
  const file = props.provider?.keyFile ?? null;

  return file !== null && secretNameIsPlain(file) ? file : null;
});
// Said only once the vault has answered, so a key is never called missing while unread.
const keyWords = computed(() => {
  const held = keyFile.value === null ? null : keyOf(keyFile.value);

  if (held !== null) return t("agents.label.key_held", { time: formatStamp(Math.floor(held.changedAt / 1000)) });

  return secrets.value === undefined ? undefined : t("agents.label.key_missing");
});
</script>
