<template>
  <!-- The chat room section (docs/web.md, 「Settings」): the account's palette, its own-photo and thinking
       line switches, the preview and the way back. A choice changes the bubbles at once and is kept as it is made. -->
  <div class="flex flex-col gap-6">
    <SettingsGroup>
      <SettingsRow :label="$t('account.label.palette')" :description="$t('account.label.palette_description')">
        <ChoiceSelect
          v-model="choice"
          :items="items"
          value-key="value"
          class="w-44"
          :ui="{ base: 'ps-12' }"
          :aria-label="$t('account.label.palette')"
          @highlight="preview.onHighlight"
          @update:open="preview.onOpen"
        >
          <template #leading>
            <PaletteSwatch :palette="chosen" :scheme="pageScheme" />
          </template>

          <template #item-leading="{ item }">
            <PaletteSwatch :palette="item.palette" :scheme="pageScheme" :[PREVIEW_ITEM]="item.value" />
          </template>
        </ChoiceSelect>
      </SettingsRow>

      <SettingsRow :label="$t('account.label.own_photo')" :description="$t('account.label.own_photo_description')">
        <USwitch :model-value="ownPhoto" :aria-label="$t('account.label.own_photo')" data-own-photo-switch @update:model-value="showOwnPhoto" />
      </SettingsRow>

      <SettingsRow :label="$t('account.label.room_thinking')" :description="$t('account.label.room_thinking_description')">
        <USwitch :model-value="roomThinking" :aria-label="$t('account.label.room_thinking')" data-room-thinking-switch @update:model-value="showRoomThinking" />
      </SettingsRow>
    </SettingsGroup>

    <SettingsGroup :title="$t('account.label.preview')">
      <template #aside>
        <SettingsSegment v-model="previewScheme" :items="schemeItems" :label="$t('account.label.preview')" />
      </template>

      <PalettePreview class="my-3" :palette="paletteOf(preview.shown.value)" :scheme="previewScheme" :reader-name="(user?.fullName || user?.name) ?? ''" />
    </SettingsGroup>

    <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />

    <div class="flex justify-end">
      <UButton
        color="neutral"
        variant="ghost"
        icon="i-material-symbols-restart-alt"
        :label="$t('account.action.reset_palette')"
        :disabled="chosen.id === DEFAULT_PALETTE.id"
        @click="choice = DEFAULT_PALETTE.id"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { DEFAULT_PALETTE, PALETTES, paletteOf } from "bmo-ui/shared/palettes";

import { failureText } from "bmo-ui/app/domain/errors";
import { PREVIEW_ITEM, useListPreview } from "bmo-ui/app/domain/list-preview";
import { chooseOwnPhoto, useOwnPhoto } from "~/domain/own-photo";
import { choosePalette, usePalette } from "~/domain/palette";
import { chooseRoomThinking, useRoomThinking } from "~/domain/room-thinking";
import { usePageScheme, usePreviewScheme } from "bmo-ui/app/domain/scheme";

const { t } = useI18n();
const { user } = useUserSession();

// The account's choices, taken at once and kept as they are made; a refusal puts back what was kept
// and says why under the preview.
const palette = usePalette();
const chosen = computed(() => paletteOf(palette.value));
const failure = ref("");
const items = computed(() => PALETTES.map((one) => ({ label: t(one.label), value: one.id, palette: one })));
const choice = computed({
  get: () => chosen.value.id,
  set: (id: string) => {
    failure.value = "";
    choosePalette(palette, id).catch((error: unknown) => {
      failure.value = failureText(error, t("account.error.palette_failed"));
    });
  }
});

const ownPhoto = useOwnPhoto();

function showOwnPhoto(shown: boolean): void {
  failure.value = "";
  chooseOwnPhoto(ownPhoto, shown).catch((error: unknown) => {
    failure.value = failureText(error, t("account.error.own_photo_failed"));
  });
}

const roomThinking = useRoomThinking();

function showRoomThinking(shown: boolean): void {
  failure.value = "";
  chooseRoomThinking(roomThinking, shown).catch((error: unknown) => {
    failure.value = failureText(error, t("account.error.room_thinking_failed"));
  });
}

const preview = useListPreview(toRef(() => chosen.value.id));
const pageScheme = usePageScheme();
const previewScheme = usePreviewScheme(pageScheme);
const schemeItems = computed(() => [
  { label: t("app.label.mode_light"), value: "light" },
  { label: t("app.label.mode_dark"), value: "dark" }
]);
</script>
