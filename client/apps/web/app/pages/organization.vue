<template>
  <!-- The organisation screen (docs/web.md, 「System and organisation」): one tree of the organisations at its left, companies at
       its top and their units under them, and the node chosen at its right, two regions parted by a splitter whose
       width this browser keeps, each scrolling on its own. On a narrow screen the node chosen fills the body and the
       tree rises as a bottom drawer from the button at the start of the head row, which carries its name. Inside the
       node chosen the head row stands over the page open: its tabs where it holds two or more, on a line of their own
       on a narrow screen with the open one scrolled into view, else its name; and the open tab's own add at the right
       end. A tab's content stands in a reading column centred in the region, the region's padding outside it, and
       scrolls; a tab laid across the whole region takes it unpadded and scrolls its own parts. A reader with no
       organisation to set is told so, with no tab. -->
  <UDashboardPanel id="organization" :ui="{ body: 'p-0 sm:p-0 gap-0 [&>*]:max-w-none' }">
    <template #header>
      <ConsoleTitleBar :title="$t('screens.label.organization')" icon="i-material-symbols-settings" />
    </template>

    <template #body>
      <!-- What the screen sets (docs/web.md, 「System and organisation」): the reader's own; the platform's, for the
           administrator; and an organisation, a company or a unit chosen in its own dialog, the bar naming the one chosen. With
           none to set, no bar and no tab: the words saying so alone, and the administrator's add of a company beside
           them, so the first is made there. -->
      <div class="flex min-h-0 min-w-0 flex-1 flex-col">
          <div v-if="!none" :class="['flex min-h-12 shrink-0 items-center gap-1 overflow-x-auto px-2 sm:px-4 [scrollbar-width:none]', TAB_ROW_LINE]" role="toolbar" :aria-label="$t('organization.label.list')">
            <UButton
              v-for="linked in linkNodesFor(reach)"
              :key="linked"
              :color="link === linked ? 'primary' : 'neutral'"
              :variant="link === linked ? 'soft' : 'ghost'"
              :icon="LINK_NODES[linked].icon"
              :label="$t(LINK_NODES[linked].label)"
              :aria-pressed="link === linked"
              @click="choose(linked)"
            />
            <UButton
              :color="link === null && chosen !== null ? 'primary' : 'neutral'"
              :variant="link === null && chosen !== null ? 'soft' : 'ghost'"
              :icon="chosenFace === undefined ? COMPANY_ICON : undefined"
              :avatar="chosenFace"
              :label="link === null && chosen !== null ? chosenName : $t('organization.label.organization')"
              trailing-icon="i-material-symbols-unfold-more"
              :aria-pressed="link === null && chosen !== null"
              class="min-w-0"
              @click="picking = true"
            />
          </div>

          <div v-if="none" class="mx-auto flex w-full max-w-3xl items-center gap-2 p-4">
            <EmptyState class="min-w-0 flex-1" :text="$t('organization.label.list_none')" />
          </div>

          <section v-else class="flex min-h-0 min-w-0 flex-1 flex-col" :aria-label="chosenName">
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
                  <!-- The head row: on a phone the two trees' buttons, the node's then the page's; the page's tabs, or
                       its name where it holds one; the agent tabs' search; and the open tab's add. -->
                  <div :class="['flex min-h-12 shrink-0 items-center gap-x-2 ps-2 pe-4 sm:ps-4', TAB_ROW_LINE, OPENER_GIVES_WAY]">
                    <component :is="pageOpener" />
                    <span v-if="narrow" class="flex-1" />
                    <div v-else-if="tabbed" ref="tabRow" class="flex h-12 min-w-0 flex-1 self-stretch">
                      <UTabs :model-value="open!.tab.value" :items="tabItems" :content="false" color="neutral" variant="link" size="sm" class="min-w-0 flex-1 self-stretch" :ui="TAB_ROW_UI" :aria-label="pageName" @update:model-value="(value: string | number) => openTab(String(value))" />
                    </div>
                    <h2 v-else class="min-w-0 flex-1 truncate text-sm font-semibold text-highlighted">{{ pageName }}</h2>

                    <!-- The agent tabs' own search, over every one of the page at once: a box where there is room, a
                         button opening the same search where the row holds tabs or is narrow (docs/web.md,
                         「System and organisation」). -->
                    <UPopover v-if="agentInRow && !narrow && !tabbed" v-model:open="resultsOpen" :content="{ align: 'end', onOpenAutoFocus: (event: Event) => event.preventDefault() }">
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

                    <!-- The open tab's add: the row's grey icon on a phone, named by its tooltip, and wider its name
                         beside the icon, so it is found at a glance. -->
                    <template v-if="tabAdd !== null">
                      <IconButton v-if="narrow" size="sm" :icon="TAB_ADD_ICON" :label="tabAdd.label" :disabled="tabAdd.disabled" data-tab-add @click="tabAdd.open()" />
                      <UButton
                        v-else
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        class="h-7 shrink-0"
                        :icon="TAB_ADD_ICON"
                        :label="tabAdd.label"
                        :aria-label="tabAdd.label"
                        :disabled="tabAdd.disabled"
                        data-tab-add
                        @click="tabAdd.open()"
                      />
                    </template>
                  </div>

                  <div v-if="tabbed && narrow" ref="tabRow" :class="['flex h-10 shrink-0 px-2', TAB_ROW_LINE]">
                    <UTabs :model-value="open!.tab.value" :items="tabItems" :content="false" color="neutral" variant="link" size="sm" class="min-w-0 flex-1 self-stretch" :ui="TAB_ROW_UI" :aria-label="pageName" @update:model-value="(value: string | number) => openTab(String(value))" />
                  </div>

                  <!-- The body stands empty in the server's draw and says it is busy only once the browser has taken the
                       page over and its reads are asked, as `docs/skeleton-loading.md` holds every screen to. -->
                  <div v-if="open === null || (chosen === null && link === null)" class="flex min-h-0 min-w-0 flex-1 flex-col" :role="waitingReady ? 'status' : undefined" :aria-busy="waitingReady" />

                  <!-- The open tab alone: a table across the whole region in its own box, every other tab in the centred
                       reading column, whose top padding lets a table head stuck at the scroller's top stand flush. -->
                  <div
                    v-else
                    ref="body"
                    :class="['flex min-h-0 min-w-0 flex-1 flex-col', filled ? 'overflow-hidden' : 'overflow-x-hidden overflow-y-auto px-4 pb-4']"
                    :data-organization-section="open.tab.value"
                  >
                    <div :class="filled ? 'contents' : 'mx-auto flex w-full min-w-0 max-w-3xl flex-col pt-4'">
                      <component :is="shown?.component" :key="`${chosenNode}:${shown?.id}`" ref="section" v-bind="shownProps" />
                    </div>
                  </div>
                </div>
              </template>
            </ChoiceTree>
          </section>
      </div>

      <OrganizationPicker v-model:open="picking" :nodes="pickerNodes" :chosen="link === null ? chosenNode : null" :administrator="administrator" @choose="choose" @add="openAdd" />

      <!-- The same search as a modal where the row has no room for the box. -->
      <SettingsDialog v-model:open="searchOpen" :title="$t('agents.placeholder.find_settings')">
        <UInput v-model="query" class="w-full" icon="i-material-symbols-search" :placeholder="$t('agents.placeholder.find_settings')" :aria-label="$t('agents.placeholder.find_settings')" autofocus />
        <SettingsResults :hits="hits" :query="query" @go="go" />
      </SettingsDialog>

      <!-- A new company: one name, and one save at its foot (docs/web.md, 「System and organisation」). -->
      <SettingsDialog v-model:open="adding" :title="$t('organization.action.add_company')" :dirty="addChanges">
        <UForm id="company-add-form" :state="draft" class="flex flex-col gap-4" @submit="add">
          <UFormField :label="$t('organization.label.name')" name="name" required>
            <UInput v-model="draft.name" class="w-full" />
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
import { useConsoleScreens } from "~/domain/console-screens";
import type { ConsolePanelOffer } from "~/domain/panel-lend";
import { CONSOLE_PANELS, NO_PANELS } from "~/domain/panel-lend";
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { scrollWithin } from "bmo-ui/app/domain/scroll-within";
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";

import { searchSettings, settingsAnchor } from "~/domain/agent-settings";
import { useHeldHeads } from "~/domain/held-heads";

import { useAdministrator, useSignedUser } from "~/domain/access";
import {
  COMPANY_ICON,
  LINK_NODES,
  ORGANIZATION_KEY,
  PERSON_NODE,
  UNIT_KEY,
  chosenOrganization,
  companyOfNode,
  linkChosen,
  linkNodesFor,
  organizationLinkAddress,
  organizationAddress,
  organizationMovedAway,
  organizationNodeAddress,
  organizationNodes,
  ORGANIZATION_GROUPS,
  organizationPages,
  organizationTabs,
  organizationPageOf,
  organizationRowPages,
  organizationTabNamed,
  organizationTabsFor,
  pageKeyOf,
  platformOnlyTab,
  unitPicture,
  useOrganizationReader,
  useOrganizations
} from "~/domain/organization";
import { shownName } from "~/domain/axes";
import { keepOrganizationView, keptOrganizationAddress, readOrganizationView } from "~/domain/organization-view";
import { registrationName, usedByText } from "~/domain/registry";
import { ensureSectionAccess, useSectionAccess, useSectionAccessReady } from "~/domain/section-access";
import { PERSON_PANE_KEY } from "~/domain/person-panes";
import { TAB_ADD_ICON, sectionAdd } from "~/domain/tab-create";
import { revealOpenTab } from "~/domain/tab-row";
import { AGENT_SECTIONS, mayRead, mayWrite } from "#shared/sections";
import { ORGANIZATION_PATH, PLATFORM_NODE } from "#shared/paths";

import type { AgentTab, SettingsEntry, SettingsHit } from "~/domain/agent-settings";
import type { LinkNode, OrganizationTab } from "~/domain/organization";
import type { TabCreate } from "~/domain/tab-create";
import type { SideNode } from "bmo-ui/app/domain/side-parts";
import type { CatalogueView, ModelPage } from "#shared/agency";
import type { AgentSection } from "#shared/sections";
import type { RepositoryView, RolesView } from "#shared/axes";
import type { RosterDetail } from "#shared/roster";
import type { Component } from "vue";

// A member opens it for the organisations where they head a unit, manage the supply or head the company; one with
// none is told so (docs/web.md, 「System and organisation」).
definePageMeta({ member: true });

const route = useRoute();
const screens = useConsoleScreens();
const panels = inject<ConsolePanelOffer>(CONSOLE_PANELS, NO_PANELS);
// Every tab of the screen, one whose panel's bundle did not load left out.
const everyTab = computed(() => organizationTabs(screens.value).filter((tab) => tab.panel === undefined || !panels.missing(tab.panel.service, tab.panel.name)));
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
// Whether the screen is being taken to the node and page this browser last kept; until the address names something,
// no company is drawn and none is read.
const restoring = ref(false);

watch(
  () => Object.keys(route.query).length > 0,
  (named) => {
    if (named) restoring.value = false;
  }
);
const listed = computed(() => (mounted.value ? organizations.list.value : null));
const treeUnits = computed(() => (mounted.value ? organizations.units.value : null));

// Whether to restore is settled once, as the screen is entered: the screen empties its own address at times.
onMounted(() => {
  const kept = Object.keys(route.query).length === 0 ? readOrganizationView(everyTab.value) : null;

  if (kept !== null) {
    restoring.value = true;
    void router.replace({ ...keptOrganizationAddress(kept), hash: route.hash }).then(
      (failure) => {
        if (failure) restoring.value = false;
      },
      () => {
        restoring.value = false;
      }
    );
  }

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
  if (restoring.value) return null;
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
  if (restoring.value) return null;

  const named = linkChosen(route.query, reach.value);

  if (named !== null) return named;

  return listed.value !== null && listed.value.length === 0 ? (linkNodesFor(reach.value)[0] ?? null) : null;
});
const chosenNode = computed(() => link.value ?? chosenUnit.value?.id ?? chosen.value?.id ?? null);
// The picture of the organisation or unit chosen, which the scope bar's button leads with in place of its building.
const chosenFace = computed(() => {
  if (link.value !== null || chosen.value === null) return undefined;

  const company = chosen.value;
  const picture = chosenUnit.value?.picture ?? company.picture ?? treeUnits.value?.find((unit) => unit.id === company.id)?.picture;

  return unitPicture({ name: chosenName.value ?? company.name, picture });
});
const chosenName = computed(() => (link.value !== null ? t(LINK_NODES[link.value].label) : (chosenUnit.value?.name ?? chosen.value?.name)));

// The organisations the picker offers, each company's units under it; none until both are read. The reader's own and
// the platform's stand on the scope bar beside it.
const pickerNodes = computed(() => (listed.value === null || treeUnits.value === null ? null : organizationNodes(listed.value, treeUnits.value)));
// Whether the organisation picker stands open.
const picking = ref(false);

// Each tab says which readers it stands for; who reads is known at once for the administrator, and for a member once
// the people roster and the supply read have said whether they cover the organisation chosen. Until then the row
// holds the tab the address names as well, chosen, and the region draws no tab not yet known to stand for the reader:
// the server draws the page before it knows, and a tab it drew that the browser then took away would leave the
// server's markup behind on the page.
const reader = useOrganizationReader(() => (link.value !== null ? null : (chosen.value?.id ?? null)));

const brought = panels.at("organization-tab");

const tabs = computed(() => organizationTabsFor(reader.value, link.value, everyTab.value));
const open = computed(() => organizationPageOf(route.query.tab, reader.value, link.value, everyTab.value));
const pageChosen = computed(() => open.value?.page.value ?? pageKeyOf(route.query.tab, everyTab.value) ?? null);
const rowPages = computed(() => organizationRowPages(reader.value, route.query.tab, link.value, everyTab.value));
const pageName = computed(() => (open.value === null ? "" : t(open.value.page.label)));

// The settings tree: the branches the node holds a page of, each holding its pages, and a page of no branch on its own
// at the top, in the tree's order. A branch leads with its icon, a page under it stands by its name alone.
const GROUP_KEY = "group:";
const pageNodes = computed<SideNode[] | null>(() => {
  if (rowPages.value.length === 0) return null;

  const held = new Set(rowPages.value.map((view) => view.page.value));
  const list: SideNode[] = [];

  for (const one of organizationPages(everyTab.value)) {
    if (!held.has(one.value)) continue;
    if (one.group === null) {
      list.push({ key: one.value, label: t(one.label), icon: one.icon });
      continue;
    }

    const key = `${GROUP_KEY}${one.group}`;
    let branch = list.find((node) => node.key === key);

    if (branch === undefined) {
      const group = ORGANIZATION_GROUPS.find((each) => each.value === one.group)!;

      branch = { key, label: t(group.label), icon: group.icon, children: [] };
      list.push(branch);
    }

    (branch.children as SideNode[]).push({ key: one.value, label: t(one.label) });
  }

  return list;
});

// A branch chosen opens the first of its pages the node holds; a page chosen opens it.
function choosePage(key: string | number): void {
  const named = String(key);

  if (named.startsWith(GROUP_KEY)) {
    const first = rowPages.value.find((view) => view.page.group === named.slice(GROUP_KEY.length));

    if (first !== undefined) setTab(first.page.value);

    return;
  }

  setTab(named);
}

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

      // A tab another one of its page shows in its place opens that one, at the person's own tab where it shows them
      // person by person.
      const named = typeof asked === "string" ? organizationTabNamed(asked, everyTab.value) : null;
      const covering = named?.coveredBy === undefined ? undefined : list.find((one) => one.value === named.coveredBy);

      if (named !== null && covering !== undefined && (reader.value.known || link.value !== null)) {
        void router.replace(
          organizationAddress(covering.value, route.query, {
            ...(route.query.user === undefined ? {} : { user: route.query.user }),
            ...(named.coveredPane === undefined ? {} : { [PERSON_PANE_KEY]: named.coveredPane })
          })
        );

        return;
      }

      // An address naming one of the platform's three tabs with no node chosen — the console search's entry and the
      // settings dialog's door among them — names the platform's link for the administrator, with no step; a member
      // opens none of the three, and the rule below lands them on the first tab they may (docs/web.md,
      // 「System and organisation」).
      const platformTab = platformOnlyTab(asked);

      if (platformTab !== null && reader.value.administrator && route.query[ORGANIZATION_KEY] === undefined && personAsked.value === null) {
        void router.replace(organizationLinkAddress(PLATFORM_NODE, route.query, platformTab.value));

        return;
      }

      if (asked !== undefined && reader.value.known && !list.some((one) => one.page === pageKeyOf(asked, everyTab.value))) {
        void router.replace(organizationAddress(list[0]!.page, route.query));

        return;
      }

      // A tab the node does not offer while its page stands there leaves the page's first one, which the address names.
      if (named !== null && named.value !== named.page && reader.value.known && !list.some((one) => one.value === named.value) && list.some((one) => one.page === named.page)) {
        void router.replace(organizationAddress(named.page, route.query, route.query.user === undefined ? {} : { user: route.query.user }));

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

// The node the address names and the tab drawn there are kept for the next time the screen is entered with no
// address; a node the address does not name itself, as the reader's own with no organisation is, is not kept.
onMounted(() =>
  watch(
    () => [link.value, chosen.value?.id, askedUnit.value, open.value?.tab.value, route.query[ORGANIZATION_KEY]] as const,
    ([linked, company, unit, tab, named]) => {
      if (router.currentRoute.value.path !== ORGANIZATION_PATH || tab === undefined) return;

      const node = linked ?? company;

      if (node === undefined || named !== String(node)) return;

      keepOrganizationView({ node, unit: linked === null ? unit : null, tab });
    },
    { immediate: true }
  )
);

// The page stands in the address, and moving to another page or tab is a step of the history that keeps the node
// chosen; the first is the node's own address.
function setTab(next: string): void {
  if (next === pageChosen.value) return;

  void router.push(organizationAddress(next, route.query));
}

function openTab(next: string): void {
  if (next === open.value?.tab.value) return;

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

const body = useTemplateRef<HTMLElement>("body");
const filled = computed(() => open.value !== null && open.value.tab.wide);

// A tab laid in the column scrolls in the region and holds its tables' heads at the region's top; the region stands
// from one tab to the next, so each starts at its own top.
useHeldHeads(() => (filled.value ? null : body.value));

watch(
  () => open.value?.tab.value,
  () => {
    if (body.value !== null) body.value.scrollTop = 0;
  },
  { flush: "post" }
);

// The open tab's component, which names its own create and its tabs' counts.
const section = useTemplateRef<TabCreate>("section");
const tabbed = computed(() => (open.value?.sections.length ?? 0) > 1);
const tabItems = computed(() => (open.value?.sections ?? []).map((one) => ({ value: one.value, label: t(one.label), badge: section.value?.tabCounts?.[one.value] || undefined })));
const tabRow = useTemplateRef<HTMLElement>("tabRow");

watch(
  () => [open.value?.tab.value, tabRow.value, tabItems.value.length] as const,
  () => void nextTick(() => revealOpenTab(tabRow.value)),
  { immediate: true, flush: "post" }
);

// The open tab's own create, which its component names and opens itself; a component with none stands no add.
const tabAdd = computed(() => sectionAdd(section.value ?? undefined));

// On a phone the tree's button shares the tab row with the tabs, the agent tabs' search and the open tab's add, and
// the button is drawn by the tree, so it is told there: it gives way to its own name, which reads whole in its
// tooltip when cut, and the tabs hold the larger share of what the icons leave.
const OPENER_GIVES_WAY = "[&_[data-choice-sidebar-open]]:min-w-0 [&_[data-choice-sidebar-open]]:max-w-[32%]";

// Each component, made once and loaded the first time it is drawn: its own at a company or a unit, its view of the
// link at a link of the chain. It is keyed by what loads it and the node chosen, so tabs drawn from one component keep
// it, and nothing one node read stands in another's.
const components = new Map<OrganizationTab["load"], { id: number; component: Component }>();

const shown = computed(() => {
  const tab = open.value?.tab;

  if (tab?.panel !== undefined) {
    const { service, name } = tab.panel;
    const panel = brought.value.find((one) => one.service === service && one.name === name);

    return panel === undefined || chosenNode.value === null ? null : { id: `${service}/${name}`, component: panel.component };
  }

  const load = tab === undefined ? undefined : link.value !== null ? tab.links?.[link.value] : tab.load;

  if (load === undefined) return null;
  if (!components.has(load)) components.set(load, { id: components.size, component: markRaw(defineAsyncComponent(load)) });

  return components.get(load)!;
});

// A tab across the region is handed the company at a link of the chain too.
const shownProps = computed(() => {
  const tab = open.value?.tab;

  if (tab === undefined) return {};
  if (tab.panel !== undefined) return { link: link.value ?? `unit:${chosenNode.value}` };

  return { ...agentPropsOf(tab.value), ...tab.props, ...(filled.value || link.value === null ? { company: chosen.value } : {}) };
});

// --- The agent tabs: their sections' access, the search over them, and what their rows are handed ---

// The five sections joined the screen as tabs at the nodes they stand under (docs/web.md,
// 「System and organisation」, the agent tabs). Their parts of the row — the search and the open section's own
// writability — are the screen's, so the parts read them from here.
const access = useSectionAccess();
const accessReady = useSectionAccessReady();

if (!accessReady.value) await ensureSectionAccess().catch(() => null);

const narrow = useNarrow();

const agentSections = AGENT_SECTIONS as readonly string[];
const pageSections = computed(() => (open.value?.sections ?? []).map((one) => one.value));
const agentRowSections = computed(() => pageSections.value.filter((one): one is AgentSection => agentSections.includes(one)));
const agentInRow = computed(() => agentRowSections.value.length > 0);

// What an agent section is handed: writability its own section says, and the search's phrase for its rows to mark
// themselves with; any other section is handed nothing of it.
function agentPropsOf(key: string): Record<string, unknown> {
  if (!(agentRowSections.value as string[]).includes(key)) return {};

  return { readonly: !administrator.value && !mayWrite(access.value, key as AgentSection), query: query.value };
}

function readable(section: AgentSection): boolean {
  return !accessReady.value || mayRead(access.value, section);
}

// Every part the reader may read, read once under the plain keys the settings share, so the search looks over all of
// them at once — asked only where this node's row holds the tab, so an organisation opened for its people sends no
// read of agents the node could not answer.
const { data: roles, refresh: rereadRoles } = useFetch<RolesView>("/api/roles", { key: "roles", lazy: true, server: false, immediate: false });
const { data: repositories, refresh: rereadRepositories } = useFetch<RepositoryView[]>("/api/repositories", { key: "repositories", lazy: true, server: false, immediate: false });
const { data: models, refresh: rereadModels } = useFetch<ModelPage>("/api/models", { key: "models", lazy: true, server: false, immediate: false });
const { data: catalogue, refresh: rereadCatalogue } = useFetch<CatalogueView>("/api/model-catalogue", { key: "model-catalogue", lazy: true, server: false, immediate: false });

watch(
  agentRowSections,
  (sections) => {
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

  if (hit.entry.tab !== open.value?.tab.value) {
    await router.push(organizationAddress(hit.entry.tab as AgentTab, route.query));
  }

  for (let attempt = 0; attempt < 20; attempt++) {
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
