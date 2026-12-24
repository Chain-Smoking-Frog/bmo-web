// The logins a question has just rung, left out of the next notification of the room it is answered in, so an agent's
// word about the question does not ring them a second time (docs/web.md, 「Notifications」).

// How long after a question rang a login the room's next notification leaves it out.
export const QUESTION_HUSH_MS = 30_000;

interface Rang {
  room: number;
  login: string;
  at: number;
}

export class QuestionHush {
  private rung: Rang[] = [];

  constructor(private readonly now: () => number) {}

  /** Notes that a question rings a login at a room, and answers what takes the note back. */
  rang(room: number, login: string): () => void {
    const noted: Rang = { room, login, at: this.now() };

    this.rung = [...this.standing(), noted];

    return () => {
      this.rung = this.rung.filter((one) => one !== noted);
    };
  }

  /** The logins the room's next notification leaves out, forgotten as they are answered. */
  take(room: number): ReadonlySet<string> {
    const standing = this.standing();

    this.rung = standing.filter((one) => one.room !== room);

    return new Set(standing.filter((one) => one.room === room).map((one) => one.login));
  }

  private standing(): Rang[] {
    const now = this.now();

    return this.rung.filter((one) => now - one.at <= QUESTION_HUSH_MS);
  }
}
