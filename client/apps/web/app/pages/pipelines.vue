<!-- The pipeline screen (docs/web.md, 「Pipeline screen」): the pipeline editor over the shared pipelines, the pipeline
     chosen and the version of it standing in the address. A second tab holds the checks run when a coder says the work
     is done; the tab stands in the address. -->
<template>
  <UDashboardPanel id="pipelines" :ui="{ body: 'p-0 sm:p-0 gap-0 overflow-hidden [&>*]:max-w-none' }">
    <template #header>
      <ConsoleTitleBar :title="$t('screens.label.pipelines')" icon="i-material-symbols-account-tree-outline" />

      <div :class="['flex h-12 shrink-0 items-center gap-2 ps-2 pe-4 sm:ps-4', TAB_ROW_LINE]">
        <UTabs
          :model-value="tab"
          :items="tabItems"
          :content="false"
          color="neutral"
          variant="link"
          size="sm"
          class="min-w-0 flex-1 self-stretch"
          :ui="TAB_ROW_UI"
          :aria-label="$t('pipelines.aria.sections')"
          @update:model-value="(value: string | number) => setTab(String(value))"
        />

        <IconButton v-if="tab === 'checks'" size="sm" :icon="TAB_ADD_ICON" :label="$t('pipelines.title.check_add')" data-tab-add @click="checksRef?.openAdd()" />
      </div>
    </template>

    <template #body>
      <WorkChecks v-if="tab === 'checks'" ref="checksRef" />

      <PipelineEditor v-else :api="consolePipelines" editable :at="at" @go="go" />
    </template>
  </UDashboardPanel>
</template>

<script setup lang="ts">
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";
import { consolePipelines } from "~/domain/pipeline-editor";
import { TAB_ADD_ICON } from "~/domain/tab-create";

import type { PipelineAt } from "~/domain/pipeline-editor";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

// The screen's tabs, the pipelines first; the open one stands in the address, and moving to another is a step of the
// history.
const TABS = ["pipelines", "checks"] as const;
type Tab = (typeof TABS)[number];

const tab = computed<Tab>(() => (route.query.tab === "checks" ? "checks" : "pipelines"));
const tabItems = [
  { value: "pipelines", label: t("pipelines.label.tab_pipelines"), icon: "i-material-symbols-account-tree-outline" },
  { value: "checks", label: t("pipelines.label.tab_checks"), icon: "i-material-symbols-checklist" }
];
const checksRef = useTemplateRef<{ openAdd: () => void }>("checksRef");

function setTab(next: string): void {
  if (!TABS.includes(next as Tab) || next === tab.value) return;

  void router.push({ query: { ...route.query, tab: next === "checks" ? "checks" : undefined } });
}

const at = computed<PipelineAt>(() => {
  const version = Number(route.query.version);

  return {
    pipeline: typeof route.query.pipeline === "string" && route.query.pipeline !== "" ? route.query.pipeline : null,
    version: Number.isSafeInteger(version) && version >= 1 ? version : null
  };
});

function go(next: PipelineAt, replace: boolean): void {
  const query = next.pipeline === null ? {} : { pipeline: next.pipeline, version: next.version ?? undefined };

  void (replace ? router.replace({ query }) : router.push({ query }));
}
</script>
