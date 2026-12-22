import { defineEventHandler, defineWebSocket } from "h3";

import { LiveSocket } from "../../../utils/live-socket";

// A live talk's socket (docs/web.md, 「The live talk's socket」): sign-in, the room and its agent are judged once, as it
// opens.
const talkOf = (peer: { context: Record<string, unknown> }): LiveSocket | null => (peer.context.liveTalk instanceof LiveSocket ? peer.context.liveTalk : null);

export default defineEventHandler({
  handler: () => {
    throw createError({ statusCode: 426, statusMessage: "Upgrade Required" });
  },
  websocket: defineWebSocket({
    open(peer) {
      const talk = new LiveSocket(peer);

      peer.context.liveTalk = talk;
      void talk.open(peer.request);
    },
    message(peer, message) {
      talkOf(peer)?.message(message.rawData as string | Uint8Array);
    },
    close(peer) {
      void talkOf(peer)?.close();
    }
  })
});
