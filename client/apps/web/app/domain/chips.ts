// The marks of what a round read, called, spent and drafted — as the work line and the usage panel
// stand them, and as the copy of an answer names what it holds — and how each chip answers a
// pointer. They stand side by side, and those that spread what is under them answer alike.
//
// A chip standing open carries a background of its own, and that is what makes the open and the
// closed states of this row differ at a glance. It also means the closed state's hover colour is
// the open one's resting colour: an open chip given that hover answers a pointer with the colour
// it already wears, which is to say with nothing. So each state walks its own three steps —
// resting, under the pointer, and pressed — and no two of them land on one colour.
//
// The steps are washes of the chip's own letter colour laid over whatever ground is under it rather
// than grounds of their own: a ground of the theme's would vanish on a panel that wears the same
// one. Over a picture a chip stands inside the overlay chip's own ground and draws no box of its
// own, so nothing lightens over the picture: it answers a pointer by its light letters alone,
// dimmed at rest and full under the pointer and pressed, and it keeps no side room of its own, so
// the overlay chip's room is the same at both ends (docs/web.md, 「The image overlay chip」).
export function chipLook(open: boolean, over = false): string {
  if (over) {
    return "px-0 text-white/75 hover:text-white active:text-white";
  }

  return open
    ? "px-1 bg-current/10 text-muted hover:bg-current/20 hover:text-highlighted active:bg-current/5 active:text-muted"
    : "px-1 text-dimmed hover:bg-current/10 hover:text-muted active:bg-current/20 active:text-highlighted";
}

export type ChipKind = "context" | "brain" | "tools" | "tokens" | "drafts";

// A chip says what it is with its mark alone, and its name with its tooltip.
export const CHIP_ICONS: Record<ChipKind, string> = {
  context: "i-material-symbols-data-usage",
  brain: "i-material-symbols-psychology-outline",
  tools: "i-material-symbols-build-outline",
  tokens: "i-material-symbols-token-outline",
  drafts: "i-material-symbols-edit-note"
};

export const CHIP_LABELS: Record<ChipKind, string> = {
  context: "room.label.chip_context",
  brain: "room.label.chip_brain",
  tools: "room.label.chip_tools",
  tokens: "room.label.chip_tokens",
  drafts: "room.label.chip_drafts"
};
