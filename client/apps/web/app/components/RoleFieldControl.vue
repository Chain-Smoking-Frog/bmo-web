<template>
  <!-- The control of a setting a role gives: a list to choose from where there are items, else a prompt's text. -->
  <PickList v-if="props.items !== undefined" v-model="chosen" :items="props.items" :label="props.label" :disabled="props.disabled" />
  <GrowingTextarea v-else :model-value="text" :rows="props.rows" class="font-mono" :ui="{ base: 'text-sm' }" :disabled="props.disabled" :aria-label="props.label" @update:model-value="(written: string | undefined) => (text = written ?? '')" />
</template>

<script setup lang="ts">
interface Choice {
  value: string;
  label: string;
  description?: string;
}

const props = withDefaults(defineProps<{ label: string; disabled: boolean; items?: readonly Choice[]; rows?: number }>(), { items: undefined, rows: 6 });
const text = defineModel<string>("text", { default: "" });
const chosen = defineModel<string[]>("chosen", { default: () => [] });
</script>
