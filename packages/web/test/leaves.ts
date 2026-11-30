// THE LEAF VIEWS, AS PLAIN VALUES

// The views with no picture of their own (the frames of a page, the head of
// a page of one thing, the failure, the notice, the placeholders, the page
// that says the app stopped, Settings, the ways to it and the navigation), each named with
// the values it is drawn from, as plain data that names no framework. Each
// case is drawn by `leaves.test.ts`, which holds it to the markup kept.

/** What a page holds of the catalog's reply. */
export type Held =
  /** Nothing asked yet. */
  | "Idle"
  /** Asked, and nothing yet. */
  | "Loading"
  /** Could not be asked, and nothing held. */
  | "Failed"
  /** Could not be asked, and asked again (Try again). */
  | "Retrying"
  /** The reply. */
  | "Held"
  /** The reply, asked again behind it. */
  | "Refreshing"
  /** The reply, which could not be asked again. */
  | "Stale";

/** What a page of one thing holds: the same, and the catalog's word that it has no such thing. */
export type HeldDetail = Held | "Missing";

export type Presence = "OnScreen" | "Uncovered" | "Kept";

export type CatalogFailure = "Unreachable" | "CatalogUnavailable";

export type Leaf =
  | Readonly<{ leaf: "SectionPage"; held: Held; presence: Presence; beside: boolean }>
  | Readonly<{
      leaf: "DetailPage";
      held: HeldDetail;
      presence: Presence;
      edges: "Margins" | "ToEdge";
      bodyClass: string | undefined;
    }>
  | Readonly<{ leaf: "DetailHead"; facts: boolean }>
  | Readonly<{ leaf: "DetailHeadPlaceholder"; shape: "Round" | "Square"; hasFacts: boolean }>
  | Readonly<{ leaf: "Sections"; count: number }>
  | Readonly<{ leaf: "Failure"; place: "Page" | "Face"; error: CatalogFailure }>
  | Readonly<{
      leaf: "Notice";
      isShown: boolean;
      reason: "Offline" | CatalogFailure;
      holdsEarlier: boolean;
    }>
  | Readonly<{ leaf: "ShelfPlaceholder"; shape: "Round" | "Square" }>
  | Readonly<{ leaf: "UntitledShelfPlaceholder"; shape: "Round" | "Square" }>
  | Readonly<{ leaf: "TileGridPlaceholder"; shape: "Round" | "Square" }>
  | Readonly<{ leaf: "HeadingPlaceholder" }>
  | Readonly<{ leaf: "TrackRowPlaceholder" }>
  | Readonly<{ leaf: "TrackListPlaceholder"; spread: "Single" | "Columns" }>
  | Readonly<{
      leaf: "TrackSectionPlaceholder";
      spread: "Single" | "Columns";
      place: string | undefined;
    }>
  | Readonly<{ leaf: "Crash" }>
  | Readonly<{ leaf: "SettingsRow"; isOnScreen: boolean; language: "en" | "es" }>
  | Readonly<{ leaf: "SettingsControl"; language: "en" | "es" }>
  | Readonly<{
      leaf: "SettingsPage";
      language: "en" | "es";
      theme: "Aubergine" | "DeepOcean";
    }>;

const HELD: ReadonlyArray<Held> = [
  "Idle",
  "Loading",
  "Failed",
  "Retrying",
  "Held",
  "Refreshing",
  "Stale",
];

/** Every case each leaf is held to, by a name the test says it by. */
export const LEAVES: ReadonlyArray<readonly [name: string, leaf: Leaf]> = [
  ...HELD.map((held): readonly [string, Leaf] => [
    `a section's page, ${held}`,
    { leaf: "SectionPage", held, presence: "OnScreen", beside: false },
  ]),
  [
    "a section's page with something beside its title, kept",
    { leaf: "SectionPage", held: "Held", presence: "Kept", beside: true },
  ],
  ...[...HELD, "Missing" as const].map((held): readonly [string, Leaf] => [
    `a page of one thing, ${held}`,
    { leaf: "DetailPage", held, presence: "OnScreen", edges: "Margins", bodyClass: undefined },
  ]),
  [
    "a page of one thing to the edge, with a class of its own, uncovered",
    {
      leaf: "DetailPage",
      held: "Held",
      presence: "Uncovered",
      edges: "ToEdge",
      bodyClass: "@container/track",
    },
  ],
  ["a head with its title alone", { leaf: "DetailHead", facts: false }],
  ["a head with facts", { leaf: "DetailHead", facts: true }],
  ["a round head on its way", { leaf: "DetailHeadPlaceholder", shape: "Round", hasFacts: false }],
  [
    "a square head with facts on its way",
    { leaf: "DetailHeadPlaceholder", shape: "Square", hasFacts: true },
  ],
  ["a page with no sections", { leaf: "Sections", count: 0 }],
  ["a page with sections", { leaf: "Sections", count: 2 }],
  ["a page's failure", { leaf: "Failure", place: "Page", error: "Unreachable" }],
  ["a face's failure", { leaf: "Failure", place: "Face", error: "CatalogUnavailable" }],
  [
    "the notice, offline",
    { leaf: "Notice", isShown: true, reason: "Offline", holdsEarlier: false },
  ],
  [
    "the notice, holding what loaded earlier",
    { leaf: "Notice", isShown: true, reason: "CatalogUnavailable", holdsEarlier: true },
  ],
  [
    "the notice, gone",
    { leaf: "Notice", isShown: false, reason: "Unreachable", holdsEarlier: true },
  ],
  ["a shelf on its way", { leaf: "ShelfPlaceholder", shape: "Square" }],
  ["an untitled shelf on its way", { leaf: "UntitledShelfPlaceholder", shape: "Round" }],
  ["a grid on its way", { leaf: "TileGridPlaceholder", shape: "Square" }],
  ["a heading on its way", { leaf: "HeadingPlaceholder" }],
  ["a row on its way", { leaf: "TrackRowPlaceholder" }],
  ["a list on its way", { leaf: "TrackListPlaceholder", spread: "Single" }],
  ["a list in columns on its way", { leaf: "TrackListPlaceholder", spread: "Columns" }],
  [
    "a section of songs on its way",
    { leaf: "TrackSectionPlaceholder", spread: "Single", place: undefined },
  ],
  [
    "a section of songs in columns on its way, with a margin",
    { leaf: "TrackSectionPlaceholder", spread: "Columns", place: "mt-10" },
  ],
  ["the page that says the app stopped", { leaf: "Crash" }],
  [
    "the way to Settings, at the foot of the navigation's column",
    { leaf: "SettingsRow", isOnScreen: false, language: "en" },
  ],
  [
    "the way to Settings, with Settings on screen, in Spanish",
    { leaf: "SettingsRow", isOnScreen: true, language: "es" },
  ],
  ["the way to Settings, at Home's head", { leaf: "SettingsControl", language: "en" }],
  ["Settings", { leaf: "SettingsPage", language: "en", theme: "Aubergine" }],
  [
    "Settings, in Spanish and another theme",
    { leaf: "SettingsPage", language: "es", theme: "DeepOcean" },
  ],
];

/** What is drawn in a page's place, as the content each state gives it. */
export const PLACEHOLDER_WORDS = "On its way";
export const contentWords = (held: string): string => `Holds ${held}`;
export const SECTION_TITLE = "Home";
export const NOTHING_WORDS = "Nothing here yet.";
export const BESIDE_WORDS = "Beside";

/** The kind of thing the page of one thing is the page of, in its words. */
export const DETAIL_KIND = {
  pageId: "album-page",
  name: "Album",
  notAvailable: "Album not available",
  gone: "The catalog no longer has it, or the link to it is wrong.",
} as const;

export const HEAD_TITLE = "Discovery";
export const HEAD_FACTS = { whose: "Daft Punk", count: "14 songs" } as const;
export const SHELF_TITLE = "Albums";
export const SECTION_OF_SONGS_TITLE = "Top songs";
