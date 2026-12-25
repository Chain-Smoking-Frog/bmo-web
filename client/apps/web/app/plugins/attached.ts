import { readAttached } from "~/domain/attached";

// What fills the console's slots: read once per page, on the server where the page is drawn there and handed on with
// it, and again as somebody signs in or out, since a page with no session reads none.
export default defineNuxtPlugin({
  name: "attached",
  async setup() {
    const read = useState<boolean>("attached-read", () => false);
    const { loggedIn } = useUserSession();

    if (!read.value) {
      await readAttached();
      read.value = true;
    }

    if (import.meta.client) watch(loggedIn, () => void readAttached());
  }
});
