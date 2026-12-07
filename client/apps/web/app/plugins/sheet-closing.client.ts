// Whether a sheet is on its way out, marked on the page's root as `data-sheet-closing` (docs/web.md, 「The side
// panel」): a sheet stands as a child of the body while it closes with its state `closed`, and the side drawer reads
// the mark to take presses in that moment. The look is one search among the body's own children, which asks the browser
// for no style, so the many state changes a drawer makes as it opens cost it nothing; a rule that searched the whole
// page from the stylesheet made each of them a search, and the drawers opened late.
const CLOSING_SHEET = ':scope > [role="dialog"][data-state="closed"]';

export default defineNuxtPlugin(() => {
  const root = document.documentElement;

  function look(): void {
    root.toggleAttribute("data-sheet-closing", document.body.querySelector(CLOSING_SHEET) !== null);
  }

  new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });
  look();
});
