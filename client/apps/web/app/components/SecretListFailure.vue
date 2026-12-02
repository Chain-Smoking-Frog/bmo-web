<template>
  <!-- Where the reader's own secret names would stand and cannot be read (docs/web.md, 「System and
       organisation」, the supply tab): the reason in one line beside the reading that asks for them
       again. The list's own place, never the screen's. -->
  <div class="flex min-w-0 items-center justify-between gap-2" data-secret-list-failure>
    <p role="alert" class="min-w-0 break-words text-sm text-error" data-secret-list-failure-reason>{{ props.reason }}</p>
    <UButton
      size="xs"
      color="neutral"
      variant="link"
      class="shrink-0"
      :label="$t('common.action.refresh')"
      :loading="props.reading"
      data-secret-list-failure-retry
      @click="emit('retry')"
    />
  </div>
</template>

<script setup lang="ts">
interface Props {
  // What the reading answered, in the pack's sentence for it.
  reason: string;
  // Whether a re-read is on its way: the mark then stands on the reading's own button.
  reading?: boolean;
}

const props = withDefaults(defineProps<Props>(), { reading: false });

const emit = defineEmits<{ retry: [] }>();
</script>
