<template>
  <!-- The platform's operations apart from its supply (docs/web.md, 「System and organisation」, the deploys and notices
       page): how often the agency puts the waiting commits live, the spans and sizes of its queue notices, and the
       owner's notice switches, each a group of its own under its name. -->
  <div class="flex flex-col gap-4" data-platform-operations>
    <DeployFlushSetting />

    <NoticeSettingsGroup />

    <NoticeSwitchSetting />
  </div>
</template>
