<template>
  <!-- The foot of a bubble: its meta line, inside the bubble (docs/web.md, the room screen's meta line section).
       It stands in the bubble's own flow: at the end of the words' last line where it is their time and marks alone
       and that line leaves it room, else on a line of its own under them; over the foot of a picture with nothing
       under it, it stands on a ground of its own. Only the time and its marks stand on it; what the room reacted
       with is a row's own line above it, drawn by the row. -->
  <div v-if="props.clock" data-meta :data-meta-inline="inline ? '' : undefined" class="flex min-w-0 flex-wrap items-end gap-(--chat-meta-gap) text-sm leading-(--chat-meta-line) whitespace-nowrap tabular-nums" :class="lineLook">
    <!-- Everything on the line is one size, one line height and one colour on one middle line, and its figures are
         tabular. The time and the send mark, which are the message's own, stand at the trailing end. -->
    <span ref="trail" data-meta-trail class="ms-auto flex shrink-0 items-center gap-(--chat-meta-gap)">
      <slot name="clock" />
    </span>
  </div>
</template>

<script setup lang="ts">
interface Props {
  // Whether the line closes a picture with nothing under it, so it may stand over the picture's foot.
  overPicture?: boolean;
  // Whether the line closes a sticker standing with no bubble, so it may stand beside the sticker's foot.
  besidePicture?: boolean;
  // Whether anything stands in the line's clock: a message's time and send mark, which a running
  // turn has none of.
  clock?: boolean;
  // Whether the line follows the words straight, with nothing between them, so it may stand at the
  // end of their last line.
  afterWords?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  overPicture: false,
  besidePicture: false,
  clock: true,
  afterWords: false
});

// How wide the line stands at the end of the words' last line, which the words keep blank for it;
// null while it stands on a line of its own.
const emit = defineEmits<{ room: [width: number | null] }>();

// Whether the line stands over a picture's foot, or beside a sticker's, since it is the time and its
// marks alone: it stands on the picture's own ground there, and in the sticker row's flow beside the
// sticker.
const over = computed<boolean>(() => props.overPicture || props.besidePicture);

// How wide the trailing end stands, read off the page as it is drawn: a send mark changing moves it,
// so a width fixed in advance would be wrong. It is read once the moment the line is put in, in the
// same update that puts it in, so the line stands at the end of the words from the bubble's first
// layout: a sent bubble's flight copies it then, and a width first told by the observer a frame later
// would leave the copy with the line under the words (docs/web.md, 「What arrives comes in at the
// end」).
const trail = useTemplateRef<HTMLElement>("trail");
const trailWidth = ref<number | null>(null);

watch(
  trail,
  (element, _was, onCleanup) => {
    if (element === null || typeof ResizeObserver === "undefined") {
      trailWidth.value = null;

      return;
    }

    const measure = (): void => {
      trailWidth.value = Math.ceil(element.getBoundingClientRect().width);
    };
    const observer = new ResizeObserver(measure);

    measure();

    observer.observe(element);
    onCleanup(() => observer.disconnect());
  },
  { immediate: true }
);

// The line stands at the end of the words' last line, as Telegram lays it, only where it is the
// time and its marks alone straight after the words, and once its width is known for the words to
// keep blank (docs/web.md, the room screen's meta line section); otherwise it stands on a line of its own.
const inline = computed<boolean>(() => props.afterWords && !over.value && trailWidth.value !== null);

watch(
  () => (inline.value ? trailWidth.value : null),
  (width) => emit("room", width),
  { immediate: true }
);

// The line's own look: over a picture it is the image overlay chip (docs/web.md, 「The image overlay
// chip」), on a dark translucent ground in light letters, 4px in from the picture's corner and in the
// corners that inset leaves, or the same chip in the sticker row's flow beside the sticker, 8px of
// room at both ends and 4px between its parts, and nothing in it picked up or dragged by a held
// finger. In the words' flow it is muted: at the end of their last line, laid over the blank they
// keep for it at the bubble's trailing foot, or else on a line of its own under them, its trailing
// end at the bubble's trailing edge (docs/web.md, the room screen's meta line section).
const lineLook = computed<string>(() => {
  if (over.value) {
    const chip = "rounded-sm px-2 text-white select-none [-webkit-user-drag:none]";

    // Beside a sticker it stands on the page's own ground, whose light theme needs a darker step
    // for its letters to read at 4.5:1.
    return props.besidePicture ? `bg-black/60 ${chip}` : `absolute end-1 bottom-1 bg-black/50 ${chip}`;
  }

  if (inline.value) {
    return "absolute end-(--chat-pad-x) bottom-(--chat-pad-y) text-muted";
  }

  return "basis-full text-muted";
});
</script>
