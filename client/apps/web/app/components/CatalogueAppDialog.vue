<template>
  <!-- One shared item's details (docs/web.md, 「App catalogue」), laid out as the marketplace's extension page: a head
       with its mark, its name, who stands behind it, its description and the acts on it — install, update, a built-in's switch,
       and in a menu delete, clone, withdraw, approve, fill its other languages and put it forward as a platform app —
       then tabs: its details and properties, what it injects into the platform and what each injection is, what it
       asks for, what it needs, its versions and its source. Every act that changes what the reader holds is asked
       first. A review with nothing to say, and a tab with nothing to show, as a built-in's source, stand not at all.
       Its text stands in the reader's language where the item carries it, else read through the translator on view,
       its title following its description's line. -->
  <SettingsDialog v-model:open="open" :title="$t('app_catalogue.title.details')" wide>
    <div class="flex min-w-0 flex-col gap-4" :data-catalogue-dialog="props.app.kind">
      <div class="flex min-w-0 items-start gap-4" data-catalogue-head>
        <CatalogueItemMark :app="props.app" :label="$t(KIND_WORDS[props.app.kind])" large />
        <div class="flex min-w-0 flex-1 flex-col gap-2">
          <p class="min-w-0 break-words text-xl font-semibold text-highlighted" data-catalogue-name>{{ shownTitle }}</p>
          <p class="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted" data-catalogue-head-line>
            <span class="min-w-0 break-words">{{ appLine(t, props.catalogue, props.app) }}</span>
            <template v-if="!props.app.builtIn">
              <span aria-hidden="true">·</span>
              <span class="tabular-nums" data-catalogue-head-installs>{{ $t("app_catalogue.label.installs_count", { count: props.app.installs.toLocaleString() }) }}</span>
            </template>
          </p>

          <div v-if="shown.description !== '' || shown.machine" class="flex min-w-0 flex-col gap-1" data-catalogue-description>
            <TranslatedText v-if="!shown.own && shown.description !== ''" :text="shown.description" text-class="break-keep text-sm text-default" @shown="described = $event" />
            <p v-else-if="shown.description !== ''" class="break-keep break-words text-sm text-default">{{ shown.description }}</p>
            <p v-if="shown.machine" class="flex items-center gap-1 text-sm text-muted" data-catalogue-machine>
              <UIcon name="i-material-symbols-translate" class="size-4 shrink-0" />
              <span>{{ $t("app_catalogue.label.machine") }}</span>
            </p>
          </div>

          <div v-if="acted" class="flex flex-wrap items-center gap-2" data-catalogue-actions>
            <UButton v-if="props.app.may.install" :label="$t('app_catalogue.action.install')" :loading="busy === 'install'" :disabled="busy !== null" data-catalogue-install @click="void install()" />
            <UButton v-else-if="props.app.may.update" :label="$t('app_catalogue.action.update')" :loading="busy === 'update'" :disabled="busy !== null" data-catalogue-update @click="void update()" />
            <!-- A built-in is never uninstalled: the reader stands it off for themselves, or on again. -->
            <UButton
              v-if="props.app.may.turnOnOwn"
              :color="props.app.on === false ? 'primary' : 'neutral'"
              :variant="props.app.on === false ? 'solid' : 'outline'"
              :label="$t(props.app.on === false ? 'app_catalogue.action.turn_on' : 'app_catalogue.action.turn_off')"
              :loading="busy === 'builtin'"
              :disabled="busy !== null"
              data-catalogue-builtin
              @click="void switchBuiltin()"
            />
            <UDropdownMenu v-if="menu.length > 0" :items="menu" :content="{ align: 'start' }">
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

      <p v-if="refusal !== ''" role="alert" class="text-sm text-error" data-catalogue-refusal>{{ refusal }}</p>

      <!-- The tab row stands against the dialog's edges, its line running from side to side, and holds to the top of
           the dialog's body while a long tab scrolls under it. -->
      <div :class="['sticky -top-4 z-10 -mx-4 h-10 shrink-0 bg-default px-2', TAB_ROW_LINE]">
        <UTabs v-model="tab" :items="tabs" :content="false" color="neutral" variant="link" size="sm" :ui="TAB_ROW_UI" :aria-label="$t('app_catalogue.aria.tabs')" data-catalogue-tabs />
      </div>

      <!-- Its details: the review and the way to a unit's apps tab beside the properties, as the marketplace keeps its
           facts in a column beside the guide. -->
      <div v-if="tab === 'details'" :class="['grid min-w-0 gap-6', detailsMain ? 'sm:grid-cols-[minmax(0,1fr)_16rem]' : '']" data-catalogue-details>
        <div v-if="detailsMain" class="flex min-w-0 flex-col gap-6">
          <!-- A head turns the app on, locks it and recalls it for a unit on the organisation screen's apps tab, like
               every other app: a door to the nearest unit they head on their path. -->
          <SettingsGroup v-if="nearest !== null" :title="$t('app_catalogue.title.unit')" data-catalogue-units>
            <SettingsRow :label="nearest.label" :description="$t('app_catalogue.label.unit_door')">
              <UButton color="neutral" variant="outline" trailing-icon="i-material-symbols-arrow-forward" :label="$t('common.action.open')" :to="unitAddress" data-catalogue-unit-door @click="open = false" />
            </SettingsRow>
          </SettingsGroup>

          <SettingsGroup v-if="reviewShown(props.app)" :title="$t('app_catalogue.label.review')" data-catalogue-review>
            <div class="min-w-0 py-3" data-catalogue-review-text>
              <TranslatedText v-if="props.app.review.state === 'written'" :text="reviewText" kind="document" text-class="break-words text-sm" />
              <p v-else class="whitespace-pre-line break-keep break-words text-sm text-muted">{{ reviewText }}</p>
            </div>
          </SettingsGroup>
        </div>

        <div class="flex min-w-0 flex-col gap-3">
          <p v-if="props.app.registryOrigin?.waiting" class="break-words text-sm text-primary" data-catalogue-registry-update>
            {{ $t("app_catalogue.label.registry_update", { version: props.app.registryOrigin.upstream ?? "" }) }}
          </p>
          <PropertyList :rows="properties" class="min-w-0" data-catalogue-properties />
        </div>
      </div>

      <!-- What it injects into the platform, each point with what it is and what an install puts there. -->
      <CatalogueInjections
        v-else-if="tab === 'injections'"
        :injections="injected"
        :kind="props.app.kind"
        :memories="props.app.memories"
        :server="props.app.server"
        :missing-secret="missingSecret"
      />

      <div v-else-if="tab === 'permissions'" class="min-w-0" data-catalogue-permissions>
        <ul v-if="props.app.kind === 'skill'" class="flex min-w-0 flex-col gap-1 text-sm" data-app-permissions>
          <li class="text-default" data-app-permission="none">{{ $t("app_catalogue.label.skill_permissions") }}</li>
          <li class="break-keep text-muted" data-app-permission="none-note">{{ $t("app_catalogue.label.skill_permissions_note") }}</li>
        </ul>
        <AppPermissionList v-else :permissions="props.app.permissions" :reach="props.catalogue.reach" />
      </div>

      <!-- The other extensions it needs and the platform it needs, kept as its manifest wrote them. -->
      <PropertyList v-else-if="tab === 'requires'" :rows="requirementRows" class="min-w-0" data-catalogue-requires />

      <!-- Every version the catalogue holds, oldest first, each when it was shared: the history an update is weighed
           against. -->
      <SettingsGroup v-else-if="tab === 'versions'" data-catalogue-versions>
        <SettingsRow v-for="one in versionRows" :key="one.version" :label="one.version" :description="one.at" :data-catalogue-version="one.version">
          <span v-if="one.now" class="text-sm text-primary">{{ $t("app_catalogue.label.version_now") }}</span>
        </SettingsRow>
      </SettingsGroup>

      <div v-else-if="tab === 'source'" class="min-w-0" data-catalogue-source>
        <div v-if="source === null" class="flex items-center justify-start">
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
          <!-- The item's own guide, read as it is written rather than as a file listing. -->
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
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";
import { formatStamp } from "bmo-ui/app/domain/time";

import { useConfirm } from "~/domain/confirm";
import { ASKED_ACTS, KIND_ASKS, KIND_WORDS, VERDICT_WORDS, appLine, injectionLines, injections, personName, reviewShown, shownText, sourceBlock, sourceShown } from "~/domain/app-catalogue";
import { permissionText } from "~/domain/app-permissions";
import { useAutoTranslate, useFollowedReading } from "~/domain/text-reading";

import { linkUnit } from "#shared/app-catalogue";

import type { TabsItem } from "@nuxt/ui";
import type { Catalogue, CatalogueApp, CatalogueSource, CatalogueTarget } from "#shared/app-catalogue";

interface Props {
  app: CatalogueApp;
  catalogue: Catalogue;
}

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ changed: [app: CatalogueApp] }>();
const { t, locale } = useI18n();
const confirm = useConfirm();

const busy = ref<string | null>(null);

// The acts the menu holds, which its button spins for while one goes.
const SECONDARY: readonly string[] = ["clone", "uninstall", "approve", "promote", "withdraw", "translate"];
const refusal = ref("");
const source = ref<CatalogueSource | null>(null);

// The item's text as the reader's locale reads it; where it is the maker's in another language, the title follows the
// description's line into the reader's language, or the browser's own reading where there is no description to carry it.
const shown = computed(() => shownText(props.app, locale.value));
const auto = useAutoTranslate();
const described = ref(false);
// A title that stands as it is, a platform app's own name, gives the translator nothing to read.
const followedTitle = useFollowedReading(
  () => (shown.value.titleOwn ? "" : props.app.title),
  () => !shown.value.titleOwn && (shown.value.description === "" ? auto.value : described.value)
);
const shownTitle = computed(() => (shown.value.titleOwn ? shown.value.title : followedTitle.value));

// The secret a remote MCP item reads that the reader's own secret space does not hold.
const missingSecret = computed(() => {
  const held = props.app.server;

  return held?.transport === "remote" && held.secret !== null && !props.catalogue.reach.held.includes(held.secret) ? held.secret : null;
});

// The units the reader heads on their path, by the links the agency names them by.
const units = computed(() => {
  const links = [...new Set([...props.app.may.turnOn, ...props.app.may.recall])];

  return links.flatMap((link) => {
    const id = linkUnit(link);

    return id === null ? [] : [{ value: id, label: props.catalogue.units[String(id)] ?? String(id) }];
  });
});
// The nearest of them, which the door leads to, and the organisation screen's apps tab at it.
const nearest = computed(() => units.value.at(-1) ?? null);
const unitAddress = computed(() => {
  const company = props.catalogue.company;
  const unit = nearest.value === null || String(nearest.value.value) === company ? {} : { unit: String(nearest.value.value) };

  return { path: "/organization", query: { company, ...unit, tab: "apps" } };
});

// Whom a target names, in words.
function targetWord(target: CatalogueTarget): string {
  if ("team" in target) return t("app_catalogue.label.scope_team");
  if ("heads" in target) return t("app_catalogue.label.scope_heads");
  if ("company" in target) return t("app_catalogue.label.scope_company");
  if ("person" in target) return personName(props.catalogue, String(target.person));

  return t("app_catalogue.label.scope_direct");
}

const properties = computed(() => {
  const latest = props.app.versions.at(-1);
  const one = props.app.extension;
  const from = props.app.registryOrigin;

  return [
    { label: t("app_catalogue.label.kind"), value: t(KIND_WORDS[props.app.kind]) },
    // Who stands behind an item: the publisher its manifest names, else the person who made it — a built-in's own
    // service being named by the store rather than as a maker.
    ...(props.app.builtIn ? [] : [{ label: t("app_catalogue.label.maker"), value: personName(props.catalogue, props.app.maker) }]),
    ...(one === null || one.publisher === null ? [] : [{ label: t("app_catalogue.label.publisher"), value: one.publisher }]),
    ...(props.app.builtIn ? [] : [{ label: t("app_catalogue.label.version"), value: props.app.version, mono: true }]),
    ...(latest ? [{ label: t("app_catalogue.label.shared"), value: formatStamp(Math.floor(latest.sharedAt / 1000)) }] : []),
    ...(props.app.targets.length === 0 ? [] : [{ label: t("app_catalogue.label.targets"), value: props.app.targets.map(targetWord).join(", ") }]),
    ...(one?.repository ? [{ label: t("app_catalogue.label.repository"), value: one.repository, mono: true }] : []),
    ...(props.app.origin === null ? [] : [{ label: t("app_catalogue.label.pinned"), value: props.app.origin.commit.slice(0, 12), mono: true }]),
    ...(from === null
      ? []
      : [
          { label: t("app_catalogue.label.registry"), value: `${from.registry} · ${from.publisher}/${from.slug}`, mono: true },
          { label: t("app_catalogue.label.pinned"), value: `${from.version} · ${from.sourceHash.slice(0, 12)}`, mono: true },
          { label: t("app_catalogue.label.verdict"), value: t(VERDICT_WORDS[from.verdict]) }
        ])
  ];
});

// What the item injects into the platform, one entry per point it reaches.
const injected = computed(() => injections({ ...props.app, description: shown.value.description }));

// What the extension needs: other extensions it names and the platform it is written for.
const requirementRows = computed(() => {
  const one = props.app.extension;

  if (one === null) return [];

  return [
    ...(one.dependencies.length === 0 ? [] : [{ label: t("app_catalogue.label.dependencies"), value: one.dependencies.join(", ") }]),
    ...Object.entries(one.engines).map(([engine, range]) => ({ label: engine, value: range }))
  ];
});

// Every version the catalogue holds, oldest first, each with the day it was shared and which one the reader holds.
const versionRows = computed(() =>
  props.app.versions.map((one) => ({
    version: one.version,
    at: formatStamp(Math.floor(one.sharedAt / 1000)),
    now: one.version === props.app.installed?.version
  }))
);

// The item's own guide among its files, shown as a document; the rest stay a listing.
const readme = computed(() => {
  const files = source.value?.files ?? {};

  return Object.entries(files).find(([path]) => path.toLowerCase() === "readme.md")?.[1] ?? null;
});
const otherFiles = computed(() =>
  Object.fromEntries(Object.entries(source.value?.files ?? {}).filter(([path]) => path.toLowerCase() !== "readme.md"))
);

// Whether the head holds any act for the reader.
const acted = computed(() => {
  const may = props.app.may;

  return may.install || may.update || may.turnOnOwn || menu.value.length > 0;
});

// Whether the details tab has more than the properties to show beside them.
const detailsMain = computed(() => nearest.value !== null || reviewShown(props.app));

// The tabs the item has something for: its details and its injections always, the rest where they hold anything.
const tabs = computed<TabsItem[]>(() => [
  { label: t("app_catalogue.label.tab_details"), value: "details" },
  { label: t("app_catalogue.label.injections"), value: "injections", badge: injected.value.length },
  { label: t("app_catalogue.label.tab_permissions"), value: "permissions" },
  ...(requirementRows.value.length > 0 ? [{ label: t("app_catalogue.label.requires"), value: "requires" }] : []),
  ...(props.app.versions.length > 1 ? [{ label: t("app_catalogue.label.versions"), value: "versions" }] : []),
  ...(sourceShown(props.app) ? [{ label: t("app_catalogue.label.source"), value: "source" }] : [])
]);
const tab = ref("details");

// Another item opened in the same dialog opens on its details, its source not yet read.
watch(
  () => props.app.id,
  () => {
    tab.value = "details";
    source.value = null;
  }
);

// The acts beside the install and the update, in a menu of their own: those the agency lets the reader take.
const menu = computed(() => {
  const may = props.app.may;
  const item = (shown: boolean, label: string, icon: string, act: () => void, color?: "error") => (shown ? [{ label, icon, color, onSelect: act }] : []);

  return [
    ...item(may.approve, t("app_catalogue.action.approve"), "i-material-symbols-check-circle-outline", () => void act("approve", { version: props.app.version })),
    ...item(may.clone, t("app_catalogue.action.clone"), "i-material-symbols-content-copy-outline", () => void simple("clone")),
    ...item(may.translate, t("app_catalogue.action.translate"), "i-material-symbols-translate", () => void act("translate")),
    ...item(may.promote && props.app.promotion === null, t("app_catalogue.action.promote"), "i-material-symbols-rocket-launch-outline", () => void simple("promote")),
    ...item(may.uninstall, t("common.action.delete"), "i-material-symbols-delete-outline", () => void simple("uninstall"), "error"),
    ...item(may.withdraw, t("app_catalogue.action.withdraw"), "i-material-symbols-block", () => void simple("withdraw"), "error")
  ];
});

const reviewText = computed(() => {
  if (props.app.review.state === "written") return props.app.review.report ?? "";
  if (props.app.review.state === "failed") return t("app_catalogue.label.review_failed");

  return t("app_catalogue.label.review_pending");
});

// The source of the app's newest version, read once it is asked for.
async function readSource(): Promise<void> {
  busy.value = "source";
  refusal.value = "";

  try {
    source.value = await $fetch<CatalogueSource>(`/api/account/app-catalogue/${props.app.id}/source`, { query: { company: props.catalogue.company } });
  } catch (error) {
    refusal.value = failureText(error, t("app_catalogue.error.source_failed"));
  } finally {
    busy.value = null;
  }
}

// One act on the app, the app as the agency then answers it handed up; a refusal is said in the dialog.
async function act(kind: string, body: Record<string, unknown> = {}, path = kind, method: "POST" | "DELETE" = "POST"): Promise<void> {
  busy.value = kind;
  refusal.value = "";

  try {
    // The company the catalogue was read in, which the console's server hands on for the administrator alone.
    const query = { company: props.catalogue.company };

    emit("changed", await $fetch<CatalogueApp>(`/api/account/app-catalogue/${props.app.id}/${path}`, { method, query, body: method === "POST" ? body : undefined }));
  } catch (error) {
    refusal.value = failureText(error, t("app_catalogue.error.act_failed"));
  } finally {
    busy.value = null;
  }
}

// What an install or an update asks for and what it does, said in the question: an app's and an MCP server's reach,
// and a skill's none; then what it injects at each point, a memory pack's lessons among them.
function asksEffect(effect: string): string {
  const permissions = props.app.kind === "skill" ? t("app_catalogue.label.skill_permissions") : permissionText(t, props.app.permissions, props.catalogue.reach);
  return [t("app_catalogue.label.permissions"), permissions, "", t("app_catalogue.label.injections"), ...injectionLines(t, injected.value, props.app.memories), "", effect].join("\n");
}

async function install(): Promise<void> {
  const asks = KIND_ASKS[props.app.kind];
  const asked = { title: t(asks.install), item: shownTitle.value, effect: asksEffect(t(asks.installEffect)), confirm: t("app_catalogue.action.install") };

  if (await confirm(asked)) await act("install");
}

// A built-in stood off for the reader, or on again: its app's own setting on the delegation chain, which gates its
// screen and withholds its tools the way every other app's switch does.
async function switchBuiltin(): Promise<void> {
  const on = props.app.on === false;
  const asked = {
    title: t(on ? "app_catalogue.title.turn_on" : "app_catalogue.title.turn_off"),
    item: shownTitle.value,
    effect: t(on ? "app_catalogue.message.turn_on_effect" : "app_catalogue.message.turn_off_effect"),
    confirm: t(on ? "app_catalogue.action.turn_on" : "app_catalogue.action.turn_off")
  };

  if (!(await confirm(asked))) return;

  busy.value = "builtin";
  refusal.value = "";

  try {
    emit(
      "changed",
      await $fetch<CatalogueApp>(`/api/account/app-catalogue/builtins/${encodeURIComponent(props.app.name)}`, {
        method: "POST",
        query: { company: props.catalogue.company },
        body: { on }
      })
    );
  } catch (error) {
    refusal.value = failureText(error, t("app_catalogue.error.act_failed"));
  } finally {
    busy.value = null;
  }
}

async function update(): Promise<void> {
  const effect = props.app.permissionsGrown ? t("app_catalogue.message.update_grown") : t("app_catalogue.message.update_effect");
  const asked = { title: t(KIND_ASKS[props.app.kind].update), item: shownTitle.value, effect: asksEffect(effect), confirm: t("app_catalogue.action.update") };

  if (await confirm(asked)) await act("update");
}

// A clone, a delete, a withdrawal and a request to make it a platform app, each asked first.
async function simple(kind: keyof typeof ASKED_ACTS): Promise<void> {
  const asked = ASKED_ACTS[kind];

  if (!(await confirm({ title: t(asked.title), item: shownTitle.value, effect: t(asked.effect), confirm: t(asked.confirm) }))) return;

  if (kind === "uninstall") await act("uninstall", {}, "install", "DELETE");
  else await act(kind);
}
</script>
