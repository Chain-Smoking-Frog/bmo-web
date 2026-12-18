<template>
  <!-- Looking for one row among all of them. It reaches the archive rather than the rows on the screen, so the queue
       and the requests waiting on him are searched along with every finished item, and it matches what a row shows
       as well as what the item holds. -->
  <div ref="searchPlace" :class="inline ? 'flex min-w-0 flex-1 items-center gap-1' : 'border-b border-default px-3 py-2'">
    <!-- In the tab's row the box has no room of its own, so where the row leaves it less than a box needs it
         stands as the layer's search button, which drops the field at a comfortable width, the found
         count beside it. -->
    <SearchButton
      v-if="inline && folded"
      v-model="text"
      size="sm"
      :label="$t('side.label.todo')"
      :maxlength="TODO_SEARCH_LIMIT"
      :loading="reading && text.trim() !== ''"
    />
    <UInput
      v-else
      v-model="text"
      size="sm"
      class="w-full"
      icon="i-material-symbols-search"
      :placeholder="$t('todo.placeholder.search')"
      :aria-label="$t('todo.aria.search')"
      :maxlength="TODO_SEARCH_LIMIT"
      :loading="reading && text.trim() !== ''"
    >
      <template v-if="text !== '' || tally !== null" #trailing>
        <span v-if="tally !== null" class="text-sm text-muted tabular-nums" data-todo-search-count>{{ countText(tally) }}</span>
        <UTooltip v-if="text !== ''" :text="$t('todo.action.clear_search')">
          <UButton
            icon="i-material-symbols-close"
            color="neutral"
            variant="ghost"
            size="sm"
            :aria-label="$t('todo.action.clear_search')"
            @click="text = ''"
          />
        </UTooltip>
      </template>
    </UInput>
    <span v-if="inline && folded && tally !== null" class="text-sm text-muted tabular-nums" data-todo-search-count>{{ countText(tally) }}</span>
  </div>
</template>

<script setup lang="ts">
// The TODO panel's search box. What is typed stands here alone and goes to the panel as the phrase, so a keystroke
// draws the box and nothing of the list (docs/web.md, the TODO panel's section).
import { TODO_SEARCH_LIMIT } from "#shared/config";
import { useSearchFolds } from "bmo-ui/app/domain/search-fold";
import { countText } from "~/domain/numbers";

defineProps<{
  // Whether the board is being read, which the box says while there is a phrase.
  reading: boolean;
  // How many rows the search and the conditions found, once the answer stands, said inside the box at its right end
  // or beside the button a box folds to; none while nothing narrows the list.
  tally: number | null;
  // Whether it stands inside a row of buttons, as the side panel's TODO tab lays it.
  inline?: boolean;
}>();

const emit = defineEmits<{
  search: [text: string];
}>();

const text = ref("");

const searchPlace = useTemplateRef<HTMLElement>("searchPlace");
const folded = useSearchFolds(() => searchPlace.value);

watch(text, (phrase) => emit("search", phrase));
</script>
