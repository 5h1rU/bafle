import { isShownByBrowser } from "../view/shownByBrowser.ts";
import {
  CLOSE_DETAIL,
  OPEN_DETAIL,
  PLAYER_CLOSES,
  PLAYER_FACE_CLOSES,
  POP_PAGE,
  PUSH_PAGE,
  SWITCH_SECTION,
} from "./App.ts";
import { CHOOSE_TRACK, ISLAND_APPEARS } from "./components/Artwork.ts";
import { FACE_ATTRIBUTE } from "./player/ExpandedPlayer.ts";
import { holdScreen } from "./screenHeld.ts";

// THE VIEW TRANSITIONS

// What the host does when a flush asks for a view transition. The shell, the
// player and the expanded player say what changed (`transitionOf` in
// `App.ts`, `trackTransitionOf` in `player/PlayerProvider.ts`, `turnTo` in
// `player/ExpandedPlayer.ts`), and what only the document knows is read
// here, as the Foldkit app's entry reads it (`src/entry.ts`).

// Older browsers can snapshot a page without supporting transition types.
// Shared artwork needs types so both snapshots can opt in the same picture.
const canSelectCover =
  typeof ViewTransition !== "undefined" &&
  "types" in ViewTransition.prototype &&
  CSS.supports("selector(:active-view-transition-type(choose-track))");

// NOTE: which pages came over their list from the side, by the name of the
// picture they would have carried. Only the document knows whether a picture
// was there to carry, so this is kept here, beside the question, and not in
// the Model: it is how a page was drawn in, which decides how it is drawn out.
const cameOver = new Set<string>();

/** Whether the outgoing screen draws a picture under `name`, on the page on screen. */
const hasPictureOf = (name: string | undefined): boolean =>
  name !== undefined &&
  document.querySelector(`[data-flight="${CSS.escape(name)}"]:not([inert] *)`) !== null;

/** Whether the expanded player on the outgoing screen shows another face than its song's. */
const isOnAnotherFace = (): boolean =>
  document.querySelector(`[${FACE_ATTRIBUTE}]:not([${FACE_ATTRIBUTE}="Artwork"])`) !== null;

/**
 * The types the browser is given for a transition the app asked for, or
 * `undefined` for none: what only the document can tell, decided here
 * (`EFFECT_UI_MIGRATION.md`, spike 5e). A page opened from a list with no
 * picture of it to carry comes over the list from the side, and goes back
 * off it the way it came. A track chosen where the list has no picture of it
 * (an album's numbered rows) has nothing to carry to the island, and nothing
 * is set moving for it, but for the first one: the island itself comes then,
 * with its cover on it. A player closed from another face than its song's
 * has the cover as a thumbnail, and it travels as one.
 */
const typesFor = (asked: ReadonlyArray<string>): ReadonlyArray<string> | undefined => {
  const [action, artwork] = asked;
  const isBetweenPages =
    action === OPEN_DETAIL || action === CLOSE_DETAIL || action === SWITCH_SECTION;
  if (!canSelectCover) return isBetweenPages ? [] : undefined;
  const hasPicture = hasPictureOf(artwork);
  if (action === OPEN_DETAIL && artwork !== undefined) {
    if (hasPicture) cameOver.delete(artwork);
    else cameOver.add(artwork);
  }
  if (action === OPEN_DETAIL && !hasPicture) return [PUSH_PAGE];
  if (
    action === CLOSE_DETAIL &&
    (!hasPicture || (artwork !== undefined && cameOver.has(artwork)))
  ) {
    return [POP_PAGE];
  }
  if (artwork !== undefined && !hasPicture) {
    if (action !== CHOOSE_TRACK) return action === undefined ? undefined : [action];
    return asked.includes(ISLAND_APPEARS) ? [ISLAND_APPEARS] : undefined;
  }
  return action === PLAYER_CLOSES && isOnAnotherFace() ? [...asked, PLAYER_FACE_CLOSES] : asked;
};

/**
 * The one rule that gives the picture on its way its name in a view
 * transition, in a constructed sheet, since Effect UI has no `style`
 * element. Outside its flight no picture has one
 * (`view/pageTransitions.css`).
 *
 * NOTE: it is written as the transition is asked for, before the browser
 * takes its picture of the screen as it is. The Foldkit app writes a rule
 * for every picture a list draws (`artworkFlightRules`), since it starts no
 * transition itself: written by what the shell draws, the rule of the page
 * being opened would come with that page, too late for the tile its picture
 * leaves.
 *
 * NOTE: it is in the layer the rule it undoes is in (`:where(.catalog-art)`,
 * which `styles.css` brings in with every other sheet). Of two rules that
 * say `!important`, the one in a layer beats the one in none, so outside
 * that layer this would never hold.
 */
const makeFlightRule = (): ((name: string | undefined) => void) => {
  const sheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return (name) =>
    sheet.replaceSync(
      name === undefined
        ? ""
        : `@layer components { :root:active-view-transition-type(${name}) [data-flight="${name}"] { view-transition-name: ${name} !important; } }`,
    );
};

/**
 * The host's hook for a flush whose update asked for a view transition: the
 * transition is started here with the types `typesFor` gives, or the update
 * is drawn with none. `BrowserHost.mount` offers no such hook, so the shell
 * is mounted on a host spread from the browser's own (spike 5e), and this
 * does what the browser's host does before it starts one: none where the
 * browser has none or the listener asked for less motion, and none for a
 * change the browser has already drawn itself.
 */
export const makeViewTransition = () => {
  const nameFlight = makeFlightRule();
  const reducesMotion = matchMedia("(prefers-reduced-motion: reduce)");
  return (update: () => void, asked: ReadonlyArray<string>): void => {
    if (isShownByBrowser()) {
      update();
      return;
    }
    const types = typesFor(asked);
    if (
      types === undefined ||
      typeof document.startViewTransition !== "function" ||
      reducesMotion.matches
    ) {
      update();
      return;
    }
    const artwork = asked[1];
    nameFlight(artwork !== undefined && types.includes(artwork) ? artwork : undefined);
    const drawn = holdScreen();
    const drawScreen = (): void => {
      try {
        update();
      } finally {
        drawn();
      }
    };
    const transition = canSelectCover
      ? document.startViewTransition({ update: drawScreen, types: [...types] })
      : document.startViewTransition(drawScreen);
    transition.ready.catch(() => undefined);
    transition.finished.catch(() => undefined);
  };
};
