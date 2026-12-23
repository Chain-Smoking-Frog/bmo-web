<template>
  <!-- The spans and sizes of the agency's queue notices (docs/web.md, 「System and organisation」, the providers tab):
       one row each with a number box in the setting's own unit, saved once it is left or Enter is pressed, emptied to
       return to the agency's default. A refusal is said in the refused row's description, its box keeping what was
       written. -->
  <SettingsGroup data-notice-settings>
    <ContentSkeleton v-if="held === null && failure === ''" :rows="3" list-class="flex flex-col divide-y divide-default" :label="$t('agents.status.notice_settings_loading')">
      <div class="flex items-center gap-4 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-1/2" />
        </div>
        <SkeletonBar class="h-8 w-28 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <FailedRead v-else-if="held === null" class="py-3" :message="failure" :reading="reading" @retry="void read()" />

    <template v-else>
      <SettingsRow v-for="setting in NOTICE_SETTINGS.filter((one) => one.part === part)" :key="setting.field" :label="$t(setting.label)" :data-notice-setting="setting.field">
        <template #description>
          <span v-if="boxes[setting.field].refusal !== ''" class="text-sm text-error" data-notice-setting-refusal>{{ boxes[setting.field].refusal }}</span>
          <span v-else class="text-sm text-muted">{{ [setting.note === null ? "" : $t(setting.note), spanOf(setting.unit, held[setting.field])].filter((part) => part !== "").join(" · ") }}</span>
        </template>
        <UInput
          v-model="boxes[setting.field].written"
          class="w-32"
          :ui="{ base: 'text-end tabular-nums' }"
          inputmode="numeric"
          :placeholder="setting.field === 'standingMostItems' ? $t('agents.label.notice_no_limit') : $t('agents.label.default_only')"
          :loading="boxes[setting.field].saving"
          :aria-label="$t(setting.label)"
          data-notice-setting-box
          @keyup.enter="save(setting.field)"
          @blur="save(setting.field)"
        >
          <template #trailing>
            <span class="text-sm text-muted" data-notice-setting-unit>{{ $t(NOTICE_UNITS[setting.unit]) }}</span>
          </template>
        </UInput>
      </SettingsRow>
    </template>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { figureWords, figureWritten } from "~/domain/figure-box";
import { countText } from "~/domain/numbers";

import { NOTICE_SETTINGS, NOTICE_UNITS } from "#shared/notice-settings";
import type { NoticeSettingAsk, NoticeSettingField, NoticeSettingsView, NoticeUnit } from "#shared/notice-settings";

/** One row's box: the words in it, whether it is being saved, the refusal said under its label, and the words the
 * agency last refused, so leaving the box after Enter does not ask the same again. */
interface Box {
  written: string;
  saving: boolean;
  refusal: string;
  refused: string | null;
}

// The settings of the deploys, or of the queue's other notices.
defineProps<{ part: "deploy" | "job" }>();

const { t } = useI18n();

const held = ref<NoticeSettingsView | null>(null);
// A failed read stands until a read goes through, so asking again keeps its reason in place with its button spinning.
const failure = ref("");
const reading = ref(false);
const boxes = reactive(
  Object.fromEntries(NOTICE_SETTINGS.map(({ field }) => [field, { written: "", saving: false, refusal: "", refused: null }])) as Record<NoticeSettingField, Box>
);

async function read(): Promise<void> {
  reading.value = true;
  try {
    stand(await $fetch<NoticeSettingsView>("/api/notice-settings"));
    failure.value = "";
  } catch (error) {
    failure.value = failureText(error, t("agents.error.notice_settings_read_failed"));
  } finally {
    reading.value = false;
  }
}

// Every box not being saved shows what the agency answers in force.
function stand(answered: NoticeSettingsView): void {
  held.value = answered;
  for (const { field } of NOTICE_SETTINGS) {
    if (!boxes[field].saving) boxes[field].written = figureWords(answered[field]);
  }
}

// A box saved as it is left: words that are no figure are written back to the figure in force in silence, a figure
// the agency already holds is not sent, and the agency's answer becomes what the boxes show.
async function save(field: NoticeSettingField): Promise<void> {
  const box = boxes[field];

  if (held.value === null || box.saving || box.written === box.refused) return;

  const asked = figureWritten(box.written);
  const inForce = held.value[field];

  if (!asked.readable || (asked.figure !== null && asked.figure === inForce)) {
    box.written = figureWords(inForce);
    box.refusal = "";
    return;
  }

  box.saving = true;
  try {
    const body: NoticeSettingAsk = { field, value: asked.figure };
    const answered = await $fetch<NoticeSettingsView>("/api/notice-settings", { method: "PUT", body });

    box.saving = false;
    stand(answered);
    box.refusal = "";
    box.refused = null;
  } catch (error) {
    box.refusal = failureText(error, t("common.error.save_failed"));
    box.refused = statusOf(error) === 400 ? box.written : null;
  } finally {
    box.saving = false;
  }
}

// A figure of seconds or minutes past a minute or an hour, said again in the larger units a reader thinks in.
function spanOf(unit: NoticeUnit, figure: number | null): string {
  if (figure === null || (unit !== "seconds" && unit !== "minutes")) return "";

  const seconds = unit === "seconds" ? figure : figure * 60;

  if (seconds < (unit === "seconds" ? 60 : 3600)) return "";

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;

  return [hours > 0 ? t("common.label.hours", { h: countText(hours) }) : "", minutes > 0 ? t("common.label.minutes", { m: minutes }) : "", rest > 0 ? t("common.label.seconds", { n: rest }) : ""].filter((part) => part !== "").join(" ");
}

function statusOf(error: unknown): number | undefined {
  return (error as { statusCode?: number } | null)?.statusCode;
}

onMounted(() => void read());
</script>
