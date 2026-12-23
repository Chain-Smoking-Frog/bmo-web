import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import type { Judgement, JudgementMark } from "../../../apps/web/shared/types";

Object.assign(globalThis, { useAppConfig: () => ({ bmoUi: { zone: "Asia/Seoul", locale: "ko-KR", dateLocale: "ko" } }) });

const { reportOf } = await import("../../../apps/web/app/domain/room-copy");

// What a copy holds (docs/web.md, 「What a copy holds」): the chosen message and its own verdicts, and nothing of
// any other message — the answer it drew stands as its word alone.

const judgement = (id: number, stage: string, verdict: string, detail: string | null): Judgement => ({
  id, chatId: -7, messageId: "31", stage, verdict, detail, createdAt: 1_790_000_000 + id
});

// A verdict as the page carries it, its detail left to the copy's read of it whole.
const markOf = ({ id, chatId, messageId, stage, verdict, createdAt }: Judgement): JudgementMark => ({ id, chatId, messageId, stage, verdict, createdAt });

describe("a copied message", () => {
  test("holds its verdicts with what was written under them, and the answer it drew as its word alone", () => {
    const whole = [
      judgement(1, "people-search", "SKIP: no candidates", null),
      judgement(2, "system-documents", "PICK: doc-a", "doc-a\ndoc-b"),
      judgement(3, "chat", "REPLY: the answer's first line…", "the answer's first line\nand all the rest of it")
    ];
    const copied = reportOf(wording, "room-a", -7, [
      {
        senderName: "person-a",
        senderId: 11,
        messageId: "31",
        sentAt: 1_790_000_000,
        text: "the question",
        judgements: whole.map(markOf),
        whole
      }
    ]);

    expect(copied).toContain("#31: the question");
    expect(copied).toContain("SKIP: no candidates");
    expect(copied).toContain("doc-b");
    expect(copied).toMatch(/: REPLY$/m);
    expect(copied).not.toContain("the answer's first line");
    expect(copied).not.toContain("and all the rest of it");
  });
});

describe("a copied message whose verdicts could not be read whole", () => {
  test("holds each verdict alone", () => {
    const copied = reportOf(wording, "room-a", -7, [
      { senderName: "person-a", senderId: 11, messageId: "31", sentAt: 1_790_000_000, text: "the question", judgements: [markOf(judgement(2, "system-documents", "PICK: doc-a", "doc-a\ndoc-b"))] }
    ]);

    expect(copied).toContain("PICK: doc-a");
    expect(copied).not.toContain("doc-b");
  });
});

describe("a copied answer", () => {
  test("holds its verdicts in order, the send last, and no verdict about a draft", () => {
    const whole = [judgement(1, "send", "SENT", null), judgement(2, "draft", "ROUND 0 supervisor", "what the draft said"), judgement(3, "output-format", "PASS", null)];
    const copied = reportOf(wording, "room-a", -7, [
      { senderName: "agent-a", senderId: 21, messageId: "-52", sentAt: 1_790_000_000, text: "the answer", judgements: whole.map(markOf), whole }
    ]);

    expect(copied.indexOf("PASS")).toBeGreaterThan(0);
    expect(copied.indexOf("SENT")).toBeGreaterThan(copied.indexOf("PASS"));
    expect(copied).not.toContain("ROUND 0 supervisor");
    expect(copied).not.toContain("what the draft said");
  });
});
