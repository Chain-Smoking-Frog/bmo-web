<template>
  <!-- The app catalogue (docs/web.md, 「App catalogue」): the apps, skills and MCP servers the reader's company shares, as
       the agency lets the reader see them. A search and the filters by whom an item is shared with and by its kind stand
       over the list, on one row at a desk and the filters on a row of their own on a phone, the notices above it; a row
       opens the item's details, where it is installed, turned on for a unit and recalled. Each item's text stands in
       the reader's language where it carries it, else read through the translator on view. -->
  <UDashboardPanel id="app-catalogue" :ui="{ body: 'p-0 sm:p-0 gap-0 [&>*]:max-w-none' }">
    <template #header>
      <ConsoleTitleBar :title="$t('screens.label.catalogue')" icon="i-material-symbols-apps" />
    </template>

    <template #body>
      <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4" data-catalogue-body>
        <div class="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-6" data-catalogue-column>
          <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <UInput
              v-model="query"
              icon="i-material-symbols-search"
              :placeholder="$t('app_catalogue.placeholder.search')"
              :aria-label="$t('app_catalogue.placeholder.search')"
              class="min-w-0 sm:flex-1"
              data-catalogue-search
            />
            <!-- The doors to an install from outside: one row under the search on a phone, a row of their own at a desk. -->
            <div class="grid grid-cols-2 gap-2 sm:order-last sm:flex sm:w-full">
              <UButton
                color="neutral"
                variant="outline"
                icon="i-material-symbols-add-circle-outline"
                :label="$t('app_catalogue.action.from_github')"
                class="justify-center"
                data-catalogue-github
                @click="githubOpen = true"
              />
              <UButton
                color="neutral"
                variant="outline"
                icon="i-material-symbols-travel-explore"
                :label="$t('app_catalogue.action.from_registry')"
                class="justify-center"
                data-catalogue-registry
                @click="registryOpen = true"
              />
            </div>

            <div class="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
              <ChoiceSelect
                v-model="filter"
                :items="filterItems"
                value-key="value"
                class="min-w-0 sm:w-40"
                :aria-label="$t('app_catalogue.label.scope')"
                data-catalogue-filter
              />
              <ChoiceSelect
                v-model="kind"
                :items="kindItems"
                value-key="value"
                class="min-w-0 sm:w-32"
                :aria-label="$t('app_catalogue.label.kind')"
                data-catalogue-kind
              />
            </div>
          </div>

          <ContentSkeleton v-if="catalogue === null && failure === ''" :rows="3" listClass="flex flex-col divide-y divide-default" :label="$t('app_catalogue.status.loading')">
            <div class="flex items-center gap-3 py-3">
              <SkeletonBar class="size-5 shrink-0 rounded-md" />
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <SkeletonLine width="w-1/3" />
                <SkeletonLine width="w-1/2" />
              </div>
            </div>
          </ContentSkeleton>

          <FailedRead v-else-if="catalogue === null" :message="failure" :reading="reading" @retry="void read()" />

          <template v-else>
            <SettingsGroup v-if="catalogue.notices.length > 0" :title="$t('app_catalogue.label.notices')" data-catalogue-notices>
              <template #aside>
                <UButton size="sm" color="neutral" variant="ghost" :label="$t('app_catalogue.action.seen')" :loading="busy === 'seen'" :disabled="busy !== null" data-catalogue-seen @click="void seen()" />
              </template>
              <SettingsRow v-for="notice in catalogue.notices" :key="`${notice.kind}:${notice.app}`" :label="noticeLine(notice)" :data-catalogue-notice="notice.kind">
                <UButton size="sm" color="neutral" variant="outline" :label="$t('app_catalogue.action.open')" :disabled="busy !== null" @click="open(notice.app)" />
              </SettingsRow>
            </SettingsGroup>

            <SettingsGroup>
              <EmptyState v-if="shown.length === 0" class="py-3" data-catalogue-none :text="$t('app_catalogue.label.none')" />

              <button
                v-for="app in shown"
                :key="app.id"
                type="button"
                class="-mx-2 flex min-w-0 items-center gap-3 rounded-md px-2 py-3 text-start hover:bg-elevated/50 active:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                :data-catalogue-app="app.id"
                @click="open(app.id)"
              >
                <UTooltip :text="$t(KIND_WORDS[app.kind])">
                  <CatalogueItemMark :app="app" :label="$t(KIND_WORDS[app.kind])" />
                </UTooltip>
                <span class="flex min-w-0 flex-1 flex-col">
                  <!-- The app's state stands right after its name, where the eye reading the name meets it. -->
                  <span class="flex min-w-0 items-center gap-1.5">
                    <span class="truncate text-sm text-highlighted" data-catalogue-app-title>
                      <span v-if="shownText(app, locale).titleOwn">{{ shownText(app, locale).title }}</span>
                      <TranslatedInline v-else :text="app.title" :follow="auto" />
                    </span>
                    <UTooltip v-for="mark in stateMarks(t, app, locale)" :key="mark.key" :text="mark.label">
                      <UIcon :name="mark.icon" :class="['size-4 shrink-0', mark.tone]" :aria-label="mark.label" role="img" :data-catalogue-mark="mark.key" />
                    </UTooltip>
                  </span>
                  <span class="truncate text-sm text-muted" data-catalogue-app-line>
                    <span :data-catalogue-app-kind="app.kind">{{ appLine(t, catalogue, app) }}</span>
                    <template v-if="shownText(app, locale).description !== ''">
                      <span> · </span>
                      <span v-if="shownText(app, locale).own">{{ shownText(app, locale).description }}</span>
                      <TranslatedInline v-else :text="app.description" :follow="auto" />
                    </template>
                  </span>
                </span>
                <!-- A built-in is installed by nobody, so it carries no count. -->
                <span
                  class="w-16 shrink-0 text-end text-sm tabular-nums text-muted"
                  :aria-label="app.builtIn ? undefined : $t('app_catalogue.label.installs')"
                  data-catalogue-app-installs
                >{{ app.builtIn ? "" : app.installs.toLocaleString() }}</span>
                <UIcon name="i-material-symbols-chevron-right" class="size-5 shrink-0 text-muted" />
              </button>
            </SettingsGroup>
          </template>
        </div>
      </div>

      <CatalogueAppDialog v-if="chosen !== null && catalogue !== null" v-model:open="dialogOpen" :app="chosen" :catalogue="catalogue" @changed="changed" />
      <CatalogueGithubDialog v-model:open="githubOpen" :company="catalogue?.company ?? null" @installed="changed" />
      <CatalogueRegistryDialog v-model:open="registryOpen" :company="catalogue?.company ?? null" @installed="changed" />
    </template>
  </UDashboardPanel>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { CATALOGUE_FILTERS, FILTER_WORDS, KIND_FILTERS, KIND_WORDS, NOTICE_WORDS, appLine, filteredApps, shownText, stateMarks } from "~/domain/app-catalogue";
import { useAutoTranslate } from "~/domain/text-reading";

import type { CatalogueFilter, KindFilter } from "~/domain/app-catalogue";
import type { Catalogue, CatalogueApp, CatalogueNotice } from "#shared/app-catalogue";

// Every person with a user opens the store, so a member opens it in their own shell (docs/web.md, 「Access」).
definePageMeta({ member: true });

const { t, locale } = useI18n();
// Whether this browser reads a text in another language in the reader's own as it opens.
const auto = useAutoTranslate();

const catalogue = ref<Catalogue | null>(null);
const failure = ref("");
const reading = ref(false);
const busy = ref<string | null>(null);
const query = ref("");
const filter = ref<CatalogueFilter>("all");
const kind = ref<KindFilter>("all");
const chosenId = ref<string | null>(null);
const dialogOpen = ref(false);
const githubOpen = ref(false);
const registryOpen = ref(false);

const filterItems = computed(() => CATALOGUE_FILTERS.map((value) => ({ value, label: t(FILTER_WORDS[value]) })));
const kindItems = computed(() => KIND_FILTERS.map((value) => ({ value, label: t(KIND_WORDS[value]) })));
const shown = computed(() => (catalogue.value === null ? [] : filteredApps(catalogue.value.apps, filter.value, query.value, kind.value, locale.value)));
const chosen = computed(() => catalogue.value?.apps.find((app) => app.id === chosenId.value) ?? null);

async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";

  try {
    catalogue.value = await $fetch<Catalogue>("/api/account/app-catalogue");
  } catch (error) {
    catalogue.value = null;
    failure.value = failureText(error, t("app_catalogue.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

onMounted(() => void read());

// A notice in words, naming its app by its title as the reader's locale reads it.
function noticeLine(notice: CatalogueNotice): string {
  const app = catalogue.value?.apps.find((one) => one.id === notice.app);

  return t(NOTICE_WORDS[notice.kind], { app: app === undefined ? notice.app : shownText(app, locale.value).title });
}

function open(id: string): void {
  chosenId.value = id;
  dialogOpen.value = true;
}

// An app changed in its dialog: its entry as the agency answered, and the list read again for the notices.
function changed(app: CatalogueApp): void {
  if (catalogue.value !== null) catalogue.value = { ...catalogue.value, apps: catalogue.value.apps.map((one) => (one.id === app.id ? app : one)) };

  void read();
}

// The notices looked at: kept so, and the list read again.
async function seen(): Promise<void> {
  busy.value = "seen";

  try {
    await $fetch<{ at: number }>("/api/account/app-catalogue/seen", { method: "POST", query: { company: catalogue.value?.company } });
  } finally {
    busy.value = null;
    await read();
  }
}
</script>
