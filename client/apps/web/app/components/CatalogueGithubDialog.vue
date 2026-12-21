<template>
  <!-- An item installed from a GitHub repository (docs/web.md, 「App catalogue」, its repository install): the address
       is read first and the item shown whole — its mark, its publisher, what it injects and asks for, the commit
       it would be pinned to and its README — and only then installed, in the reader's own name and aimed at them
       alone. -->
  <SettingsDialog v-model:open="open" :title="$t('app_catalogue.title.install_from_github')" :dirty="dirty">
    <div class="flex flex-col gap-4" data-catalogue-github-form>
      <UInput
        v-model="url"
        icon="i-logos-github-icon"
        :placeholder="$t('app_catalogue.placeholder.github_url')"
        :aria-label="$t('app_catalogue.placeholder.github_url')"
        :disabled="busy !== null"
        data-catalogue-github-url
        @keydown.enter.prevent="void read()"
      />

      <p class="text-sm text-muted">{{ $t("app_catalogue.message.github_scope") }}</p>

      <UButton
        color="neutral"
        variant="outline"
        size="sm"
        class="self-start"
        :label="$t('app_catalogue.action.read_github')"
        :loading="busy === 'read'"
        :disabled="trimmed === '' || busy !== null"
        data-catalogue-github-read
        @click="void read()"
      />

      <FailedRead v-if="failure !== '' && preview === null" :message="failure" :reading="false" @retry="void read()" />

      <CataloguePreviewItem v-if="preview !== null" :preview="preview" data-catalogue-github-preview>
        <dt class="text-muted">{{ $t("app_catalogue.label.repository") }}</dt>
        <dd class="min-w-0 truncate font-mono text-sm">{{ preview.repository }}@{{ preview.commit.slice(0, 12) }}</dd>
        <dt class="text-muted">{{ $t("app_catalogue.label.files") }}</dt>
        <dd class="tabular-nums">{{ preview.fileCount.toLocaleString() }}</dd>
        <template v-if="preview.gitRef !== null">
          <dt class="text-muted">{{ $t("app_catalogue.label.git_ref") }}</dt>
          <dd class="font-mono text-sm">{{ preview.gitRef }}</dd>
        </template>
      </CataloguePreviewItem>

      <p v-if="refusal !== ''" role="alert" class="text-sm text-error" data-catalogue-github-refusal>{{ refusal }}</p>
    </div>

    <template #footer="{ close }">
      <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" :disabled="busy !== null" @click="close" />
      <UButton
        :label="$t('app_catalogue.action.install_github')"
        :loading="busy === 'install'"
        :disabled="preview === null || busy !== null"
        data-catalogue-github-install
        @click="void install()"
      />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { injectionLines, previewInjections, previewText } from "~/domain/app-catalogue";
import { useConfirm } from "~/domain/confirm";

import type { CatalogueApp, CataloguePreview } from "#shared/app-catalogue";

// The dialog's own view of the item, which the row's pieces are read from before any catalogue entry stands.
interface Props {
  // The company whose store the reader is in, which an administrator names.
  company?: string | null;
}

const props = withDefaults(defineProps<Props>(), { company: null });
const open = defineModel<boolean>("open", { default: false });
const emit = defineEmits<{ installed: [app: CatalogueApp] }>();
const { t, locale } = useI18n();
const confirm = useConfirm();

const url = ref("");
const preview = ref<CataloguePreview | null>(null);
const failure = ref("");
const refusal = ref("");
const reading = ref(false);
const busy = ref<"read" | "install" | null>(null);

const trimmed = computed(() => url.value.trim());
const dirty = computed(() => trimmed.value !== "" || preview.value !== null);

async function read(): Promise<void> {
  if (trimmed.value === "") return;

  busy.value = "read";
  reading.value = true;
  failure.value = "";
  refusal.value = "";
  preview.value = null;

  try {
    preview.value = await $fetch<CataloguePreview>("/api/account/app-catalogue/github/preview", {
      method: "POST",
      query: props.company === null ? {} : { company: props.company },
      body: { url: trimmed.value }
    });
  } catch (caught) {
    failure.value = failureText(caught, t("app_catalogue.error.github_failed"));
  } finally {
    reading.value = false;
    busy.value = null;
  }
}

async function install(): Promise<void> {
  const one = preview.value;

  if (one === null) return;

  const lines = injectionLines(t, previewInjections(one, locale.value)).join("\n");

  const agreed = await confirm({
    title: t("app_catalogue.title.install_github"),
    item: previewText(one.title, locale.value) || one.name,
    effect: `${t("app_catalogue.message.install_github_effect")}\n${lines}`,
    confirm: t("app_catalogue.action.install_github")
  });

  if (!agreed) return;

  busy.value = "install";
  refusal.value = "";

  try {
    const installed = await $fetch<CatalogueApp>("/api/account/app-catalogue/github/install", {
      method: "POST",
      query: props.company === null ? {} : { company: props.company },
      body: { url: `${one.repository}${one.gitRef === null ? "" : `@${one.gitRef}`}`, language: locale.value }
    });

    emit("installed", installed);
    open.value = false;
  } catch (caught) {
    refusal.value = failureText(caught, t("app_catalogue.error.act_failed"));
  } finally {
    busy.value = null;
  }
}
</script>
