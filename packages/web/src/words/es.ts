import type { Words } from "./words.ts";

// THE APP'S WORDS, IN SPANISH

// Every word of `en.ts`, in Spanish. It speaks to the listener as `tú`, and
// calls a track a `canción`, as the English calls it a song. A playlist is a
// `playlist` in Spanish too, as its speakers call it.

/** A count as Spanish writes it: `1284`, and `12.840` from five figures on. */
const COUNTED = new Intl.NumberFormat("es");

export const es: Words = {
  dates: "es",
  pages: {
    Home: "Inicio",
    New: "Novedades",
    Genres: "Géneros",
    Radio: "Radio",
    Search: "Buscar",
    Track: "Canción",
    Album: "Álbum",
    Artist: "Artista",
    Playlist: "Playlist",
    Genre: "Género",
    Station: "Emisora",
    Settings: "Ajustes",
    NotFound: "Página no encontrada",
  },
  settings: {
    language: "Idioma",
    theme: "Tema",
    madeBy: "Hecho por",
  },
  tryAgain: "Reintentar",
  navigation: {
    name: "Principal",
    show: "Mostrar la navegación",
    skip: "Saltar al contenido",
    goTo: (section) => `Ir a ${section}`,
  },
  status: {
    loading: (page) => `Cargando ${page}`,
    showing: (page) => `Mostrando ${page}`,
    couldNotOpen: (page, why) => `No se pudo abrir ${page}. ${why}`,
  },
  failure: {
    couldNotLoad: (what) => `No se pudo cargar ${what}.`,
    CatalogUnavailable: "El catálogo de música no responde en este momento.",
    Unreachable: "No se pudo conectar con Bafle. Revisa tu conexión.",
  },
  notice: {
    CatalogUnavailable: "El servicio de música que usa Bafle no responde.",
    Offline: "No tienes conexión.",
    Unreachable: "No tienes conexión.",
    SoundDown:
      "El servicio de música que usa Bafle está caído. Las canciones volverán a sonar cuando se recupere.",
    PicturesDown: "El servicio de música que usa Bafle no está enviando imágenes por ahora.",
    withEarlier: (why) => `${why} Se muestra lo que se cargó antes.`,
    dismiss: "Cerrar",
  },
  crash: {
    title: "Bafle se detuvo.",
    reload: "Recarga la app para seguir escuchando.",
    reloadControl: "Recargar Bafle",
  },
  notFound: {
    nothingAt: (path) => `No hay nada en ${path}.`,
    goHome: "Ir a Inicio",
  },
  actions: {
    PlayNext: "Reproducir a continuación",
    AddToQueue: "Añadir a la cola",
    OpenAlbum: "Ir al álbum",
    OpenSong: "Detalles de la canción",
    SongDetails: "Detalles de la canción",
  },
  menu: {
    more: (title) => `Más: ${title}`,
    notAvailable: "No disponible",
    tapToTryAgain: (why) => `${why} Toca para reintentar.`,
  },
  tile: {
    couldntLoad: "No se cargó",
    failed: "No se pudo abrir. Activa para reintentar.",
    artist: "Artista",
  },
  turning: {
    Back: "Mostrar anteriores",
    Onward: "Mostrar más",
  },
  songCount: (count) => `${COUNTED.format(count)} ${count === 1 ? "canción" : "canciones"}`,
  headings: {
    songs: "Canciones",
    albums: "Álbumes",
    artists: "Artistas",
    playlists: "Playlists",
    topSongs: "Canciones populares",
    topAlbums: "Álbumes populares",
    topArtists: "Artistas populares",
    topPlaylists: "Playlists populares",
    moreSongs: "Más canciones",
    topResult: "Mejor resultado",
  },
  row: {
    explicit: "Explícita",
    noAudio: "Sin audio",
    label: (row) =>
      `${row.isSounding ? "Pausar" : "Reproducir"}: ${row.title}${row.isExplicit ? ", explícita," : ""} de ${row.artist}, ${row.length}`,
    silent: "Esta canción no tiene audio.",
    notPlayed: "No se pudo reproducir esta canción.",
    song: {
      opening: "Abriendo…",
      failed: "No se pudo abrir esta canción.",
      notAvailable: "Esta canción no está disponible.",
    },
    album: {
      opening: "Abriendo el álbum…",
      failed: "No se pudo abrir este álbum.",
      notAvailable: "Este álbum no está disponible.",
    },
    queued: {
      Next: "Sonará a continuación.",
      Last: "Añadida a la cola.",
    },
  },
  credits: {
    artists: "Artistas",
    length: "Duración",
    released: "Lanzamiento",
    onTheAlbum: "En el álbum",
    track: (trackNumber) => `Pista ${trackNumber}`,
  },
  kinds: {
    Track: {
      name: "Canción",
      notAvailable: "Esta canción no está disponible",
      gone: "El catálogo ya no la tiene, o el enlace es incorrecto.",
    },
    Album: {
      name: "Álbum",
      notAvailable: "Este álbum no está disponible",
      gone: "El catálogo ya no lo tiene, o el enlace es incorrecto.",
    },
    Artist: {
      name: "Artista",
      notAvailable: "Este artista no está disponible",
      gone: "El catálogo ya no lo tiene, o el enlace es incorrecto.",
    },
    Playlist: {
      name: "Playlist",
      notAvailable: "Esta playlist no está disponible",
      gone: "El catálogo ya no la tiene, o el enlace es incorrecto.",
    },
    Genre: {
      name: "Género",
      notAvailable: "Este género no está disponible",
      gone: "El catálogo ya no lo tiene, o el enlace es incorrecto.",
    },
    Station: {
      name: "Emisora",
      notAvailable: "Esta emisora no está disponible",
      gone: "El catálogo ya no la tiene, o el enlace es incorrecto.",
    },
  },
  home: {
    editorsPicks: "Selección editorial",
    nothing: "El catálogo no tiene nada que recomendar en este momento.",
  },
  nothing: {
    New: "El catálogo no tiene listas de éxitos en este momento.",
    Genres: "El catálogo no tiene géneros en este momento.",
    Radio: "El catálogo no tiene emisoras en este momento.",
    Album: "El catálogo no tiene canciones de este álbum.",
    Artist: "El catálogo no tiene canciones ni álbumes de este artista.",
    Genre: "El catálogo no tiene nada popular en este género en este momento.",
    Playlist: "El catálogo no tiene canciones de esta playlist.",
    Station: "El catálogo no tiene canciones de esta emisora.",
  },
  search: {
    clear: "Borrar la búsqueda",
    label: "Buscar en el catálogo",
    placeholder: "Artistas, canciones, álbumes, playlists",
    noResults: (term) => `Sin resultados para “${term}”`,
    resultsFor: (term) => `Resultados para “${term}”`,
    results: "Resultados",
  },
  track: {
    play: "Reproducir",
    pause: "Pausar",
    starting: "Iniciando…",
    queued: {
      Next: "Sonará a continuación",
      Last: "Añadida a la cola",
    },
  },
  player: {
    name: "Reproductor",
    playback: "Reproducción",
    playingNext: "A continuación",
    open: (title, artist) => `Abrir el reproductor: ${title} de ${artist}`,
    close: "Cerrar el reproductor",
    backToSong: "Volver a la canción",
    songDetails: "Detalles de la canción",
    theSongsDetails: "Los detalles de la canción",
    nothingMore: "El catálogo no tiene nada más sobre esta canción.",
    upNext: "A continuación",
    queue: "Cola",
    main: {
      Pause: "Pausar",
      Play: "Reproducir",
      TryAgain: "Reintentar",
    },
    previous: "Canción anterior",
    previousTo: (title) => `Canción anterior: ${title}`,
    next: "Canción siguiente",
    nextTo: (title) => `Canción siguiente: ${title}`,
    seek: (title) => `Posición: ${title}`,
    playedOf: (played, length) => `${played} de ${length}`,
    short: {
      Refused: "Pulsa reproducir para empezar",
      Stopped: "Detenida. Pulsa reproducir",
      Failed: "No se pudo reproducir",
    },
    whole: {
      Refused: "Tu navegador no dejó que empezara el sonido. Pulsa reproducir.",
      Stopped: "El sonido se detuvo. Pulsa reproducir para continuar.",
      Failed: "No se pudo reproducir esta canción.",
    },
    said: {
      loading: (title) => `Cargando ${title}`,
      nowPlaying: (title, artist) => `Suena: ${title} de ${artist}`,
      waiting: (title) => `Esperando más de ${title}`,
      paused: (title) => `En pausa: ${title}`,
      refused: (title) => `Tu navegador no dejó que empezara ${title}. Pulsa reproducir.`,
      stopped: (title) => `${title} se detuvo. Pulsa reproducir para continuar.`,
      failed: (title) => `No se pudo reproducir ${title}.`,
    },
  },
  beside: {
    Menu: "Más acciones en la columna siguiente.",
    Handle: "El asa que la mueve está en la columna siguiente.",
  },
  queue: {
    name: "Cola",
    close: "Cerrar la cola",
    none: "No hay más canciones",
    noneSaid: "No hay más canciones.",
    upcoming: "Próximas canciones",
    upNext: "A continuación",
    later: "Después",
    move: (title) => `Mover: ${title}`,
    play: (title, artist) => `Reproducir: ${title} de ${artist}`,
  },
};
