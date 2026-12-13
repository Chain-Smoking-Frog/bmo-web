import { relayBotStream } from "../utils/bot-relay";
import { companyPeopleOf } from "../utils/company-people";
import { accountPresenceFrames, maskedPresence } from "../utils/presence-frames";
import { presenceSwitches } from "../utils/presence-switches";
import { forgetRoomList } from "../utils/receiver";
import { administratorStreamFilter, changesRoomList, movedRoomOf, ownConsoleWord, roomStreamFilter, streamTalks } from "../utils/room-stream";
import { sectionAccessOf } from "../utils/section-access";

// The units' live streams — the receiver's, bmo-job's and the agency's — relayed event by event, with the
// console's own events written between them. The browser cannot carry the units' tokens, so the session is
// checked here and the tokens are added on this side. A receiver that is not there ends the stream, and the
// browser opens it again on its own. A member hears only the news of the rooms they read, and nothing of bmo-job's or
// the agency's; the administrator hears the units' own streams, which its live picture reads, all but what they say of
// another room, and of the rooms' news only his own rooms', as anyone (docs/web.md, 「Access」). A
// document's or an item's talk is heard by whoever reads its section. The rooms and the login itself are read again while the stream is open. Every reader is handed an account's presence only where the account shows it,
// and the presence of the people of their own company by account as well, those people read again while the stream
// is open (docs/web.md, 「Presence and typing」).
export default defineEventHandler(async (event) => {
  const session = await requireUserSession(event);
  const address = browserAddress(event);

  const signed = await signedInUser(event);
  const readable = await readableRooms(event);
  // The reader's rooms as they stand while the stream is open: a room they are let into is heard from then on, one
  // they leave or are taken out of falls silent at once, and a login no longer what it was, or rooms that can no
  // longer be read, end the stream, which the browser opens again under what stands now.
  const rooms = new LiveRooms(signed, readable, async () => {
    if ((await sealState(session, address)) !== "stands") throw new Error("the login no longer stands");

    return await signedInOf(session);
  });
  const ownWord = ownConsoleWord(signed);
  // A talk's words are heard by whoever reads the section the talk stands in, the administrator passing every one.
  const talks = await streamTalks(signed, async (key) => await sectionAccessOf(key, { key }));
  const filter = signed.administrator ? administratorStreamFilter(rooms, { id: signed.id, name: signed.name, talks }) : roomStreamFilter(rooms, talks);
  // Read before the stream opens, so the present handed after the replay already finds them.
  const company = companyPeopleOf(signed);

  await company.read();

  const query = getQuery(event);
  // Where the receiver's and bmo-job's streams resume from, each with the run of that unit its number was
  // taken against. A unit sets a cursor from an earlier run aside and hands over its whole buffer instead, so
  // the run travels with it.
  const cursors = {
    receiver: { after: readCursor(query.after) ?? 0, run: typeof query.run === "string" ? query.run : null },
    job: { after: readCursor(query.jobAfter) ?? 0, run: typeof query.jobRun === "string" ? query.jobRun : null }
  };
  const aborted = new AbortController();

  // The upstream call outlives this handler, so it ends when the browser lets go.
  event.node.res.on("close", () => aborted.abort());
  event.web?.request?.signal?.addEventListener("abort", () => aborted.abort());

  aborted.signal.addEventListener("abort", rooms.follow(() => aborted.abort()));
  aborted.signal.addEventListener("abort", company.follow(() => aborted.abort()));

  setResponseHeaders(event, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
    "x-accel-buffering": "no"
  });

  return sendStream(
    event,
    relayBotStream(cursors, aborted, {
      ...filter,
      shape: (frame) => maskedPresence(frame, presenceSwitches.hidden()),
      derived: () => {
        const roomFrames = filter.derived?.();
        const people = accountPresenceFrames(company);

        return (frame) => {
          const own = [...(roomFrames?.(frame) ?? []), ...people(frame)];
          const moved = movedRoomOf(frame);

          if (moved !== null) rooms.moved(moved);
          // Said before the frame is written, so a tab reading the rooms again on it shares no read begun earlier.
          if (changesRoomList(frame)) forgetRoomList();

          return own;
        };
      },
      consoleEvent: (said) => ownWord(said) ?? filter.consoleEvent?.(said) ?? true
    })
  );
});
