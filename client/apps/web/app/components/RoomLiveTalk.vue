<template>
  <!-- The live talk's button, right of the clip (docs/web.md, 「Live talk」): pressed, it listens; pressed again, off. -->
  <UTooltip :text="$t('room.action.live_talk')">
    <UButton
      data-live-talk
      icon="i-material-symbols-graphic-eq"
      :color="props.on ? 'primary' : 'neutral'"
      :variant="props.on ? 'soft' : 'ghost'"
      :aria-label="$t('room.action.live_talk')"
      :aria-pressed="props.on"
      :loading="props.opening"
      :disabled="props.disabled"
      @click="emit('toggle')"
    />
  </UTooltip>
</template>

<script setup lang="ts">
const props = defineProps<{ on: boolean; opening: boolean; disabled?: boolean }>();
const emit = defineEmits<{ toggle: [] }>();
</script>
