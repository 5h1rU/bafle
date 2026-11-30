import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { makeRadioGroup } from "@effect/ui-kit";
import { AUTHOR, AUTHOR_HANDLES, AUTHOR_HREFS, AUTHOR_PLACES, type AuthorPlace } from "../about.ts";
import { CheckIcon, LinkedInIcon, XIcon } from "../components/Icon.ts";
import { PageBox, PageTitle } from "../components/Page.ts";
import { THEMES, THEME_ATTRIBUTE, THEME_NAMES, Theme } from "../theme/themes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import { LANGUAGES, LANGUAGE_NAMES, Language } from "../words/languages.ts";
import type { Words } from "../words/words.ts";

// SETTINGS

// Where the listener says how the app is to be for them (`/settings`): the
// language it speaks, the theme it is drawn in and, at its foot, who made it
// and where they are found ("How it looks and installs", 14). It asks nothing
// of the catalog and keeps nothing: what is chosen is the shell's, which
// holds it in its Model, keeps it on the device and says it on the document.
// So it is a view function, drawn as it takes the screen.
//
// Each choice is one of a few, all seen at once: a group of radios, drawn
// over ui-kit's `RadioGroup`, which moves the focus among them with the
// arrows and says which is chosen.

const PAGE_ID = PAGE_IDS.Settings;

const LanguageChoice = makeRadioGroup({ value: Language });
const ThemeChoice = makeRadioGroup({ value: Theme });

const LANGUAGE_ITEMS = LANGUAGES.map((value) => ({ value }));
const THEME_ITEMS = THEMES.map((value) => ({ value }));

const LANGUAGE_HEADING_ID = "settings-language";
const THEME_HEADING_ID = "settings-theme";
const AUTHOR_HEADING_ID = "settings-author";

/** What names each part of the page: smaller than a shelf's title, since what it heads is a few choices. */
const HEADING_CLASS = "text-sm font-semibold text-muted";

/** A card of rows, one under another: the languages, and the places the author is found. */
const ROWS_CLASS = "mt-3 overflow-hidden rounded-2xl bg-panel ring-1 ring-line";

const ROW_CLASS =
  "flex w-full cursor-pointer items-center justify-between gap-8 px-4 py-3 text-left hover:bg-tile focus-ring-inset active:bg-tile";

/** The line between one row of a card and the next, on whatever is the card's own child. */
const ROW_LINE_CLASS = "border-line not-first:border-t";

/**
 * The languages, each called what it calls itself, so that a listener finds
 * their own whatever the app speaks now; the one chosen has a tick at its
 * far end.
 */
const Languages = <M>(
  h: Html.H<M>,
  words: Words,
  language: Language,
  onLanguage: (language: Language) => M,
) =>
  h.section.children(
    h.h2.attr("id", LANGUAGE_HEADING_ID).class(HEADING_CLASS).children(words.settings.language),
    LanguageChoice(h, {
      key: "language",
      props: { value: language, items: LANGUAGE_ITEMS },
      onEmit: { Picked: ({ value }) => onLanguage(value) },
      view: (choice) =>
        choice
          .root(h.div.attr("aria-labelledby", LANGUAGE_HEADING_ID).class(ROWS_CLASS))
          .children(
            LANGUAGES.map((value) =>
              choice
                .radio({ element: h.button.class(ROW_CLASS, ROW_LINE_CLASS), value })
                .children(
                  h.span.attr("lang", value).children(LANGUAGE_NAMES[value]),
                  choice
                    .indicator({ element: h.span, value })
                    ?.children(CheckIcon(h, "size-5 shrink-0 text-accent")),
                ),
            ),
          ),
    }),
  );

const THEME_CLASS =
  "flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-2xl bg-panel p-1.5 text-left ring-1 ring-line hover:bg-tile focus-ring data-checked:ring-2 data-checked:ring-accent";

/**
 * A theme, pictured as it was designed: its five colours, from one end to
 * the other. The picture says which palette it is drawn in itself
 * (`data-theme`), so each is in its own colours whatever the page's are, and
 * what is drawn in it, the tick of the one chosen, is in that palette too.
 */
const Swatch = <M>(h: Html.H<M>, theme: Theme, tick: View.Content<M> | undefined) =>
  h.span
    .attr(THEME_ATTRIBUTE, theme)
    .class("relative block h-16 rounded-xl bg-theme ring-1 ring-line")
    .children(tick);

/** The tick on the picture of the theme chosen: on a disc of that theme's own ground. */
const TICK_CLASS =
  "absolute right-1.5 bottom-1.5 grid size-5 place-items-center rounded-full bg-canvas text-accent";

/** The themes, each under a picture of itself; the one chosen is ringed and ticked. */
const Themes = <M>(h: Html.H<M>, words: Words, theme: Theme, onTheme: (theme: Theme) => M) =>
  h.section.children(
    h.h2.attr("id", THEME_HEADING_ID).class(HEADING_CLASS).children(words.settings.theme),
    ThemeChoice(h, {
      key: "theme",
      props: { value: theme, items: THEME_ITEMS },
      onEmit: { Picked: ({ value }) => onTheme(value) },
      view: (choice) =>
        choice
          .root(
            h.div
              .attr("aria-labelledby", THEME_HEADING_ID)
              .class("mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4"),
          )
          .children(
            THEMES.map((value) =>
              choice
                .radio({ element: h.button.class(THEME_CLASS), value })
                .children(
                  Swatch(
                    h,
                    value,
                    choice
                      .indicator({ element: h.span.class(TICK_CLASS), value })
                      ?.children(CheckIcon(h, "size-3.5")),
                  ),
                  h.span
                    .class("px-1 pb-0.5 text-13 leading-tight font-medium")
                    .children(THEME_NAMES[value]),
                ),
            ),
          ),
    }),
  );

const PLACE_ICONS: Readonly<Record<AuthorPlace, typeof XIcon>> = {
  X: XIcon,
  LinkedIn: LinkedInIcon,
};

/**
 * A link to a place the author is found. It leaves the app, so it opens
 * beside it: the music goes on. What they are called there says nothing of
 * the place to someone who cannot see its mark, so the place is named first,
 * in words that are only heard.
 */
const PlaceLink = <M>(h: Html.H<M>, place: AuthorPlace) =>
  h.a
    .attrs({ href: AUTHOR_HREFS[place], target: "_blank", rel: "noopener noreferrer" })
    .class(ROW_CLASS)
    .children(
      h.span.class("sr-only").children(`${place}: `),
      h.span(AUTHOR_HANDLES[place]),
      PLACE_ICONS[place](h, "size-4 shrink-0 text-muted"),
    );

/** Who made the app, and a link to each place they are found, with what they are called there beside its mark. */
const Author = <M>(h: Html.H<M>, words: Words) =>
  h.section.attr("aria-labelledby", AUTHOR_HEADING_ID).children(
    h.h2.attr("id", AUTHOR_HEADING_ID).class(HEADING_CLASS).children(words.settings.madeBy),
    h.p.class("mt-1 text-lg font-semibold").children(AUTHOR),
    h.ul
      .attr("role", "list")
      .class(ROWS_CLASS)
      .children(
        AUTHOR_PLACES.map((place) =>
          h.li.key(place).class(ROW_LINE_CLASS).children(PlaceLink(h, place)),
        ),
      ),
  );

/** What Settings is drawn from: what the shell holds, and what it is told when another is chosen. */
export type SettingsOf<M> = Readonly<{
  language: Language;
  theme: Theme;
  onLanguage: (language: Language) => M;
  onTheme: (theme: Theme) => M;
}>;

/** Settings: the language and the theme, each one of a few, and who made the app at its foot. */
export const SettingsPage = <M>(h: Html.H<M>, words: Words, settings: SettingsOf<M>) =>
  PageBox(h, PAGE_ID, "OnScreen").children(
    PageTitle(h, PAGE_ID, words.pages.Settings),
    h.div
      .class("mt-8 flex max-w-xl flex-col gap-10")
      .children(
        Languages(h, words, settings.language, settings.onLanguage),
        Themes(h, words, settings.theme, settings.onTheme),
        Author(h, words),
      ),
  );
