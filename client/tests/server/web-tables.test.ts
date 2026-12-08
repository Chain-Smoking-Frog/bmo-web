import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

// The tables the console's tests stand on are the server's own (docs/accounts.md, 「The tables」): every statement
// of the tests' fixture stands word for word in the server's migrations, its baseline or a way up run after it, and
// no table keeps a user its rows default to once the ways up have run.

const fixture = readFileSync(new URL("../fixtures/web-tables.sql", import.meta.url), "utf8");
const server = (path: string) => readFileSync(new URL(`../../../server/src/${path}`, import.meta.url), "utf8");
// The baseline and every way up after it: the migrations' SQL files but the ways down and what the baseline folded in.
const migrations = readdirSync(new URL("../../../server/src/migration/", import.meta.url))
  .filter((file) => file.endsWith(".sql") && !file.endsWith(".down.sql") && file !== "folded.sql")
  .map((file) => server(`migration/${file}`))
  .join("\n");

const blocks = fixture.split("\n\n").map((block) => block.trim()).filter((block) => block !== "");

test("every statement the tests run stands in the server's migrations as it is written there", () => {
  expect(blocks.filter((block) => block.startsWith("CREATE TABLE")).length).toBe(13);

  for (const block of blocks) {
    expect(migrations.includes(block)).toBe(true);
  }
});

test("no table the tests stand on defaults its rows to a user once the ways up have run", () => {
  const keyed = blocks
    .filter((block) => block.startsWith("CREATE TABLE") && block.includes("user_id bigint DEFAULT public.bmo_administrator()"))
    .map((block) => /^CREATE TABLE public\.([a-z_]+)/.exec(block)![1]);

  expect(keyed.length).toBeGreaterThan(0);
  for (const table of keyed) expect(fixture).toContain(`ALTER TABLE public.${table} ALTER COLUMN user_id DROP DEFAULT;`);
  expect(fixture).toContain("DROP FUNCTION IF EXISTS public.bmo_administrator();");
});
