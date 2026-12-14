import { asksEmbedded } from "../domain/room-embed";

// A page asked embedded is drawn bare, for the console's own page to frame (docs/web.md, 「A room embedded」). It runs
// after the sign-in's own middleware, which has judged the reader and named their shell, so the bare layout stands in
// place of that shell and who may read the page is judged as for the page asked plainly.
export default defineNuxtRouteMiddleware((to) => {
  if (asksEmbedded(to.query.embed)) setPageLayout("embedded");
});
