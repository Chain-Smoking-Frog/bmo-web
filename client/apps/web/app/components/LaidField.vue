<template>
  <!-- A setting that may be laid over the one it follows: the switch that sets it and the line saying it is held
       fixed, over its control, which stays in place either way. -->
  <UFormField :label="props.label" :name="props.name" :error="props.error">
    <div class="flex flex-col gap-2">
      <SettingsRow v-if="props.switchable" class="py-0!" :label="props.switchLabel">
        <USwitch v-model="own" :aria-label="props.switchLabel" :disabled="props.disabled" data-laid-own />
      </SettingsRow>
      <p v-if="props.fixed !== undefined" class="text-sm text-muted">{{ props.fixed }}</p>
      <slot />
    </div>
  </UFormField>
</template>

<script setup lang="ts">
// `disabled` holds the switch alone; `fixed` is the sentence said where the setting is held fixed.
const props = withDefaults(defineProps<{ label: string; name: string; error?: string; switchable: boolean; switchLabel: string; disabled: boolean; fixed?: string }>(), { error: undefined, fixed: undefined });
const own = defineModel<boolean>("own", { required: true });
</script>
