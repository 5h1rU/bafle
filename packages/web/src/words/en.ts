// THE APP'S WORDS, IN ENGLISH

// Every word the app says of its own, seen or only heard, in English: the
// language the others are written after (`Words` in `words.ts` is this
// object's type, so another language says all of it or does not compile).
// What the catalog says, a song's title or a genre's name, is the catalog's
// and is not here, and neither is a theme's name, which is its own
// (`theme/themes.ts`).
//
// A thing said with a name in it is a function of the name, since where the
// name stands is the language's to say.

/** A count as English writes it: `1,284`. */
const COUNTED = new Intl.NumberFormat("en");

export const en = {
  /** How a date is written (`Intl`): `March 12, 2001`. */
  dates: "en-US",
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
  /** The way to ask again for what could not be had, wherever it is offered. */
  tryAgain: "Try again",
  navigation: {
    name: "Main",
    show: "Show navigation",
    /** The way past the navigation: the first thing the Tab key comes to. */
    skip: "Skip to content",
    goTo: (section: string) => `Go to ${section}`,
  },
  /** What the shell says of the page to assistive technology. */
  status: {
    loading: (page: string) => `Loading ${page}`,
    showing: (page: string) => `Showing ${page}`,
    couldNotOpen: (page: string, why: string) => `${page} could not open. ${why}`,
  },
  /** A page that could not load, and why the catalog could not be asked. */
  failure: {
    couldNotLoad: (what: string) => `${what} could not load.`,
    CatalogUnavailable: "The music catalog is not answering right now.",
    Unreachable: "Bafle could not be reached. Check your connection.",
  },
  /** The notice over the page: why it shows what it loaded earlier, in a few words. */
  notice: {
    CatalogUnavailable: "The music service Bafle uses isn't answering.",
    Offline: "You are offline.",
    Unreachable: "You are offline.",
    SoundDown: "The music service Bafle uses is down. Songs will play again once it's back.",
    PicturesDown: "The music service Bafle uses isn't sending pictures right now.",
    withEarlier: (why: string) => `${why} Showing what loaded earlier.`,
    dismiss: "Dismiss",
  },
  /** The page that says the app stopped. */
  crash: {
    title: "Bafle stopped.",
    reload: "Reload the app to keep listening.",
    reloadControl: "Reload Bafle",
  },
  notFound: {
    nothingAt: (path: string) => `Nothing lives at ${path}.`,
    goHome: "Go to Home",
  },
  /** What can be done with a track, by one name wherever it is offered. */
  actions: {
    PlayNext: "Play next",
    AddToQueue: "Add to queue",
    OpenAlbum: "Go to album",
    OpenSong: "Song details",
    SongDetails: "Song details",
  },
  /** A menu's control, and what an item says of the page it leads to. */
  menu: {
    more: (title: string) => `More: ${title}`,
    notAvailable: "Not available",
    tapToTryAgain: (why: string) => `${why} Tap to try again.`,
  },
  tile: {
    couldntLoad: "Couldn’t load",
    failed: "Could not open. Activate to try again.",
    artist: "Artist",
  },
  /** The arrows that turn a row. */
  turning: {
    Back: "Show earlier",
    Onward: "Show more",
  },
  songCount: (count: number) => `${COUNTED.format(count)} ${count === 1 ? "song" : "songs"}`,
  /** What heads a list or a shelf. */
  headings: {
    songs: "Songs",
    albums: "Albums",
    artists: "Artists",
    playlists: "Playlists",
    topSongs: "Top songs",
    topAlbums: "Top albums",
    topArtists: "Top artists",
    topPlaylists: "Top playlists",
    moreSongs: "More songs",
    topResult: "Top result",
  },
  /** A track's row. */
  row: {
    explicit: "Explicit",
    noAudio: "No audio",
    label: (row: {
      readonly isSounding: boolean;
      readonly title: string;
      readonly isExplicit: boolean;
      readonly artist: string;
      readonly length: string;
    }) =>
      `${row.isSounding ? "Pause" : "Play"}: ${row.title}${row.isExplicit ? ", explicit," : ""} by ${row.artist}, ${row.length}`,
    silent: "This song has no audio to play.",
    notPlayed: "This song could not be played.",
    song: {
      opening: "Opening…",
      failed: "This song could not be opened.",
      notAvailable: "This song is not available.",
    },
    album: {
      opening: "Opening the album…",
      failed: "This album could not be opened.",
      notAvailable: "This album is not available.",
    },
    queued: {
      Next: "Plays next.",
      Last: "Added to the queue.",
    },
  },
  /** What the catalog knows of a song. */
  credits: {
    artists: "Artists",
    length: "Length",
    released: "Released",
    onTheAlbum: "On the album",
    track: (trackNumber: number) => `Track ${trackNumber}`,
  },
  /** What each kind of thing with a page of its own is called, what its page says when the catalog has none, and why. */
  kinds: {
    Track: {
      name: "Song",
      notAvailable: "This song is not available",
      gone: "The catalog no longer has it, or the link to it is wrong.",
    },
    Album: {
      name: "Album",
      notAvailable: "This album is not available",
      gone: "The catalog no longer has it, or the link to it is wrong.",
    },
    Artist: {
      name: "Artist",
      notAvailable: "This artist is not available",
      gone: "The catalog no longer has them, or the link to them is wrong.",
    },
    Playlist: {
      name: "Playlist",
      notAvailable: "This playlist is not available",
      gone: "The catalog no longer has it, or the link to it is wrong.",
    },
    Genre: {
      name: "Genre",
      notAvailable: "This genre is not available",
      gone: "The catalog no longer has it, or the link to it is wrong.",
    },
    Station: {
      name: "Station",
      notAvailable: "This station is not available",
      gone: "The catalog no longer has it, or the link to it is wrong.",
    },
  },
  home: {
    editorsPicks: "Editors' picks",
    nothing: "The catalog has nothing to recommend right now.",
  },
  /** What a page says when the catalog has nothing to list on it. */
  nothing: {
    New: "The catalog has no charts right now.",
    Genres: "The catalog lists no genres right now.",
    Radio: "The catalog has no stations right now.",
    Album: "The catalog lists no songs for this album.",
    Artist: "The catalog lists no songs or albums for this artist.",
    Genre: "The catalog lists nothing popular in this genre right now.",
    Playlist: "The catalog lists no songs for this playlist.",
    Station: "The catalog lists no songs for this station.",
  },
  search: {
    clear: "Clear search",
    label: "Search the catalog",
    placeholder: "Artists, songs, albums, playlists",
    noResults: (term: string) => `No results for “${term}”`,
    resultsFor: (term: string) => `Results for “${term}”`,
    results: "Results",
  },
  /** A track's own page. */
  track: {
    play: "Play",
    pause: "Pause",
    starting: "Starting…",
    queued: {
      Next: "Plays next",
      Last: "Added to the queue",
    },
  },
  player: {
    name: "Player",
    playback: "Playback",
    playingNext: "Playing Next",
    open: (title: string, artist: string) => `Open the player: ${title} by ${artist}`,
    close: "Close the player",
    backToSong: "Back to the song",
    songDetails: "Song details",
    theSongsDetails: "The song's details",
    nothingMore: "The catalog has nothing more about this song.",
    upNext: "Up next",
    queue: "Queue",
    /** What a press of the main control asks for. */
    main: {
      Pause: "Pause",
      Play: "Play",
      TryAgain: "Try again",
    },
    previous: "Previous track",
    previousTo: (title: string) => `Previous track: ${title}`,
    next: "Next track",
    nextTo: (title: string) => `Next track: ${title}`,
    seek: (title: string) => `Seek: ${title}`,
    playedOf: (played: string, length: string) => `${played} of ${length}`,
    /** The island's words for what a control alone cannot explain, cut to what a capsule has room for. */
    short: {
      Refused: "Press play to start",
      Stopped: "Stopped. Press play",
      Failed: "Could not be played",
    },
    /** The same, whole: the expanded player has the room for it. */
    whole: {
      Refused: "Your browser did not let the sound start. Press play.",
      Stopped: "The sound was stopped. Press play to go on.",
      Failed: "This song could not be played.",
    },
    /** Said to assistive technology when the sound's state changes. */
    said: {
      loading: (title: string) => `Loading ${title}`,
      nowPlaying: (title: string, artist: string) => `Now playing: ${title} by ${artist}`,
      waiting: (title: string) => `Waiting for more of ${title}`,
      paused: (title: string) => `Paused: ${title}`,
      refused: (title: string) => `Your browser did not let ${title} start. Press play.`,
      stopped: (title: string) => `${title} was stopped. Press play to go on.`,
      failed: (title: string) => `${title} could not be played.`,
    },
  },
  /**
   * What stands beside the control that plays a song, said as that control's
   * description: its menu's control in a list, its handle in the queue.
   */
  beside: {
    Menu: "More actions in the next column.",
    Handle: "The handle that moves it is in the next column.",
  },
  queue: {
    name: "Queue",
    close: "Close the queue",
    /** That nothing plays next, in the line under the player's head, and as a sentence where the list would be. */
    none: "No upcoming songs",
    noneSaid: "No upcoming songs.",
    upcoming: "Upcoming songs",
    upNext: "Up next",
    later: "Later",
    move: (title: string) => `Move: ${title}`,
    play: (title: string, artist: string) => `Play: ${title} by ${artist}`,
  },
};
