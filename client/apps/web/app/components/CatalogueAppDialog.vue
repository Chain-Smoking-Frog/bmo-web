<template>
  <!-- One shared item's details (docs/web.md, 「App catalogue」): what it is and who made it, what it asks for — an
       app's and an MCP server's reach, a skill's none — how an MCP server connects, its review report and its source,
       and what the reader may do with it — install, update, delete and clone their copy, withdraw it, approve it, fill
       its other languages and put it forward as a platform app, and for a head the way to the unit's apps tab. Every
       act that changes what the reader holds is asked first. A review with nothing to say and a source with no version
       to read, as a built-in's, stand not at all. Its text stands in the reader's language where the item
       carries it, else read through the translator on view, its title following its description's line. -->
  <SettingsDialog v-model:open="open" :title="shownTitle" wide>
    <div class="flex flex-col gap-6" :data-catalogue-dialog="props.app.kind">
      <div v-if="shown.description !== '' || shown.machine" class="flex min-w-0 flex-col gap-1" data-catalogue-description>
        <TranslatedText v-if="!shown.own && shown.description !== ''" :text="shown.description" text-class="break-keep text-sm text-default" @shown="described = $event" />
        <p v-else-if="shown.description !== ''" class="break-keep break-words text-sm text-default">{{ shown.description }}</p>
        <p v-if="shown.machine" class="flex items-center gap-1 text-sm text-muted" data-catalogue-machine>
          <UIcon name="i-material-symbols-translate" class="size-4 shrink-0" />
          <span>{{ $t("app_catalogue.label.machine") }}</span>
        </p>
      </div>

      <div class="flex items-start justify-between gap-4">
        <PropertyList :rows="properties" class="min-w-0 flex-1" data-catalogue-properties />
        <UDropdownMenu v-if="menu.length > 0" :items="menu" :content="{ align: 'end' }">
          <UTooltip :text="$t('common.aria.menu_of', { name: shownTitle })">
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-material-symbols-more-vert"
              :loading="busy !== null && SECONDARY.includes(busy)"
              :aria-label="$t('common.aria.menu_of', { name: shownTitle })"
              data-catalogue-menu
            />
          </UTooltip>
        </UDropdownMenu>
      </div>

      <p v-if="refusal !== ''" role="alert" class="text-sm text-error" data-catalogue-refusal>{{ refusal }}</p>

      <!-- A head turns the app on, locks it and recalls it for a unit on the organisation screen's apps tab, like every
           other app: a door to the nearest unit they head on their path. -->
      <SettingsGroup v-if="nearest !== null" :title="$t('app_catalogue.title.unit')" data-catalogue-units>
        <SettingsRow :label="nearest.label" :description="$t('app_catalogue.label.unit_door')">
          <UButton color="neutral" variant="outline" trailing-icon="i-material-symbols-arrow-forward" :label="$t('common.action.open')" :to="unitAddress" data-catalogue-unit-door @click="open = false" />
        </SettingsRow>
      </SettingsGroup>

      <!-- How an MCP server connects: an address the reader's agents reach with the secret their own secret space holds
           by its name, or a program run on the reader's PC. -->
      <SettingsGroup v-if="props.app.kind === 'mcp'" :title="$t('app_catalogue.label.connection')" data-catalogue-connection>
        <p v-if="props.app.server === null" class="py-3 text-sm text-muted" data-catalogue-connection-none>{{ $t("app_catalogue.label.connection_unread") }}</p>
        <PropertyList v-else :rows="connectionRows" class="py-3" />
        <p v-if="missingSecret !== null" class="pb-3 text-sm text-warning" data-catalogue-connection-missing>
          {{ $t("app_permissions.label.secrets_missing") }}
          <span class="ms-1 font-mono">{{ missingSecret }}</span>
        </p>
      </SettingsGroup>

      <SettingsGroup :title="$t('app_catalogue.label.permissions')" data-catalogue-permissions>
        <ul v-if="props.app.kind === 'skill'" class="flex min-w-0 flex-col gap-1 py-3 text-sm" data-app-permissions>
          <li class="text-default" data-app-permission="none">{{ $t("app_catalogue.label.skill_permissions") }}</li>
          <li class="break-keep text-muted" data-app-permission="none-note">{{ $t("app_catalogue.label.skill_permissions_note") }}</li>
        </ul>
        <AppPermissionList v-else :permissions="props.app.permissions" :reach="props.catalogue.reach" class="py-3" />
      </SettingsGroup>

      <!-- The newest version's memory pack: the lessons a copy leaves in the brain of every agent its holder owns, read
           as the maker wrote them, through the translator where they are in another language, as the review is. -->
      <SettingsGroup v-if="props.app.memories.length > 0" :title="$t('app_catalogue.label.memories')" data-catalogue-memories>
        <div class="flex min-w-0 flex-col gap-1 py-3">
          <TranslatedText :text="memoriesText" kind="document" text-class="break-words text-sm" data-catalogue-memories-text />
          <p class="break-keep text-sm text-muted" data-catalogue-memories-note>{{ $t("app_catalogue.label.memories_note") }}</p>
        </div>
      </SettingsGroup>

      <!-- What the item puts into the platform, by the point it reaches: the list a reader confirms an install
           against, and the way a built-in service says where it reaches. -->
      <SettingsGroup v-if="contributionRows.length > 0" :title="$t('app_catalogue.label.contributions')" data-catalogue-contributions>
        <SettingsRow v-for="one in contributionRows" :key="one.point" :label="$t(pointWord(one.point))" :data-catalogue-contribution="one.point">
          <span class="min-w-0 break-words text-sm text-muted">{{ one.said }}</span>
        </SettingsRow>
      </SettingsGroup>

      <!-- The other extensions it needs and the platform it needs, kept as its manifest wrote them. -->
      <SettingsGroup v-if="requirementRows.length > 0" :title="$t('app_catalogue.label.requires')" data-catalogue-requires>
        <SettingsRow v-for="one in requirementRows" :key="one.label" :label="one.label">
          <span class="min-w-0 break-words font-mono text-sm text-muted">{{ one.value }}</span>
        </SettingsRow>
      </SettingsGroup>

      <!-- Every version the catalogue holds, newest last, each when it was shared: the history of an item a reader
           weighs an update against. -->
      <SettingsGroup v-if="props.app.versions.length > 1" :title="$t('app_catalogue.label.versions')" data-catalogue-versions>
        <SettingsRow v-for="one in versionRows" :key="one.version" :label="one.version" :description="one.at" :data-catalogue-version="one.version">
          <span v-if="one.now" class="text-sm text-primary">{{ $t("app_catalogue.label.version_now") }}</span>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup v-if="reviewShown(props.app)" :title="$t('app_catalogue.label.review')" data-catalogue-review>
        <div class="min-w-0 py-3" data-catalogue-review-text>
          <TranslatedText v-if="props.app.review.state === 'written'" :text="reviewText" kind="document" text-class="break-words text-sm" />
          <p v-else class="whitespace-pre-line break-keep break-words text-sm text-muted">{{ reviewText }}</p>
        </div>
      </SettingsGroup>

      <SettingsGroup v-if="sourceShown(props.app)" :title="$t('app_catalogue.label.source')" data-catalogue-source>
        <div v-if="source === null" class="flex items-center justify-start py-3">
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
        <div v-else class="flex min-w-0 flex-col gap-4 py-3">
          <!-- The item's own guide, read as it is written rather than as a file listing. -->
          <div v-if="readme !== null" class="flex min-w-0 flex-col gap-2" data-catalogue-readme>
            <MarkdownText :text="readme" kind="document" class="min-w-0" />
          </div>
          <div v-for="(text, path) in otherFiles" :key="path" class="flex min-w-0 flex-col gap-2" :data-catalogue-file="path">
            <span class="font-mono text-sm text-highlighted">{{ path }}</span>
            <MarkdownText :text="sourceBlock(String(path), text)" class="min-w-0 overflow-x-auto" />
          </div>
        </div>
      </SettingsGroup>
    </div>

    <template v-if="props.app.may.install || props.app.may.update || props.app.may.turnOnOwn" #footer>
      <UButton v-if="props.app.may.install" :label="$t('app_catalogue.action.install')" :loading="busy === 'install'" :disabled="busy !== null" data-catalogue-install @click="void install()" />
      <UButton v-else-if="props.app.may.update" :label="$t('app_catalogue.action.update')" :loading="busy === 'update'" :disabled="busy !== null" data-catalogue-update @click="void update()" />
      <!-- A built-in is never uninstalled: the reader stands it off for themselves, or on again. -->
      <UButton
        v-if="props.app.may.turnOnOwn"
        :color="props.app.on === false ? 'neutral' : 'error'"
        :variant="props.app.may.update || props.app.may.install ? 'outline' : 'subtle'"
        :label="$t(props.app.on === false ? 'app_catalogue.action.turn_on' : 'app_catalogue.action.turn_off')"
        :loading="busy === 'builtin'"
        :disabled="busy !== null"
        data-catalogue-builtin
        @click="void switchBuiltin()"
      />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp } from "bmo-ui/app/domain/time";

import { useConfirm } from "~/domain/confirm";
import { ASKED_ACTS, KIND_ASKS, KIND_WORDS, contributionLines, lessonsText, personName, pointWord, reviewShown, shownText, sourceBlock, sourceShown } from "~/domain/app-catalogue";
import { permissionText } from "~/domain/app-permissions";
import { useAutoTranslate, useFollowedReading } from "~/domain/text-reading";

import { linkUnit } from "#shared/app-catalogue";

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

const AUTH_WORDS: Readonly<Record<"none" | "bearer" | "header", string>> = {
  none: "app_catalogue.label.auth_none",
  bearer: "app_catalogue.label.auth_bearer",
  header: "app_catalogue.label.auth_header"
};

// How an MCP item connects, as the agency read it off its newest version.
const connectionRows = computed(() => {
  const held = props.app.server;

  if (held === null) return [];
  if (held.transport === "local") {
    return [
      { label: t("app_catalogue.label.transport"), value: t("app_catalogue.label.transport_local") },
      { label: t("app_catalogue.label.command"), value: held.command.join(" "), mono: true }
    ];
  }

  return [
    { label: t("app_catalogue.label.transport"), value: t("app_catalogue.label.transport_remote") },
    { label: t("app_catalogue.label.address"), value: held.url, mono: true },
    { label: t("app_catalogue.label.auth"), value: t(AUTH_WORDS[held.auth], { header: held.header ?? "" }) },
    ...(held.secret === null ? [] : [{ label: t("app_catalogue.label.secret"), value: held.secret, mono: true }])
  ];
});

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

  return [
    { label: t("app_catalogue.label.kind"), value: t(KIND_WORDS[props.app.kind]) },
    // Who stands behind an item: the publisher its manifest names, else the person who made it — a built-in's own
    // service being named by the store rather than as a maker.
    ...(props.app.builtIn ? [] : [{ label: t("app_catalogue.label.maker"), value: personName(props.catalogue, props.app.maker) }]),
    ...(one === null || one.publisher === null ? [] : [{ label: t("app_catalogue.label.publisher"), value: one.publisher }]),
    ...(props.app.builtIn ? [] : [{ label: t("app_catalogue.label.version"), value: props.app.version, mono: true }]),
    ...(latest ? [{ label: t("app_catalogue.label.shared"), value: formatStamp(Math.floor(latest.sharedAt / 1000)) }] : []),
    ...(props.app.builtIn ? [] : [{ label: t("app_catalogue.label.installs"), value: t("app_catalogue.label.installs_count", { count: props.app.installs.toLocaleString() }) }]),
    ...(props.app.targets.length === 0 ? [] : [{ label: t("app_catalogue.label.targets"), value: props.app.targets.map(targetWord).join(", ") }]),
    ...(one?.repository ? [{ label: t("app_catalogue.label.repository"), value: one.repository, mono: true }] : []),
    ...(props.app.origin === null ? [] : [{ label: t("app_catalogue.label.pinned"), value: props.app.origin.commit.slice(0, 12), mono: true }])
  ];
});

// What the item contributes, one row per point it names.
const contributionRows = computed(() => contributionLines(props.app.extension?.contributes ?? {}));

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

// The memory pack as one markdown list, each lesson its instruction with the situation that calls for it under it.
const memoriesText = computed(() => lessonsText(props.app.memories));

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
// and a skill's none; then the lessons its memory pack leaves, where it carries one.
function asksEffect(effect: string): string {
  const permissions = props.app.kind === "skill" ? t("app_catalogue.label.skill_permissions") : permissionText(t, props.app.permissions, props.catalogue.reach);
  const lessons = props.app.memories.length === 0 ? [] : ["", t("app_catalogue.label.memories"), ...props.app.memories.map((lesson) => lesson.text)];
  const places = contributionLines(props.app.extension?.contributes ?? {});
  const contributed = places.length === 0 ? [] : ["", t("app_catalogue.label.contributions"), ...places.map((one) => `${t(pointWord(one.point))}: ${one.said}`)];

  return [t("app_catalogue.label.permissions"), permissions, ...contributed, ...lessons, "", effect].join("\n");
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
