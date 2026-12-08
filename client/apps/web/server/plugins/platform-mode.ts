import { consoleStands } from "../utils/platform-mode";

// The platform mode read once as the console starts (docs/accounts.md, 「The platform mode」): a data root naming
// `standalone` ends the start, since the console runs in console mode alone.
export default defineNitroPlugin(() => {
  try {
    const note = consoleStands();

    if (note !== null) console.warn(`bmo-web: ${note}`);
  } catch (error) {
    console.error(`bmo-web: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
});
