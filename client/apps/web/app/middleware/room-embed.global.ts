import { embeddedRoomPage } from "../domain/room-embed";

// A room's page asked embedded is drawn bare, for a bundle's screen to frame beside its own (docs/web.md, 「A room
// embedded」). It runs after the sign-in's own middleware, which has judged the reader and named their shell, so the
// bare layout stands in place of that shell and who may read the room is judged as for the page asked plainly.
export default defineNuxtRouteMiddleware((to) => {
  if (embeddedRoomPage(to.path, to.query.embed)) setPageLayout("embedded");
});
