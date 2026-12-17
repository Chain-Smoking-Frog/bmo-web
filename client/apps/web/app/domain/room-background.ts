import { inject, provide, ref, type InjectionKey, type Ref } from "vue";

import { toUnixSeconds } from "bmo-ui/app/domain/time";

import { jobWaitSaying, jobWaits } from "#shared/job-wait";

import type { BackgroundCall, BackgroundStopped } from "#shared/types";
import type { Translate } from "#shared/wording";

// A room's list of what is under way as the screen says it (docs/web.md, the room screen's list of what is under
// way): what a line is, how it stands and for how long, what may be done to it and what a stop said. The words are
// the pack's; which acts a line offers is the server's word on the line, read here and never guessed from its kind.

// The second the list's lines are read against. The list keeps it and hands it down, so a test hands its own and a
// tick redraws the times alone.
const BACKGROUND_CLOCK: InjectionKey<Readonly<Ref<number>>> = Symbol("background-clock");

export function provideBackgroundClock(clock: Readonly<Ref<number>>): void {
  provide(BACKGROUND_CLOCK, clock);
}

// The clock of the list a line stands in; outside one, the second it was drawn in, standing still.
export function useBackgroundClock(): Readonly<Ref<number>> {
  return inject(BACKGROUND_CLOCK, () => ref(toUnixSeconds(Date.now())), true);
}

/** What a line is, in a person's words: a watch, a reminder, a subagent, a shell command, a job, or the tool's or the
 * kind's own name. */
export function kindWord(call: Pick<BackgroundCall, "kind" | "tool">, t: Translate): string {
  switch (call.kind) {
    case "watch":
      return t("room.label.background_watch");
    case "reminder":
      return t("room.label.background_reminder");
    case "subagent":
      return t("room.label.background_subagent");
    case "shell":
      return t("room.label.background_shell");
    case "job":
      return t("room.label.background_job");
    case "call":
      return call.tool;
  }
}

/** The sentence a line's state takes, its time the figure in it. A job that waits on something says how long the wait
 * has stood and nothing more: its still mark and the wait's own words under its head say what it waits on. */
export function stateKey(call: Pick<BackgroundCall, "status" | "waiting">): string {
  if (jobWaits(call.waiting)) return "room.message.background_waiting";

  switch (call.status) {
    case "starting":
      return "room.message.background_starting";
    case "reviewing":
      return "room.message.background_reviewing";
    case "running":
      return "room.message.background_running";
  }
}

/** How long a line has stood at the clock's second, in whole seconds, never below nought. A job that waits has stood
 * since its wait began, where the agency holds that moment, rather than since it started. */
export function elapsedSeconds(call: Pick<BackgroundCall, "startedAt" | "waiting">, now: number): number {
  const since = call.waiting?.since ?? null;
  const from = since === null ? toUnixSeconds(call.startedAt) : Math.floor(since / 1000);

  return Math.max(0, Math.floor(now - from));
}

/** What a job's wait says on its line, in the same words an agent's row says it: the kind's word and the one thing it
 * names; null for a line that waits on nothing. */
export function waitWords(call: Pick<BackgroundCall, "waiting">, t: Translate): string | null {
  return jobWaitSaying(t, call.waiting);
}

/** The words a line's stop takes: release for a watch, stop for everything else — the button, the question and what
 * is said once it went through. */
export function stopWords(call: Pick<BackgroundCall, "kind">): { action: string; question: string; done: string } {
  return call.kind === "watch"
    ? { action: "room.action.background_release", question: "room.title.background_release", done: "room.message.background_released" }
    : { action: "room.action.background_stop", question: "room.title.background_stop", done: "room.message.background_stopped" };
}

/** A line named in one row of words, as the question and the notice name it: what it is and its note. */
export function lineName(call: Pick<BackgroundCall, "kind" | "tool" | "note" | "item">, t: Translate): string {
  const note = call.item !== null ? `#${call.item.id}${call.item.title === null ? "" : ` ${call.item.title}`}` : call.note;

  return note === null || note === call.tool ? kindWord(call, t) : `${kindWord(call, t)} · ${note}`;
}

/** The question a stop asks first: the line it ends, and, where the stop ends the supervisor's program, that it ends
 * every background task of that supervisor with it. */
export function stopQuestion(call: BackgroundCall, t: Translate): { title: string; item: string; effect: string | null; confirm: string } {
  const words = stopWords(call);

  return {
    title: t(words.question),
    item: lineName(call, t),
    effect: call.stop === "program" ? t("room.message.background_stop_program") : null,
    confirm: t(words.action)
  };
}

/** What a stop says once it went through: that it ended, naming whatever else ended with it, or that it had already
 * ended. */
export function stoppedNotice(call: BackgroundCall, stopped: BackgroundStopped, t: Translate): { title: string; description: string | null } {
  if (stopped.ended.length === 0) return { title: t("room.message.background_already_ended"), description: null };

  const others = stopped.ended.filter((one) => one.id !== call.id);

  return {
    title: t(stopWords(call).done),
    description: others.length === 0 ? null : t("room.message.background_ended_with", { names: others.map((one) => lineName({ ...one, item: null }, t)).join(", ") })
  };
}

/** The address of one line's act on the console's server. */
export function lineRoute(chatId: number, call: Pick<BackgroundCall, "id">, act: "stop" | "output" | "log"): string {
  return `/api/rooms/${chatId}/background/${encodeURIComponent(call.id)}/${act}`;
}
