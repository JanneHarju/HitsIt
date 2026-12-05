/** Finnish texts are the source of truth for the key tree: en.ts must match this structure. */
const fi = {
  app: {
    title: "HitsIt – arvaa vuosi",
    name: "HitsIt",
  },
  common: {
    tracks_one: "{{count}} kpl",
    tracks_other: "{{count}} kpl",
    cards_one: "{{count}} korttia",
    cards_other: "{{count}} korttia",
    thisBrowser: "Tämä selain",
    language: "Kieli",
    cancel: "Peruuta",
  },
  setup: {
    openSettings: "Asetukset",
    intro_one:
      "Arvaa kappaleen julkaisuvuosi ja rakenna aikajanasi. Ensimmäinen, jolla on {{count}} oikein sijoitettua korttia, voittaa.",
    intro_other:
      "Arvaa kappaleen julkaisuvuosi ja rakenna aikajanasi. Ensimmäinen, jolla on {{count}} oikein sijoitettua korttia, voittaa.",
    resume: {
      title: "Keskeneräinen peli löytyi",
      summary: "{{players}} · kierros {{round}}",
      connectFirst: "Yhdistä Spotify ensin",
      continue: "Jatka peliä",
      discard: "Hylkää",
    },
    player: {
      heading: "Soitin",
      spotify: "Spotify",
      test: "Testitila (ei ääntä)",
      testHelp:
        "Testitilassa pelataan pohjalistojen kappaleilla ilman musiikkia – hyödyllinen pelin kokeiluun.",
    },
    spotify: {
      connected: "✓ Yhdistetty Spotifyyn{{profile}}",
      logout: "Kirjaudu ulos",
    },
    device: {
      label: "Soittolaite",
      stopTest: "⏹ Pysäytä testi",
      testSound: "🔊 Testaa ääni",
      unavailable: "Spotify-soitin ei ole käytettävissä.",
      connecting: "Yhdistetään Spotify-soittimeen…",
      autoHelp:
        "Automaattisessa valinnassa kappaleet jatkuvat laitteella, jolla Spotify soittaa juuri nyt: aloita musiikki haluamallasi kaiuttimella Spotify-sovelluksessa ennen peliä. Jos mikään ei soi, kappale soi selaimessa. Testi soittaa lyhyen pätkän, jotta näet toimiiko ääni.",
      speakerTrouble: "Kaiutin (esim. Sonos) ei toimi?",
      restricted:
        "Spotify antaa ulkopuolisille sovelluksille vain osan laitteista. Jos kaiutin soittaa musiikkia mutta peli ilmoittaa, ettei Spotify salli sen ohjausta, tai kaiutin on listassa harmaana, ohjausta ei voi ottaa käyttöön.",
      workaround:
        "Valitse silloin <em>Tämä selain</em> ja aseta kaiutin tietokoneen äänilähdöksi (macOS: ohjauskeskus → Ääni → AirPlay-kaiutin). Äänilähtö toimii kaikilla AirPlay-kaiuttimilla, myös useimmilla Sonos-malleilla.",
      refreshHint: "Paina ↻, jos laite on käynnistetty mutta ei näy listassa.",
    },
    connect: {
      heading: "Näin yhdistät Spotifyn (kerran)",
      step1:
        "Avaa <a>developer.spotify.com/dashboard</a> ja luo sovellus (vaatii Spotify Premiumin).",
      step2: "Lisää <em>Redirect URI</em> täsmälleen: <code>{{uri}}</code>",
      step3:
        "Valitse <em>Web API</em> ja <em>Web Playback SDK</em>, tallenna ja kopioi <em>Client ID</em> alle.",
      clientIdPlaceholder: "Spotify Client ID",
      button: "Yhdistä Spotify",
      reconnect: "Yhdistä uudelleen",
      clientIdSummary: "Spotify Client ID",
      clientIdFormat: "Client ID on 32 merkkiä pitkä (0–9, a–f).",
    },
    tracks: {
      heading: "1. Kappaleet",
      baseLists: "Pohjalistat",
      baseListsHelp:
        "Joka peliin poimitaan pohjalistoista uusi pakka, jossa vuodet jakautuvat tasaisesti.",
      myPlaylists: "Omat soittolistasi",
      noPlaylists: "Ei soittolistoja vielä – lisää linkillä alla.",
      addPlaceholder: "Lisää soittolista linkillä",
      add: "Lisää",
      accessHelp:
        "Spotify antaa kappaleet vain omista tai yhteiskäyttöisistä soittolistoista. Toisen tekemän listan voit kopioida omaksesi.",
      verifyYears:
        "Tarkista alkuperäinen julkaisuvuosi MusicBrainzista (Spotifyn albumivuosi on usein kokoelman vuosi)",
    },
    players: {
      heading: "2. Pelaajat",
      nameLabel: "Pelaaja {{n}}",
      remove: "Poista {{name}}",
      defaultName: "Pelaaja {{n}}",
      add: "+ Lisää pelaaja",
      shuffle: "🔀 Sekoita järjestys",
    },
    settings: {
      heading: "3. Asetukset",
      targetCards: "Kortteja voittoon",
      startTokens: "Aloituskivet",
      finishRound: "Pelaa kierros loppuun (kaikki saavat yhtä monta vuoroa)",
    },
    start: "Aloita peli (~{{count}} kappaleen pakka)",
    errors: {
      profile: "Spotify-tietojen haku epäonnistui: {{error}}",
      badPlaylistLink:
        "Soittolistan linkkiä ei tunnistettu. Kopioi linkki Spotifysta (Jaa → Kopioi soittolistan linkki).",
      nameRequired: "Anna jokaiselle pelaajalle nimi.",
      nameUnique: "Pelaajien nimien pitää olla erilaisia.",
      needSpotify: "Yhdistä ensin Spotify tai valitse testitila.",
      needSource: "Valitse vähintään yksi kappalelähde.",
      deckTooSmall:
        "Kappaleita on liian vähän ({{count}}). Lisää kappalelähteitä tai vähennä pelaajia.",
      dealFailed: "Aloituskorttien jakaminen epäonnistui. Kokeile toista kappalelähdettä.",
    },
    busy: {
      checkingPlaylist: "Tarkistetaan soittolistaa…",
      fetchingPlaylist: 'Haetaan soittolistaa "{{name}}"…',
      dealing: "Jaetaan aloituskortit…",
    },
  },
  settingsPage: {
    title: "Asetukset",
    subtitle: "Valitse soitin, yhdistä Spotify ja määritä soittolaite.",
    back: "← Takaisin",
    done: "Takaisin pelin aloitukseen",
  },
  game: {
    round: "Kierros {{round}}",
    end: "Lopeta peli",
    endConfirmTitle: "Lopetetaanko peli?",
    endConfirm: "Keskeneräinen peli menetetään.",
    leaveConfirmTitle: "Poistutaanko pelistä?",
    leaveConfirm: "Keskeneräinen peli säilyy tallessa, ja voit palata jatkamaan sitä halutessasi.",
    leaveConfirmButton: "Poistu pelistä",
    ready: {
      title: "Aloituskortit jaettu",
      start: "Aloita peli – {{name}} ensin ▶",
    },
    retry: "Yritä uudelleen",
    loading: "Haetaan kappaletta pelaajalle {{name}}…",
    fetchNew: "Hae uusi kappale",
    standingsTitle: "Kierros {{round}} päättyi – tilanne",
    nextRound: "Seuraava kierros – {{name}} aloittaa ▶",
    removePlayer: "Poista pelaaja",
    removeConfirmTitle: "Poistetaanko pelaaja?",
    removeConfirmEnds: "Poistetaanko {{name}}? Peli päättyy ja toinen pelaaja voittaa.",
    removeConfirm: "Poistetaanko {{name}} pelistä? Hänen korttinsa ja kivensä poistuvat.",
    turn: {
      locked: "on lukinnut valintansa",
      active: "vuorossa",
      stats: "{{cards}}/{{target}} korttia · {{tokens}} 🪙",
    },
    hint: "Valitse aikajanalta paikka, johon kappale kuuluu (← → ja Enter toimivat myös).",
    lock: "Lukitse valinta",
    skip: "Ohita kappale (−1 🪙)",
    skipTitle: "Maksaa yhden kiven ja hakee uuden kappaleen",
    challengeHelp:
      "Muut voivat haastaa käyttämällä kiven: valitse haastaja ja sitten eri paikka. Jos {{name}} on väärässä, kortin saa haastejärjestyksessä ensimmäinen oikein haastanut.",
    challenger: {
      challenging: "· haastaa (peru)",
      pickSpot: "· valitse paikka",
    },
    reveal: "Paljasta vastaus",
    revealNoChallenge: "Ei haastajia – paljasta vastaus",
    unlock: "← Peru lukitus",
    fixYear: {
      toggle: "Vuosi väärin? Korjaa",
      label: "Julkaisuvuosi",
      reset: "Palauta",
    },
    marker: {
      correct: "{{name}} ✓",
      wrong: "{{name}} ✗",
    },
    next: {
      finalResult: "Näytä lopputulos ▶",
      roundDone: "Kierros {{round}} valmis – näytä tilanne ▶",
      player: "Seuraava pelaaja: {{name}} ▶",
    },
    outcome: {
      correct: "Oikein! {{name}} saa kortin.",
      stolen: "{{active}} oli väärässä – {{winner}} haastoi oikein ja saa kortin!",
      nobody: "{{name}} oli väärässä. Kortti ei mene kenellekään.",
    },
    originalYear: "Alkuperäinen julkaisuvuosi {{year}} (Spotifyn albumi: {{spotifyYear}}).",
    bonus: {
      title: "Kappaleen nimi oikein",
      artist: "Esittäjä oikein",
      single: "{{name}} saa +1 🪙",
      both: "Molemmat oikein → +1 🪙",
    },
    win: {
      single: "{{name}} voitti!",
      tie: "Tasapeli: {{names}}",
    },
    finalResult: "Lopputulos",
    newGame: "Uusi peli",
  },
  device: {
    label: "Soittolaite",
    auto: "Automaattinen (jatka siellä missä soi)",
    missing: "{{name}} (ei löydy)",
    restricted: "(Spotify ei salli ohjausta)",
    refresh: "Päivitä laitelista",
  },
  player: {
    progress: "Kappaleen eteneminen",
    testMode: "Testitila – ääntä ei soi",
    connecting: "Yhdistetään Spotify-soittimeen…",
    unavailable: "Soitin ei ole käytettävissä",
    playing: "Kappale soi",
    playingOn: "Kappale soi: {{name}}",
    paused: "Tauolla",
    togglePause: "Tauko / jatka",
    restart: "Soita alusta",
    volume: "Äänenvoimakkuus",
  },
  standings: {
    title: "Tilanne",
    tokens: "Kivet",
    cards: "{{current}} / {{target}} korttia",
    correct: "✓ Oikein",
    stolen: "✗ {{name}} varasti",
    wrong: "✗ Väärin",
    bonus: "+🪙 nimi ja esittäjä",
  },
  timeline: {
    place: "Aseta kortti paikkaan {{n}}",
  },
  errors: {
    api: {
      requestFailed: "Spotify-pyyntö epäonnistui ({{status}})",
      playlistUnreadable:
        "Soittolistaa ei voi lukea. Spotify antaa kappaleet vain omista tai yhteiskäyttöisistä soittolistoista – kopioi soittolista omaan kirjastoosi ja yritä uudelleen.",
    },
    auth: {
      exchangeFailed: "Spotify-kirjautuminen epäonnistui ({{status}})",
      cancelled: "Kirjautuminen peruttiin.",
      providerError: "Spotify palautti virheen: {{error}}",
      stateMismatch: "Kirjautumisen tila ei täsmännyt. Yritä uudelleen.",
      notSignedIn: "Et ole kirjautunut Spotifyyn.",
    },
    player: {
      sdkLoad: "Spotify-soittimen lataus epäonnistui. Tarkista verkkoyhteys.",
      noResponse: "Spotify-soitin ei vastannut. Lataa sivu uudelleen.",
      unsupported: "Selain ei tue Spotify-soitinta: {{message}}",
      auth: "Spotify-kirjautuminen: {{message}}",
      premium: "Spotify Premium -tili vaaditaan kappaleiden soittoon.",
      playFailed: "Soitto epäonnistui: {{message}}",
      connect: "Yhteys Spotify-soittimeen epäonnistui.",
      deviceFallback:
        'Soittolaitetta "{{name}}" ei löytynyt tai Spotify ei salli sen ohjausta, joten kappale soi selaimessa.',
      deviceNoResponse: 'Laite "{{name}}" ei vastannut, joten kappale soi selaimessa.',
      testTrackMissing: "Testikappaletta ei löytynyt Spotifysta.",
      deviceMissing:
        'Soittolaitetta "{{name}}" ei löytynyt tai Spotify ei salli sen ohjausta. Käynnistä laite ja päivitä lista.',
      deviceRestricted:
        'Laitteella "{{device}}" soi musiikkia, mutta Spotify ei salli sen ohjausta. Kappale soi laitteella {{output}}.',
    },
    useGame: {
      playFailed: "Kappaleen soitto epäonnistui: {{message}}",
    },
  },
  catalog: {
    lists: {
      mixed: "Sekalainen (suomi, englanti ja muut kielet)",
      fi: "Suomalainen musiikki",
      en: "Englanninkielinen musiikki",
      other: "Muut kielet (ruotsi, saksa, espanja, ranska, italia…)",
      rock: "Rock ja metalli",
      pop: "Pop, soul ja kantri",
      dance: "Disco, tanssi ja elektroninen",
      hiphop: "Hip hop ja R&B",
      iskelma: "Iskelmä ja tango",
      christmas: "Joululaulut (suomi ja englanti)",
      classic: "Klassikot (alkuperäinen hittilista, vuodet tarkistettu)",
    },
  },
};

export default fi;
