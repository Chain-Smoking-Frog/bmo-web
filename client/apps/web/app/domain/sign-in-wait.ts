// A person's Claude sign-in runs on their isolation node, which a new account's first setup stands up in a few
// minutes (docs/web.md, 「Settings」, the supply section, and 「The start guide」). A start the agency refuses while that
// server space is still being prepared is asked again on its own every few seconds, the screen saying so beside a
// spinner, and goes on as soon as the space answers; past the wait's bound, or once the screen stops waiting, the
// refusal is said as it stands.

/** The agency's codes a sign-in's start is refused with while the reader's server space is still being prepared. */
const PREPARING: ReadonlySet<string> = new Set(["node-not-ready", "no-cli", "node-not-attached"]);

/** How long a start waits between asks while the space is prepared. */
export const SIGN_IN_ASK_AGAIN_MS = 5_000;

/** How long a start waits for the space at most, a new account's first setup and a link coming up well within it. */
export const SIGN_IN_WAIT_MS = 10 * 60_000;

/** Whether a sign-in's start was refused because the reader's server space is still being prepared. */
export function spacePreparing(error: unknown): boolean {
  const code = (error as { data?: { data?: { code?: unknown } } } | null)?.data?.data?.code;

  return typeof code === "string" && PREPARING.has(code);
}

/**
 * The sign-in `start` answers, asked again while the reader's server space is still being prepared, `waiting` true
 * for as long as it is; `standing` says whether the screen still waits for it, and a screen that stops waiting ends
 * the wait with the last refusal.
 */
export async function startWhenReady<T>(start: () => Promise<T>, waiting: Ref<boolean>, standing: () => boolean = () => true): Promise<T> {
  const until = Date.now() + SIGN_IN_WAIT_MS;

  try {
    for (;;) {
      try {
        return await start();
      } catch (error) {
        if (!spacePreparing(error) || Date.now() >= until || !standing()) throw error;

        waiting.value = true;
        await new Promise((resolve) => setTimeout(resolve, SIGN_IN_ASK_AGAIN_MS));

        if (!standing()) throw error;
      }
    }
  } finally {
    waiting.value = false;
  }
}
