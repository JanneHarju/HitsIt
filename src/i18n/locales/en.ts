import type fi from "./fi";

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

const en: Shape<typeof fi> = {
  app: {
    title: "HitsIt – guess the year",
    name: "HitsIt",
  },
  common: {
    tracks_one: "{{count}} track",
    tracks_other: "{{count}} tracks",
    cards_one: "{{count}} card",
    cards_other: "{{count}} cards",
    thisBrowser: "This browser",
    language: "Language",
    cancel: "Cancel",
  },
  setup: {
    openSettings: "Settings",
    intro_one:
      "Guess the release year of each song and build your timeline. The first player with {{count}} correctly placed card wins.",
    intro_other:
      "Guess the release year of each song and build your timeline. The first player with {{count}} correctly placed cards wins.",
    resume: {
      title: "Unfinished game found",
      summary: "{{players}} · round {{round}}",
      connectFirst: "Connect Spotify first",
      continue: "Resume game",
      discard: "Discard",
    },
    player: {
      heading: "Player",
      spotify: "Spotify",
      test: "Test mode (no sound)",
      testHelp:
        "In test mode the game uses tracks from the base lists without music – useful for trying out the game.",
    },
    spotify: {
      connected: "✓ Connected to Spotify{{profile}}",
      logout: "Log out",
    },
    device: {
      label: "Playback device",
      stopTest: "⏹ Stop test",
      testSound: "🔊 Test sound",
      unavailable: "The Spotify player is not available.",
      connecting: "Connecting to the Spotify player…",
      autoHelp:
        "With automatic selection, songs continue on the device Spotify is currently playing on: start music on the speaker you want in the Spotify app before the game. If nothing is playing, the song plays in the browser. The test plays a short clip so you can check that the sound works.",
      speakerTrouble: "Speaker (e.g. Sonos) not working?",
      restricted:
        "Spotify only lets third‑party apps control some devices. If a speaker is playing music but the game says Spotify does not allow it to be controlled, or the speaker is greyed out in the list, control cannot be enabled.",
      workaround:
        "In that case choose <em>This browser</em> and set the speaker as the computer's audio output (macOS: Control Centre → Sound → AirPlay speaker). Audio output works with all AirPlay speakers, including most Sonos models.",
      refreshHint: "Press ↻ if the device is turned on but does not show up in the list.",
    },
    connect: {
      heading: "How to connect Spotify (one time)",
      step1:
        "Open <a>developer.spotify.com/dashboard</a> and create an app (requires Spotify Premium).",
      step2: "Add this <em>Redirect URI</em> exactly: <code>{{uri}}</code>",
      step3:
        "Select <em>Web API</em> and <em>Web Playback SDK</em>, save, and copy the <em>Client ID</em> below.",
      clientIdPlaceholder: "Spotify Client ID",
      button: "Connect Spotify",
      reconnect: "Reconnect",
      clientIdSummary: "Spotify Client ID",
      clientIdFormat: "The Client ID is 32 characters long (0–9, a–f).",
    },
    tracks: {
      heading: "1. Tracks",
      baseLists: "Base lists",
      baseListsHelp:
        "A new deck with evenly distributed years is drawn from the base lists for every game.",
      myPlaylists: "Your playlists",
      noPlaylists: "No playlists yet – add one with a link below.",
      addPlaceholder: "Add a playlist by link",
      add: "Add",
      accessHelp:
        "Spotify only provides tracks from your own or collaborative playlists. You can copy someone else's playlist to your own library.",
      verifyYears:
        "Verify original release years from MusicBrainz (Spotify's album year is often the compilation's year)",
    },
    players: {
      heading: "2. Players",
      nameLabel: "Player {{n}}",
      remove: "Remove {{name}}",
      defaultName: "Player {{n}}",
      add: "+ Add player",
      shuffle: "🔀 Shuffle order",
    },
    settings: {
      heading: "3. Settings",
      targetCards: "Cards to win",
      startTokens: "Starting stones",
      finishRound: "Finish the round (everyone gets the same number of turns)",
    },
    start: "Start game (~{{count}} track deck)",
    errors: {
      profile: "Failed to fetch Spotify details: {{error}}",
      badPlaylistLink:
        "Playlist link not recognised. Copy the link from Spotify (Share → Copy playlist link).",
      nameRequired: "Give every player a name.",
      nameUnique: "Player names must be unique.",
      needSpotify: "Connect Spotify first or choose test mode.",
      needSource: "Select at least one track source.",
      deckTooSmall:
        "Too few tracks ({{count}}). Add more track sources or reduce the number of players.",
      dealFailed: "Dealing the starting cards failed. Try another track source.",
    },
    busy: {
      checkingPlaylist: "Checking playlist…",
      fetchingPlaylist: 'Fetching playlist "{{name}}"…',
      dealing: "Dealing starting cards…",
    },
  },
  settingsPage: {
    title: "Settings",
    subtitle: "Choose the player, connect Spotify, and select the playback device.",
    back: "← Back",
    done: "Back to game setup",
  },
  game: {
    round: "Round {{round}}",
    end: "End game",
    endConfirmTitle: "End game?",
    endConfirm: "An unfinished game will be lost.",
    leaveConfirmTitle: "Leave game?",
    leaveConfirm:
      "Your game is saved automatically, so you can return and continue whenever you want.",
    leaveConfirmButton: "Leave game",
    ready: {
      title: "Starting cards dealt",
      start: "Start game – {{name}} goes first ▶",
    },
    retry: "Try again",
    loading: "Fetching a song for {{name}}…",
    fetchNew: "Fetch a new song",
    standingsTitle: "Round {{round}} finished – standings",
    nextRound: "Next round – {{name}} starts ▶",
    removePlayer: "Remove player",
    removeConfirmTitle: "Remove player?",
    removeConfirmEnds: "Remove {{name}}? The game ends and the other player wins.",
    removeConfirm: "Remove {{name}} from the game? Their cards and stones will be removed.",
    turn: {
      locked: "has locked in their choice",
      active: "is up",
      stats: "{{cards}}/{{target}} cards · {{tokens}} 🪙",
    },
    hint: "Pick the place on the timeline where the song belongs (← → and Enter work too).",
    lock: "Lock in",
    skip: "Skip song (−1 🪙)",
    skipTitle: "Costs one stone and fetches a new song",
    challengeHelp:
      "The others can challenge by spending a stone: pick a challenger, then a different spot. If {{name}} is wrong, the first correct challenger in challenge order gets the card.",
    challenger: {
      challenging: "· challenging (cancel)",
      pickSpot: "· pick a spot",
    },
    reveal: "Reveal answer",
    revealNoChallenge: "No challengers – reveal answer",
    unlock: "← Undo lock",
    fixYear: {
      toggle: "Wrong year? Fix it",
      label: "Release year",
      reset: "Reset",
    },
    marker: {
      correct: "{{name}} ✓",
      wrong: "{{name}} ✗",
    },
    next: {
      finalResult: "Show final result ▶",
      roundDone: "Round {{round}} done – show standings ▶",
      player: "Next player: {{name}} ▶",
    },
    outcome: {
      correct: "Correct! {{name}} gets the card.",
      stolen: "{{active}} was wrong – {{winner}} challenged correctly and gets the card!",
      nobody: "{{name}} was wrong. Nobody gets the card.",
    },
    originalYear: "Original release year {{year}} (Spotify album: {{spotifyYear}}).",
    bonus: {
      title: "Song title correct",
      artist: "Artist correct",
      single: "{{name}} gets +1 🪙",
      both: "Both correct → +1 🪙",
    },
    win: {
      single: "{{name}} wins!",
      tie: "Tie: {{names}}",
    },
    finalResult: "Final result",
    newGame: "New game",
  },
  device: {
    label: "Playback device",
    auto: "Automatic (continue where it's playing)",
    missing: "{{name}} (not found)",
    restricted: "(Spotify does not allow control)",
    refresh: "Refresh device list",
  },
  player: {
    progress: "Song progress",
    testMode: "Test mode – no sound",
    connecting: "Connecting to the Spotify player…",
    unavailable: "Player not available",
    playing: "Song playing",
    playingOn: "Song playing: {{name}}",
    paused: "Paused",
    togglePause: "Pause / resume",
    restart: "Play from start",
    volume: "Volume",
  },
  standings: {
    title: "Standings",
    tokens: "Stones",
    cards: "{{current}} / {{target}} cards",
    correct: "✓ Correct",
    stolen: "✗ {{name}} stole it",
    wrong: "✗ Wrong",
    bonus: "+🪙 title and artist",
  },
  timeline: {
    place: "Place card at position {{n}}",
  },
  errors: {
    api: {
      requestFailed: "Spotify request failed ({{status}})",
      playlistUnreadable:
        "Cannot read the playlist. Spotify only provides tracks from your own or collaborative playlists – copy the playlist to your own library and try again.",
    },
    auth: {
      exchangeFailed: "Spotify sign-in failed ({{status}})",
      cancelled: "Sign-in was cancelled.",
      providerError: "Spotify returned an error: {{error}}",
      stateMismatch: "The sign-in state did not match. Try again.",
      notSignedIn: "You are not signed in to Spotify.",
    },
    player: {
      sdkLoad: "Loading the Spotify player failed. Check your network connection.",
      noResponse: "The Spotify player did not respond. Reload the page.",
      unsupported: "This browser does not support the Spotify player: {{message}}",
      auth: "Spotify sign-in: {{message}}",
      premium: "A Spotify Premium account is required to play songs.",
      playFailed: "Playback failed: {{message}}",
      connect: "Connecting to the Spotify player failed.",
      deviceFallback:
        'Device "{{name}}" was not found or Spotify does not allow controlling it, so the song plays in the browser.',
      deviceNoResponse: 'Device "{{name}}" did not respond, so the song plays in the browser.',
      testTrackMissing: "The test track was not found on Spotify.",
      deviceMissing:
        'Device "{{name}}" was not found or Spotify does not allow controlling it. Turn the device on and refresh the list.',
      deviceRestricted:
        'Music is playing on "{{device}}", but Spotify does not allow controlling it. The song plays on {{output}}.',
    },
    useGame: {
      playFailed: "Playback failed: {{message}}",
    },
  },
  catalog: {
    lists: {
      mixed: "Mixed (Finnish, English and other languages)",
      fi: "Finnish music",
      en: "English-language music",
      other: "Other languages (Swedish, German, Spanish, French, Italian…)",
      rock: "Rock and metal",
      pop: "Pop, soul and country",
      dance: "Disco, dance and electronic",
      hiphop: "Hip hop and R&B",
      iskelma: "Iskelmä and tango (Finnish schlager)",
      christmas: "Christmas songs (Finnish and English)",
      classic: "Classics (original hit list, years verified)",
    },
  },
};

export default en;
