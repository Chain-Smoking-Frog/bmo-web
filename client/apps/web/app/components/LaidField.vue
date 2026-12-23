<template>
  <!-- A setting that may be laid over the one it follows or its default: the switch that sets it and what it stands
       as over its control, or what it stands as beside its label and the press back to its default beside its control;
       under them the line saying why it is held. Every part stays in place whichever way it stands. -->
  <UFormField :label="props.label" :name="props.name" :error="props.error" :help="props.help" :hint="props.revertLabel === undefined ? undefined : props.state">
    <div class="flex flex-col gap-2">
      <SettingsRow v-if="props.switchLabel !== undefined" class="py-0!" :label="props.switchLabel" :description="props.state">
        <USwitch v-model="own" :aria-label="`${props.label} ${props.switchLabel}`" :disabled="props.disabled" data-laid-own />
      </SettingsRow>
      <div class="flex gap-2" :class="props.tall ? 'flex-col' : 'items-center'">
        <div class="min-w-0" :class="props.tall ? undefined : 'flex-1'">
          <slot />
        </div>
        <div v-if="props.revertLabel !== undefined" class="flex shrink-0 justify-end">
          <IconButton size="sm" icon="i-material-symbols-restart-alt" :label="props.revertLabel" :disabled="props.disabled" data-laid-revert @click="emit('revert')" />
        </div>
      </div>
      <p v-if="props.fixed !== undefined" class="text-sm text-muted" data-laid-held>{{ props.fixed }}</p>
    </div>
  </UFormField>
</template>

<script setup lang="ts">
// `switchLabel` stands the switch, `revertLabel` the press back to the default, under a `tall` control rather than
// beside it; `disabled` holds either, and `fixed` is the sentence said where the setting is held.
interface Props {
  label: string;
  name: string;
  error?: string;
  help?: string;
  state?: string;
  switchLabel?: string;
  revertLabel?: string;
  tall?: boolean;
  disabled: boolean;
  fixed?: string;
}

const props = withDefaults(defineProps<Props>(), { error: undefined, help: undefined, state: undefined, switchLabel: undefined, revertLabel: undefined, tall: false, fixed: undefined });
const emit = defineEmits<{ revert: [] }>();
const own = defineModel<boolean>("own", { default: false });
</script>
