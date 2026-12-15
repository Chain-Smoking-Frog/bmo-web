<template>
  <TodoPanel :place="place" :items="props.items" :query="props.query" />
</template>

<script setup lang="ts">
import { SIDE_PLACE } from "~/domain/side-lend";
import { lentRowsMounted } from "~/domain/todo-lend";

const props = defineProps<{ items: readonly number[]; query?: string }>();
// The panel's two copies draw the item window by where each stands, so this list stands where the panel that holds it does.
const place = inject(SIDE_PLACE, "aside");

onMounted(() => lentRowsMounted[place]++);
onBeforeUnmount(() => lentRowsMounted[place]--);
</script>
