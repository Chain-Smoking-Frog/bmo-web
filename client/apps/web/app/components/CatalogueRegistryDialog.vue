<template>
  <!-- A skill installed from an outside registry (docs/web.md, 「App catalogue」, its registry install): the registry
       is searched, a skill is read and shown with the version, the source hash and the registry's verdict it would
       be pinned to, and only then installed, in the reader's own name and aimed at them alone. -->
  <SettingsDialog v-model:open="open" :title="$t('app_catalogue.title.install_from_registry')" :dirty="pick !== null">
    <div class="flex flex-col gap-4" data-catalogue-registry-form>
      <FailedRead v-if="registries === null && failure !== ''" :message="failure" :reading="reading" @retry="void start()" />
      <ContentSkeleton v-else-if="registries === null" :rows="3" listClass="flex flex-col gap-3" :label="$t('app_catalogue.status.registry_loading')">
        <SkeletonLine width="w-2/3" />
      </ContentSkeleton>
      <EmptyState v-else-if="registries.length === 0" :text="$t('app_catalogue.label.registries_none')" data-catalogue-registry-none />

      <template v-else-if="pick === null">
        <form class="flex flex-col gap-2 sm:flex-row" @submit.prevent="void search()">
          <ChoiceSelect
            v-model="registry"
            :items="registryItems"
            value-key="value"
            class="min-w-0 sm:w-40"
            :aria-label="$t('app_catalogue.label.registry')"
            data-catalogue-registry-choice
            @update:model-value="void search()"
          />
          <UInput
            v-model="query"
            icon="i-material-symbols-search"
            enterkeyhint="search"
            class="min-w-0 sm:flex-1"
            :placeholder="$t('app_catalogue.placeholder.registry_search')"
            :aria-label="$t('app_catalogue.placeholder.registry_search')"
            data-catalogue-registry-query
          />
          <UButton type="submit" color="neutral" variant="outline" class="justify-center" :label="$t('app_catalogue.action.search')" :loading="reading && hits === null" data-catalogue-registry-search />
        </form>

        <ContentSkeleton v-if="hits === null && failure === ''" :rows="3" listClass="flex flex-col divide-y divide-default" :label="$t('app_catalogue.status.registry_loading')">
          <div class="flex flex-col gap-1 py-3">
            <SkeletonLine width="w-1/3" />
            <SkeletonLine width="w-2/3" />
          </div>
        </ContentSkeleton>
        <FailedRead v-else-if="hits === null" :message="failure" :reading="reading" @retry="void search()" />
        <EmptyState v-else-if="hits.length === 0" :text="$t('app_catalogue.label.hits_none')" data-catalogue-registry-empty />

        <ul v-else class="flex flex-col divide-y divide-default">
          <li v-for="hit in hits" :key="`${hit.publisher}/${hit.slug}`" class="flex min-w-0 items-center gap-2">
            <button
              type="button"
              class="flex min-w-0 flex-1 flex-col rounded-md px-2 py-3 text-start hover:bg-elevated/50 active:bg-elevated focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
              :data-catalogue-registry-hit="`${hit.publisher}/${hit.slug}`"
              @click="void read(hit)"
            >
              <span class="truncate text-sm text-highlighted">{{ hit.title }}</span>
              <span class="truncate text-sm text-muted">{{ [`${hit.publisher}/${hit.slug}`, hit.version ?? ""].filter((part) => part !== "").join(" · ") }}</span>
              <span class="truncate text-sm text-muted">{{ hit.summary }}</span>
            </button>
            <UButton
              :to="hit.page"
              target="_blank"
              rel="noopener noreferrer"
              color="neutral"
              variant="ghost"
              icon="i-material-symbols-open-in-new"
              :aria-label="$t('app_catalogue.action.registry_page')"
              data-catalogue-registry-hit-page
            />
          </li>
        </ul>

        <p v-if="hits !== null && failure !== ''" role="alert" class="text-sm text-error">{{ failure }}</p>
        <UButton
          v-if="hits !== null && cursor !== null"
          color="neutral"
          variant="ghost"
          class="self-center"
          :label="$t('app_catalogue.action.more')"
          :loading="reading"
          :disabled="reading"
          data-catalogue-registry-more
          @click="void more()"
        />
      </template>

      <template v-else>
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          class="self-start"
          icon="i-material-symbols-arrow-back"
          :label="$t('app_catalogue.action.back_to_list')"
          :disabled="installing"
          data-catalogue-registry-back
          @click="back"
        />

        <ContentSkeleton v-if="preview === null && failure === ''" :rows="4" listClass="flex flex-col gap-3" :label="$t('app_catalogue.status.registry_loading')">
          <SkeletonLine width="w-1/2" />
        </ContentSkeleton>
        <FailedRead v-else-if="preview === null" :message="failure" :reading="reading" @retry="void read(pick)" />

        <CataloguePreviewItem v-else :preview="preview" data-catalogue-registry-preview>
          <dt class="text-muted">{{ $t("app_catalogue.label.registry") }}</dt>
          <dd class="min-w-0 break-all">
            <ULink :to="preview.page" target="_blank" rel="noopener noreferrer" class="underline" data-catalogue-registry-page>
              {{ titleOf(preview.registry) }} · {{ preview.publisher }}/{{ preview.slug }}
            </ULink>
          </dd>
          <dt class="text-muted">{{ $t("app_catalogue.label.version") }}</dt>
          <dd class="min-w-0 break-all font-mono">{{ preview.version }}</dd>
          <dt class="text-muted">{{ $t("app_catalogue.label.source_hash") }}</dt>
          <dd class="font-mono" data-catalogue-registry-hash>{{ preview.sourceHash.slice(0, 12) }}</dd>
          <dt class="text-muted">{{ $t("app_catalogue.label.files") }}</dt>
          <dd class="tabular-nums">{{ preview.fileCount.toLocaleString() }}</dd>
          <dt class="text-muted">{{ $t("app_catalogue.label.verdict") }}</dt>
          <dd class="flex min-w-0 flex-col items-start gap-1">
            <ULink :to="preview.verdict.page" target="_blank" rel="noopener noreferrer" data-catalogue-registry-verdict-page>
              <UBadge
                :color="VERDICT_COLOURS[preview.verdict.state]"
                variant="subtle"
                size="sm"
                :label="$t(VERDICT_WORDS[preview.verdict.state])"
                data-catalogue-registry-verdict
              />
            </ULink>
            <span v-if="preview.verdict.summary !== ''" class="break-words text-muted">{{ preview.verdict.summary }}</span>
          </dd>
        </CataloguePreviewItem>
      </template>

      <p v-if="installing" role="status" class="text-sm text-muted">{{ $t("app_catalogue.label.review_pending") }}</p>
      <p v-if="refusal !== ''" role="alert" class="text-sm text-error" data-catalogue-registry-refusal>{{ refusal }}</p>
    </div>

    <template #footer="{ close }">
      <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" :disabled="installing" @click="close" />
      <UButton
        :label="$t('app_catalogue.action.install')"
        :loading="installing"
        :disabled="preview === null || preview.verdict.state === 'malicious' || installing"
        data-catalogue-registry-install
        @click="void install()"
      />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { VERDICT_COLOURS, VERDICT_WORDS, injectionLines, previewInjections, previewText } from "~/domain/app-catalogue";
import { useConfirm } from "~/domain/confirm";

import type { CatalogueApp, CatalogueRegistry, CatalogueRegistryHit, CatalogueRegistryHits, CatalogueRegistryPreview } from "#shared/app-catalogue";

interface Props {
  // The company whose store the reader is in, which an administrator names.
  company?: string | null;
}

const props = withDefaults(defineProps<Props>(), { company: null });
const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ installed: [app: CatalogueApp] }>();
const { t, locale } = useI18n();
const confirm = useConfirm();

const registries = ref<CatalogueRegistry[] | null>(null);
const registry = ref("");
const query = ref("");
// The words the list on screen was searched for, which its next page is asked for by.
const searched = ref("");
const hits = ref<CatalogueRegistryHit[] | null>(null);
const cursor = ref<string | null>(null);
const pick = ref<CatalogueRegistryHit | null>(null);
const preview = ref<CatalogueRegistryPreview | null>(null);
const failure = ref("");
const refusal = ref("");
const reading = ref(false);
const installing = ref(false);
// Each read takes a number, and an answer a later read has passed is dropped.
let asked = 0;

const scope = computed(() => (props.company === null ? {} : { company: props.company }));
const registryItems = computed(() => (registries.value ?? []).map((one) => ({ value: one.id, label: one.title })));
const titleOf = (id: string): string => registries.value?.find((one) => one.id === id)?.title ?? id;
const path = (rest: string): string => `/api/account/app-catalogue/registries/${encodeURIComponent(registry.value)}/${rest}`;

watch(open, (standing) => {
  if (!standing || installing.value) return;

  registries.value = null;
  query.value = "";
  pick.value = null;
  preview.value = null;
  refusal.value = "";
  void start();
});

// One read of the dialog, its failure said by the pack's sentence; nothing where a later read has begun.
async function reads<T>(run: () => Promise<T>, fallback: string, take: (answer: T) => void): Promise<void> {
  const mine = ++asked;

  reading.value = true;
  failure.value = "";

  try {
    const answer = await run();

    if (mine === asked) take(answer);
  } catch (caught) {
    if (mine === asked) failure.value = failureText(caught, t(fallback));
  } finally {
    if (mine === asked) reading.value = false;
  }
}

async function start(): Promise<void> {
  await reads(
    () => $fetch<CatalogueRegistry[]>("/api/account/app-catalogue/registries", { query: scope.value }),
    "app_catalogue.error.registry_failed",
    (answer) => {
      registries.value = answer;
      registry.value = answer[0]?.id ?? "";
      if (registry.value !== "") void search();
    }
  );
}

function page(at: string | null): Promise<CatalogueRegistryHits> {
  return $fetch<CatalogueRegistryHits>(path("search"), { query: { ...scope.value, q: searched.value, ...(at === null ? {} : { cursor: at }) } });
}

async function search(): Promise<void> {
  searched.value = query.value.trim();
  hits.value = null;
  cursor.value = null;
  refusal.value = "";

  await reads(() => page(null), "app_catalogue.error.registry_failed", (answer) => {
    hits.value = answer.items;
    cursor.value = answer.nextCursor;
  });
}

async function more(): Promise<void> {
  const at = cursor.value;

  if (at === null) return;

  await reads(() => page(at), "app_catalogue.error.registry_failed", (answer) => {
    hits.value = [...(hits.value ?? []), ...answer.items];
    cursor.value = answer.nextCursor;
  });
}

async function read(hit: CatalogueRegistryHit): Promise<void> {
  pick.value = hit;
  preview.value = null;
  refusal.value = "";

  await reads(
    () => $fetch<CatalogueRegistryPreview>(path("preview"), { method: "POST", query: scope.value, body: { publisher: hit.publisher, slug: hit.slug } }),
    "app_catalogue.error.registry_failed",
    (answer) => (preview.value = answer)
  );
}

// Back to the list as it stood; a preview still on its way is dropped.
function back(): void {
  asked += 1;
  reading.value = false;
  failure.value = "";
  refusal.value = "";
  pick.value = null;
  preview.value = null;
}

async function install(): Promise<void> {
  const one = preview.value;

  if (one === null) return;

  const agreed = await confirm({
    title: t("app_catalogue.title.install_skill"),
    item: previewText(one.title, locale.value) || one.name,
    effect: `${t("app_catalogue.message.install_registry_effect")}\n${injectionLines(t, previewInjections(one, locale.value)).join("\n")}`,
    confirm: t("app_catalogue.action.install")
  });

  if (!agreed) return;

  installing.value = true;
  refusal.value = "";

  try {
    const installed = await $fetch<CatalogueApp>(path("install"), {
      method: "POST",
      query: scope.value,
      body: { publisher: one.publisher, slug: one.slug, version: one.version, sourceHash: one.sourceHash, language: locale.value }
    });

    emit("installed", installed);
    open.value = false;
  } catch (caught) {
    refusal.value = failureText(caught, t("app_catalogue.error.act_failed"));
  } finally {
    installing.value = false;
  }
}
</script>
