<template>
  <!-- One plugin's own page (docs/web.md, 「App catalogue」): its name, one-line description and the acts on it, then
       tabs — what it is and holds, the review and versions of it, and its source. Every act that changes what the
       reader holds is asked first. Its text stands in the reader's language where the plugin carries it, else read
       through the translator on view. -->
  <UDashboardPanel id="app-catalogue-item" :ui="{ body: 'p-0 sm:p-0 gap-0 [&>*]:max-w-none' }">
    <template #header>
      <ConsoleTitleBar :title="$t('screens.label.catalogue')" icon="i-material-symbols-apps" />

      <div :class="['flex h-12 shrink-0 items-center gap-2 px-4', TAB_ROW_LINE]" data-screen-row>
        <UTooltip :text="$t('common.action.back')">
          <UButton :to="listAddress" size="sm" square color="neutral" variant="ghost" icon="i-material-symbols-arrow-back" :aria-label="$t('common.action.back')" data-way-back />
        </UTooltip>
        <UTabs v-if="app !== null && tabs.length > 1" v-model="tab" :items="tabs" :content="false" color="neutral" variant="link" size="sm" class="min-w-0 flex-1 self-stretch" :ui="TAB_ROW_UI" :aria-label="$t('app_catalogue.aria.tabs')" data-catalogue-tabs />
      </div>
    </template>

    <template #body>
      <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4" data-catalogue-body>
        <ContentSkeleton v-if="catalogue === null && failure === ''" :rows="1" listClass="mx-auto w-full max-w-3xl" :label="$t('app_catalogue.status.loading')">
          <div class="flex min-w-0 items-start gap-4">
            <SkeletonBar class="size-16 shrink-0 rounded-lg" />
            <div class="flex min-w-0 flex-1 flex-col gap-2">
              <SkeletonLine width="w-1/3" />
              <SkeletonLine width="w-2/3" />
            </div>
          </div>
        </ContentSkeleton>

        <FailedRead v-else-if="catalogue === null" :message="failure" :reading="reading" @retry="void read()" />

        <EmptyState v-else-if="app === null" class="my-auto" data-catalogue-missing :text="$t('app_catalogue.error.not_found')" />

        <div v-else class="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-6" :data-catalogue-page="app.id">
          <div class="flex min-w-0 items-start gap-4" data-catalogue-head>
            <CatalogueItemMark :app="app" :label="$t(KIND_WORDS[app.kind])" large />
            <div class="flex min-w-0 flex-1 flex-col gap-2">
              <h1 class="min-w-0 break-words text-xl font-semibold text-highlighted" data-catalogue-name>{{ shownTitle }}</h1>

              <div v-if="shown.description !== '' || shown.machine" class="flex min-w-0 flex-col gap-1" data-catalogue-description>
                <TranslatedText v-if="!shown.own && shown.description !== ''" :text="shown.description" text-class="break-keep text-sm text-default" @shown="described = $event" />
                <p v-else-if="shown.description !== ''" class="break-keep break-words text-sm text-default">{{ shown.description }}</p>
                <p v-if="shown.machine" class="flex items-center gap-1 text-sm text-muted" data-catalogue-machine>
                  <UIcon name="i-material-symbols-translate" class="size-4 shrink-0" />
                  <span>{{ $t("app_catalogue.label.machine") }}</span>
                </p>
              </div>

              <!-- Its states at the start of the row, and what the reader may do with it at its end. -->
              <div v-if="chips.length > 0 || acted" class="flex flex-wrap items-center gap-2">
                <div v-if="chips.length > 0" class="flex flex-wrap gap-1" data-catalogue-states>
                  <UBadge v-for="mark in chips" :key="mark.key" color="neutral" variant="subtle" :icon="mark.icon" :label="mark.label" :data-catalogue-mark="mark.key" />
                </div>

                <div v-if="acted" class="ms-auto flex flex-wrap items-center justify-end gap-2" data-catalogue-actions>
                  <UButton v-if="app.may.install" :label="$t('app_catalogue.action.install')" :loading="busy === 'install'" :disabled="busy !== null" data-catalogue-install @click="void install()" />
                  <UButton v-else-if="app.may.update" :label="$t('app_catalogue.action.update')" :loading="busy === 'update'" :disabled="busy !== null" data-catalogue-update @click="void update()" />
                  <!-- A built-in is never uninstalled: the reader stands it off for themselves, or on again. -->
                  <UButton
                    v-if="app.may.turnOnOwn"
                    :color="app.on === false ? 'primary' : 'neutral'"
                    :variant="app.on === false ? 'solid' : 'outline'"
                    :label="$t(app.on === false ? 'app_catalogue.action.turn_on' : 'app_catalogue.action.turn_off')"
                    :loading="busy === 'builtin'"
                    :disabled="busy !== null"
                    data-catalogue-builtin
                    @click="void switchBuiltin()"
                  />
                  <UDropdownMenu v-if="menu.length > 0" :items="menu" :content="{ align: 'end' }">
                    <UTooltip :text="$t('common.aria.menu_of', { name: shownTitle })">
                      <UButton
                        color="neutral"
                        variant="outline"
                        icon="i-material-symbols-more-vert"
                        :loading="busy !== null && SECONDARY.includes(busy)"
                        :aria-label="$t('common.aria.menu_of', { name: shownTitle })"
                        data-catalogue-menu
                      />
                    </UTooltip>
                  </UDropdownMenu>
                </div>
              </div>
            </div>
          </div>

          <p v-if="refusal !== ''" role="alert" class="text-sm text-error" data-catalogue-refusal>{{ refusal }}</p>

          <template v-if="tab === 'details'">
            <!-- Where what was installed is put to work: a skill and an MCP server reach an agent once attached to it. -->
            <div v-if="attachable" class="flex min-w-0 flex-col gap-2 rounded-lg bg-elevated/40 p-3" data-catalogue-attach>
              <p class="whitespace-pre-line break-keep text-sm text-default">{{ $t("app_catalogue.message.attach_guide") }}</p>
              <p v-if="skillCount > 1" class="break-keep text-sm text-muted">{{ $t("app_catalogue.message.attach_together") }}</p>
              <UButton class="self-end" color="neutral" variant="outline" trailing-icon="i-material-symbols-arrow-forward" :label="$t('app_catalogue.action.attach')" :to="AGENTS_ADDRESS" data-catalogue-attach-door />
            </div>

            <PropertyList :rows="properties" data-catalogue-properties />

            <div v-if="links.length > 0" class="flex flex-wrap gap-2" data-catalogue-links>
              <UButton v-for="link in links" :key="link.key" :to="link.url" target="_blank" rel="noopener noreferrer" color="neutral" variant="outline" trailing-icon="i-material-symbols-open-in-new" :label="$t(link.word)" :data-catalogue-link="link.key" />
            </div>

            <div v-if="details.text !== ''" class="min-w-0" data-catalogue-details>
              <MarkdownText v-if="details.own" :text="details.text" kind="document" class="min-w-0" />
              <TranslatedText v-else :text="details.text" kind="document" text-class="break-words text-sm" />
            </div>

            <CataloguePartList :parts="app.parts" :reach="catalogue.reach" :language="app.language" :memories="app.memories" :built-in="app.builtIn" :tools="app.extension?.about.tools" />

            <SettingsGroup v-if="app.leftOut.length > 0" :title="$t('app_catalogue.label.left_out')">
              <CatalogueLeftOutList :left-out="app.leftOut" class="py-3" />
            </SettingsGroup>

            <!-- The other plugins it needs and the platform it needs, kept as its manifest wrote them. -->
            <SettingsGroup v-if="requirementRows.length > 0" :title="$t('app_catalogue.label.requires')" data-catalogue-requires>
              <PropertyList :rows="requirementRows" class="min-w-0 py-3" />
            </SettingsGroup>

            <!-- A head turns the app on, locks it and recalls it for a unit on the organisation screen's apps tab, like
                 every other app: a door to the nearest unit they head on their path. -->
            <SettingsGroup v-if="nearest !== null" :title="$t('app_catalogue.title.unit')" data-catalogue-units>
              <SettingsRow :label="nearest.label" :description="$t('app_catalogue.label.unit_door')">
                <UButton color="neutral" variant="outline" trailing-icon="i-material-symbols-arrow-forward" :label="$t('common.action.open')" :to="unitAddress" data-catalogue-unit-door />
              </SettingsRow>
            </SettingsGroup>

            <section v-if="related.length > 0" class="flex min-w-0 flex-col gap-2" data-catalogue-related>
              <h2 class="text-base font-medium text-highlighted">{{ $t("app_catalogue.label.related") }}</h2>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <CatalogueCard v-for="other in related" :key="other.id" :app="other" :catalogue="catalogue" :to="{ path: `/marketplace/${other.id}`, query: route.query }" />
              </div>
            </section>
          </template>

          <template v-else-if="tab === 'history'">
            <SettingsGroup v-if="reviewShown(app)" :title="$t('app_catalogue.label.review')" data-catalogue-review>
              <div class="min-w-0 py-3" data-catalogue-review-text>
                <TranslatedText v-if="app.review.state === 'written'" :text="reviewText" kind="document" text-class="break-words text-sm" />
                <p v-else class="whitespace-pre-line break-keep break-words text-sm text-muted">{{ reviewText }}</p>
              </div>
            </SettingsGroup>

            <!-- Every version the catalogue holds, oldest first, each when it was shared: the history an update is weighed
                 against. -->
            <SettingsGroup v-if="versionRows.length > 0" :title="$t('app_catalogue.label.versions')" data-catalogue-versions>
              <SettingsRow v-for="one in versionRows" :key="one.version" :label="one.version" :description="one.at" :data-catalogue-version="one.version">
                <span v-if="one.now" class="text-sm text-primary">{{ $t("app_catalogue.label.version_now") }}</span>
              </SettingsRow>
            </SettingsGroup>
          </template>

          <div v-else class="min-w-0" data-catalogue-source>
            <div v-if="source === null" class="flex justify-end">
              <UButton
                color="neutral"
                variant="outline"
                icon="i-material-symbols-code"
                :label="$t('app_catalogue.action.source')"
                :loading="busy === 'source'"
                :disabled="busy !== null"
                data-catalogue-source-open
                @click="void readSource()"
              />
            </div>
            <div v-else class="flex min-w-0 flex-col gap-4">
              <!-- The plugin's own guide, read as it is written rather than as a file listing. -->
              <div v-if="readme !== null" class="flex min-w-0 flex-col gap-2" data-catalogue-readme>
                <MarkdownText :text="readme" kind="document" class="min-w-0" />
              </div>
              <div v-for="(text, path) in otherFiles" :key="path" class="flex min-w-0 flex-col gap-2" :data-catalogue-file="path">
                <span class="font-mono text-sm text-highlighted">{{ path }}</span>
                <MarkdownText :text="sourceBlock(String(path), text)" class="min-w-0 overflow-x-auto" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <CatalogueShareDialog
        v-if="dialog !== null && app !== null"
        :open="true"
        :mode="dialog"
        :app-id="app.id"
        :company="catalogue?.company ?? null"
        @update:open="(standing: boolean) => (standing ? undefined : (dialog = null))"
        @shared="(next) => void changed(next)"
      />
    </template>
  </UDashboardPanel>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";
import { formatStamp } from "bmo-ui/app/domain/time";

import { useCatalogueAsk } from "~/domain/catalogue-ask";
import { mayShareAnew } from "~/domain/catalogue-listing";
import { useConfirm } from "~/domain/confirm";
import { ASKED_ACTS, CATEGORY_WORDS, KIND_WORDS, LINK_WORDS, LISTING_WORDS, VERDICT_WORDS, developerName, localized, personName, relatedApps, reviewShown, shownText, sourceBlock, sourceShown, stateMarks } from "~/domain/app-catalogue";
import { useAutoTranslate, useFollowedReading } from "~/domain/text-reading";

import { linkUnit } from "#shared/app-catalogue";

import type { TabsItem } from "@nuxt/ui";
import type { Catalogue, CatalogueApp, CatalogueLinks, CatalogueRegistryPreview, CatalogueSource, CatalogueTarget, CataloguePreview } from "#shared/app-catalogue";

definePageMeta({ member: true });

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const confirm = useConfirm();
const ask = useCatalogueAsk();

const AGENTS_ADDRESS = { path: "/organization", query: { company: "me", tab: "agents" } };

const catalogue = ref<Catalogue | null>(null);
const failure = ref("");
const reading = ref(false);
const busy = ref<string | null>(null);
const refusal = ref("");
const source = ref<CatalogueSource | null>(null);
// Which of the share dialog's two ways stands open.
const dialog = ref<"share" | "listing" | null>(null);
const tab = ref("details");

const id = computed(() => String(route.params.id ?? ""));
const app = computed(() => catalogue.value?.apps.find((one) => one.id === id.value) ?? null);
const listAddress = computed(() => ({ path: "/marketplace", query: route.query }));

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

onMounted(() => void read());

// A related plugin's page is this one again: it opens on its details, its source not yet read.
watch(id, () => {
  tab.value = "details";
  source.value = null;
  refusal.value = "";
});

// The acts the menu holds, which its button spins for while one goes.
const SECONDARY: readonly string[] = ["clone", "uninstall", "approve", "promote", "withdraw", "translate"];

// The plugin's text as the reader's locale reads it; where it is the maker's in another language, the title follows the
// description's line into the reader's language, or the browser's own reading where there is no description to carry it.
const shown = computed(() => (app.value === null ? { title: "", description: "", own: true, titleOwn: true, machine: false } : shownText(app.value, locale.value)));
const auto = useAutoTranslate();
const described = ref(false);
const followedTitle = useFollowedReading(
  () => (shown.value.titleOwn ? "" : (app.value?.title ?? "")),
  () => !shown.value.titleOwn && (shown.value.description === "" ? auto.value : described.value)
);
const shownTitle = computed(() => (shown.value.titleOwn ? shown.value.title : followedTitle.value));

const chips = computed(() => (app.value === null ? [] : stateMarks(t, app.value, locale.value).filter((mark) => mark.key !== "machine")));

// The units the reader heads on their path, by the links the agency names them by; the nearest is the door's.
const nearest = computed(() => {
  const held = app.value;

  if (held === null || catalogue.value === null) return null;

  const units = [...new Set([...held.may.turnOn, ...held.may.recall])].flatMap((link) => {
    const unit = linkUnit(link);

    return unit === null ? [] : [{ value: unit, label: catalogue.value?.units[String(unit)] ?? String(unit) }];
  });

  return units.at(-1) ?? null;
});
const unitAddress = computed(() => {
  const company = catalogue.value?.company;
  const unit = nearest.value === null || String(nearest.value.value) === company ? {} : { unit: String(nearest.value.value) };

  return { path: "/organization", query: { company, ...unit, tab: "apps" } };
});

// Whom a target names, in words.
function targetWord(target: CatalogueTarget): string {
  if ("team" in target) return t("app_catalogue.label.scope_team");
  if ("heads" in target) return t("app_catalogue.label.scope_heads");
  if ("company" in target) return t("app_catalogue.label.scope_company");
  if ("person" in target && catalogue.value !== null) return personName(catalogue.value, String(target.person));

  return t("app_catalogue.label.scope_direct");
}

const properties = computed(() => {
  const held = app.value;

  if (held === null || catalogue.value === null) return [];

  const one = held.extension;
  const from = held.registryOrigin;

  return [
    { label: t(LISTING_WORDS.category), value: t(CATEGORY_WORDS[held.listing.category ?? "other"]) },
    { label: t(LISTING_WORDS.developer), value: developerName(catalogue.value, held) },
    ...(held.sharedAt === null ? [] : [{ label: t(LISTING_WORDS.registered), value: formatStamp(Math.floor(held.sharedAt / 1000)) }]),
    ...(held.builtIn ? [] : [{ label: t("app_catalogue.label.installs"), value: held.installs.toLocaleString() }]),
    ...(held.builtIn ? [] : [{ label: t("app_catalogue.label.version"), value: held.version, mono: true }]),
    ...(held.targets.length === 0 ? [] : [{ label: t("app_catalogue.label.targets"), value: held.targets.map(targetWord).join(", ") }]),
    ...(one?.repository ? [{ label: t("app_catalogue.label.repository"), value: one.repository, mono: true }] : []),
    ...(held.origin === null ? [] : [{ label: t("app_catalogue.label.pinned"), value: held.origin.commit.slice(0, 12), mono: true }]),
    ...(from === null
      ? []
      : [
          { label: t("app_catalogue.label.registry"), value: `${from.registry} · ${from.publisher}/${from.slug}`, mono: true },
          { label: t("app_catalogue.label.pinned"), value: `${from.version} · ${from.sourceHash.slice(0, 12)}`, mono: true },
          { label: t("app_catalogue.label.verdict"), value: t(VERDICT_WORDS[from.verdict]) },
          ...(from.waiting ? [{ label: t("app_catalogue.label.update_waiting"), value: from.upstream ?? "", mono: true }] : [])
        ])
  ];
});

const links = computed(() => {
  const held = app.value;

  if (held === null) return [];

  return (Object.keys(LINK_WORDS) as (keyof CatalogueLinks)[]).flatMap((key) => {
    const url = held.listing.links[key];

    return url === null ? [] : [{ key, url, word: LINK_WORDS[key] }];
  });
});

const details = computed(() => localized(app.value?.listing.details ?? {}, locale.value, app.value?.language ?? null));

// What the extension needs: other plugins it names and the platform it is written for.
const requirementRows = computed(() => {
  const one = app.value?.extension;

  if (!one) return [];

  return [
    ...(one.dependencies.length === 0 ? [] : [{ label: t("app_catalogue.label.dependencies"), value: one.dependencies.join(", ") }]),
    ...Object.entries(one.engines).map(([engine, range]) => ({ label: engine, value: range }))
  ];
});

const skillCount = computed(() => app.value?.parts.filter((part) => part.kind === "skill").length ?? 0);
const attachable = computed(() => app.value !== null && app.value.installed !== null && app.value.parts.some((part) => part.kind === "skill" || part.kind === "mcp"));

const related = computed(() => (app.value === null || catalogue.value === null ? [] : relatedApps(catalogue.value.apps, app.value)));

// Every version the catalogue holds, oldest first, each with the day it was shared and which one the reader holds.
const versionRows = computed(() =>
  (app.value?.versions ?? []).map((one) => ({
    version: one.version,
    at: formatStamp(Math.floor(one.sharedAt / 1000)),
    now: one.version === app.value?.installed?.version
  }))
);

const reviewText = computed(() => {
  if (app.value?.review.state === "written") return app.value.review.report ?? "";
  if (app.value?.review.state === "failed") return t("app_catalogue.label.review_failed");

  return t("app_catalogue.label.review_pending");
});

// The guide among the plugin's files, shown as a document; the rest stay a listing.
const readme = computed(() => Object.entries(source.value?.files ?? {}).find(([path]) => path.toLowerCase() === "readme.md")?.[1] ?? null);
const otherFiles = computed(() => Object.fromEntries(Object.entries(source.value?.files ?? {}).filter(([path]) => path.toLowerCase() !== "readme.md")));

// The tabs the plugin has something for.
const tabs = computed<TabsItem[]>(() => {
  const held = app.value;

  if (held === null) return [];

  return [
    { label: t("app_catalogue.label.tab_details"), value: "details" },
    ...(reviewShown(held) || held.versions.length > 0 ? [{ label: t("app_catalogue.label.tab_history"), value: "history" }] : []),
    ...(sourceShown(held) ? [{ label: t("app_catalogue.label.source"), value: "source" }] : [])
  ];
});

// The acts beside the install and the update, in a menu of their own: those the agency lets the reader take.
const menu = computed(() => {
  const held = app.value;

  if (held === null) return [];

  const may = held.may;
  const item = (offered: boolean, label: string, icon: string, run: () => void, color?: "error") => (offered ? [{ label, icon, color, onSelect: run }] : []);

  const anew = catalogue.value !== null && mayShareAnew(catalogue.value, held);

  return [
    ...item(anew, t("app_catalogue.action.share_version"), "i-material-symbols-upload", () => void (dialog.value = "share")),
    ...item(may.text, t("app_catalogue.action.edit_listing"), "i-material-symbols-edit-outline", () => void (dialog.value = "listing")),
    ...item(may.approve, t("app_catalogue.action.approve"), "i-material-symbols-check-circle-outline", () => void act("approve", { version: held.version })),
    ...item(may.clone, t("app_catalogue.action.clone"), "i-material-symbols-content-copy-outline", () => void simple("clone")),
    ...item(may.translate, t("app_catalogue.action.translate"), "i-material-symbols-translate", () => void act("translate")),
    ...item(may.promote && held.promotion === null, t("app_catalogue.action.promote"), "i-material-symbols-rocket-launch-outline", () => void simple("promote")),
    ...item(may.uninstall, t("common.action.delete"), "i-material-symbols-delete-outline", () => void simple("uninstall"), "error"),
    ...item(may.withdraw, t("app_catalogue.action.withdraw"), "i-material-symbols-block", () => void simple("withdraw"), "error")
  ];
});

const acted = computed(() => app.value !== null && (app.value.may.install || app.value.may.update || app.value.may.turnOnOwn || menu.value.length > 0));

// The company the catalogue was read in, which the console's server hands on for the administrator alone.
const companyQuery = () => ({ company: catalogue.value?.company });

async function readSource(): Promise<void> {
  busy.value = "source";
  refusal.value = "";

  try {
    source.value = await $fetch<CatalogueSource>(`/api/account/app-catalogue/${id.value}/source`, { query: companyQuery() });
  } catch (error) {
    refusal.value = failureText(error, t("app_catalogue.error.source_failed"));
  } finally {
    busy.value = null;
  }
}

// The plugin as the agency answered it, and the catalogue read again for what that answer leaves out; one the reader
// sees no more leads back to the list.
async function changed(next: CatalogueApp): Promise<void> {
  if (catalogue.value !== null) catalogue.value = { ...catalogue.value, apps: catalogue.value.apps.map((one) => (one.id === next.id ? next : one)) };

  await read();

  if (catalogue.value !== null && app.value === null) await router.push(listAddress.value);
}

// One act on the plugin; a refusal is said on the page.
async function act(kind: string, body: Record<string, unknown> = {}, path = kind, method: "POST" | "DELETE" = "POST"): Promise<void> {
  busy.value = kind;
  refusal.value = "";

  try {
    const next = await $fetch<CatalogueApp>(`/api/account/app-catalogue/${id.value}/${path}`, { method, query: companyQuery(), body: method === "POST" ? body : undefined });

    await changed(next);
  } catch (error) {
    refusal.value = failureText(error, t("app_catalogue.error.act_failed"));
  } finally {
    busy.value = null;
  }
}

type Offered = Pick<CatalogueApp, "parts" | "leftOut" | "memories">;

async function asked(held: CatalogueApp, next: Offered, update: boolean): Promise<boolean> {
  return await ask({
    item: shownTitle.value,
    update,
    parts: next.parts,
    before: update ? (held.versions.find((one) => one.version === held.installed?.version)?.parts ?? null) : null,
    leftOut: next.leftOut,
    reach: catalogue.value!.reach,
    language: held.language,
    memories: next.memories,
    grown: held.permissionsGrown,
    // A newer one read from outside says nothing of how a server connects.
    unread: held.origin?.waiting === true || held.registryOrigin?.waiting === true
  });
}

async function install(): Promise<void> {
  const held = app.value;

  if (held !== null && (await asked(held, held, false))) await act("install");
}

// What an update will put in place. A plugin from a repository or a registry is read from there again as it updates,
// so what the question shows is read from there first.
async function newest(held: CatalogueApp): Promise<Offered> {
  if (held.origin?.waiting === true) {
    const repository = held.origin.repository.replace(/^https:\/\/github\.com\//, "");
    const url = held.origin.gitRef === "HEAD" ? repository : `${repository}@${held.origin.gitRef}`;

    return await $fetch<CataloguePreview>("/api/account/app-catalogue/github/preview", { method: "POST", query: companyQuery(), body: { url } });
  }

  if (held.registryOrigin?.waiting === true) {
    const { registry, publisher, slug } = held.registryOrigin;

    return await $fetch<CatalogueRegistryPreview>(`/api/account/app-catalogue/registries/${registry}/preview`, { method: "POST", query: companyQuery(), body: { publisher, slug } });
  }

  return held;
}

async function update(): Promise<void> {
  const held = app.value;

  if (held === null) return;

  let next: Offered;

  busy.value = "update";
  refusal.value = "";

  try {
    next = await newest(held);
  } catch (error) {
    refusal.value = failureText(error, t("app_catalogue.error.act_failed"));

    return;
  } finally {
    busy.value = null;
  }

  if (await asked(held, next, true)) await act("update");
}

// A built-in stood off for the reader, or on again: its app's own setting on the delegation chain, which gates its
// screen and withholds its tools the way every other app's switch does.
async function switchBuiltin(): Promise<void> {
  const held = app.value;

  if (held === null) return;

  const on = held.on === false;
  const question = {
    title: t(on ? "app_catalogue.title.turn_on" : "app_catalogue.title.turn_off"),
    item: shownTitle.value,
    effect: t(on ? "app_catalogue.message.turn_on_effect" : "app_catalogue.message.turn_off_effect"),
    confirm: t(on ? "app_catalogue.action.turn_on" : "app_catalogue.action.turn_off")
  };

  if (!(await confirm(question))) return;

  busy.value = "builtin";
  refusal.value = "";

  try {
    await changed(await $fetch<CatalogueApp>(`/api/account/app-catalogue/builtins/${encodeURIComponent(held.name)}`, { method: "POST", query: companyQuery(), body: { on } }));
  } catch (error) {
    refusal.value = failureText(error, t("app_catalogue.error.act_failed"));
  } finally {
    busy.value = null;
  }
}

// A clone, a delete, a withdrawal and a request to make it a platform app, each asked first.
async function simple(kind: keyof typeof ASKED_ACTS): Promise<void> {
  const question = ASKED_ACTS[kind];

  if (!(await confirm({ title: t(question.title), item: shownTitle.value, effect: t(question.effect), confirm: t(question.confirm) }))) return;

  if (kind === "uninstall") await act("uninstall", {}, "install", "DELETE");
  else await act(kind);
}
</script>
