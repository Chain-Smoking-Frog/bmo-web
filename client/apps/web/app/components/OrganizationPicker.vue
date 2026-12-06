<template>
  <!-- The organisation a reader chooses to set (docs/web.md, 「System and organisation」): the companies the reader may
       set and their units, in one tree searched by its words, a press on a node choosing it and closing the dialog; and,
       for the administrator, the add of a company. -->
  <UModal v-model:open="open" :title="$t('organization.title.choose')" :description="$t('organization.label.choose_description')" :ui="{ body: 'flex min-h-0 flex-col gap-2 p-0 sm:p-0' }">
    <template #body>
      <div class="flex shrink-0 items-center gap-2 px-4 pt-3">
        <UInput v-model="words" class="min-w-0 flex-1" icon="i-material-symbols-search" :placeholder="$t('common.placeholder.search')" :aria-label="$t('organization.label.list')" data-organization-picker-search />
        <IconButton v-if="props.administrator" size="sm" :icon="TAB_ADD_ICON" :label="$t('organization.action.add_company')" data-organization-add @click="emit('add')" />
      </div>
      <div class="max-h-[60vh] min-h-0 overflow-y-auto p-1" data-organization-picker>
        <p v-if="props.nodes === null" class="px-3 py-4 text-sm text-muted">{{ $t("common.status.loading") }}</p>
        <p v-else-if="shown.length === 0" class="px-3 py-4 text-sm text-muted" data-organization-picker-empty>{{ $t("organization.label.list_no_match") }}</p>
        <UTree v-else :items="shown" :get-key="(item: PickItem) => String(item.key)" :default-expanded="expanded" :model-value="chosenItem" :ui="{ listWithChildren: 'ms-5 border-s border-default ps-1' }" @update:model-value="picked">
          <template #item-label="{ item }">
            <span class="flex min-w-0 items-center gap-2" :data-organization-picker-node="item.key" :data-choice-tree-row="`${typeof item.key}:${item.key}`">
              <UAvatar v-if="item.face" v-bind="item.face" size="2xs" class="shrink-0" data-choice-tree-picture />
              <UIcon v-else-if="item.mark" :name="item.mark" class="size-5 shrink-0 text-muted" data-choice-tree-icon />
              <span class="truncate">{{ item.label }}</span>
              <UBadge v-if="item.badge" color="neutral" variant="subtle" size="sm">{{ item.badge }}</UBadge>
            </span>
          </template>
        </UTree>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { TAB_ADD_ICON } from "~/domain/tab-create";

import type { AvatarProps } from "@nuxt/ui";
import type { OrganizationNode } from "~/domain/organization";

interface Props {
  /** The companies the reader may set and their units, none until read. */
  nodes: OrganizationNode[] | null;
  /** The node standing chosen, where it is one of the tree's. */
  chosen: string | number | null;
  administrator: boolean;
}

const props = defineProps<Props>();

const open = defineModel<boolean>("open", { default: false });

const emit = defineEmits<{ choose: [node: number]; add: [] }>();

const words = ref("");

// A node as the tree draws it.
interface PickItem {
  key: string | number;
  label: string;
  // What a node leads with, its unit's picture or else its mark; drawn by the row itself rather than handed to the tree.
  face?: AvatarProps;
  mark?: string;
  badge?: string;
  children?: PickItem[];
}

function item(node: OrganizationNode): PickItem {
  return { key: node.key, label: node.label, ...(node.face ? { face: node.face } : {}), ...(node.icon ? { mark: node.icon } : {}), ...(node.badge ? { badge: node.badge } : {}), ...(node.children === undefined ? {} : { children: node.children.map(item) }) };
}

// The nodes whose own words or a descendant's hold every word typed, each kept with the path to a match.
function matching(nodes: readonly PickItem[], wanted: readonly string[]): PickItem[] {
  return nodes.flatMap((node) => {
    const children = node.children === undefined ? [] : matching(node.children, wanted);
    const own = wanted.every((word) => node.label.toLowerCase().includes(word));

    if (!own && children.length === 0) return [];

    return [{ ...node, ...(node.children === undefined ? {} : { children: own ? node.children : children }) }];
  });
}

const shown = computed(() => {
  const wanted = words.value.toLowerCase().split(/\s+/).filter((word) => word !== "");

  const all = props.nodes === null ? [] : props.nodes.map(item);

  return wanted.length === 0 ? all : matching(all, wanted);
});

// Every branch stands open, so a unit is in view as the dialog opens and as the words narrow the tree.
const expanded = computed(() => {
  const keys: string[] = [];
  const walk = (nodes: readonly PickItem[]): void => {
    for (const node of nodes) {
      if (node.children !== undefined && node.children.length > 0) {
        keys.push(String(node.key));
        walk(node.children);
      }
    }
  };

  walk(shown.value);

  return keys;
});

const chosenItem = computed(() => {
  const find = (nodes: readonly PickItem[]): PickItem | undefined => {
    for (const node of nodes) {
      if (node.key === props.chosen) return node;

      const below = node.children === undefined ? undefined : find(node.children);

      if (below !== undefined) return below;
    }

    return undefined;
  };

  return find(shown.value);
});

function picked(item: unknown): void {
  const node = item as PickItem | undefined;

  if (node === undefined || typeof node.key !== "number") return;

  emit("choose", node.key);
  open.value = false;
}

watch(open, (now) => {
  if (now) words.value = "";
});
</script>
