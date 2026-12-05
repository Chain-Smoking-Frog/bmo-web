<template>
  <!-- The organisation screen (docs/web.md, 「System and organisation」): three regions. The scope tree at the left, the
       platform at its top for the administrator, the companies with their units under them, and the reader's own at its
       foot; the settings menu of the scope chosen beside it, the same pages in the same places at every scope; and the
       page open. Each region scrolls on its own and the two trees' widths are kept by this browser. On a narrow screen
       the page fills the body and each tree rises as a bottom drawer from its button at the start of the head row. A
       reader with nothing to set is told so, with no tree. -->
  <UDashboardPanel id="organization" :ui="{ body: 'p-0 sm:p-0 gap-0 [&>*]:max-w-none' }">
    <template #header>
      <ConsoleTitleBar :title="$t('screens.label.organization')" icon="i-material-symbols-settings" />
    </template>

    <template #body>
      <!-- The scope tree (docs/web.md, 「System and organisation」), the open page taking people carried onto a unit of it
           where it takes any, and the administrator's add of a company at its head. -->
      <ChoiceTree
        :listed="!none"
        :label="$t('organization.label.list')"
        :nodes="nodes"
        :chosen="chosenNode"
        save-id="bmo-organization-list-splitter"
        :failure="organizations.failure.value"
        :reading="organizations.reading.value"
        :no-match-text="$t('organization.label.list_no_match')"
        opener-in-body
        :drop-types="treeDrop?.types ?? []"
        :drop-takes="(key: string | number) => (typeof key === 'number' && treeDrop?.takes(key)) || false"
        @choose="choose"
        @retry="organizations.refresh"
        @drop="(key: string | number, event: DragEvent) => typeof key === 'number' && treeDrop?.onto(key, event)"
      >
        <template v-if="administrator" #actions>
          <IconButton size="sm" :icon="TAB_ADD_ICON" :label="$t('organization.action.add_company')" data-organization-add @click="openAdd" />
        </template>

        <template #default="{ opener }">
          <div v-if="none" class="mx-auto flex w-full max-w-3xl items-center gap-2 p-4" data-organization-none>
            <EmptyState class="min-w-0 flex-1" :text="$t('organization.label.list_none')" />
          </div>

          <section v-else class="flex min-h-0 min-w-0 flex-1 flex-col" :aria-label="chosenName" :data-organization-chosen="link !== null ? undefined : chosen?.id" :data-organization-node="chosenNode ?? undefined">
            <!-- The settings of the node chosen in a second side tree, its pages under their branches, and the page open
                 beside it (docs/web.md, 「System and organisation」): the screen's three regions. -->
            <ChoiceTree
              :listed="pageNodes !== null && pageNodes.length > 0"
              :label="$t('organization.label.settings_list')"
              :nodes="pageNodes"
              :chosen="pageChosen"
              save-id="bmo-organization-settings-splitter"
              failure=""
              :reading="false"
              :no-match-text="$t('organization.label.settings_no_match')"
              opener-in-body
              @choose="choosePage"
            >
              <template #default="{ opener: pageOpener }">
                <div class="flex min-h-0 min-w-0 flex-1 flex-col">
                  <!-- The head row: on a phone the two trees' buttons, the node's then the page's; the page's name; the
                       agent sections' search where the page holds one; and the add of a page of one section. -->
                  <div :class="['flex min-h-12 shrink-0 items-center gap-x-2 ps-2 pe-4 sm:ps-4', TAB_ROW_LINE, OPENER_GIVES_WAY]" data-organization-head>
                    <component :is="opener" />
                    <component :is="pageOpener" />
                    <h2 v-if="!narrow" class="min-w-0 flex-1 truncate text-sm font-semibold text-highlighted" data-organization-page-title>{{ pageName }}</h2>
                    <span v-else class="flex-1" />

                    <!-- The agent sections' own search, over every part of the page at once: a box where there is room, a
                         button opening the same search where there is not (docs/web.md, 「System and organisation」). -->
                    <UPopover v-if="agentInRow && !narrow" v-model:open="resultsOpen" :content="{ align: 'end', onOpenAutoFocus: (event: Event) => event.preventDefault() }">
                      <template #anchor>
                        <UInput
                          v-model="query"
                          class="w-56 shrink-0 lg:w-64"
                          size="sm"
                          icon="i-material-symbols-search"
                          :placeholder="$t('agents.placeholder.find_settings')"
                          :aria-label="$t('agents.placeholder.find_settings')"
                          @focus="resultsOpen = query.trim() !== ''"
                          @update:model-value="resultsOpen = String($event).trim() !== ''"
                          @keydown.enter.prevent="hits[0] && go(hits[0])"
                          @keydown.escape="resultsOpen = false"
                        />
                      </template>

                      <template #content>
                        <SettingsResults class="w-80" :hits="hits" :query="query" @go="go" />
                      </template>
                    </UPopover>

                    <UTooltip v-else-if="agentInRow" :text="$t('agents.placeholder.find_settings')">
                      <UButton
                        class="shrink-0"
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        icon="i-material-symbols-search"
                        :aria-label="$t('agents.placeholder.find_settings')"
                        @click="searchOpen = true"
                      />
                    </UTooltip>

                    <!-- The add of a page of one section: the row's grey icon on a phone, named by its tooltip, and
                         wider its name beside the icon, so it is found at a glance. -->
                    <template v-if="single !== null && addOf(single.value) !== null">
                      <IconButton
                        v-if="narrow"
                        size="sm"
                        :icon="TAB_ADD_ICON"
                        :label="addOf(single.value)!.label"
                        :disabled="addOf(single.value)!.disabled"
                        data-tab-add
                        @click="addOf(single.value)!.open()"
                      />
                      <UButton
                        v-else
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        class="h-7 shrink-0"
                        :icon="TAB_ADD_ICON"
                        :label="addOf(single.value)!.label"
                        :aria-label="addOf(single.value)!.label"
                        :disabled="addOf(single.value)!.disabled"
                        data-tab-add
                        @click="addOf(single.value)!.open()"
                      />
                    </template>
                  </div>

                  <!-- The body stands empty in the server's draw and says it is busy only once the browser has taken the
                       page over and its reads are asked, as `docs/skeleton-loading.md` holds every screen to. -->
                  <div v-if="page === null || (chosen === null && link === null)" class="flex min-h-0 min-w-0 flex-1 flex-col" :role="waitingReady ? 'status' : undefined" :aria-busy="waitingReady" data-organization-body data-organization-waiting />

                  <!-- A page the menu offers that holds nothing at this scope: said so in one line, with a door to each
                       scope of the reader's that holds it. -->
                  <div v-else-if="page.sections.length === 0" class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto p-4" data-organization-body data-organization-elsewhere>
                    <div class="mx-auto flex w-full min-w-0 max-w-3xl flex-col items-start gap-4" data-organization-column>
                      <EmptyState class="w-full" :text="$t('organization.message.page_elsewhere')" />
                      <div v-if="doors.links.length > 0 || doors.companies.length > 0" class="flex flex-wrap gap-2">
                        <UButton
                          v-for="door in doors.links"
                          :key="door"
                          color="neutral"
                          variant="soft"
                          :icon="LINK_NODES[door].icon"
                          :label="$t(LINK_NODES[door].label)"
                          :data-organization-door="door"
                          @click="router.push(organizationLinkAddress(door, route.query, page.page.value))"
                        />
                        <UButton
                          v-for="company in doors.companies"
                          :key="company.id"
                          color="neutral"
                          variant="soft"
                          :icon="COMPANY_ICON"
                          :label="company.name"
                          :data-organization-door="company.id"
                          @click="router.push(organizationNodeAddress(company.id, null, { ...route.query, tab: page.page.value }))"
                        />
                      </div>
                    </div>
                  </div>

                  <!-- A page of one section stands as that section always has: a table across the whole region in its
                       own box, the supervisors' table scrolling with the region and holding its head at the top, and
                       every other section in the centred reading column. -->
                  <template v-else-if="single !== null">
                    <div v-if="single.wide" ref="body" class="flex min-h-0 min-w-0 flex-1 flex-col" :class="single.value === 'supervisors' ? 'overflow-x-hidden overflow-y-auto' : 'overflow-hidden'" data-organization-body :data-organization-section="single.value">
                      <component :is="sectionComponent(single)" :key="`${chosenNode}:${single.value}`" :ref="refFor(single.value)" v-bind="agentPropsOf(single.value)" :company="chosen" />
                    </div>
                    <div v-else class="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-4" data-organization-body :data-organization-section="single.value">
                      <div class="mx-auto flex w-full min-w-0 max-w-3xl flex-col" data-organization-column>
                        <component :is="sectionComponent(single)" :key="`${chosenNode}:${single.value}`" :ref="refFor(single.value)" v-bind="{ ...agentPropsOf(single.value), ...(link === null ? { company: chosen } : {}) }" />
                      </div>
                    </div>
                  </template>

                  <!-- A page whose last section fills: the sections above it in the reading column, and that one taking the
                       height they leave, its own regions scrolling. -->
                  <div v-else-if="filling !== null" class="flex min-h-0 min-w-0 flex-1 flex-col" data-organization-body>
                    <div class="shrink-0 p-4">
                      <div class="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-6" data-organization-column>
                        <section v-for="one in stackedSections" :id="sectionAnchor(one.value)" :key="one.value" class="flex min-w-0 flex-col gap-2 scroll-mt-4" :data-organization-section="one.value">
                          <SectionHead :label="$t(one.label)" :add="addOf(one.value)" />
                          <component :is="sectionComponent(one)" :key="`${chosenNode}:${one.value}`" :ref="refFor(one.value)" v-bind="{ ...agentPropsOf(one.value), ...(link === null ? { company: chosen } : {}) }" />
                        </section>
                      </div>
                    </div>
                    <section :id="sectionAnchor(filling.value)" class="flex min-h-0 min-w-0 flex-1 flex-col border-t border-default" :data-organization-section="filling.value">
                      <component :is="sectionComponent(filling)" :key="`${chosenNode}:${filling.value}`" :ref="refFor(filling.value)" v-bind="agentPropsOf(filling.value)" :company="chosen" />
                    </section>
                  </div>

                  <!-- A page of several sections is one region scrolling as a whole: each under its heading with its own
                       add, a section of settings in the reading column and a table across the width running with the
                       scroll, its head held at the region's top as it passes. -->
                  <div v-else ref="body" class="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto" data-organization-body>
                    <section
                      v-for="one in page.sections"
                      :id="sectionAnchor(one.value)"
                      :key="one.value"
                      class="flex min-w-0 shrink-0 flex-col gap-2 pt-4 pb-2"
                      :class="one.wide ? '' : 'px-4'"
                      :data-organization-section="one.value"
                    >
                      <div :class="one.wide ? 'px-4' : 'mx-auto w-full min-w-0 max-w-3xl'">
                        <SectionHead :label="$t(one.label)" :add="addOf(one.value)" />
                      </div>
                      <component v-if="one.wide" :is="sectionComponent(one)" :key="`${chosenNode}:${one.value}`" :ref="refFor(one.value)" v-bind="agentPropsOf(one.value)" :company="chosen" stacked />
                      <div v-else class="mx-auto flex w-full min-w-0 max-w-3xl flex-col" data-organization-column>
                        <component :is="sectionComponent(one)" :key="`${chosenNode}:${one.value}`" :ref="refFor(one.value)" v-bind="{ ...agentPropsOf(one.value), ...(link === null ? { company: chosen } : {}) }" />
                      </div>
                    </section>
                  </div>
                </div>
              </template>
            </ChoiceTree>
          </section>
        </template>
      </ChoiceTree>

      <!-- The same search as a modal where the row has no room for the box. -->
      <SettingsDialog v-model:open="searchOpen" :title="$t('agents.placeholder.find_settings')">
        <UInput v-model="query" class="w-full" icon="i-material-symbols-search" :placeholder="$t('agents.placeholder.find_settings')" :aria-label="$t('agents.placeholder.find_settings')" autofocus />
        <SettingsResults :hits="hits" :query="query" @go="go" />
      </SettingsDialog>

      <!-- A new company: one name, and one save at its foot (docs/web.md, 「System and organisation」). -->
      <SettingsDialog v-model:open="adding" :title="$t('organization.action.add_company')" :dirty="addChanges">
        <UForm id="company-add-form" :state="draft" class="flex flex-col gap-4" @submit="add">
          <UFormField :label="$t('organization.label.name')" name="name" required>
            <UInput v-model="draft.name" class="w-full" data-company-add-name />
          </UFormField>
          <UAlert v-if="addFailure !== ''" color="error" variant="subtle" :description="addFailure" />
        </UForm>
        <template #footer="{ close }">
          <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
          <UButton type="submit" form="company-add-form" :label="$t('common.action.save')" :loading="addBusy" :disabled="addBusy || draft.name.trim() === ''" />
        </template>
      </SettingsDialog>
    </template>
  </UDashboardPanel>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { scrollWithin } from "bmo-ui/app/domain/scroll-within";
import { TAB_ROW_LINE } from "bmo-ui/app/domain/tabs";

import { searchSettings, settingsAnchor } from "~/domain/agent-settings";
import { useHeldHeads } from "~/domain/held-heads";

import { useAdministrator, useSignedUser } from "~/domain/access";
import {
  COMPANY_ICON,
  LINK_NODES,
  ORGANIZATION_KEY,
  ORGANIZATION_PATH,
  PERSON_NODE,
  PLATFORM_NODE,
  UNIT_KEY,
  chosenOrganization,
  companyOfNode,
  linkChosen,
  linkNode,
  linkNodesFor,
  organizationLinkAddress,
  organizationMenu,
  organizationAddress,
  organizationMovedAway,
  organizationNodeAddress,
  organizationNodes,
  ORGANIZATION_GROUPS,
  organizationPageOf,
  organizationRowPages,
  organizationTabsFor,
  pageHeldAtLinks,
  pageHeldInOrganizations,
  pageKeyOf,
  platformOnlyTab,
  sectionAsked,
  useOrganizationReader,
  useOrganizations
} from "~/domain/organization";
import { useProviders, defaultThreshold, roadText, shownName, thresholdText } from "~/domain/axes";
import { registrationName, usedByText } from "~/domain/registry";
import { ensureSectionAccess, useSectionAccess, useSectionAccessReady } from "~/domain/section-access";
import { PERSON_PANE_KEY } from "~/domain/person-panes";
import { TAB_ADD_ICON, sectionAdd } from "~/domain/tab-create";
import { AGENT_SECTIONS, mayRead, mayWrite } from "#shared/sections";

import type { AgentTab, SettingsEntry, SettingsHit } from "~/domain/agent-settings";
import type { LinkNode, OrganizationTab, TreeDrop } from "~/domain/organization";
import type { SectionAdd, TabCreate } from "~/domain/tab-create";
import type { SideNode } from "bmo-ui/app/domain/side-parts";
import type { CatalogueView, ModelPage } from "#shared/agency";
import type { AgentSection } from "#shared/sections";
import type { RepositoryView, RolesView, SupervisorView } from "#shared/axes";
import type { RosterDetail } from "#shared/roster";
import type { Component } from "vue";

// A member opens it for the organisations where they head a unit, manage the supply or head the company; one with
// none is told so (docs/web.md, 「System and organisation」).
definePageMeta({ member: true });

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const administrator = useAdministrator();
const signedUser = useSignedUser();
// The link nodes the reader's tree holds: their own where they have a user, the platform for the administrator.
const reach = computed(() => ({ administrator: administrator.value, user: signedUser.value !== null }));

// The organisations the reader may set anything in, and the one the address chooses among them: the one it names, a
// link's unit's own, or the first. The list stands once the page is in the browser's hands: the server draws none, and
// a read that answered while the browser was still taking over what the server drew must not change what it draws.
const organizations = useOrganizations((error) => failureText(error, t("organization.error.failed")));
const mounted = ref(false);
const listed = computed(() => (mounted.value ? organizations.list.value : null));
const treeUnits = computed(() => (mounted.value ? organizations.units.value : null));

onMounted(() => {
  mounted.value = true;
});

// The waiting place says it is busy from the frame after the page has been taken over, when the reads begin:
// a status standing mid-hydration would be a skeleton painted before asking (docs/skeleton-loading.md).
const waitingReady = ref(false);

onMounted(() => requestAnimationFrame(() => (waitingReady.value = true)));

// A link naming a person but no organisation — a person's tab from before the list, the console search's person —
// opens the organisation that person stands in, read off the person; until it is read no organisation is chosen. A
// read that fails leaves the link to the first organisation.
const personAsked = computed(() => {
  const user = route.query.user;

  return route.query[ORGANIZATION_KEY] === undefined && typeof user === "string" && /^[1-9][0-9]*$/.test(user) ? user : null;
});
const personCompany = ref<{ user: string; company: number | null } | null>(null);

onMounted(() =>
  watch(
    personAsked,
    async (user) => {
      if (user === null || personCompany.value?.user === user) return;

      const company = await $fetch<RosterDetail>(`/api/organization/people/${user}`).then((person) => person.company.id, () => null);

      personCompany.value = { user, company };
    },
    { immediate: true }
  )
);

const chosen = computed(() => {
  if (listed.value === null) return null;
  if (personAsked.value === null) return chosenOrganization(route.query, listed.value, organizations.companyOf);
  if (personCompany.value?.user !== personAsked.value) return null;

  const company = personCompany.value.company;

  return chosenOrganization(company === null ? route.query : { ...route.query, [ORGANIZATION_KEY]: String(company) }, listed.value, organizations.companyOf);
});
// None to set: no organisation, and no link node of the reader's own either.
const none = computed(() => listed.value !== null && listed.value.length === 0 && organizations.failure.value === "" && linkNodesFor(reach.value).length === 0);

// The unit the address names beside its company, where the tree holds it under the company chosen; the company itself
// is the node chosen otherwise.
const askedUnit = computed(() => {
  const value = route.query[UNIT_KEY];
  const text = Array.isArray(value) ? value[0] : value;

  return typeof text === "string" && /^[1-9][0-9]*$/.test(text) ? Number(text) : null;
});
const chosenUnit = computed(() => {
  const company = chosen.value?.id;

  return treeUnits.value?.find((unit) => unit.id === askedUnit.value && unit.company === company && unit.id !== company) ?? null;
});
// The link node chosen — the reader's own, or the platform for the administrator — where the address names one; a
// reader with no organisation to set stands on the first of theirs where it names nothing.
const link = computed<LinkNode | null>(() => {
  const named = linkChosen(route.query, reach.value);

  if (named !== null) return named;

  return listed.value !== null && listed.value.length === 0 ? (linkNodesFor(reach.value)[0] ?? null) : null;
});
const chosenNode = computed(() => link.value ?? chosenUnit.value?.id ?? chosen.value?.id ?? null);
const chosenName = computed(() => (link.value !== null ? t(LINK_NODES[link.value].label) : (chosenUnit.value?.name ?? chosen.value?.name)));

// The scope tree's nodes, widest first: the platform for the administrator, the companies with their units under them,
// and the reader's own at the foot; none until both reads have answered.
const nodes = computed(() => {
  if (listed.value === null || treeUnits.value === null) return null;

  const links = linkNodesFor(reach.value);
  const platform = links.filter((node) => node === PLATFORM_NODE).map((node) => linkNode(node, t));
  const own = links.filter((node) => node === PERSON_NODE).map((node) => linkNode(node, t));

  return [...platform, ...organizationNodes(listed.value, treeUnits.value), ...own];
});

// Each tab says which readers it stands for; who reads is known at once for the administrator, and for a member once
// the people roster and the supply read have said whether they cover the organisation chosen. Until then the row
// holds the tab the address names as well, chosen, and the region draws no tab not yet known to stand for the reader:
// the server draws the page before it knows, and a tab it drew that the browser then took away would leave the
// server's markup behind on the page.
const reader = useOrganizationReader(() => (link.value !== null ? null : (chosen.value?.id ?? null)));

const tabs = computed(() => organizationTabsFor(reader.value, link.value));
const page = computed(() => organizationPageOf(route.query.tab, reader.value, link.value));
const pageChosen = computed(() => page.value?.page.value ?? pageKeyOf(route.query.tab) ?? null);
const rowPages = computed(() => organizationRowPages(reader.value, route.query.tab, link.value));
const pageName = computed(() => (page.value === null ? "" : t(page.value.page.label)));
// The page's one section where it holds one, and on a page of several the section that fills the height the others
// leave, where one does, with the sections standing above it.
const single = computed<OrganizationTab | null>(() => (page.value?.sections.length === 1 ? page.value.sections[0]! : null));
const filling = computed<OrganizationTab | null>(() => (single.value === null ? (page.value?.sections.find((one) => one.fills === true) ?? null) : null));
const stackedSections = computed(() => (page.value?.sections ?? []).filter((one) => one !== filling.value));

// The settings tree: the branches the node holds a page of, each holding its pages, and a page of no branch on its own
// at the top, in the tree's order. A branch leads with its icon, a page under it stands by its name alone.
const GROUP_KEY = "group:";
// Every page stands at every scope in the same place; one holding nothing at the scope chosen is marked so, once who
// reads is known.
const pageNodes = computed<SideNode[] | null>(() => {
  if (rowPages.value.length === 0 && !reader.value.known && link.value === null) return null;

  const held = new Set(rowPages.value.map((view) => view.page.value));
  const settled = reader.value.known || link.value !== null;
  const list: SideNode[] = [];

  for (const one of organizationMenu()) {
    const badge = settled && !held.has(one.value) ? t("organization.label.page_empty") : undefined;

    if (one.group === null) {
      list.push({ key: one.value, label: t(one.label), icon: one.icon, ...(badge === undefined ? {} : { badge }) });
      continue;
    }

    const key = `${GROUP_KEY}${one.group}`;
    let branch = list.find((node) => node.key === key);

    if (branch === undefined) {
      const group = ORGANIZATION_GROUPS.find((each) => each.value === one.group)!;

      branch = { key, label: t(group.label), icon: group.icon, children: [] };
      list.push(branch);
    }

    (branch.children as SideNode[]).push({ key: one.value, label: t(one.label), ...(badge === undefined ? {} : { badge }) });
  }

  return list;
});

// A branch chosen opens the first of its pages the node holds; a page chosen opens it.
function choosePage(key: string | number): void {
  const named = String(key);

  if (named.startsWith(GROUP_KEY)) {
    const group = named.slice(GROUP_KEY.length);
    const first = rowPages.value.find((view) => view.page.group === group)?.page ?? organizationMenu().find((one) => one.group === group);

    if (first !== undefined) setTab(first.value);

    return;
  }

  setTab(named);
}

// Where a section stands on its page, so an address naming it, and a search result, bring it into view.
function sectionAnchor(key: string): string {
  return `organization-section-${key}`;
}

// How long a section an address named is held at the region's top while the sections around it read their lists
// and grow, unless the reader moves first.
const SECTION_HOLD_MS = 10_000;

/**
 * Brings a section to the top of the region it scrolls in, and holds it there as the sections around it grow with
 * what they read — the region alone scrolled, so nothing around it moves — until the reader scrolls, presses, types
 * or moves the pointer, or a short while has passed. The browser sends a move where the pointer stands still as the
 * page moves under it, which says nothing of the reader.
 */
function bringToTop(target: HTMLElement): void {
  const region = target.closest<HTMLElement>("[data-organization-body]");

  if (region === null) {
    target.scrollIntoView({ block: "start" });

    return;
  }

  const place = () => {
    const off = target.getBoundingClientRect().top - region.getBoundingClientRect().top;

    if (Math.abs(off) >= 1) region.scrollTop += off;
  };
  const signals = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  const grown = new ResizeObserver(place);
  let at: string | null = null;
  const done = () => {
    grown.disconnect();
    for (const signal of signals) window.removeEventListener(signal, done);
    window.removeEventListener("pointermove", moved);
    clearTimeout(timer);
  };
  const moved = (event: PointerEvent) => {
    const now = `${event.screenX},${event.screenY}`;

    if (at !== null && at !== now) done();
    at = now;
  };
  const timer = setTimeout(done, SECTION_HOLD_MS);

  for (const child of region.children) grown.observe(child);
  for (const signal of signals) window.addEventListener(signal, done, { passive: true });
  window.addEventListener("pointermove", moved, { passive: true });
  place();
}

// The section an address named on the way in, brought to the region's top once its page stands.
const pendingSection = ref<string | null>(null);

watch(
  () => [pendingSection.value, page.value] as const,
  async ([key]) => {
    if (key === null) return;

    for (let turn = 0; turn < 20; turn++) {
      await nextTick();

      const target = document.getElementById(sectionAnchor(key));

      if (target !== null) {
        bringToTop(target);
        pendingSection.value = null;

        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    pendingSection.value = null;
  },
  { flush: "post" }
);

// An address naming a tab that moved away is taken to where its section stands now, one naming a tab the reader may
// not open to the first one they may, one naming no organisation, or one the reader may not set, to the one chosen in
// its place, and one naming a unit the tree does not hold under it to the company itself, each with no step of the
// history; the tab waits until who reads is known, and the unit until the tree is read. Each waits until
// the page stands in the browser: an address replaced while the page is still taking over what the server drew would
// leave the page on the address before it.
onMounted(() =>
  watch(
    () => [route.query.tab, tabs.value, reader.value.known, chosen.value?.id, treeUnits.value, chosenUnit.value, link.value, route.query[UNIT_KEY]] as const,
    ([asked, list, , company, units, unit]) => {
      // Once the page is being left, its address is no longer its own to set.
      if (router.currentRoute.value.path !== ORGANIZATION_PATH) return;

      const moved = organizationMovedAway(asked, route.query);

      if (moved !== null) {
        void router.replace(moved);

        return;
      }

      // A key naming a section of a page opens that page, the section brought into view, with no step; a section
      // another one of the page shows person by person opens that one at the person's own tab where it stands.
      const section = sectionAsked(asked);

      if (section !== null && (reader.value.known || link.value !== null) && !(platformOnlyTab(asked) !== null && route.query[ORGANIZATION_KEY] === undefined)) {
        const covering = section.coveredBy === undefined ? undefined : list.find((one) => one.value === section.coveredBy);

        if (covering !== undefined) {
          void router.replace(organizationAddress(covering.value, route.query, { ...(route.query.user === undefined ? {} : { user: route.query.user }), [PERSON_PANE_KEY]: section.coveredPane! }));
        } else {
          if (list.some((one) => one.value === section.value)) pendingSection.value = section.value;
          void router.replace(organizationAddress(section.page, route.query, route.query.user === undefined ? {} : { user: route.query.user }));
        }

        return;
      }

      // An address naming one of the platform's three tabs with no node chosen — the console search's entry and the
      // settings dialog's door among them — names the platform's link for the administrator, with no step; a member
      // opens none of the three, and the rule below lands them on the first tab they may (docs/web.md,
      // 「System and organisation」).
      if (
        asked !== undefined &&
        reader.value.administrator &&
        route.query[ORGANIZATION_KEY] === undefined &&
        personAsked.value === null &&
        platformOnlyTab(asked) !== null
      ) {
        void router.replace(organizationLinkAddress(PLATFORM_NODE, route.query, String(Array.isArray(asked) ? asked[0] : asked)));

        return;
      }

      // A key naming no page at all opens the first page the reader holds; a page the menu offers stays, whether or
      // not the scope holds anything on it.
      if (asked !== undefined && reader.value.known && pageKeyOf(asked) === undefined && list[0] !== undefined) {
        void router.replace(organizationAddress(list[0].page, route.query));

        return;
      }

      // A link node chosen holds no company and no unit of one.
      if (link.value !== null) {
        if (route.query[UNIT_KEY] !== undefined) void router.replace(organizationLinkAddress(link.value, route.query));

        return;
      }

      if (company === undefined) return;

      const strayUnit = units !== null && askedUnit.value !== null && unit === null;

      if (route.query[ORGANIZATION_KEY] !== String(company) || strayUnit) {
        const { [UNIT_KEY]: _unit, ...rest } = route.query;

        void router.replace({ query: { ...(strayUnit ? rest : route.query), [ORGANIZATION_KEY]: String(company) } });
      }
    },
    { immediate: true }
  )
);

// The page stands in the address, and moving to another is a step of the history that keeps the node chosen; the first
// is the node's own address.
function setTab(next: string): void {
  if (next === pageChosen.value) return;

  void router.push(organizationAddress(next, route.query));
}

// Choosing a node of the tree is a step of the history and stands in the address, so a shared link opens the same one:
// a company by its number, a unit by its own beside its company's, and a link node by its own key.
function choose(node: string | number): void {
  if (node === chosenNode.value || listed.value === null) return;

  if (node === PLATFORM_NODE || node === PERSON_NODE) {
    void router.push(organizationLinkAddress(node, route.query));

    return;
  }

  if (typeof node !== "number") return;

  const company = companyOfNode(listed.value, treeUnits.value ?? [], node);

  if (company !== null) void router.push(organizationNodeAddress(company, node === company ? null : node, route.query));
}

// The agents tab's tables scroll in this region and hold their heads at its top, as the box of a screen that
// stacks one table under another must (docs/web.md, 「Agent management screen」).
const bodyRef = useTemplateRef<HTMLElement>("body");

useHeldHeads(() => (single.value?.value === "supervisors" || (single.value === null && filling.value === null) ? bodyRef.value : null));

// Each section's own create, which it names and opens itself, by its key; a section with none stands no add.
const made = shallowReactive(new Map<string, TabCreate & { treeDrop?: TreeDrop }>());

// One ref function per section, made once with the section's key, so a section drawn away is let go by its own key
// whatever the page has turned to by then.
const refs = new Map<string, (one: unknown) => void>();

function refFor(key: string): (one: unknown) => void {
  let kept = refs.get(key);

  if (kept === undefined) {
    kept = (one: unknown) => {
      if (one === null || one === undefined) made.delete(key);
      else made.set(key, one as TabCreate & { treeDrop?: TreeDrop });
    };
    refs.set(key, kept);
  }

  return kept;
}

function addOf(key: string): SectionAdd | null {
  return sectionAdd(made.get(key));
}

// What a section of the page open takes carried onto a unit of the tree, where one takes anything.
const treeDrop = computed(() => (page.value?.sections ?? []).map((one) => made.get(one.value)?.treeDrop ?? null).find((one) => one !== null) ?? null);

// The scopes of the reader's that hold the page open where the scope chosen holds nothing on it: the link nodes that
// hold it, and from a link node the companies, where the page holds a section a company offers.
const doors = computed(() => {
  const key = page.value?.page.value;

  if (key === undefined || page.value!.sections.length > 0) return { links: [] as LinkNode[], companies: [] as { id: number; name: string }[] };

  return {
    links: pageHeldAtLinks(key, reader.value, reach.value, link.value),
    companies: link.value !== null && pageHeldInOrganizations(key) ? (listed.value ?? []).map((one) => ({ id: one.id, name: one.name })) : []
  };
});

// On a phone the tree's button shares the tab row with the tabs, the agent tabs' search and the open tab's add, and
// the button is drawn by the tree, so it is told there: it gives way to its own name, which reads whole in its
// tooltip when cut, and the tabs hold the larger share of what the icons leave.
const OPENER_GIVES_WAY = "[&_[data-choice-sidebar-open]]:min-w-0 [&_[data-choice-sidebar-open]]:max-w-[32%]";

// Each section's component, made once and loaded the first time it is drawn: its own at a company or a unit, its view
// of the link at a link of the chain. It is drawn afresh for each node chosen, so nothing one node read stands in
// another's.
const components = new Map<string, Component>();

function sectionComponent(one: OrganizationTab): Component | null {
  const shown = link.value !== null ? one.links?.[link.value] : one.load;
  const key = link.value !== null ? `${link.value}:${one.value}` : one.value;

  if (shown === undefined) return null;
  if (!components.has(key)) components.set(key, defineAsyncComponent(shown));

  return components.get(key)!;
}


// --- The agent tabs: their sections' access, the search over them, and what their rows are handed ---

// The five sections joined the screen as tabs at the nodes they stand under (docs/web.md,
// 「System and organisation」, the agent tabs). Their parts of the row — the search and the open section's own
// writability — are the screen's, so the parts read them from here.
const access = useSectionAccess();
const accessReady = useSectionAccessReady();

if (!accessReady.value) await ensureSectionAccess().catch(() => null);

const narrow = useNarrow();

const agentSections = AGENT_SECTIONS as readonly string[];
const pageSections = computed(() => (page.value?.sections ?? []).map((one) => one.value));
const agentRowSections = computed(() => pageSections.value.filter((one): one is AgentSection => agentSections.includes(one)));
const agentInRow = computed(() => agentRowSections.value.length > 0);

// What an agent section is handed: writability its own section says, and the search's phrase for its rows to mark
// themselves with; any other section is handed nothing of it.
function agentPropsOf(key: string): Record<string, unknown> {
  if (!agentSections.includes(key)) return {};

  return { readonly: !administrator.value && !mayWrite(access.value, key as AgentSection), query: query.value };
}

function readable(section: AgentSection): boolean {
  return !accessReady.value || mayRead(access.value, section);
}

// Every part the reader may read, read once under the plain keys the settings share, so the search looks over all of
// them at once — asked only where this node's row holds the tab, so an organisation opened for its people sends no
// read of agents the node could not answer.
const { data: supervisors, refresh: rereadSupervisors } = useFetch<SupervisorView[]>("/api/supervisors", { key: "supervisors", lazy: true, server: false, immediate: false });
const { data: roles, refresh: rereadRoles } = useFetch<RolesView>("/api/roles", { key: "roles", lazy: true, server: false, immediate: false });
const { data: repositories, refresh: rereadRepositories } = useFetch<RepositoryView[]>("/api/repositories", { key: "repositories", lazy: true, server: false, immediate: false });
const { data: models, refresh: rereadModels } = useFetch<ModelPage>("/api/models", { key: "models", lazy: true, server: false, immediate: false });
const { data: catalogue, refresh: rereadCatalogue } = useFetch<CatalogueView>("/api/model-catalogue", { key: "model-catalogue", lazy: true, server: false, immediate: false });
const { data: providers } = useProviders();

watch(
  agentRowSections,
  (sections) => {
    if (sections.includes("supervisors") && readable("supervisors")) void rereadSupervisors();
    if (sections.includes("roles") && readable("roles")) void rereadRoles();
    if (sections.includes("repositories") && readable("repositories")) void rereadRepositories();
    if (sections.includes("models") && readable("models")) void rereadModels();
    if (sections.includes("model-files") && readable("model-files")) void rereadCatalogue();
  },
  { immediate: true }
);

const query = ref("");
const resultsOpen = ref(false);
const searchOpen = ref(false);

// One entry per row of the parts that stand in this reader's row at all: a part the node holds no tab of says no
// result, so a search never reaches past the tabs the reader has.
const entries = computed<SettingsEntry[]>(() => {
  const inRow = new Set(pageSections.value);
  const list: SettingsEntry[] = [];

  if (inRow.has("supervisors"))
    for (const one of supervisors.value ?? []) {
      list.push({
        id: `supervisor-${one.name}`,
        tab: "supervisors",
        label: one.label,
        fields: [
          { label: t("common.label.name"), text: one.label, shown: true },
          { label: t("agents.label.key"), text: one.name, shown: true },
          { label: t("agents.label.column_road"), text: one.road === null ? "" : (roadText(providers.value, one.road) ?? ""), shown: true },
          { label: t("agents.label.column_threshold"), text: thresholdText(t, one.foldRatio, defaultThreshold(providers.value, one.road?.provider ?? null)), shown: true },
          { label: t("agents.label.alias"), text: one.aliases, shown: false }
        ]
      });
    }

  if (inRow.has("roles"))
    for (const role of roles.value?.roles ?? []) {
      list.push({
        id: `role-${role.name}`,
        tab: "roles",
        label: t("agents.label.find_role", { name: role.name }),
        fields: [
          { label: t("common.label.name"), text: role.name, shown: true },
          { label: t("agents.label.column_bundles"), text: role.bundles.map((one) => one.label).join(" "), shown: true },
          { label: t("agents.label.run_line"), text: role.line, shown: true }
        ]
      });
    }

  if (inRow.has("repositories"))
    for (const repository of repositories.value ?? []) {
      list.push({
        id: `repository-${repository.name}`,
        tab: "repositories",
        label: repository.label,
        fields: [
          { label: t("common.label.name"), text: repository.label, shown: true },
          { label: t("agents.label.key"), text: repository.name, shown: true },
          { label: t("common.label.path"), text: repository.path, shown: true },
          { label: t("agents.label.preamble"), text: repository.preamble, shown: false }
        ]
      });
    }

  if (inRow.has("models"))
    for (const one of models.value?.items ?? []) {
      const name = registrationName(one.key);

      list.push({
        id: `registry-${name}`,
        tab: "models",
        label: t("agents.label.find_registration", { name: shownName({ name, label: one.label }) }),
        fields: [
          { label: t("common.label.name"), text: shownName({ name, label: one.label }), shown: true },
          { label: t("agents.label.key"), text: name, shown: true },
          { label: t("common.label.model"), text: one.model, shown: true },
          { label: t("agents.label.used_by"), text: (one.usedBy ?? []).map((used) => usedByText(t, used)).join(" "), shown: true }
        ]
      });
    }

  if (inRow.has("model-files"))
    for (const entry of catalogue.value?.entries ?? []) {
      list.push({
        id: `catalogue-${entry.name}`,
        tab: "model-files",
        label: entry.label,
        fields: [
          { label: t("common.label.name"), text: entry.label, shown: true },
          { label: t("agents.label.key"), text: entry.name, shown: true },
          { label: t("agents.label.engine"), text: entry.engine, shown: true }
        ]
      });
    }

  return list;
});

const hits = computed<SettingsHit[]>(() => searchSettings(t, entries.value, query.value).slice(0, 40));

// A result pressed: its tab comes up at the node it was found at, and its row is brought into view and marked a
// moment; a row the node does not answer is no result, so the search never lands on an empty screen.
async function go(hit: SettingsHit): Promise<void> {
  resultsOpen.value = false;
  searchOpen.value = false;

  if (pageKeyOf(hit.entry.tab as AgentTab) !== page.value?.page.value) {
    await router.push(organizationAddress(hit.entry.tab as AgentTab, route.query));
  }

  for (let turn = 0; turn < 20; turn++) {
    await nextTick();

    const target = document.getElementById(settingsAnchor(hit.entry.id));

    if (target !== null) {
      scrollWithin(target, "center");
      target.classList.add("settings-hit");
      setTimeout(() => target.classList.remove("settings-hit"), SETTINGS_HIT_HOLD_MS);

      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

// How long a found row holds its mark before letting it go: a stay, not a movement, so it is no motion length.
const SETTINGS_HIT_HOLD_MS = 1_200;

// --- A new company, the administrator's from the list's head ---

const adding = ref(false);
const addBusy = ref(false);
const addFailure = ref("");
const draft = reactive({ name: "" });
const addChanges = useOpenedWith(() => draft, { open: adding });

function openAdd(): void {
  draft.name = "";
  addFailure.value = "";
  adding.value = true;
}

// The company made, the list read again and the new company chosen.
async function add(): Promise<void> {
  addBusy.value = true;
  addFailure.value = "";
  try {
    const made = await $fetch<{ id: number }>("/api/organization/units", { method: "POST", body: { name: draft.name.trim(), parent: null } });

    await organizations.refresh();
    adding.value = false;
    choose(made.id);
  } catch (error) {
    addFailure.value = failureText(error, t("organization.error.failed"));
  } finally {
    addBusy.value = false;
  }
}
</script>
