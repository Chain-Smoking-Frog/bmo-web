<template>
  <!-- A paste inside a bubble stands closed to three lines, on the same clip an expandable quote closes to. A press
       opens the whole of it in a dialog, unless words of the bubble are being chosen. The dialog is not modal, so the
       quote menu and note panel, which stand outside it, stay reachable, and its body is stamped as the words of the
       message it was opened from, which is what lets a passage chosen there be copied and quoted (RoomQuoting). -->
  <div
    ref="block"
    class="tg-quote tg-quote--press tg-quote--closed whitespace-pre-wrap break-words"
    role="button"
    tabindex="0"
    :aria-label="$t('room.label.paste_open')"
    @click="press"
    @keydown.enter.self.prevent="show"
    @keydown.space.self.prevent="show"
  >{{ text }}</div>
  <UModal v-model:open="open" :modal="false" :title="$t('room.label.paste_title')" :description="$t('room.label.paste_size', { n: text.length.toLocaleString('ko-KR') })" :content="{ onPointerDownOutside: keepLayers, onInteractOutside: keepLayers, onFocusOutside: keepLayers }">
    <template #body>
      <div :data-message="row">
        <div data-words data-paste-sheet class="max-h-[60dvh] overflow-y-auto whitespace-pre-wrap break-words select-text">{{ text }}</div>
      </div>
    </template>
  </UModal>
</template>
<script setup lang="ts">
defineProps<{ text: string }>();

const block = ref<HTMLElement | null>(null);
const open = ref(false);
const row = ref<string | undefined>(undefined);

function press(): void {
  if ((getSelection()?.toString() ?? "") !== "") return;

  show();
}

function show(): void {
  row.value = block.value?.closest<HTMLElement>("[data-message]")?.dataset.message;
  open.value = true;
}

// A press or focus on the quote menu or its note panel is not outside the dialog.
function keepLayers(event: Event): void {
  const target = (event as CustomEvent<{ originalEvent?: Event }>).detail?.originalEvent?.target ?? event.target;

  if (target instanceof Element && target.closest("[data-quote-menu], [data-quote-panel]") !== null) {
    event.preventDefault();
  }
}
</script>
