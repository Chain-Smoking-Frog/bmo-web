<template>
  <!-- What an address naming a question says where it has no card to open (docs/web.md, 「The questions window」): the
       question with what it was settled on, that it no longer waits, or that it could not be read. -->
  <div class="flex items-start gap-1 p-4" role="status">
    <div class="min-w-0 flex-1 text-sm break-words">
      <template v-if="props.notice.kind === 'settled'">
        <ItemTip v-if="props.notice.question.todoId > 0" :id="props.notice.question.todoId" eager as="p" class="font-medium text-highlighted">
          <template #default="{ item }">{{ $t("question.label.job", { id: props.notice.question.todoId }) }}<template v-if="item !== null"> · {{ item.title }}</template></template>
        </ItemTip>
        <p v-else class="font-medium text-highlighted">{{ $t("question.label.question", { id: props.notice.question.id }) }}</p>

        <MarkdownText :text="props.notice.question.question" class="mt-1 text-highlighted" />
        <p class="mt-1 text-muted">{{ questionSettledNotice(t, props.notice.question.settledBy, questionAnswerText(props.notice.question)) }}</p>
      </template>
      <p v-else-if="props.notice.kind === 'gone'" class="text-muted">{{ $t("question.message.gone") }}</p>
      <p v-else class="text-error">{{ failureText(props.notice.error, $t("question.error.load_failed")) }}</p>
    </div>

    <UTooltip :text="$t('question.action.close')">
      <UButton
        icon="i-material-symbols-close"
        color="neutral"
        variant="ghost"
        size="xs"
        :aria-label="$t('question.action.close')"
        @click="emit('close')"
      />
    </UTooltip>
  </div>
</template>

<script setup lang="ts">
import { questionAnswerText, questionSettledNotice } from "#shared/config";
import { failureText } from "bmo-ui/app/domain/errors";

import type { QuestionNotice } from "~/domain/question-landing";

const props = defineProps<{ notice: QuestionNotice }>();
const emit = defineEmits<{ close: [] }>();

const { t } = useI18n();
</script>
