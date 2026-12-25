import { describe, expect, test } from "bun:test";

import { attachedSlots, keepAttachments, MACHINES_SLOT, slotAt, SPEECH_SLOT } from "../../../apps/web/server/utils/slots";

const attachment = (service: string, slot: string, settings?: Record<string, string>) =>
  ({ service, address: `http://${service}.test/`, icon: "", links: [], name: { en: service }, fills: [{ slot, settings }] });

describe("a slot the console asks", () => {
  test("is no unit until a service attaches that fills it, and none again once it is gone", () => {
    keepAttachments([attachment("keeper", MACHINES_SLOT)]);

    expect(slotAt(SPEECH_SLOT)).toBeNull();
    expect(attachedSlots().speech).toBe(false);
    expect(slotAt(MACHINES_SLOT)?.address).toBe("http://keeper.test");

    keepAttachments([attachment("speaker", SPEECH_SLOT)]);

    expect(attachedSlots().speech).toBe(true);
    expect(slotAt(MACHINES_SLOT)).toBeNull();

    keepAttachments([]);
  });

  test("hands the screens a chat road's name and its sign-in sentences alone, by the road's key", () => {
    const words = { "messengers.message.chatter_ask": { en: "ask" }, "chatter.refusals.unconfigured": { en: "no" } };

    keepAttachments([{ ...attachment("chatter", "receiver/road", { key: "chatter" }), words }]);

    expect(attachedSlots().roads).toEqual({ chatter: { name: { en: "chatter" }, words: { chatter_ask: { en: "ask" } } } });

    keepAttachments([]);
  });
});
