<!-- An older address of the marketplace, which forwards to /marketplace with the query it carries, so a link written to
     it still opens (docs/web.md, 「App catalogue」). -->
<template>
  <div />
</template>

<script setup lang="ts">
definePageMeta({ redirect: (to) => ({ path: "/marketplace", query: to.query }) });
</script>
