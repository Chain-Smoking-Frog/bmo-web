import { describe, expect, test } from "bun:test";

import enPack from "../../apps/web/i18n/locales/en.yaml";
import jaPack from "../../apps/web/i18n/locales/ja.yaml";
import korean from "../../apps/web/i18n/locales/ko.yaml";
import chinese from "../../apps/web/i18n/locales/zh-CN.yaml";
import { carryFiles, carryReason, undeliveredTitle } from "../../apps/web/shared/not-carried";
import { wording } from "../../apps/web/shared/wording";

import held from "./not-carried-words.yaml";

import type { NotCarried, UnsentFile } from "../../apps/web/shared/types";

// Each language pack's error group, and the record the reviewed sentences are held beside the pack in.
type Pack = { room: { error: Record<string, string> } };
const PACKS: Record<string, Pack> = { ko: korean as Pack, en: enPack as Pack, ja: jaPack as Pack, "zh-CN": chinese as Pack };

// Why a chat service did not take a message or an act on one, in the pack's words (docs/web.md, the room screen's section on
// a message being sent).
describe("why a chat service did not take it", () => {
  const why = (reason: string, code: string | null = null) => carryReason(wording, { provider: "telegram", reason, code });

  test("is read off the way it did not go, then off the refusal's code, and any other refusal is one sentence", () => {
    expect(why("no-voice")).toBe(wording("room.error.carry_no_account"));
    expect(why("refused", "unchangeable")).toBe(wording("room.error.carry_unchangeable"));
    expect(why("refused", "platform")).toBe(wording("room.error.carry_refused"));
    expect(why("refused", "constructor")).toBe(wording("room.error.carry_refused"));
  });

  test("stands under the service's name, or under none where no service carries the room", () => {
    expect(undeliveredTitle(wording, { provider: "kakao", reason: "refused" })).toBe(wording("room.status.undelivered", { name: wording("room.label.road_kakao") }));
    expect(undeliveredTitle(wording, { provider: "", reason: "no-road" })).toBe(wording("room.status.undelivered_any"));
  });

  test("says a send that may have gone as unknown, not as never sent", () => {
    const one: NotCarried = { provider: "teams", reason: "refused", code: "failed", unsure: true };

    expect(undeliveredTitle(wording, one)).toBe(wording("room.status.undelivered_unsure", { name: wording("room.label.road_teams") }));
  });

  test("says a service that took the words and left files out as partly, not as never sent", () => {
    const one: NotCarried = { provider: "teams", reason: "refused", code: "partly" };

    expect(undeliveredTitle(wording, one)).toBe(wording("room.status.undelivered_partly", { name: wording("room.label.road_teams") }));
    expect(carryReason(wording, one)).toBe(wording("room.error.carry_partly"));
  });

  test("says the lines the review named, in every language, as the record beside the pack holds them", async () => {
    // A send refused because the compose box holds the person's own draft answers under `account-unavailable`,
    // and the account may well be perfectly connected: the sentence says only that it cannot send right now.
    expect(why("refused", "account-unavailable")).toBe(wording("room.error.carry_account_off"));

    const words = held as Record<string, Record<string, string>>;

    for (const [language, pack] of Object.entries(PACKS)) {
      for (const key of ["carry_account_off", "carry_partly", "carry_box_held", "carry_chat_unready", "carry_send_unconfirmed", "carry_no_files"]) {
        expect(pack.room.error[key]).toBe(words[key]?.[language]);
      }
    }
  });

  test("says what a person's own Teams page answered under words of its own, and every other service under the common ones", () => {
    const teams = (code: string) => carryReason(wording, { provider: "teams", reason: "refused", code });

    // The page's own states, each told as what it is: a box held by writing, a room the account's page could
    // not send into (missing chat or uncarrying box, one sentence true of both), a send the chat never
    // confirmed. None of them claims the account stands disconnected.
    expect(teams("account-unavailable")).toBe(wording("room.error.carry_box_held"));
    expect(teams("read-only")).toBe(wording("room.error.carry_chat_unready"));
    expect(teams("failed")).toBe(wording("room.error.carry_send_unconfirmed"));
    // A refusal whose meaning no service's words would tell wrongly keeps the common words: none of a send's
    // files went, whatever the page; a refused verb, a missing message, a service that did not answer.
    expect(teams("no-picture-sent")).toBe(wording("room.error.carry_no_files"));
    expect(teams("too-large")).toBe(wording("room.error.carry_too_large"));
    expect(teams("partly")).toBe(wording("room.error.carry_partly"));
    expect(teams("unsupported-capability")).toBe(wording("room.error.carry_unsupported"));
    // The same codes from another service keep the common words, where they are true: an account that cannot
    // be spoken in is just that, and a read-only room is one.
    expect(why("refused", "account-unavailable")).toBe(wording("room.error.carry_account_off"));
    expect(why("refused", "read-only")).toBe(wording("room.error.carry_read_only"));
    expect(why("refused", "failed")).toBe(wording("room.error.carry_refused"));
    expect(why("refused", "not-ready")).toBe(wording("room.error.carry_unreached"));
  });
});

// Which files did not go, named and measured, from what the record holds as data (the receiver's `docs/api.md`,
// 「Messages」): the service's own sentence never reaches a screen, so these words are the console's own.
describe("which files did not go", () => {
  const files = (held: UnsentFile[]): string | undefined => carryFiles(wording, { provider: "teams", reason: "refused", code: "too-large", files: held });

  test("names each file that did not go, with its size where one is known", () => {
    expect(files([{ name: "look.png", bytes: 2 * 1024 * 1024 + 1024 * 1024 }, { name: "note.txt" }])).toBe(
      wording("room.error.carry_files", { names: "look.png (3.0MB), note.txt" })
    );
  });

  test("names the first few and counts the rest, so the line stays short however many went missing", () => {
    const many = Array.from({ length: 5 }, (_, index) => ({ name: `f${index}.png` }));

    expect(files(many)).toBe(
      wording("room.error.carry_files", { names: "f0.png, f1.png, f2.png, " + wording("room.error.carry_files_more", { n: 2 }) })
    );
  });

  test("is no line at all where the service named no file", () => {
    expect(files([])).toBeUndefined();
    expect(carryFiles(wording, { provider: "teams", reason: "refused" })).toBeUndefined();
  });
});
