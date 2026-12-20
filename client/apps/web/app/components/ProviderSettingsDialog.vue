<template>
  <!-- One provider's settings, opened from its row's settings button on the providers tab (docs/web.md, 「System and
       organisation」, the providers tab): the owner's switch, taking effect as it is thrown, with why the provider cannot
       answer now under it; for a provider naming a plain key file its key, set in place; for a provider that takes a
       workspace its workspace; its peak hours; and for a custom provider its addresses and the models it lists, with the way to its own form. -->
  <SettingsDialog v-model:open="open" :title="props.provider?.label ?? ''" :description="props.provider === null || props.provider.label === props.provider.name ? undefined : props.provider.name">
    <div v-if="props.provider !== null" class="flex min-w-0 flex-col gap-4" :data-provider-settings="props.provider.name">
      <USwitch
        :model-value="props.provider.enabled"
        :loading="props.switching"
        :disabled="props.switching"
        :label="$t('agents.label.column_enabled')"
        :description="props.provider.reason ?? undefined"
        :ui="{ description: 'break-words text-warning' }"
        data-provider-switch
        @update:model-value="(on: boolean) => emit('switch', on)"
      />

      <ProviderKey v-if="props.provider.keyFile !== null && secretNameIsPlain(props.provider.keyFile)" :provider="props.provider" @saved="emit('keySaved')" />

      <ProviderWorkspace v-if="props.provider.takesWorkspace" :provider="props.provider" @changed="(answered: ProviderView) => emit('changed', answered)" />

      <ProviderPeakHours :key="props.provider.name" :provider="props.provider" @changed="(peakHours: PeakHoursView[]) => props.provider !== null && emit('changed', { ...props.provider, peakHours })" />

      <div v-if="!props.provider.builtIn" class="flex min-w-0 flex-col gap-2" data-provider-custom>
        <span class="text-sm font-medium text-highlighted">{{ $t("agents.label.provider_addresses") }}</span>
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
    </div>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { secretNameIsPlain } from "#shared/secrets";
import { mostRunsValue } from "~/domain/provider-forms";

import type { PeakHoursView, ProviderFormView, ProviderView } from "#shared/axes";

interface Props {
  provider: ProviderFormView | null;
  // Whether its switch is being thrown.
  switching: boolean;
  // The models a custom provider lists, as one line.
  modelsLine: string;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { default: false });

// The switch thrown, the provider as it stands after its workspace or its peak hours changed, its key saved, and its own form
// asked for.
const emit = defineEmits<{ switch: [on: boolean]; changed: [provider: ProviderView]; keySaved: []; edit: [] }>();
</script>
