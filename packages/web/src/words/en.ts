// THE APP'S WORDS, IN ENGLISH

// Every word the app says of its own, seen or only heard, in English: the
// language the others are written after (`Words` in `words.ts` is this
// object's type, so another language says all of it or does not compile).
// What the catalog says, a song's title or a genre's name, is the catalog's
// and is not here.
//
// A thing said with a name in it is a function of the name, since where the
// name stands is the language's to say.

export const en = {
  /** What each kind of page is called by the shell: in the navigation, in the document's title and in what is said of the page. */
  pages: {
    Home: "Home",
    New: "New",
    Genres: "Genres",
    Radio: "Radio",
    Search: "Search",
    Track: "Song",
    Album: "Album",
    Artist: "Artist",
    Playlist: "Playlist",
    Genre: "Genre",
    Station: "Station",
    Settings: "Settings",
    NotFound: "Page not found",
  },
  settings: {
    language: "Language",
    theme: "Theme",
    madeBy: "Made by",
  },
};
