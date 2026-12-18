<template>
  <!-- The chat agent's row while it only listens (docs/web.md, 「The listening row」): two plain lines under
       the row's name, still, in the room's muted words — that the room's chat is on and that it
       listens. Neither wraps, so the row keeps its height. -->
  <p class="min-w-0 text-sm leading-(--chat-meta-line) text-muted whitespace-nowrap" data-listening-enabled>{{ lines.enabled }}</p>
  <p class="min-w-0 text-sm leading-(--chat-meta-line) text-muted whitespace-nowrap" data-listening>{{ lines.state }}</p>
</template>

<script setup lang="ts">
import { listeningLines } from "~/domain/working";

interface Props {
  name: string;
}

const props = defineProps<Props>();

const { t } = useI18n();
const lines = computed(() => listeningLines(t, props.name));
</script>
