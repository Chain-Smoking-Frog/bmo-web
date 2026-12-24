import type { JobQuestion, QuestionReading } from "#shared/types";

// Where an address naming a question leads (docs/web.md, 「The questions window」): to its card while it waits, and to
// a notice at the window's head once it no longer does.

// How long a question that waits but has no card yet is looked for.
export const QUESTION_AWAIT_MS = 30_000;

// What the window's head says of a question that has no card to open: what it was settled on, that it no longer waits,
// or that it could not be read.
export type LandingNotice = { kind: "settled"; question: JobQuestion } | { kind: "gone" } | { kind: "failed"; error: unknown };

export interface QuestionLandingDeps {
  // Reads the waiting questions again.
  reload: () => Promise<void>;
  // Whether a question has a card.
  waits: (id: number) => boolean;
  read: (id: number) => Promise<QuestionReading>;
  land: (id: number) => void;
  // Says a notice, or takes the one standing away.
  notice: (notice: LandingNotice | null) => void;
  now: () => number;
}

export class QuestionLanding {
  private awaited: { id: number; until: number } | null = null;
  // The latest question reached for, so an answer to an earlier one that arrives late says nothing.
  private turn = 0;

  constructor(private readonly deps: QuestionLandingDeps) {}

  async reach(id: number): Promise<void> {
    this.turn += 1;
    this.awaited = null;

    const turn = this.turn;

    await this.deps.reload();
    if (turn !== this.turn) return;
    if (this.deps.waits(id)) return this.land(id);

    const found = await this.deps.read(id).catch((error: unknown): LandingNotice => ({ kind: "failed", error }));

    if (turn !== this.turn) return;
    if ("kind" in found) return this.deps.notice(found);
    if (found.state === "settled") return this.deps.notice({ kind: "settled", question: found.question });
    if (found.state === "gone") return this.deps.notice({ kind: "gone" });
    // Its card may have come while it was read.
    if (this.deps.waits(id)) return this.land(id);

    this.deps.notice(null);
    this.awaited = { id, until: this.deps.now() + QUESTION_AWAIT_MS };
  }

  /** The waiting questions changed: lands on the one awaited where it is among them now. */
  moved(): void {
    if (this.awaited === null) return;

    if (this.deps.now() > this.awaited.until) this.awaited = null;
    else if (this.deps.waits(this.awaited.id)) this.land(this.awaited.id);
  }

  private land(id: number): void {
    this.awaited = null;
    this.deps.notice(null);
    this.deps.land(id);
  }
}

/**
 * What the folded window's pill shows for the questions waiting: their count, and the pack's key for its name. With none
 * waiting it stands for something still to be read, and says no number.
 */
export function foldedPill(waiting: number): { count: number | null; name: string } {
  return waiting > 0 ? { count: waiting, name: "question.aria.window_open" } : { count: null, name: "question.aria.window_open_none" };
}

/** Whether what holds the focus is written in or chosen from, so a card that comes into view leaves it there. */
export function writtenIn(focused: Element | null): boolean {
  return focused?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])") != null;
}
