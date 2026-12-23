<template>
  <!-- A plugin of the reader's own items shared into their company's marketplace, or its listing edited (docs/web.md,
       「App catalogue」). A share stands in three tabs: what it holds, picked from their apps, MCP servers and skills;
       how it is presented; and whom it is shared with. A new version opens with what the last one held. An edit of the
       listing shows that tab alone and makes no version. -->
  <SettingsDialog v-model:open="open" :title="$t(title)" :description="target === null ? undefined : (target.titles[locale] ?? target.title)" :dirty="dirty">
    <div class="flex min-w-0 flex-col gap-4" data-catalogue-share>
      <ContentSkeleton v-if="catalogue === null && failure === ''" :rows="3" listClass="flex flex-col gap-3" :label="$t('app_catalogue.status.loading')">
        <SkeletonLine width="w-1/3" />
      </ContentSkeleton>

      <FailedRead v-else-if="catalogue === null" :message="failure" :reading="reading" @retry="void read()" />

      <template v-else>
        <div v-if="props.mode === 'share'" :class="['sticky -top-4 z-10 -mx-4 h-10 shrink-0 bg-default px-2', TAB_ROW_LINE]">
          <UTabs v-model="tab" :items="tabs" :content="false" color="neutral" variant="link" size="sm" :ui="TAB_ROW_UI" :aria-label="$t(title)" data-catalogue-share-tabs />
        </div>

        <!-- Every panel stays mounted, so what was typed is kept from tab to tab. -->
        <div v-show="tab === 'contents'" class="flex min-w-0 flex-col gap-2" data-catalogue-share-contents>
          <p v-for="one in readFailures" :key="one" role="alert" class="text-sm text-error">{{ one }}</p>
          <p v-if="unreached" class="break-keep text-sm text-warning" data-catalogue-share-unreached>{{ $t("app_catalogue.message.share_unreached") }}</p>
          <UInput v-if="items.length > SEARCH_ABOVE" v-model="query" icon="i-material-symbols-search" :placeholder="$t('common.placeholder.search')" :aria-label="$t('common.placeholder.search')" />
          <EmptyState v-if="shownItems.length === 0" class="py-3" :text="$t('app_catalogue.label.no_items')" />
          <ul v-else class="flex min-w-0 flex-col divide-y divide-default">
            <li v-for="item in shownItems" :key="item.key" class="flex min-w-0 items-start gap-2 py-2">
              <UCheckbox
                :model-value="picked.includes(item.key)"
                :disabled="busy"
                :label="item.title"
                :description="[$t(KIND_WORDS[item.kind]), item.missing ? $t('app_catalogue.label.item_gone') : item.line].filter(Boolean).join(' · ')"
                class="min-w-0"
                :data-catalogue-share-item="item.key"
                @update:model-value="(on: boolean | 'indeterminate') => pick(item.key, on === true)"
              />
            </li>
          </ul>
        </div>

        <div v-show="tab === 'listing'" class="flex min-w-0 flex-col gap-4" data-catalogue-share-listing>
          <UFormField v-if="props.mode === 'share'" :label="$t('app_catalogue.label.plugin_name')" :help="target === null ? $t('app_catalogue.label.plugin_name_hint') : undefined" :error="nameFault">
            <UInput v-model="name" class="w-full font-mono" autocomplete="off" autocapitalize="off" spellcheck="false" :disabled="target !== null || busy" data-catalogue-share-name />
          </UFormField>
          <UFormField :label="$t(LISTING_WORDS.name)">
            <UInput v-model="form.title" class="w-full" :disabled="busy" data-catalogue-listing-title />
          </UFormField>
          <UFormField :label="$t(LISTING_WORDS.summary)">
            <UInput v-model="form.description" class="w-full" :disabled="busy" data-catalogue-listing-description />
          </UFormField>
          <UFormField :label="$t(LISTING_WORDS.category)">
            <ChoiceSelect v-model="form.category" :items="categoryItems" value-key="value" class="w-full" :disabled="busy" data-catalogue-listing-category />
          </UFormField>
          <UFormField :label="$t(LISTING_WORDS.details)">
            <GrowingTextarea v-model="form.details" class="w-full" :rows="4" :disabled="busy" data-catalogue-listing-details />
          </UFormField>
          <UFormField :label="$t(LISTING_WORDS.icon)" :error="iconRefusal === '' ? undefined : iconRefusal">
            <div class="flex min-w-0 items-center gap-2">
              <CatalogueItemMark :app="iconPreview" :label="$t(LISTING_WORDS.icon)" />
              <span class="flex-1" />
              <UButton v-if="form.svg !== '' || form.iconName !== null" color="neutral" variant="ghost" :label="$t('common.action.delete')" :disabled="busy" data-catalogue-listing-icon-remove @click="removeIcon" />
              <UButton color="neutral" variant="outline" icon="i-material-symbols-upload" :label="$t('app_catalogue.action.choose_icon')" :disabled="busy" @click="chooser?.click()" />
              <input ref="chooser" type="file" accept=".svg,image/svg+xml" hidden :aria-label="$t('app_catalogue.action.choose_icon')" data-catalogue-listing-icon @change="chooseIcon" />
            </div>
          </UFormField>
          <UFormField v-for="key in LINK_KEYS" :key="key" :label="$t(LINK_WORDS[key])" :error="broken.includes(key) ? $t('app_catalogue.message.link_https') : undefined">
            <UInput v-model="form.links[key]" type="url" class="w-full" placeholder="https://" :disabled="busy" :data-catalogue-listing-link="key" />
          </UFormField>
        </div>

        <div v-show="tab === 'targets'" class="flex flex-col gap-3">
          <PickList :model-value="scopes" :items="scopeItems" :label="$t('app_catalogue.label.targets')" :disabled="busy" @update:model-value="(next) => (scopes = next)" />
        </div>
      </template>

      <p v-if="refusal !== ''" role="alert" class="text-sm text-error" data-catalogue-share-refusal>{{ refusal }}</p>
    </div>

    <template #footer="{ close }">
      <MissingLine id="catalogue-share-missing" :lines="missing" />
      <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" :disabled="busy" @click="close" />
      <UButton
        :label="$t(props.mode === 'share' ? 'app_catalogue.action.share' : 'common.action.save')"
        :loading="busy"
        :disabled="catalogue === null || missing.length > 0 || (props.mode === 'listing' && edit === null)"
        :aria-describedby="missing.length > 0 ? 'catalogue-share-missing' : undefined"
        data-catalogue-share-confirm
        @click="void send()"
      />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { SEARCH_ABOVE } from "bmo-ui/app/domain/choices";
import { failureText } from "bmo-ui/app/domain/errors";
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";

import { CATEGORY_WORDS, FILTER_WORDS, KIND_WORDS, LINK_WORDS, LISTING_WORDS } from "~/domain/app-catalogue";
import { ICON_SVG_MOST, LINK_KEYS, badLinks, listingEdit, listingForm, mayShareAnew, openedScopes, ownPlugin, shareTargets } from "~/domain/catalogue-listing";

import { CATALOGUE_CATEGORIES, SHARE_SCOPES, pluginName } from "#shared/app-catalogue";

import type { ListingForm } from "~/domain/catalogue-listing";
import type { Catalogue, CatalogueApp, CataloguePartRef, ShareScope } from "#shared/app-catalogue";
import type { PersonalApps } from "#shared/personal-apps";
import type { PersonalSkills } from "#shared/personal-skills";

interface Props {
  mode?: "share" | "listing";
  // The plugin a new version or a listing edit is of; none for a new plugin.
  appId?: string | null;
  // The item the share was asked from, picked as it opens.
  preselect?: CataloguePartRef | null;
  // The company whose marketplace the reader is in, which an administrator names.
  company?: string | null;
}

interface Item {
  key: string;
  kind: CataloguePartRef["kind"];
  name: string;
  title: string;
  line: string;
  missing: boolean;
}

const props = withDefaults(defineProps<Props>(), { mode: "share", appId: null, preselect: null, company: null });
const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ shared: [app: CatalogueApp] }>();
const { t, locale } = useI18n();

const catalogue = ref<Catalogue | null>(null);
const target = ref<CatalogueApp | null>(null);
const apps = ref<PersonalApps | null>(null);
const skills = ref<PersonalSkills | null>(null);
const readFailures = ref<string[]>([]);
const failure = ref("");
const reading = ref(false);
const busy = ref(false);
const refusal = ref("");
const iconRefusal = ref("");
const tab = ref("contents");
const query = ref("");
const name = ref("");
const picked = ref<string[]>([]);
const scopes = ref<ShareScope[]>([]);
const form = ref<ListingForm>(listingForm(null, locale.value));
// What the fields opened with, which what is sent and whether closing asks are read against.
const opened = ref<{ form: ListingForm; said: string } | null>(null);
const chooser = useTemplateRef<HTMLInputElement>("chooser");

const title = computed(() => {
  if (props.mode === "listing") return "app_catalogue.title.edit_listing";

  return target.value === null ? "app_catalogue.title.share" : "app_catalogue.title.share_version";
});
const tabs = computed(() => [
  { label: t("app_catalogue.label.tab_contents"), value: "contents" },
  { label: t("app_catalogue.label.tab_listing"), value: "listing" },
  { label: t("app_catalogue.label.targets"), value: "targets" }
]);
// A plugin's texts are edited in the language they were written in, a new one's in the reader's.
const language = computed(() => target.value?.language ?? locale.value);

const keyOf = (kind: string, one: string) => `${kind}:${one}`;

// The reader's own items, and after them what was picked but is not among them, kept in view so it can be taken off.
const items = computed<Item[]>(() => {
  // A copy installed from a plugin on the reader's PC is not theirs to share.
  const copies = new Set((catalogue.value?.apps ?? []).flatMap((app) => (app.installed === null ? [] : app.parts.filter((part) => part.kind !== "skill").map((part) => part.name))));
  const own: Item[] = [
    ...(apps.value?.items ?? []).filter((one) => !copies.has(one.name)).map((one) => ({
      key: keyOf(one.kind, one.name),
      kind: one.kind,
      name: one.name,
      title: one.entries[0]?.title ?? one.name,
      line: one.entries[0]?.description ?? "",
      missing: false
    })),
    ...(skills.value?.skills ?? [])
      .filter((one) => one.origin === "own")
      .map((one) => ({ key: keyOf("skill", one.name), kind: "skill" as const, name: one.name, title: one.titles[locale.value] ?? one.title ?? one.name, line: one.summaries[locale.value] ?? one.summary ?? one.description, missing: false }))
  ];
  const held = new Set(own.map((one) => one.key));
  const gone = picked.value
    .filter((key) => !held.has(key))
    .map((key) => {
      const [kind, ...rest] = key.split(":");
      const one = rest.join(":");

      // Nothing is said of an item whose list was not read.
      return { key, kind: kind as Item["kind"], name: one, title: one, line: "", missing: (kind === "skill" ? skills.value : apps.value) !== null };
    });

  return [...own, ...gone];
});
const shownItems = computed(() => {
  const words = query.value.trim().toLowerCase();

  return items.value.filter((one) => words === "" || [one.name, one.title, one.line].some((text) => text.toLowerCase().includes(words)));
});
// An app and an MCP server are read off the reader's PC as they are shared.
const unreached = computed(() => apps.value?.reached === false && picked.value.some((key) => !key.startsWith("skill:")));

const categoryItems = computed(() => [...CATALOGUE_CATEGORIES, "other" as const].map((value) => ({ value, label: t(CATEGORY_WORDS[value]) })));
const iconPreview = computed(() => ({ kind: "plugin" as const, extension: null, listing: { ...(target.value?.listing ?? EMPTY_LISTING), icon: { svg: form.value.svg === "" ? null : form.value.svg, name: form.value.iconName } } }));
const EMPTY_LISTING = { category: null, details: {}, icon: null, links: { documentation: null, support: null, website: null, privacy: null }, developer: null };

const broken = computed(() => badLinks(form.value));
const edit = computed(() => (opened.value === null ? null : listingEdit(opened.value.form, form.value, language.value)));
const scopeItems = computed(() => SHARE_SCOPES.map((scope) => ({ value: scope, label: t(FILTER_WORDS[scope]), disabled: catalogue.value?.ceiling.includes(scope) !== true })));
const targets = computed(() => shareTargets(scopes.value, catalogue.value?.ceiling ?? [], target.value?.targets ?? []));

const nameFault = computed(() => {
  if (target.value !== null || name.value === "") return undefined;
  if (!pluginName(name.value)) return t("app_catalogue.message.plugin_name_shape");

  return catalogue.value !== null && ownPlugin(catalogue.value, name.value) !== null ? t("app_catalogue.message.plugin_name_taken") : undefined;
});

// What the send still waits for, a line each.
const missing = computed<string[]>(() => {
  if (catalogue.value === null || busy.value) return [];

  const links = broken.value.length > 0 ? [t("app_catalogue.message.link_https")] : [];

  if (props.mode === "listing") return links;

  return [
    ...(picked.value.length === 0 ? [t("app_catalogue.message.missing_parts")] : []),
    ...(name.value === "" || nameFault.value !== undefined ? [t("app_catalogue.message.missing_name")] : []),
    ...links,
    ...(targets.value.length === 0 ? [t("app_catalogue.message.missing_targets")] : [])
  ];
});

const said = () => JSON.stringify([name.value, picked.value.toSorted(), scopes.value.toSorted(), form.value]);
const dirty = computed(() => opened.value !== null && opened.value.said !== said());

const scope = () => (props.company === null ? {} : { company: props.company });

// One of the reader's own lists, its failure said beside the other's items rather than instead of them.
async function listed<T>(path: string, fallback: string): Promise<T | null> {
  try {
    return await $fetch<T>(path);
  } catch (error) {
    readFailures.value = [...readFailures.value, failureText(error, fallback)];

    return null;
  }
}

// The marketplace as the reader sees it, and their own items, then the fields filled from the plugin being shared anew.
async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";
  readFailures.value = [];
  opened.value = null;
  refusal.value = "";
  iconRefusal.value = "";
  query.value = "";

  try {
    const read = await $fetch<Catalogue>("/api/account/app-catalogue", { query: scope() });

    if (props.mode === "share") {
      [apps.value, skills.value] = await Promise.all([
        listed<PersonalApps>("/api/account/personal-apps", t("personal_apps.error.read_failed")),
        listed<PersonalSkills>("/api/account/personal-skills", t("skills.error.read_failed"))
      ]);
    }

    fill(read);
  } catch (error) {
    catalogue.value = null;
    failure.value = failureText(error, t("app_catalogue.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

function fill(read: Catalogue): void {
  const asked = props.preselect;
  const own = asked === null ? null : ownPlugin(read, asked.name);
  const found = props.appId === null ? (own !== null && mayShareAnew(read, own) ? own : null) : (read.apps.find((one) => one.id === props.appId) ?? null);
  const held = found?.parts.flatMap((part) => (part.kind === "app" || part.kind === "mcp" || part.kind === "skill" ? [keyOf(part.kind, part.name)] : [])) ?? [];

  catalogue.value = read;
  target.value = found;
  tab.value = props.mode === "listing" ? "listing" : "contents";
  name.value = found?.name ?? asked?.name ?? "";
  picked.value = [...new Set([...held, ...(asked === null ? [] : [keyOf(asked.kind, asked.name)])])];
  scopes.value = openedScopes(found, read.ceiling);
  form.value = listingForm(found, language.value);
  opened.value = { form: listingForm(found, language.value), said: said() };
}

watch(open, (now) => void (now ? read() : undefined), { immediate: true });

function pick(key: string, on: boolean): void {
  picked.value = on ? [...new Set([...picked.value, key])] : picked.value.filter((one) => one !== key);
}

function removeIcon(): void {
  form.value.svg = "";
  form.value.iconName = null;
  iconRefusal.value = "";
}

async function chooseIcon(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];

  input.value = "";

  if (file === undefined) return;

  if (file.size > ICON_SVG_MOST) {
    iconRefusal.value = t("app_catalogue.message.icon_too_big");

    return;
  }

  iconRefusal.value = "";
  form.value.svg = await file.text();
}

function sharing(): Promise<CatalogueApp> {
  const parts = picked.value.map((key) => {
    const [kind, ...rest] = key.split(":");

    return { kind: kind as CataloguePartRef["kind"], name: rest.join(":") };
  });
  const listing = edit.value ?? undefined;

  return $fetch<CatalogueApp>("/api/account/app-catalogue", { method: "POST", body: { name: name.value, parts, targets: targets.value, listing, language: language.value } });
}

async function send(): Promise<void> {
  busy.value = true;
  refusal.value = "";

  try {
    const sent =
      props.mode === "share"
        ? await sharing()
        : await $fetch<CatalogueApp>(`/api/account/app-catalogue/${props.appId}/listing`, { method: "POST", query: scope(), body: edit.value ?? {} });

    opened.value = null;
    emit("shared", sent);
    open.value = false;
  } catch (error) {
    refusal.value = failureText(error, t(props.mode === "share" ? "app_catalogue.error.share_failed" : "app_catalogue.error.act_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
