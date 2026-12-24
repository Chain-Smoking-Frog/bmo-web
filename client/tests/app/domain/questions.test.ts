import { describe, expect, test } from "bun:test";

import { wording } from "../../../apps/web/shared/wording";

import {
  DUE_READ_DELAY_S,
  dueToRead,
  newestQuestionAt,
  openQuestions,
  questionCard,
  questionReply,
  questionSendLabel,
  questionsOfTodo,
  questionState,
  questionSummary
} from "../../../apps/web/app/domain/questions";

import type { JobQuestion } from "../../../apps/web/shared/types";
import KO from "../../fixtures/app/domain/questions.test.ko.json";

const askedAt = 1_756_800_000;
const options = [KO.line_18, KO.line_18_2];

function question(over: Partial<JobQuestion> = {}): JobQuestion {
  return {
    id: 1,
    todoId: 12,
    asker: "agent-a",
    answerer: null,
    question: KO.line_24,
    options,
    recommended: 1,
    recommendation: null,
    why: KO.line_27,
    askedAt,
    dueAt: askedAt + 600,
    chosen: null,
    answer: null,
    pausedLeft: null,
    settledAt: null,
    settledBy: null,
    ...over
  };
}

describe("how a question reads on the screen", () => {
  test("one still waiting says which item asked, how long is left and which choice the job recommends", () => {
    const card = questionCard(wording, question(), askedAt + 60);

    expect(card.state).toBe("open");
    expect(card.answerable).toBe(true);
    expect(card.todoId).toBe(12);
    expect(card.status).toBe(wording("question.status.running", { time: KO.line_46, number: "2" }));
    expect(card.answer).toBeNull();
    expect(card.options).toEqual([
      { number: 1, text: options[0] as string, recommended: false, chosen: false },
      { number: 2, text: options[1] as string, recommended: true, chosen: false }
    ]);
  });

  test("one naming the account that answers it says whose answer it waits on, and one naming none says nothing of it", () => {
    expect(questionCard(wording, question({ answerer: { name: "person-b" } }), askedAt).answerer).toBe(wording("question.label.answerer", { name: "person-b" }));
    expect(questionCard(wording, question({ answerer: { name: null } }), askedAt).answerer).toBe(
      wording("question.label.answerer", { name: wording("question.label.answerer_unnamed") })
    );
    expect(questionCard(wording, question(), askedAt).answerer).toBeNull();
  });

  test("the last minute of the wait is counted in seconds, as the chat's own question is", () => {
    expect(questionCard(wording, question(), askedAt + 570).status).toBe(wording("question.status.running", { time: KO.line_55, number: "2" }));
  });

  // bmo-job settles a question with a recommendation as its time runs out (its `docs/api.md`, 「When the due time
  // passes」); until its news arrives the card says so, and only one with no recommendation waits on a person.
  test("one whose time has run out says its recommendation settles it, and only one with none waits on him", () => {
    const at = askedAt + 600;

    expect(questionState(question())).toBe("open");
    expect(questionCard(wording, question(), at).status).toBe(wording("question.status.overdue", { number: "2" }));
    expect(questionCard(wording, question({ recommended: null, recommendation: KO.line_18 }), at).status).toBe(wording("question.status.overdue_words"));
    expect(questionCard(wording, question({ recommended: null }), at).status).toBe(wording("question.status.overdue_alone"));
  });

  test("one he settled himself says so and carries the option he took", () => {
    const card = questionCard(
      wording,
      question({ chosen: 0, settledAt: askedAt + 30, settledBy: "owner" }),
      askedAt + 60
    );

    expect(card.state).toBe("owner");
    expect(card.answerable).toBe(false);
    expect(card.status).toBe(wording("question.status.owner"));
    expect(card.answer).toBe(options[0] as string);
    expect(card.options[0]?.chosen).toBe(true);
  });

  test("one he answered in words carries his own words and no option of its own", () => {
    const card = questionCard(
      wording,
      question({ answer: KO.line_76, settledAt: askedAt + 30, settledBy: "owner" }),
      askedAt + 60
    );

    expect(card.state).toBe("owner");
    expect(card.answer).toBe(KO.line_81);
    expect(card.options.some((option) => option.chosen)).toBe(false);
  });

  test("one its recommendation settled as its time ran out says so, never that it waits", () => {
    const card = questionCard(
      wording,
      question({ chosen: 1, settledAt: askedAt + 600, settledBy: "recommendation" }),
      askedAt + 700
    );

    expect(card.state).toBe("recommendation");
    expect(card.answerable).toBe(false);
    expect(card.status).toBe(wording("question.status.recommendation"));
    expect(card.answer).toBe(options[1] as string);
  });
});

describe("what the service's recommendation says", () => {
  test("a recommendation on one choice marks only that choice, and its reason stands with it", () => {
    const [card] = questionsOfTodo(wording, [question({ recommended: 1, why: KO.line_27, options: [KO.line_18, KO.line_18_2] })], 12, askedAt + 10);

    expect(card?.options.map((option) => option.recommended)).toEqual([false, true]);
    expect(card?.why).toBe(KO.line_27);
  });

  // A recommendation that is a choice with other words beside it, as a supervisor once marked one, names no choice.
  test("a recommendation that names no choice marks none, and stands on the card in its own words", () => {
    const words = `${KO.line_18} (recommended)`;
    const [card] = questionsOfTodo(wording, [question({ recommended: null, recommendation: words, why: KO.line_27 })], 12, askedAt + 60);

    expect(card?.options.map((option) => option.recommended)).toEqual([false, false]);
    expect(card?.recommendation).toBe(words);
    expect(card?.status).toBe(wording("question.status.running_words", { time: KO.line_46 }));
    expect(questionCard(wording, question({ recommended: null, recommendation: words, pausedLeft: 0 }), askedAt + 60).status).toBe(wording("question.status.paused_words"));
  });
});

describe("which questions the panel puts in front of him", () => {
  const asked = [
    question({ id: 1, chosen: 1, settledAt: askedAt + 30, settledBy: "owner" }),
    question({ id: 2, todoId: 13 }),
    question({ id: 3, dueAt: askedAt + 100 })
  ];

  test("the open ones, the nearest deadline first, and nothing that is already answered", () => {
    // The third has the shorter wait of the two open ones, so it is the one about to be taken
    // out of his hands and it stands ahead of the one that was asked before it.
    expect(openQuestions(wording, asked, askedAt + 60).map((card) => card.id)).toEqual([3, 2]);
    expect(questionSummary(wording, asked, askedAt + 60)).toBe(wording("question.label.summary", { n: "2" }));
  });

  test("a wait that has run out still stands in front of him", () => {
    expect(openQuestions(wording, asked, askedAt + 601).map((card) => card.id)).toEqual([3, 2]);
    expect(questionSummary(wording, asked, askedAt + 601)).toBe(wording("question.label.summary", { n: "2" }));
  });

  test("an item's own questions stay with the item, answered or not", () => {
    expect(questionsOfTodo(wording, asked, 12, askedAt + 60).map((card) => card.id)).toEqual([1, 3]);
    expect(questionsOfTodo(wording, asked, 13, askedAt + 60).map((card) => card.id)).toEqual([2]);
    expect(questionsOfTodo(wording, asked, 99, askedAt + 60)).toEqual([]);
  });

  test("the newest moment among an item's questions is the one the item's tab stands by", () => {
    // The first question of the item was asked at `askedAt`; a later one of another item, and none at all where the
    // item asked nothing, leave the moment where the item's own last question set it.
    const later = question({ id: 4, todoId: 12, askedAt: askedAt + 900 });

    expect(newestQuestionAt([...asked, later], 12)).toBe(askedAt + 900);
    expect(newestQuestionAt(asked, 12)).toBe(askedAt);
    expect(newestQuestionAt(asked, 99)).toBeNull();
    expect(newestQuestionAt(asked, null)).toBeNull();
  });
});

// The strip that stands over every screen while a job is waiting. It is on the screen while a job stands still
// behind a question, its time run out or not, and a question that was answered takes it away.
describe("what stands over every screen while a job waits", () => {
  const now = 1_700_000_000;

  function asked(over: Partial<JobQuestion> = {}): JobQuestion {
    return {
      id: 1, todoId: 42, asker: "agent-a", answerer: null, question: KO.line_139,
      options: [KO.line_140, KO.line_140_2], recommended: 1, recommendation: null, why: KO.line_140_3,
      askedAt: now - 60, dueAt: now + 540, chosen: null, answer: null, pausedLeft: null,
      settledAt: null, settledBy: null, ...over
    };
  }

  test("an open question stands, with what is left of its wait beside it", () => {
    const [card] = openQuestions(wording, [asked()], now);

    expect(card?.todoId).toBe(42);
    // Nine minutes left of a long wait, and what the silence would take, which is the whole of what
    // he decides by not answering.
    expect(card?.status).toBe(wording("question.status.running", { time: KO.line_152, number: "2" }));
  });

  test("and the wait reads in seconds at the end, where a minute would round the last of it away", () => {
    expect(openQuestions(wording, [asked({ dueAt: now + 20 })], now)[0]?.status).toBe(wording("question.status.running", { time: KO.line_156, number: "2" }));
  });

  test("a question he answered himself takes it away", () => {
    expect(openQuestions(wording, [asked({ settledAt: now - 5, settledBy: "owner", chosen: 0 })], now)).toEqual([]);
  });

  test("and so does one its recommendation settled as its time ran out", () => {
    expect(openQuestions(wording, [asked({ settledAt: now - 5, settledBy: "recommendation" })], now)).toEqual([]);
  });

  // A question opened again with no time left, as bmo-job opens one stopped after its time ran out, still stands.
  test("but one whose wait ran out stays, ahead of one still counting", () => {
    const counting = asked({ id: 1, todoId: 10, dueAt: now + 50 });
    const over = asked({ id: 2, todoId: 11, dueAt: now });

    expect(openQuestions(wording, [counting, over], now).map((card) => card.todoId)).toEqual([11, 10]);
    expect(openQuestions(wording, [over], now)[0]?.status).toBe(wording("question.status.overdue", { number: "2" }));
  });

  test("a stopped question still stands with no due time, and says it is stopped and what it recommends", () => {
    const [card] = openQuestions(wording, [asked({ dueAt: null, pausedLeft: 0 })], now);

    expect(card?.paused).toBe(true);
    expect(card?.answerable).toBe(true);
    expect(card?.status).toBe(wording("question.status.paused", { number: "2" }));
    expect(questionCard(wording, asked(), now).paused).toBe(false);
  });

  test("and stands behind a question whose minute is still running", () => {
    const stopped = asked({ id: 1, todoId: 10, dueAt: null, pausedLeft: 0 });
    const running = asked({ id: 2, todoId: 11, dueAt: now + 50 });

    expect(openQuestions(wording, [stopped, running], now).map((card) => card.todoId)).toEqual([11, 10]);
  });

  test("one with no due time counts nothing, offers no stop, never says its time ran out, and stands behind a running minute", () => {
    const untimed = asked({ id: 1, todoId: 10, dueAt: null });
    const running = asked({ id: 2, todoId: 11, dueAt: now + 50 });
    const cards = openQuestions(wording, [untimed, running], now);

    expect(cards.map((card) => card.todoId)).toEqual([11, 10]);
    expect(cards[1]?.status).toBe(wording("question.status.untimed"));
    expect(cards.map((card) => card.timed)).toEqual([true, false]);
    expect(questionCard(wording, asked({ dueAt: null, pausedLeft: 0 }), now).timed).toBe(true);
  });

  test("the nearest deadline stands first, whatever order the list was read in", () => {
    const older = asked({ id: 1, todoId: 10, askedAt: now - 300, dueAt: now + 300 });
    const newer = asked({ id: 2, todoId: 11, askedAt: now - 30, dueAt: now + 570 });

    expect(openQuestions(wording, [newer, older], now).map((card) => card.todoId)).toEqual([10, 11]);
  });
});

// A job is standing still behind an open question and what goes out cannot be taken back: the bot
// writes the row once and refuses a second answer. So pressing an option sets it and sends
// nothing, and one more press — the one that names what it is about to send — is what sends.
describe("what a press on a question would send", () => {
  // The bot refuses a body carrying both, so a chosen option wins over written words.
  test("nothing at all until one of the two is set", () => {
    const cases: [Parameters<typeof questionReply>, ReturnType<typeof questionReply>][] = [
      [[null, ""], null],
      [[null, "   "], null],
      [[0, ""], { chosen: 0 }],
      [[1, ""], { chosen: 1 }],
      [[null, KO.line_213], { answer: KO.line_213_2 }],
      [[1, KO.line_219], { chosen: 1 }]
    ];

    for (const [input, reply] of cases) expect(questionReply(...input)).toEqual(reply);
  });
  // The label names what is about to go rather than the act, so the press is never a step into
  // the dark: the number he is sending is on the button before he presses it.
  test("and the button says which of them it is about to send", () => {
    expect(questionSendLabel(wording, 0, "")).toBe(wording("question.action.answer_with", { number: "1" }));
    expect(questionSendLabel(wording, 2, "")).toBe(wording("question.action.answer_with", { number: "3" }));
    expect(questionSendLabel(wording, null, KO.line_227)).toBe(wording("question.action.answer_as_written"));
    expect(questionSendLabel(wording, null, "")).toBe(wording("question.action.answer"));
    expect(questionSendLabel(wording, null, "   ")).toBe(wording("question.action.answer"));
  });
});

// bmo-job settles a question on its recommendation within a second of its due time; the console reads the questions
// again a moment after the countdown reaches nothing, so the card leaves on that settling even where the news is lost.
describe("reading again as a countdown runs out", () => {
  const due = askedAt + 600;

  test("not before the moment after the due time", () => {
    expect(dueToRead([question({ dueAt: due })], due + DUE_READ_DELAY_S - 1, 0)).toBeNull();
  });

  test("once that moment has come, and once only for that due time", () => {
    expect(dueToRead([question({ dueAt: due })], due + DUE_READ_DELAY_S, 0)).toBe(due);
    expect(dueToRead([question({ dueAt: due })], due + 60, due)).toBeNull();
  });

  test("never for a stopped question, one with no due time, or one already settled", () => {
    const later = due + 60;
    const untouched = [
      question({ id: 1, dueAt: null, pausedLeft: 0 }),
      question({ id: 2, dueAt: null }),
      question({ id: 3, dueAt: due, settledAt: due, settledBy: "recommendation" })
    ];

    expect(dueToRead(untouched, later, 0)).toBeNull();
  });
});
