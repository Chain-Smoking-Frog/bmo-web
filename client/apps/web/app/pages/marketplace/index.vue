<template>
  <!-- The marketplace (docs/web.md, 「App catalogue」): the plugins the reader's company shares, as the agency lets the
       reader see them. A search stands over the list with the filters by whom a plugin is shared with, by category and
       by what it holds, and the order; the address keeps them. A card leads to the plugin's own page. -->
  <UDashboardPanel id="app-catalogue" :ui="{ body: 'p-0 sm:p-0 gap-0 [&>*]:max-w-none' }">
    <template #header>
      <ConsoleTitleBar :title="$t('screens.label.catalogue')" icon="i-material-symbols-apps" />
    </template>

    <template #body>
      <div ref="body" class="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4" data-catalogue-body @scroll.passive="keepScroll">
        <div class="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-6 max-sm:pb-20" data-catalogue-column>
          <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div class="flex min-w-0 items-center gap-2 sm:basis-full">
              <UInput
                v-model="query"
                icon="i-material-symbols-search"
                :placeholder="$t('app_catalogue.placeholder.search')"
                :aria-label="$t('app_catalogue.placeholder.search')"
                class="min-w-0 flex-1"
                data-catalogue-search
              />
              <!-- A share is the screen's one new thing, beside the search at a desk and floating on a phone; an administrator
                   reading a company they named shares nothing into it. -->
              <CreateButton v-if="ownCompany && catalogue !== null" :label="$t('app_catalogue.action.share_plugin')" data-catalogue-share-new @click="sharing = true" />
            </div>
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

            <div class="grid grid-cols-2 gap-2 sm:order-last sm:flex sm:w-full">
              <ChoiceSelect v-model="category" :items="categoryItems" value-key="value" class="min-w-0 sm:w-48" :aria-label="$t('app_catalogue.label.category')" data-catalogue-category />
              <ChoiceSelect v-model="content" :items="contentItems" value-key="value" class="min-w-0 sm:w-40" :aria-label="$t('app_catalogue.label.contents')" data-catalogue-kind />
              <ChoiceSelect v-model="filter" :items="filterItems" value-key="value" class="min-w-0 sm:w-40" :aria-label="$t('app_catalogue.label.scope')" data-catalogue-filter />
              <ChoiceSelect v-model="sort" :items="sortItems" value-key="value" class="min-w-0 sm:w-36" :aria-label="$t('app_catalogue.label.sort')" data-catalogue-sort />
            </div>
          </div>

          <ContentSkeleton v-if="catalogue === null && failure === ''" :rows="4" listClass="grid grid-cols-1 gap-3 sm:grid-cols-2" :label="$t('app_catalogue.status.loading')">
            <div class="flex flex-col gap-2 rounded-lg bg-elevated/40 p-4">
              <div class="flex items-center gap-3">
                <SkeletonBar class="size-8 shrink-0 rounded-md" />
                <SkeletonLine width="w-1/2" />
              </div>
              <div class="flex min-h-10 flex-col">
                <SkeletonLine width="w-full" />
                <SkeletonLine width="w-2/3" />
              </div>
              <SkeletonLine width="w-1/3" />
            </div>
          </ContentSkeleton>

          <FailedRead v-else-if="catalogue === null" :message="failure" :reading="reading" @retry="void read()" />

          <template v-else>
            <SettingsGroup v-if="catalogue.notices.length > 0" :title="$t('app_catalogue.label.notices')" data-catalogue-notices>
              <template #aside>
                <UButton size="sm" color="neutral" variant="ghost" :label="$t('app_catalogue.action.seen')" :loading="busy === 'seen'" :disabled="busy !== null" data-catalogue-seen @click="void seen()" />
              </template>
              <SettingsRow v-for="notice in catalogue.notices" :key="`${notice.kind}:${notice.app}`" :label="noticeLine(notice)" :data-catalogue-notice="notice.kind">
                <UButton size="sm" color="neutral" variant="outline" :label="$t('app_catalogue.action.open')" :to="pageOf(notice.app)" />
              </SettingsRow>
            </SettingsGroup>

            <EmptyState v-if="shown.length === 0" class="py-3" data-catalogue-none :text="$t('app_catalogue.label.none')" />
            <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2" data-catalogue-list>
              <CatalogueCard v-for="app in shown" :key="app.id" :app="app" :catalogue="catalogue" :to="pageOf(app.id)" />
            </div>
          </template>
        </div>
      </div>

      <CatalogueShareDialog v-if="sharing" :open="true" @update:open="(standing: boolean) => (sharing = standing)" @shared="shared" />
      <CatalogueGithubDialog v-model:open="githubOpen" :company="catalogue?.company ?? null" @installed="changed" />
      <CatalogueRegistryDialog v-model:open="registryOpen" :company="catalogue?.company ?? null" @installed="changed" />
    </template>
  </UDashboardPanel>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useAdministrator } from "~/domain/access";
import { CATALOGUE_FILTERS, CATEGORY_FILTERS, CATEGORY_WORDS, CONTENT_FILTERS, CONTENT_WORDS, FILTER_WORDS, NOTICE_WORDS, SORTS, SORT_WORDS, filteredApps, shownText } from "~/domain/app-catalogue";

import type { LocationQueryRaw } from "vue-router";
import type { CatalogueFilter, CatalogueSort, CategoryFilter, ContentFilter } from "~/domain/app-catalogue";
import type { Catalogue, CatalogueApp, CatalogueNotice } from "#shared/app-catalogue";

// Every person with a user opens the marketplace, so a member opens it in their own shell (docs/web.md, 「Access」).
definePageMeta({ member: true });

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();

const catalogue = ref<Catalogue | null>(null);
const failure = ref("");
const reading = ref(false);
const busy = ref<string | null>(null);
const githubOpen = ref(false);
const registryOpen = ref(false);
const sharing = ref(false);
const administrator = useAdministrator();
// A share goes into the reader's own company, which is the one shown unless an administrator named another.
const ownCompany = computed(() => !administrator.value || route.query.company === undefined);

// One choice the address keeps: a value it does not know, and the one standing when it names none, are left out of it.
function kept<T extends string>(key: string, values: readonly T[], standing: T) {
  return computed<T>({
    get: () => values.find((value) => value === route.query[key]) ?? standing,
    set: (value) => void router.replace({ query: { ...route.query, [key]: value === standing ? undefined : value } })
  });
}

const filter = kept<CatalogueFilter>("scope", CATALOGUE_FILTERS, "all");
const category = kept<CategoryFilter>("category", CATEGORY_FILTERS, "all");
const content = kept<ContentFilter>("contents", CONTENT_FILTERS, "all");
const sort = kept<CatalogueSort>("sort", SORTS, "popular");
const query = ref(typeof route.query.q === "string" ? route.query.q : "");

watch(query, (words) => void router.replace({ query: { ...route.query, q: words === "" ? undefined : words } }));

const filterItems = computed(() => CATALOGUE_FILTERS.map((value) => ({ value, label: t(FILTER_WORDS[value]) })));
const categoryItems = computed(() => CATEGORY_FILTERS.map((value) => ({ value, label: t(CATEGORY_WORDS[value]) })));
const contentItems = computed(() => CONTENT_FILTERS.map((value) => ({ value, label: t(CONTENT_WORDS[value]) })));
const sortItems = computed(() => SORTS.map((value) => ({ value, label: t(SORT_WORDS[value]) })));
const shown = computed(() => {
  if (catalogue.value === null) return [];

  const view = { scope: filter.value, category: category.value, content: content.value, query: query.value, sort: sort.value };

  return filteredApps(catalogue.value.apps, view, locale.value);
});

// A plugin's page, carrying the list's choices so the way back keeps them.
const pageOf = (id: string) => ({ path: `/marketplace/${id}`, query: route.query as LocationQueryRaw });

// The list is found as it was left on the way back from a plugin's page: its choices in the address, its scroll here.
const scrolled = useState("marketplace-scroll", () => 0);
const body = useTemplateRef<HTMLElement>("body");
const { back, forward } = router.options.history.state;
const returning = [back, forward].some((path) => typeof path === "string" && path.startsWith("/marketplace/"));

if (!returning) scrolled.value = 0;

function keepScroll(): void {
  if (catalogue.value !== null && body.value !== null) scrolled.value = body.value.scrollTop;
}

async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";

  try {
    catalogue.value = await $fetch<Catalogue>("/api/account/app-catalogue", { query: { company: route.query.company } });
  } catch (error) {
    catalogue.value = null;
    failure.value = failureText(error, t("app_catalogue.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

onMounted(async () => {
  await read();
  await nextTick();

  if (returning && body.value !== null) body.value.scrollTop = scrolled.value;
});

// A plugin just shared is opened on its own page.
function shared(app: CatalogueApp): void {
  void router.push(pageOf(app.id));
}

// A notice in words, naming its plugin by its title as the reader's locale reads it.
function noticeLine(notice: CatalogueNotice): string {
  const app = catalogue.value?.apps.find((one) => one.id === notice.app);

  return t(NOTICE_WORDS[notice.kind], { app: app === undefined ? notice.app : shownText(app, locale.value).title });
}

// A plugin installed from outside: its entry as the agency answered, and the list read again for the notices.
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
