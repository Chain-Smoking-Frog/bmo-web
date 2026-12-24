import { jobClient } from "bmo-job-client";

import { roadFetch } from "./road";

import { CONTROL_UNREACHABLE } from "#shared/config";
import { wording } from "#shared/wording";

import { JOB_CODES } from "./job-codes";
import { unitAt } from "./units";
import { answered } from "./unit-answer";
import { userOf } from "./account-service";
import { questionsOwnOnly } from "./question-reach";

import type { JobQuestion, QuestionReading } from "#shared/types";
import type { Client } from "openapi-fetch";
import type { components, paths } from "bmo-job-client/schema";
import type { UnitAnswerCall } from "./unit-answer";
import type { SignedIn } from "./accounts";
import type { H3Event } from "h3";

// bmo-job's fixed API as its published package states it (bmo-job's `docs/api.md`): one document, its types in
// `bmo-job-client/schema`, and one call for each route over them. A refusal is answered with its code and an
// English sentence, which the console says by the pack's sentence for the code.

/** The job service's client, over the document its package publishes. */
export type JobClient = Client<paths>;

/**
 * bmo-job at the address its setting names, asked with its token, for the person whose request is being served: a
 * call made while a signed-in login's request runs names that login's user in bmo-job's `Acting-Account`, and bmo-job
 * asks the account service whether that person holds the relation the call needs (bmo-job's `docs/api.md`,
 * 「Access」). A call made outside any request, or for a login that names no user, acts for nobody.
 */
export function job(): JobClient {
  return jobActingFor(actingAccount());
}

/** bmo-job asked as `service:web`, for the console's own passes that act for no person. */
export function deploymentJob(): JobClient {
  return jobActingFor(null);
}

/** The header bmo-job reads the person a call acts for from. */
export const ACTING_ACCOUNT_HEADER = "acting-account";

function jobActingFor(account: number | null): JobClient {
  const unit = unitAt("JOB");

  if (unit === null) throw fail(503, wording(CONTROL_UNREACHABLE));

  // The vendored client is asked over the road the transport gives the job unit, the person's header set on each call.
  const road = account === null ? roadFetch : async (request: Request) => {
    request.headers.set(ACTING_ACCOUNT_HEADER, String(account));

    return await roadFetch(request);
  };

  return jobClient(unit.address, unit.token ?? "", road);
}

// The account the request being served acts for, as the session middleware left it (`actingAccountOf`); none outside
// any request.
function actingAccount(): number | null {
  try {
    return actingAccountOf(useEvent());
  } catch {
    return null;
  }
}

/** The user a request's signed-in login names, as the session middleware set it; none where it names none. */
export function actingAccountOf(event: H3Event): number | null {
  const account = (event.context as { actingAccount?: unknown } | undefined)?.actingAccount;

  return typeof account === "number" && Number.isSafeInteger(account) && account > 0 ? account : null;
}

/** One call on bmo-job, its refusals said in the pack's words. */
export async function jobCall<T, E extends { code?: string; error?: string; field?: string }>(
  asked: Promise<{ data?: T; error?: E; response: Response }>,
  call: UnitAnswerCall = {}
): Promise<T> {
  return await answered(asked, { ...call, codes: JOB_CODES });
}

/** One of bmo-job's questions, as its fixed API reads it. */
type JobQuestionRow = components["schemas"]["Question"];

/**
 * Whose questions a request may act on (docs/web.md, 「Access」): `account`, the account the signed-in login acts for,
 * and `unnamed`, whether it answers the questions that name no account, which the administrator and a writer of the
 * live section do. A question naming the account whose person answers it is that account's alone (bmo-job's
 * `docs/api.md`, 「The addressee」), the administrator's and the live section's writers' included, so a question about
 * one person's machine is never settled by another.
 */
export interface QuestionReach {
  account: string | null;
  unnamed: boolean;
}

/** The reach of a signed-in login: its own account, and none for a login that names no user. */
export async function questionReach(event: H3Event, signed: SignedIn): Promise<QuestionReach> {
  const account = signed.id !== null ? String(signed.id) : null;

  return { account, unnamed: !questionsOwnOnly(event) };
}

/** Whether a question put to a person is one the reach acts on. */
export function questionReached(question: JobQuestionRow, reach: QuestionReach): boolean {
  if (question.addressee !== "person") return false;

  const named = question.addresseeAccount ?? null;

  return named === null ? reach.unnamed : named === reach.account;
}

/**
 * A question the login answers, talks over or stops the clock of, read from bmo-job. A question a job's supervisor
 * holds is the supervisor's until it puts it to a person (bmo-job's `docs/api.md`, 「The addressee」), and the
 * console stands it nowhere; one put to another account's person is that person's. Either is refused here as nothing
 * the login may act on.
 */
export async function ownersQuestion(id: number, reach: QuestionReach): Promise<JobQuestionRow> {
  const question = await jobCall(job().GET("/questions/{questionId}", { params: { path: { questionId: id } } }));

  if (!questionReached(question, reach)) throw fail(409, wording("question.error.not_put_to_owner"));

  return question;
}

/**
 * The questions still waiting on a person, as bmo-job holds them: those put to a person, open or stopped, since a
 * stopped one still waits on him. One a job's supervisor holds is the supervisor's to settle, talk over or put to him
 * (bmo-job's `docs/api.md`, 「The addressee」), and is none of them until it is put to him. With a reach, only those
 * it acts on.
 */
export async function ownersWaitingQuestions(reach: QuestionReach | null = null): Promise<JobQuestionRow[]> {
  const pages = await Promise.all(
    (["open", "paused"] as const).map((state) => jobCall(job().GET("/questions", { params: { query: { state, addressee: "person", limit: 500 } } })))
  );
  const all = pages.flatMap((page) => page.items);

  return reach === null ? all : all.filter((question) => questionReached(question, reach));
}

/**
 * The names of the accounts the questions name as the ones whose person answers, by account: the full name the account
 * service keeps, else the login; an account it does not answer for is left out, and the card says it unnamed.
 */
export async function answererNames(questions: readonly JobQuestionRow[]): Promise<Map<string, string>> {
  const accounts = [...new Set(questions.flatMap((question) => (question.addresseeAccount ? [question.addresseeAccount] : [])))];
  const named = await Promise.all(
    accounts.map(async (account) => {
      const user = Number.isSafeInteger(Number(account)) ? await userOf(Number(account)).catch(() => null) : null;

      return [account, user === null ? "" : user.fullName.trim() || user.name] as const;
    })
  );

  return new Map(named.filter(([, name]) => name !== ""));
}

/** One of bmo-job's replies to a question, as its fixed API reads it. */
type JobReplyRow = components["schemas"]["Reply"];

/** The room a bmo-job scope names: its text where it is a room's number, and null for any other scope or none. */
export function roomOfScope(scope: unknown): number | null {
  if (typeof scope !== "string" || !/^-?\d+$/.test(scope)) return null;

  const room = Number(scope);

  return Number.isSafeInteger(room) && room !== 0 ? room : null;
}

/**
 * The number of the instruction a question's asker handed the agent to tell of it, read off `toldAs` as bmo-job's ask
 * verb writes it (bmo-job's `docs/cli.md`), or null where it holds none this console can read.
 */
export function askedNotice(toldAs: string | null): number | null {
  if (toldAs === null) return null;

  let told: unknown;

  try {
    told = JSON.parse(toldAs);
  } catch {
    return null;
  }

  if (typeof told !== "object" || told === null || !("notice" in told)) return null;

  return typeof told.notice === "number" && Number.isSafeInteger(told.notice) ? told.notice : null;
}

// The most bmo-job hands in one page of a question's replies.
const REPLY_PAGE = 500;

/** The reply that settled a question, or null where none has. */
export async function settlingReply(id: number): Promise<JobReplyRow | null> {
  let after: number | undefined;

  for (;;) {
    const page = await jobCall(
      job().GET("/questions/{questionId}/replies", { params: { path: { questionId: id }, query: { after, limit: REPLY_PAGE } } })
    );
    const settling = page.items.find((reply) => reply.settles);
    const last = page.items.at(-1);

    if (settling !== undefined) return settling;
    if (!page.more || last === undefined) return null;

    after = last.id;
  }
}

/**
 * One of bmo-job's questions put to the owner as the console reads it (bmo-job's `docs/api.md`, 「Questions and
 * replies」), with the reply that settled it where one did. The recommendation marks the choice it names word for
 * word, and stands as its own words where it names none, since bmo-job refuses one that is a choice with other words
 * beside it (「The recommendation」); nothing is guessed. A settling reply whose source is the recommendation is the
 * question's time running out on it (「When the due time passes」).
 */
export function consoleQuestion(
  question: JobQuestionRow,
  settling: JobReplyRow | null = null,
  names: ReadonlyMap<string, string> = new Map()
): JobQuestion {
  const addressee = question.addresseeAccount ?? null;

  const named = question.recommendation?.answer ?? null;
  const at = named === null ? -1 : question.choices.indexOf(named);
  const chosen = settling?.choice === null || settling?.choice === undefined ? -1 : question.choices.indexOf(settling.choice);

  return {
    id: question.id,
    todoId: question.itemId ?? 0,
    asker: question.askerName,
    answerer: addressee === null ? null : { name: names.get(addressee) ?? null },
    question: question.text,
    options: question.choices,
    recommended: at === -1 ? null : at,
    recommendation: named !== null && at === -1 ? named : null,
    why: question.recommendation?.why ?? "",
    askedAt: Math.floor(question.createdAt / 1000),
    // Rounded up, so the countdown never reaches nothing before bmo-job's own due time does.
    dueAt: question.dueAt === null ? null : Math.ceil(question.dueAt / 1000),
    chosen: chosen === -1 ? null : chosen,
    answer: settling === null || chosen !== -1 ? null : settling.text,
    // bmo-job keeps a stopped question's time left to itself and reads no due time while it stands stopped.
    pausedLeft: question.state === "paused" ? 0 : null,
    settledAt: settling === null ? null : Math.floor(settling.createdAt / 1000),
    settledBy: settling === null ? null : settling.source === "recommendation" ? "recommendation" : "owner"
  };
}

/**
 * One question read by its number, for a login that came to it from outside the waiting list (docs/web.md, 「The
 * questions window」). bmo-job refuses the person a question whose item they do not view, and that reads as gone too.
 */
export async function questionReading(id: number, reach: QuestionReach): Promise<QuestionReading> {
  const gone: QuestionReading = { state: "gone", question: null };
  const question = await jobCall(job().GET("/questions/{questionId}", { params: { path: { questionId: id } } }), { passStatus: [403] }).catch(
    (error: { statusCode?: number }) => {
      if (error.statusCode === 403 || error.statusCode === 404) return null;

      throw error;
    }
  );

  if (question === null || !questionReached(question, reach)) return gone;

  const names = await answererNames([question]);

  if (question.state === "open" || question.state === "paused") return { state: "waiting", question: consoleQuestion(question, null, names) };

  const settling = question.state === "answered" ? await settlingReply(id) : null;

  return settling === null ? gone : { state: "settled", question: consoleQuestion(question, settling, names) };
}

/** What came of telling the agent how the queue stands, by its kind (bmo-job's `docs/api.md`, 「A queue told」). */
export type QueueTold = string;

const QUEUE_TOLD: Readonly<Record<QueueTold, string>> = {
  told: "todo.message.queue_told",
  nothing_waiting: "todo.message.queue_nothing_waiting",
  all_busy: "todo.message.queue_all_busy",
  paused: "todo.message.queue_paused",
  unreadable: "todo.message.queue_unreadable",
  machine_short: "todo.message.queue_machine_short",
  unchanged: "todo.message.queue_unchanged"
};

/** What came of telling the queue, in the pack's words, or null where nothing was told. */
export function queueToldText(told: QueueTold | null | undefined): string | null {
  if (told === null || told === undefined) return null;

  const key = QUEUE_TOLD[told];

  return key === undefined ? told : wording(key);
}
