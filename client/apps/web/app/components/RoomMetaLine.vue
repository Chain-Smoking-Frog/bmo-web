<template>
  <!-- The foot of a bubble: its meta line, inside the bubble (docs/web.md, the room screen's meta line section).
       It stands at the bubble's trailing foot on the blank kept beside the last line, without taking a line in the
       flow; over the foot of a picture with nothing under it, it stands on a ground of its own. Only the time, its
       marks and the play chip stand on it; what the room reacted with is a row's own line above it, drawn by the row. -->
  <div data-meta :data-meta-over="over ? '' : undefined" class="flex min-w-0 flex-wrap items-end gap-(--chat-meta-gap) text-sm leading-(--chat-meta-line) whitespace-nowrap tabular-nums" :class="lineLook">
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
  // Whether nothing stands above the line, so it takes a row of its own and gives the bubble its size.
  alone?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  overPicture: false,
  besidePicture: false,
  alone: false
});

// How wide the trailing end stands, which the bubble keeps as its least width.
const emit = defineEmits<{ room: [width: number | null] }>();

// Whether the line stands over a picture's foot, or beside a sticker's, since it is one short row of
// the time and its marks: it stands on the picture's own ground there, and in the sticker row's flow beside the
// sticker.
const over = computed<boolean>(() => props.overPicture || props.besidePicture);

// How wide the trailing end stands, read off the page as it is drawn: a send mark changing moves it,
// so a width fixed in advance would be wrong. It is read once the moment the line is put in, in the
// same update that puts it in, so the bubble holds the room the line asks from its first layout: a
// sent bubble's flight copies it then.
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

watch(
  trailWidth,
  (width) => emit("room", width),
  { immediate: true }
);

// The line's own look: over a picture it is the image overlay chip (docs/web.md, 「The image overlay
// chip」), on a dark translucent ground in light letters, 4px in from the picture's corner and in the
// corners that inset leaves, or the same chip in the sticker row's flow beside the sticker, 8px of
// room at both ends and 4px between its parts, and nothing in it picked up or dragged by a held
// finger. With nothing above it, it is a muted row of its own. Otherwise it stands at the bubble's trailing foot on the blank kept beside the last line,
// muted.
const lineLook = computed<string>(() => {
  if (over.value) {
    const chip = "rounded-sm px-2 text-white select-none [-webkit-user-drag:none]";

    // Beside a sticker it stands on the page's own ground, whose light theme needs a darker step
    // for its letters to read at 4.5:1.
    return props.besidePicture ? `bg-black/60 ${chip}` : `absolute end-1 bottom-1 bg-black/50 ${chip}`;
  }

  if (props.alone) {
    return "pointer-events-none w-full text-muted";
  }

  return "pointer-events-none absolute end-(--chat-pad-x) bottom-(--chat-pad-y) z-10 text-muted";
});
</script>
