<template>
  <!-- A setting that may be laid over the one it follows or its default: what it stands as, the switch that sets it or
       the press that takes it back to its default, and the line saying why it is held, over its control. Every part
       stays in place whichever way it stands. -->
  <UFormField :label="props.label" :name="props.name" :error="props.error" :help="props.help">
    <div class="flex flex-col gap-2">
      <SettingsRow v-if="props.switchLabel !== undefined" class="py-0!" :label="props.switchLabel" :description="props.state">
        <USwitch v-model="own" :aria-label="`${props.label} ${props.switchLabel}`" :disabled="props.disabled" data-laid-own />
      </SettingsRow>
      <div v-else-if="props.revertLabel !== undefined" class="flex min-h-8 items-center justify-between gap-2">
        <span class="min-w-0 text-sm text-muted" data-laid-state>{{ props.state }}</span>
        <IconButton size="sm" icon="i-material-symbols-restart-alt" :label="props.revertLabel" :disabled="props.disabled" data-laid-revert @click="emit('revert')" />
      </div>
      <p v-if="props.fixed !== undefined" class="text-sm text-muted" data-laid-held>{{ props.fixed }}</p>
      <slot />
    </div>
  </UFormField>
</template>

<script setup lang="ts">
// `switchLabel` stands the switch, `revertLabel` the press back to the default; `disabled` holds either, and `fixed`
// is the sentence said where the setting is held.
interface Props {
  label: string;
  name: string;
  error?: string;
  help?: string;
  state?: string;
  switchLabel?: string;
  revertLabel?: string;
  disabled: boolean;
  fixed?: string;
}

const props = withDefaults(defineProps<Props>(), { error: undefined, help: undefined, state: undefined, switchLabel: undefined, revertLabel: undefined, fixed: undefined });
const emit = defineEmits<{ revert: [] }>();
const own = defineModel<boolean>("own", { default: false });
</script>
