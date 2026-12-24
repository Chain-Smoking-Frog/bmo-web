import { noticeReaders } from "bmo-ui/shared/console-manifest";

import { memberOf, noticeOf } from "../utils/bundle-notices";
import { SIDEBAR_COUNTS_WORD, dutyOf, streamRequest } from "../utils/bundle-streams";
import { publishConsoleEvent } from "../utils/console-events";
import { onBundlesRead } from "../utils/console-manifests";
import { noticeHearers } from "../utils/notice-hearers";
import { ring } from "../utils/push";
import { ringsFromThisServer } from "../utils/pushnews";
import { followUnitStream } from "../utils/unit-stream";

import type { NoticeWords } from "../utils/bundle-notices";
import type { StreamDuty } from "../utils/bundle-streams";
import type { AttachedBundle } from "../utils/console-manifests";
import type { NoticeHearers } from "../utils/notice-hearers";

// A console bundle's event stream, followed by the console's server (docs/web.md, 「Notifications」 and 「Sidebar」;
// bmo-ui's `docs/console-bundles.md`, 「Notices」 and the sidebar count): every event whose kind the manifest names
// under `pushKinds` rings, in the bundle's own words and under the notice kind that carries the bundle's name, the
// devices of the readers the manifest names for its kind (bmo-ui's `noticeReaders`), and every event of a bundle whose
// manifest names a sidebar count tells every open tab to read its counts again. No unit's address, path or word is written here: the manifest names the service, the kinds and the
// count, and the bundle's words name the words. A stream is followed while its manifest stands as it was read, and
// let go when the manifest goes or changes.

function follow(attached: AttachedBundle, duty: StreamDuty, words: NoticeWords, hearers: NoticeHearers, letGo: AbortSignal): Promise<void> {
  const { manifest: bundle, unit } = attached;

  return followUnitStream({
    signal: letGo,
    // Nobody is signed in to this read: it is the console's own, on the unit's credential, naming no account and so
    // carrying no `Owner-Key` and no `Owner-Role`: the unit reads it as `system:root` and sends every event where the
    // account service says that subject views its stream; the notices it raises are each the reader's own to see,
    // each reader's standing asked of the relation check (`NoticeHearers`).
    asked: () => streamRequest(unit, bundle),
    failed: (error) => console.error(`bundle events: could not read ${bundle.name}'s events:`, error),
    heard: async (events) => {
      // Which change moves a count is the unit's own, so any event of it has the tabs read their counts again.
      if (duty.counts && events.length > 0) publishConsoleEvent(SIDEBAR_COUNTS_WORD, {});

      for (const event of events) {
        if (!duty.rings.has(event.name)) continue;

        const readers = noticeReaders(bundle, event.name, memberOf(event.data));

        // A reader whose organisation turned the service's app off for them is rung nothing of it.
        await ring(
          noticeOf(bundle, event.name, event.data, words, useRuntimeConfig().app.baseURL),
          new Set(),
          async (login) => (await hearers.hears(login, readers)) && (await hearers.opens(login, bundle))
        );
      }
    }
  });
}

export default defineNitroPlugin((nitro) => {
  const ringsHere = ringsFromThisServer(import.meta.dev, process.env.BMO_PUSH_IN_DEV);

  if (!ringsHere) console.log("push: a development console does not ring. Start it with BMO_PUSH_IN_DEV=1 to ring from here");

  // Whose devices each notice rings, read login by login as the account service names them.
  const hearers = noticeHearers();
  // Each stream followed, by the manifest it was read under, with the switch that lets it go.
  const followed = new Map<string, AbortController>();

  const follows = (bundles: readonly AttachedBundle[]) => {
    const standing = new Set<string>();

    for (const bundle of bundles) {
      const words = bundle.words.ko as NoticeWords | undefined;
      const duty = dutyOf(bundle.manifest, words, ringsHere);

      if (duty === null) continue;

      const key = `${bundle.unit.address} ${JSON.stringify(bundle.manifest)}`;

      standing.add(key);

      if (followed.has(key)) continue;

      const held = new AbortController();

      followed.set(key, held);
      void follow(bundle, duty, words ?? {}, hearers, held.signal);
    }

    for (const [key, held] of followed) {
      if (standing.has(key)) continue;

      held.abort();
      followed.delete(key);
    }
  };

  const stopHearing = onBundlesRead(follows);

  nitro.hooks.hook("close", () => {
    stopHearing();

    for (const held of followed.values()) held.abort();
  });
});
