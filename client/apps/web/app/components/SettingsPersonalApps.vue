<template>
  <!-- The personal apps section (docs/web.md, 「Settings」, the personal apps section): every tool and MCP server of the
       reader's own their BMO made on their PC, each a row of its name, its kind, what it does, its version and when it
       was put, and what it may reach, with its share into the company's catalogue, the way back to the version before
       and its deletion, the last two asked first. Its name and description in another language than the reader's are
       read through the translator on view, the name following the description's line. -->
  <div class="flex flex-col gap-6">
    <ContentSkeleton v-if="apps === null && failure === ''" :rows="2" listClass="flex flex-col divide-y divide-default" :label="$t('personal_apps.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-2/3" />
          <SkeletonLine width="w-1/2" />
        </div>
        <SkeletonBar class="h-6 w-24 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <div v-else-if="apps === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="read()" />
    </div>

    <template v-else>
      <p v-if="apps.items.length > 0 && !apps.reached" class="text-sm text-muted" data-personal-apps-unreached>{{ $t("personal_apps.label.unreached") }}</p>

      <SettingsGroup>
        <EmptyState v-if="apps.items.length === 0" class="py-3" data-personal-apps-none :text="$t('personal_apps.label.none')" />

        <template v-else>
          <SettingsList :rows="apps.items" :columns="columns" :row-key="(one: PersonalApp) => one.name" :fields="fields" :empty="$t('personal_apps.label.none')" :loading-label="$t('personal_apps.status.loading')">
            <template #title="{ row }"><PersonalAppName :app="row" :follow="readingShown[row.name] === true || (!row.entries[0]?.description && auto)" /></template>
            <template #sub="{ row }">
              <span class="block" data-personal-app-kind-word>{{ $t(KIND_WORDS[row.kind]) }}</span>
              <TranslatedText v-if="row.entries[0]?.description" :text="row.entries[0].description" text-class="text-sm text-muted" @shown="readingShown[row.name] = $event" />
              <span class="block">{{ $t("personal_apps.label.updated", { time: formatStamp(Math.floor(row.putAt / 1000)) }) }}</span>
              <span class="block" data-personal-app-version>{{ $t("personal_apps.label.version") }} <span class="font-mono">{{ row.version }}</span></span>
              <AppPermissionList :permissions="row.permissions" :reach="apps.reach" class="mt-1" data-personal-app-permissions />
            </template>
            <template #name-cell="{ row }">
              <PersonalAppName :app="row.original" :follow="readingShown[row.original.name] === true || (!row.original.entries[0]?.description && auto)" />
              <TranslatedText v-if="row.original.entries[0]?.description" :text="row.original.entries[0].description" text-class="text-sm text-muted" @shown="readingShown[row.original.name] = $event" />
            </template>
            <template #kind-cell="{ row }"><span data-personal-app-kind-word>{{ $t(KIND_WORDS[row.original.kind]) }}</span></template>
            <template #version-cell="{ row }">
              <span class="block font-mono" data-personal-app-version>{{ row.original.version }}</span>
              <span class="block text-muted">{{ formatStamp(Math.floor(row.original.putAt / 1000)) }}</span>
            </template>
            <template #permissions-cell="{ row }"><AppPermissionList :permissions="row.original.permissions" :reach="apps.reach" data-personal-app-permissions /></template>
            <template #actions="{ row }">
              <IconButton size="sm" icon="i-material-symbols-share-outline" :label="$t('app_catalogue.action.share')" :disabled="busy !== null" data-personal-app-share @click="sharing = row" />
              <IconButton size="sm" icon="i-material-symbols-history" :label="$t('personal_apps.action.back')" :loading="busy === `back:${row.name}`" :disabled="busy !== null || !hasOlder(row)" data-personal-app-back @click="back(row)" />
              <IconButton size="sm" icon="i-material-symbols-delete-outline" :label="$t('common.action.delete')" :loading="busy === `delete:${row.name}`" :disabled="busy !== null" data-personal-app-delete @click="remove(row)" />
            </template>
          </SettingsList>
        </template>
      </SettingsGroup>

      <p v-if="refusal !== ''" role="alert" class="text-sm text-error" data-personal-apps-refusal>{{ refusal }}</p>
      <p v-if="sharedNote !== ''" role="status" class="text-sm text-muted" data-personal-apps-shared>{{ sharedNote }}</p>
    </template>

    <CatalogueShareDialog
      v-if="sharing !== null"
      :open="sharing !== null"
      :name="sharing.name"
      :title="appLabel(sharing)"
      @update:open="(standing: boolean) => (standing ? undefined : (sharing = null))"
      @shared="(shared) => (sharedNote = $t('app_catalogue.message.shared', { app: shared.title }))"
    />
  </div>
</template>

<script setup lang="ts">
import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp } from "bmo-ui/app/domain/time";

import { KIND_ICONS, KIND_WORDS } from "~/domain/app-catalogue";
import { useConfirm } from "~/domain/confirm";
import { useAutoTranslate } from "~/domain/text-reading";

import type { PersonalApp, PersonalApps } from "#shared/personal-apps";

const { t } = useI18n();
const confirm = useConfirm();

const apps = ref<PersonalApps | null>(null);
const failure = ref("");
const reading = ref(false);
const busy = ref<string | null>(null);
const refusal = ref("");
const sharing = ref<PersonalApp | null>(null);
const sharedNote = ref("");
// Whether each app's description stands as its reading, which its name follows, and whether this browser reads a text
// in another language in the reader's own as it opens.
const readingShown = ref<Record<string, boolean>>({});
const auto = useAutoTranslate();

// An app by its entry's title where it gives one, else by its name.
function appLabel(app: PersonalApp): string {
  return app.entries[0]?.title ?? app.name;
}

// Whether the PC keeps a version older than the one in place.
function hasOlder(app: PersonalApp): boolean {
  return (app.kept?.length ?? 0) > 0;
}

async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";

  try {
    apps.value = await $fetch<PersonalApps>("/api/account/personal-apps");
  } catch (error) {
    apps.value = null;
    failure.value = failureText(error, t("personal_apps.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

onMounted(() => void read());

// One change asked first, then made, and the list read again; a refusal is said under the list.
async function act(app: PersonalApp, kind: "back" | "delete", asked: Parameters<typeof confirm>[0], failed: string): Promise<void> {
  if (!(await confirm(asked))) return;

  busy.value = `${kind}:${app.name}`;
  refusal.value = "";

  try {
    if (kind === "back") await $fetch(`/api/account/personal-apps/${app.name}/back`, { method: "POST" });
    else await $fetch(`/api/account/personal-apps/${app.name}`, { method: "DELETE" });
  } catch (error) {
    refusal.value = failureText(error, failed);
  } finally {
    await read();
    busy.value = null;
  }
}

async function back(app: PersonalApp): Promise<void> {
  await act(
    app,
    "back",
    { title: t("personal_apps.message.back_confirm"), item: appLabel(app), effect: t("personal_apps.message.back_effect"), confirm: t("personal_apps.action.back") },
    t("personal_apps.error.back_failed")
  );
}

async function remove(app: PersonalApp): Promise<void> {
  await act(
    app,
    "delete",
    { title: t("personal_apps.message.delete_confirm"), item: appLabel(app), effect: t("personal_apps.message.delete_effect"), confirm: t("common.action.delete") },
    t("personal_apps.error.delete_failed")
  );
}

const columns = computed<SettingsColumn<PersonalApp>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 260 },
  { id: "kind", header: t("settings.label.col_kind"), fold: 2 },
  { id: "version", header: t("settings.label.col_version"), ceiling: 180, fold: 1 },
  { id: "permissions", header: t("settings.label.col_permissions"), ceiling: 220 }
]);
const fields = (app: PersonalApp): SearchField[] => [appLabel(app), app.entries[0]?.description].map((text) => ({ label: "", text, shown: true }));
</script>
