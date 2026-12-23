import { graceEndsAt, keyChecks, landedPictures, nextSend, outboxOf, previewsOf, sendOutcome, sendRetryMs, settledKeys, withChecking, withFailed, withKeyOutcome, withResending, withSent, withWaiting, without } from "~/domain/outbox";
import { toUnixSeconds } from "bmo-ui/app/domain/time";
import { measurePicture, messagePicture, releaseStandIn, rememberShape, shapeOf, standIn } from "~/domain/picture-shapes";
import { mentionCandidates, mentionedWords } from "~/domain/mentions";
import { quotedMessage } from "~/domain/passage-quotes";
import { flightTiming, riseOutOf } from "~/domain/flight";
import { attachmentBody } from "~/domain/attachments";
import { roomMissing } from "~/domain/room-move";
import { failureText } from "bmo-ui/app/domain/errors";
import type { LandedPicture, OutboxItem, SendOutcome } from "~/domain/outbox";
import type { ComposedMessage, PickedFile } from "~/domain/attachments";
import type { ExactMessageId, Quote, SendOutcomeRecord, SentAttachments, SentMessage } from "#shared/types";
import type { Point } from "~/domain/flight";
import type { Island } from "bmo-ui/app/domain/island";
import type { RoomFeed, Speaker } from "~/domain/room";
import type { OutboxStore } from "~/domain/outbox-store";
import type { ComposerTray } from "~/domain/room-move";
import type { MentionAgent, MentionPerson } from "~/domain/mentions";
import type { PassageQuote } from "~/domain/passage-quotes";
import type { Ref } from "vue";
import type { useTypingTeller } from "~/domain/presence";

// The reader's own lines on their way: the outbox, sending them one after another and each row's rise into the feed
// (docs/web.md, 「Room screen」).
export function useRoomSending(outer: {
  chatId: number;
  island: Island;
  roomFeed: RoomFeed;
  outbox: Ref<OutboxItem[]>;
  keptOutbox: OutboxStore;
  speaker: Readonly<Ref<Speaker>>;
  typingTeller: ReturnType<typeof useTypingTeller>;
  mentionSources: Readonly<Ref<{ people: MentionPerson[]; agents: MentionAgent[] }>>;
  passageQuotes: Ref<PassageQuote[]>;
  replyTarget: Ref<Quote | null>;
  composer: Readonly<Ref<{ focus: () => void; attach: (files: File[]) => void; clear: (options?: { keepPreviews?: boolean }) => void; handOver: () => ComposerTray; takeOver: (tray: ComposerTray) => void } | null>>;
  composerFoot: Readonly<Ref<HTMLElement | null>>;
  leaving: Ref<boolean>;
  reachable: Readonly<Ref<boolean>>;
  administrator: Readonly<Ref<boolean>>;
  readControl: () => Promise<void>;
  settle: () => Promise<void>;
  followMove: () => Promise<boolean>;
  quotesReply: (quotes: readonly PassageQuote[]) => Quote | null;
  stopQuote: () => void;
  scrollToBottom: () => Promise<void>;
  rowOf: (messageId: string) => HTMLElement | null;
  catchUpEnd: () => void;
}) {
  const { chatId, island, roomFeed, outbox, keptOutbox, speaker, typingTeller, mentionSources, passageQuotes, replyTarget, composer, composerFoot, leaving, reachable, administrator, readControl, settle, followMove, quotesReply, stopQuote, scrollToBottom, rowOf, catchUpEnd } = outer;
  const { t } = useI18n();

  // An archived message that arrives takes the place of the row that was standing for it. The
  // feed is re-read on its own timer as well as after a send, so this is where a row goes.
  watch(() => roomFeed.messages.value, settleOutbox);

  function settleOutbox(): void {
    const handed = handOverPictures(landedPictures(outbox.value, roomFeed.messages.value, speaker.value.id));

    drop(settledKeys(outbox.value, roomFeed.messages.value, speaker.value.id, toUnixSeconds(Date.now())), handed);
  }

  // The pictures of the rows going because the archive carries them: each archived message keeps the
  // shape its preview measured and draws that preview until its own copy has loaded, so the picture
  // neither moves nor goes blank as it takes the row's place. The previews handed over are no longer
  // the rows' to let go of.
  const handedPictures = new Set<string>();

  function handOverPictures(landed: readonly LandedPicture[]): Set<string> {
    for (const { messageId, place, previewUrl } of landed) {
      const key = messagePicture(messageId, place);
      const shape = shapeOf(previewUrl);

      if (shape !== null) {
        rememberShape(key, shape);
      }

      standIn(key, previewUrl);
      handedPictures.add(key);
    }

    return new Set(landed.map((one) => one.previewUrl));
  }

  onScopeDispose(() => {
    for (const key of handedPictures) {
      releaseStandIn(key);
    }
  });

  // A row whose message went and never came back leaves once its grace is out, whether or not the
  // archive was read again by then.
  let graceTimer: ReturnType<typeof setTimeout> | null = null;

  watch(() => graceEndsAt(outbox.value), (ends) => {
    if (graceTimer !== null) {
      clearTimeout(graceTimer);
    }

    graceTimer = ends === null ? null : setTimeout(settleOutbox, Math.max(0, ends * 1000 - Date.now()) + 500);
  });

  onScopeDispose(() => {
    if (graceTimer !== null) {
      clearTimeout(graceTimer);
    }
  });

  // The rows still standing hold the previews the tray handed them.
  function release(): void {
    for (const url of previewsOf(outbox.value, outbox.value.map((held) => held.key))) {
      URL.revokeObjectURL(url);
    }
  }

  onScopeDispose(release);

  // Pressing send puts the words and the files in the feed at once and hands them to the bot
  // afterwards, so nothing waits on the round trip. The box and the tray are emptied here
  // because what was in them is standing in the conversation now. Words the console puts in the room
  // itself go the same road and leave the box, and the reply it holds, as they stand.
  async function send(message: ComposedMessage, fromBox = true, answering: Quote | null = null): Promise<void> {
    typingTeller.stopped();

    if (message.files.some((file) => file.voice !== undefined) && message.files.length > 1) {
      island.say({ title: t("room.error.voice_with_files"), tone: "warning" });

      return;
    }

    // Passages quoted over the box go in the same message as the words, their reply the one message they came from.
    // The names picked in the box lose their @ here, where the words are final, and each person among them is told by
    // the span their name stands at; the passages quoted after the words move none.
    const named = fromBox ? mentionedWords(message.text, mentionCandidates(mentionSources.value)) : { text: message.text, mentions: [] };
    const quotes = fromBox ? passageQuotes.value : [];
    const text = quotes.length > 0 ? quotedMessage(named.text, quotes) : named.text;
    const reply = !fromBox ? answering : quotes.length > 0 ? quotesReply(quotes) : replyTarget.value;
    const fresh = outboxOf(text, message.files, toUnixSeconds(Date.now()), reply, named.mentions);

    if (fresh.length === 0) {
      return;
    }

    // A feed standing back in the room reads its end first; one already there takes what is sent as
    // the new part, read from its first line.
    const back = roomFeed.newer.value;

    // A picture keeps the room its shape asks for from its first drawing, so its bubble neither jumps
    // when it loads nor rises at one size and lands at another.
    await Promise.all(
      fresh.map(async (held) => {
        const preview = held.file?.previewUrl ?? null;
        const shape = preview === null ? null : await measurePicture(preview);

        if (preview !== null && shape !== null) {
          rememberShape(preview, shape);
        }
      })
    );

    // Where each message rises from, read while the input box still holds it.
    const starts = back || !fromBox ? [] : riseStarts(fresh);

    if (!back) {
      catchUpEnd();
    }

    outbox.value = [...outbox.value, ...fresh];

    if (fromBox) {
      composer.value?.clear({ keepPreviews: true });
      replyTarget.value = null;
      stopQuote();
      passageQuotes.value = [];
    }

    if (back) {
      await scrollToBottom();
    } else {
      void riseInto(fresh, starts);
    }

    await pump();
  }

  // Where each message just sent rises from (docs/web.md, 「What arrives comes in at the end」): the place
  // its first part stood in the input box — the preview of its file, or the first line of its words. A
  // reader who asked for less movement sees each arrive at once.
  function riseStarts(fresh: readonly OutboxItem[]): (Point | null)[] {
    const form = composerFoot.value?.querySelector("form");

    if (form === null || form === undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return fresh.map(() => null);
    }

    const previews = [...form.querySelectorAll("[data-picked]")];
    const words = form.querySelector<HTMLElement>("[data-composer-words]");
    const wordsAt = words === null ? null : wordsOrigin(words);
    let picked = 0;

    return fresh.map((held) => {
      const preview = held.file === null ? null : previews[picked++];
      const at = held.file === null ? wordsAt : ((preview?.querySelector("img") ?? preview)?.getBoundingClientRect() ?? null);

      return at === null ? null : { x: at.left, y: at.top };
    });
  }

  // Where the first line of words stood in the editor they were typed in: inside its own padding.
  function wordsOrigin(words: HTMLElement): { left: number; top: number } {
    const at = words.getBoundingClientRect();
    const style = getComputedStyle(words);

    return { left: at.left + Number.parseFloat(style.paddingLeft), top: at.top + Number.parseFloat(style.paddingTop) };
  }

  // Each message just sent rises into the bubble it now stands as, from the frame that bubble is put in
  // the list: the flight is laid over it before that frame is painted, so the box emptying and the
  // flight leaving it are one frame, with no frame of either the bubble standing in its place or of
  // nothing at all.
  async function riseInto(fresh: readonly OutboxItem[], starts: readonly (Point | null)[]): Promise<void> {
    const timing = flightTiming(document.documentElement);

    if (timing === null) {
      return;
    }

    await nextTick();

    await Promise.all(
      fresh.map((held, at) => {
        const start = starts[at] ?? null;
        const bubble = document.querySelector<HTMLElement>(`[data-row="${held.key}"] [data-bubble]`);

        if (start === null || bubble === null) {
          return undefined;
        }

        const landed = landedAs(held.key);

        return riseOutOf(bubble, start, timing, landed.bubble).finally(landed.stop);
      })
    );
  }

  // The bubble standing for a message on its way once the archived message has taken its row's place:
  // the number the bot sent it as is noted while the row is still the outbox's, since the row goes
  // with it, until `stop`.
  function landedAs(key: string): { bubble: () => HTMLElement | null; stop: () => void } {
    let sentAs: ExactMessageId | null = null;

    const stop = watch(outbox, (items) => {
      sentAs = items.find((held) => held.key === key)?.messageId ?? sentAs;
    }, { flush: "sync" });

    return { bubble: () => (sentAs === null ? null : (rowOf(sentAs)?.querySelector<HTMLElement>("[data-bubble]") ?? null)), stop };
  }


  // The sends go one at a time, in the order they were pressed (docs/web.md, the room screen's section on sending one line at a time): the
  // next goes once the one before it has answered. A send that met no bot or no app waits, and the
  // ones behind it wait behind it; it goes again after a rest that grows with each try, or at once when
  // the bot is read answering again or the browser comes back online.
  let pumping = false;
  let waitingTries = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  async function pump(): Promise<void> {
    if (pumping || leaving.value) {
      return;
    }

    pumping = true;

    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }

    try {
      for (let batch = nextSend(outbox.value); batch.length > 0; batch = nextSend(outbox.value)) {
        const outcome = await deliver(batch);

        // The room is under another number, and its screen there sends on what this one had not.
        if (leaving.value) {
          return;
        }

        if (outcome === "waiting") {
          waitingTries += 1;
          retryTimer = setTimeout(() => void pump(), sendRetryMs(waitingTries));

          return;
        }

        waitingTries = 0;
      }
    } finally {
      pumping = false;
    }
  }

  watch(reachable, (now) => {
    if (now) {
      void pump();
    }
  });

  function onOnline(): void {
    void pump();
  }

  onMounted(() => window.addEventListener("online", onOnline));

  onScopeDispose(() => {
    if (import.meta.client) {
      window.removeEventListener("online", onOnline);
    }

    if (retryTimer !== null) {
      clearTimeout(retryTimer);
    }
  });

  // The lines this browser kept for the room stand again where they stood, and what had not been
  // answered goes on, its wait started afresh. A line whose send ran late has its key asked after at
  // once; one already in the archive leaves at once.
  async function restoreOutbox(): Promise<void> {
    const kept = await keptOutbox.load(chatId);
    const standing = new Set(outbox.value.map((held) => held.key));
    const back = kept.filter((held) => !standing.has(held.key));

    if (back.length === 0) {
      return;
    }

    outbox.value = [...back, ...outbox.value];
    settleOutbox();
    void checkRound();
    void pump();
  }

  // Hands one send to the bot and writes on each row what came back: the words through the say
  // route, the files through the attach route, which answers for each file on its own. Every try of
  // one send carries its key, so the app hands it to the bot once however often it is tried.
  async function deliver(batch: readonly OutboxItem[]): Promise<SendOutcome | "answered"> {
    const files = batch.filter((held) => held.file !== null);
    const first = batch[0];

    if (first === undefined) {
      return "answered";
    }

    try {
      const voice = first.file?.voice !== undefined;

      if (voice) {
        const body = attachmentBody(first.text, [first.file as PickedFile], first.reply?.messageId ?? null);

        body.set("key", first.sendKey);

        const answer = await $fetch<SentMessage>(`/api/rooms/${chatId}/voice`, { method: "POST", body });

        outbox.value = withSent(outbox.value, first.key, answer.messageId);
      } else if (files.length > 0) {
        const body = attachmentBody(first.text, files.map((held) => held.file as PickedFile), files[0]?.reply?.messageId ?? null);

        body.set("key", first.sendKey);

        const answer = await $fetch<SentAttachments>(`/api/rooms/${chatId}/attach`, { method: "POST", body });

        markFiles(files, answer);
      } else {
        const said = await $fetch<SentMessage>(`/api/rooms/${chatId}/say`, {
          method: "POST",
          body: { text: first.text, mentions: first.mentions, replyTo: first.reply?.messageId, key: first.sendKey }
        });

        outbox.value = withSent(outbox.value, first.key, said.messageId);
      }
    } catch (error) {
      // A room under another number took nothing under this one, so the send goes from its screen there, as it stands.
      if (leaving.value || (roomMissing(error) && (await followMove()))) {
        return "waiting";
      }

      const outcome = sendOutcome(error);

      // Nothing went: the send waits for a bot and an app to answer, and goes again as it stands, however long
      // that takes, the sends behind it waiting behind it; the owner deletes it where it is no longer wanted.
      if (outcome === "waiting") {
        outbox.value = withWaiting(outbox.value, batch.map((held) => held.key));

        if (administrator.value) void readControl();

        return outcome;
      }

      // What another try of its key is still carrying may well be in the room already.
      if (outcome === "checking") {
        check(batch);
        await settle();
        settleOutbox();

        return outcome;
      }

      const reason = failureText(error, t("common.error.not_sent"));

      for (const held of batch) {
        outbox.value = withFailed(outbox.value, held.key, reason);
      }

      if (administrator.value) await readControl();

      return outcome;
    }

    // The archive is read again at once; the row stands until the message it stands for is in
    // it, or until it is plain that no message is coming — a file that is no message of its own.
    await settle();
    settleOutbox();

    return "answered";
  }

  // The attach route answers file by file, by name; each row takes its own answer.
  function markFiles(batch: readonly OutboxItem[], answer: SentAttachments): void {
    const left = [...batch];
    const take = (name: string): OutboxItem | undefined => {
      const at = left.findIndex((held) => held.file?.file.name === name);

      return at === -1 ? undefined : left.splice(at, 1)[0];
    };

    // The pictures of one message stand by their place in it, in the order they went.
    const placed = new Map<ExactMessageId, number>();

    for (const one of answer.sent) {
      const held = take(one.name);

      if (held !== undefined) {
        // The picture's shape follows it to the archived message that takes its row's place.
        const shape = shapeOf(held.file?.previewUrl);

        if (shape !== null && one.messageId !== null) {
          const place = placed.get(one.messageId) ?? 0;

          placed.set(one.messageId, place + 1);
          rememberShape(messagePicture(one.messageId, place), shape);
        }

        outbox.value = withSent(outbox.value, held.key, one.messageId);
      }
    }

    for (const failure of answer.failed) {
      const held = take(failure.name);

      if (held !== undefined) {
        outbox.value = withFailed(outbox.value, held.key, failure.reason);
      }
    }

    check(answer.checking.flatMap((one) => take(one.name) ?? []));

    // A file the answer does not name has no account of what became of it, and is not sent again
    // under a key that would only answer the same.
    for (const held of left) {
      outbox.value = withFailed(outbox.value, held.key, t("common.error.not_sent"));
    }
  }

  // Rows another try of their key is still carrying wait for the archive to carry them, and have their key
  // asked after every few seconds for the message the send went out as, which a line the archive keeps as
  // another speaker's is found by alone. A row waits so until one of the two settles it, or the owner deletes
  // it (docs/web.md, the room screen's 「Checking」).
  const CHECK_EVERY_MS = 5_000;
  let checkTimer: ReturnType<typeof setTimeout> | null = null;
  let checkingRound = false;
  // Whether the screen has gone, so a round still answering leaves no timer behind it.
  let checksOver = false;

  function check(rows: readonly OutboxItem[]): void {
    if (rows.length === 0) {
      return;
    }

    for (const held of rows) {
      outbox.value = withChecking(outbox.value, held.key);
    }

    watchChecks();
  }

  function watchChecks(): void {
    if (checksOver || checkTimer !== null || !outbox.value.some((held) => held.state === "checking")) {
      return;
    }

    checkTimer = setTimeout(() => {
      checkTimer = null;
      void checkRound();
    }, CHECK_EVERY_MS);
  }

  async function checkRound(): Promise<void> {
    if (checkingRound) {
      return;
    }

    checkingRound = true;

    try {
      const answered = await askKeys();

      // A row the key answered for is the archived message by number, which the archive is read for.
      if (answered) {
        await settle();
      }

      settleOutbox();
    } finally {
      checkingRound = false;
      watchChecks();
    }
  }

  // Each checked row's key asked after, and what it came to written on the row; whether any came back
  // as the message it went out as. A key that could not be asked is asked again next round.
  async function askKeys(): Promise<boolean> {
    const outcomes = await Promise.all(
      keyChecks(outbox.value).map(async (held) => ({
        key: held.key,
        outcome: await $fetch<SendOutcomeRecord<SentMessage>>(`/api/rooms/${chatId}/sends/${held.sendKey}`).catch(() => null)
      }))
    );

    for (const { key, outcome } of outcomes) {
      if (outcome !== null) {
        outbox.value = withKeyOutcome(outbox.value, key, outcome);
      }
    }

    // A key no record stands under is a send that did not go, and it goes again.
    if (outcomes.some(({ outcome }) => outcome?.state === "unknown")) {
      void pump();
    }

    return outcomes.some(({ outcome }) => outcome?.state === "answered");
  }

  onScopeDispose(() => {
    checksOver = true;

    if (checkTimer !== null) {
      clearTimeout(checkTimer);
    }
  });

  // A row that failed goes again as it stands, words, file and all.
  function retry(key: string): void {
    const held = outbox.value.find((one) => one.key === key);

    if (held === undefined || held.state !== "failed") {
      return;
    }

    outbox.value = withResending(outbox.value, key);

    void pump();
  }

  // A row the owner gives up on leaves the feed.
  function discard(key: string): void {
    drop([key]);
  }

  // Rows the feed is done with: their previews go back to the browser with them, but for the ones
  // handed to the archived messages taking their place.
  function drop(keys: readonly string[], handed: ReadonlySet<string> = new Set()): void {
    if (keys.length === 0) {
      return;
    }

    for (const url of previewsOf(outbox.value, keys)) {
      if (!handed.has(url)) {
        URL.revokeObjectURL(url);
      }
    }

    outbox.value = without(outbox.value, keys);
  }

  return { send, pump, restoreOutbox, retry, discard, drop };
}
