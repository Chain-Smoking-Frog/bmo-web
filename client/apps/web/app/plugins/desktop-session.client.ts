import { tellDesktopSession, useDesktopApp } from "~/domain/desktop-app";
import { useSignedLogin } from "~/domain/signed-login";

// In the desktop app's window, the account signed in told to the app whenever it changes, and once the bridge has
// answered (docs/web.md, 「The desktop app's window」): the app attaches the PC as that account's node and detaches it
// once nobody is signed in. An app that holds no credential for the account, as at each of its runs' first word, answers
// its pairing's code, approved here with the session, so the sign-in itself connects the PC; a refusal is the pairing's own, already approved at the sign-in or past its time, and leaves the
// app to its next.
export default defineNuxtPlugin(() => {
  const app = useDesktopApp();
  const { user } = useUserSession();
  const login = useSignedLogin();

  watch(
    [app, login],
    async ([inApp, signed]) => {
      if (inApp === null) return;

      const id = signed === null ? undefined : user.value?.id;
      const account = id === undefined ? null : String(id);
      const code = await tellDesktopSession(account);

      if (account === null || code === null) return;

      await $fetch(`/api/desktop/pair/${encodeURIComponent(code)}/approve`, { method: "POST" }).catch(() => undefined);
    },
    { immediate: true }
  );
});
