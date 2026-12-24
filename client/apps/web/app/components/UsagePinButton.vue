<template>
  <!-- The press that pins one thing of the usage popover to the title bar (docs/web.md, 「Usage in the title bar」): the
       room pin's own mark, filled while it stands there. -->
  <UTooltip :text="label">
    <UButton
      color="neutral"
      variant="ghost"
      size="sm"
      square
      :icon="props.pinned ? 'i-material-symbols-keep' : 'i-material-symbols-keep-outline'"
      :aria-label="label"
      :aria-pressed="props.pinned"
      @click="emit('toggle')"
    />
  </UTooltip>
</template>

<script setup lang="ts">
const props = defineProps<{
  // What is pinned, by the name the reader knows it by.
  name: string;
  pinned: boolean;
}>();
const emit = defineEmits<{ toggle: [] }>();

const { t } = useI18n();

const label = computed(() => t(props.pinned ? "usage.action.unpin_of" : "usage.action.pin_of", { name: props.name }));
</script>
