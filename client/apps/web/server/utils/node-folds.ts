import { foldNode, nodeFolds, senderLinks, usersSenders } from "./account-service";
import { listedNodes } from "./hardware";
import { allRecords, codeOf, dropPersonNode, freshMarks, nodeOfAgent, putRecord } from "./person-node";

import type { HeldRecord } from "./person-node";
import type { NodeFold } from "@web/server-client";

// The fold of what the console kept of a person's nodes into agency's records, which hold them alone now
// (docs/accounts.md, 「Invitations and a person's machine」). Two things are folded, each as the deployment's own and
// each once: agency's records filed under a sender's number rather than an account are filed again under the account
// the sender is linked to, and the rows the account service kept from before are each set in agency where agency holds
// no record of their node for the account, agency's record winning where it holds one. Each kept row is then marked
// with what its fold came to, and stays as it was.

/** What one pass came to. */
export interface FoldPass {
  refiled: number;
  folded: number;
}

// The owners of agency's records that stand as no account but as a sender linked to one, each with that account.
async function senderOwners(records: readonly HeldRecord[]): Promise<Map<string, string>> {
  const owners = [...new Set(records.map((one) => one.owner))].filter((owner) => /^\d+$/.test(owner));
  const accounts = new Set((await usersSenders(owners.map(Number))).map((one) => String(one.user)));
  const strays = owners.filter((owner) => !accounts.has(owner)).map(Number);
  const links = await senderLinks(strays);

  return new Map(links.map((link) => [String(link.sender), link.user]));
}

// A record under a sender's number filed again under its account: set there as it stood, unless the account holds a
// record of the node already, and then taken away from under the number.
async function refile(record: HeldRecord, account: string, all: readonly HeldRecord[]): Promise<void> {
  const held = all.some((one) => one.owner === account && one.node === record.node);

  if (!held) {
    const own = all.some((one) => one.owner === account && one.marks.own);
    const marked = all.some((one) => one.owner === account && one.marks.default);

    await putRecord(account, record.node, { ...record.marks, own: record.marks.own && !own, default: record.marks.default && !marked });
  }

  await dropPersonNode(record.owner, record.node);
  console.info(`node folds: ${record.node} filed under sender ${record.owner} moved to account ${account}${held ? ", which held it already" : ""}`);
}

// One kept row set in agency where it holds no record of the node for the account, and what that came to.
async function foldOne(row: NodeFold, nodes: Awaited<ReturnType<typeof listedNodes>>): Promise<string> {
  const node = nodeOfAgent(nodes, row.agent);

  if (node === null) return "not-listed";

  const all = await allRecords();
  const held = all.find((one) => one.owner === row.user && one.node === node.name);

  if (held !== undefined) {
    if (held.marks.coOwned !== row.coOwned || held.marks.default !== row.default) {
      console.warn(`node folds: account ${row.user} on ${node.name}: agency's marks stand over the kept row's`);
    }

    return "agency-holds";
  }

  const marks = freshMarks(row.user, node.name, all, row.coOwned || !row.bound);

  try {
    await putRecord(row.user, node.name, { ...marks, default: row.default && marks.default });
  } catch (error) {
    return `refused:${codeOf(error) ?? "no-code"}`;
  }

  return `set:${node.name}`;
}

/**
 * One pass of the fold. A unit that cannot be read throws, so the pass is tried again; a record or a row agency
 * refuses is said in the log and its outcome, and the pass goes on.
 */
export async function foldNodes(): Promise<FoldPass> {
  const before = await allRecords();
  const owners = await senderOwners(before);
  let refiled = 0;

  for (const record of before) {
    const account = owners.get(record.owner);

    if (account === undefined) continue;

    try {
      await refile(record, account, await allRecords());
      refiled += 1;
    } catch (error) {
      console.error(`node folds: ${record.node} filed under sender ${record.owner} could not be moved: ${String(error)}`);
    }
  }

  const rows = await nodeFolds();
  const nodes = rows.length === 0 ? [] : await listedNodes();

  for (const row of rows) {
    const outcome = await foldOne(row, nodes);

    await foldNode(row.id, outcome);
    console.info(`node folds: kept row ${row.id} of account ${row.user} (${row.agent}): ${outcome}`);
  }

  return { refiled, folded: rows.length };
}
