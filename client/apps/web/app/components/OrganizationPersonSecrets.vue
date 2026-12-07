<template>
  <!-- The organisation screen's secrets tab with the reader's own node chosen (docs/web.md, 「System and organisation」, the secrets
       tab): their own space, the administrator's as anyone else's. -->
  <SecretSpace ref="space" :unit="null" :note="$t('secrets.label.note')" />
</template>

<script setup lang="ts">
// The space's add, handed on to the tab row.
const space = useTemplateRef<{ addLabel: string; addDisabled: boolean; openAdd: () => void }>("space");

defineExpose({
  addLabel: computed(() => space.value?.addLabel ?? null),
  addDisabled: computed(() => space.value?.addDisabled ?? true),
  openAdd: () => space.value?.openAdd()
});
</script>
