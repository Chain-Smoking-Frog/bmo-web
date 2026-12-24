<template>
  <!-- An item waiting on the owner's answer says so with one chip, on its row beside its state and in the opened item
       beside its state (docs/web.md, 「A job standing on a question says so where the owner looks」). A question is open
       until it is settled, whether its time has run out or not, so the chip stands as long as one is unsettled. It is
       pressed to reach the card the question is answered on. -->
  <ChipButton
    v-if="open"
    color="warning"
    icon="i-material-symbols-help-outline"
    :label="$t('todo.label.awaiting_question')"
    @click.stop="emit('press')"
  />
</template>

<script setup lang="ts">
import { questionState } from "~/domain/questions";

import type { JobQuestion } from "#shared/types";

interface Props {
  // The questions the item's jobs asked that are not yet settled.
  questions: JobQuestion[];
}

const props = defineProps<Props>();

const emit = defineEmits<{
  // The reader asked for the card the question is answered on.
  press: [];
}>();

const open = computed(() => props.questions.some((question) => questionState(question) === "open"));
</script>
