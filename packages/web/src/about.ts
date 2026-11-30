// WHO MADE THE APP

// The app says who made it, and where they are found: at the foot of
// Settings (`pages/SettingsPage.ts`).

export const AUTHOR = "Felipe Janer";

/** A place the author is found: what the place is called, what they are called there, and its address. */
export type AuthorPlace = "X" | "LinkedIn";

export const AUTHOR_PLACES: ReadonlyArray<AuthorPlace> = ["X", "LinkedIn"];

export const AUTHOR_HANDLES: Readonly<Record<AuthorPlace, string>> = {
  X: "@5h1rU",
  LinkedIn: "felipejaner",
};

export const AUTHOR_HREFS: Readonly<Record<AuthorPlace, string>> = {
  X: "https://x.com/5h1rU",
  LinkedIn: "https://www.linkedin.com/in/felipejaner",
};
