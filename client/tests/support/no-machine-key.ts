import { afterEach, beforeEach } from "bun:test";

import { scratchDir } from "./scratch";

// Each test runs on a data root holding no key, so a console key this machine keeps is never read or sent by one.
// A test that stands a data root of its own keeps it.
const machine = process.env.BMO_DATA_DIR;
const keyless = scratchDir("bmo-web-keyless-root");

beforeEach(() => {
  if (process.env.BMO_DATA_DIR === machine) process.env.BMO_DATA_DIR = keyless;
});

afterEach(() => {
  if (process.env.BMO_DATA_DIR !== keyless) return;

  if (machine === undefined) delete process.env.BMO_DATA_DIR;
  else process.env.BMO_DATA_DIR = machine;
});
