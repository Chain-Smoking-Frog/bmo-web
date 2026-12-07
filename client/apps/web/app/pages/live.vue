<!-- An address kept so a link made to it lands on the reader's own agents (docs/web.md, 「Monitor screen」). -->
<template>
  <div />
</template>

<script setup lang="ts">
definePageMeta({ redirect: { path: "/organization", query: { company: "me", tab: "agents" } } });
</script>
