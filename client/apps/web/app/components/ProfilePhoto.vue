<!-- The one way a profile photo stands on the console (docs/web.md, 「Profile photos」): a room's, a person's or a
     chat agent's face wherever a screen names one, with the press that opens its picture whole held in here, so no
     screen builds it again and no row is drawn without it. The press reaches no further than the face: it stops in
     here, so a row that opens something of its own still opens that from its words. A face standing as its letter has
     nothing to open and stays no control, and so does one whose row keeps its own press (`enlarge` off), where the
     picture is the row's only handle. A size, a class or a mark a row hands this component is merged onto the avatar
     itself, its class kept beside the one the face carries. -->
<template>
  <UTooltip v-if="props.enlarge && props.face.src" :text="enlargeSaid">
    <span
      role="button"
      tabindex="0"
      class="flex shrink-0 cursor-zoom-in rounded-full transition-shadow hover:ring-2 hover:ring-primary/40 active:ring-2 active:ring-primary/60"
      :aria-label="enlargeSaid"
      @click.prevent.stop="enlarge"
      @keydown.enter.stop.prevent="enlarge"
      @keydown.space.stop.prevent="enlarge"
    >
      <UAvatar v-bind="avatar" />
    </span>
  </UTooltip>
  <UAvatar v-else v-bind="avatar" />

  <!-- The viewer stands once its face has been pressed and stays for as long as the face does; one is open at a
       time, and closing hands the keyboard back to the face that opened it. -->
  <ImageViewer v-if="standing" v-model:open="showing" :src="props.face.src ?? ''" :title="$t('room.label.avatar_of', { name: props.name })" />
</template>

<script setup lang="ts">
import type { AvatarProps } from "@nuxt/ui";

interface Props {
  // What the face wears: its picture, or its letter on its own colour where it has none.
  face: AvatarProps;
  // Whose face it is, said in the label of its press and in the title of the viewer it opens.
  name: string;
  // Whether the face opens whole when pressed. It does, wherever the reader may press the face itself; where the row
  // keeps its own press — folded to the picture alone, or a list row that only opens the room — it stays no control.
  enlarge?: boolean;
}

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<Props>(), { enlarge: true });

const { t } = useI18n();

// The face with whatever the row hands the component laid over it, classes joined rather than one replacing the other,
// so the avatar is drawn whole and stands the size and mark the row asks.
const attrs = useAttrs() as Record<string, unknown>;
const avatar = computed<Record<string, unknown>>(() => {
  const face = props.face as Record<string, unknown>;
  const klass = [face["class"], attrs["class"]].filter((part) => part !== undefined && part !== "").join(" ");

  return { ...face, ...attrs, "data-profile-face": true, ...(klass === "" ? {} : { class: klass }) };
});

const standing = ref(false);
const showing = ref(false);

const enlargeSaid = computed(() => t("room.aria.avatar_enlarge", { name: props.name }));

function enlarge(): void {
  standing.value = true;
  showing.value = true;
}
</script>
