# 🎵 HitsIt – guess the release year

[Suomenkielinen versio](README.fi.md)

A multiplayer game for one computer, based on the ideas of the Hitster card game. Play on a single machine and share its screen on a big display. Songs play from Spotify.

The active player listens to a mystery song and picks the place on their own timeline where the release year fits. A correctly placed card stays on the timeline. The winner is the first player to collect 10 cards (adjustable).

The UI is available in Finnish and English. The language follows the browser by default and can be switched at the top of the setup and settings screens; the choice is remembered.

![HitsIt game screen with a 10-card timeline](example%20UI/GameScreenManyCards.png)

## Requirements

- Node.js 22.12 or newer
- **Spotify Premium** (browser playback requires it)
- Chrome, Edge, Firefox or Safari

## Getting started

```bash
npm install
npm run dev        # opens http://127.0.0.1:5173
```

Open exactly `http://127.0.0.1:5173` (not `localhost`). Spotify only accepts 127.0.0.1 as a redirect address. The app redirects `localhost` to the right address automatically.

### Creating the Spotify app (one time)

1. Go to <https://developer.spotify.com/dashboard> and create an app. The app owner needs Premium.
2. Add this **Redirect URI** exactly: `http://127.0.0.1:5173/`
3. Select **Web API** and **Web Playback SDK**.
4. Copy the **Client ID** into the **Settings** page (which opens automatically on first visit, or from the _Settings_ button on the setup screen) and press _Connect Spotify_.

The Client ID is not a secret. Sign-in uses the PKCE flow, so no Client Secret is needed or should be used.

## How a game goes

1. **Setup:** connect Spotify, choose track sources, add 2–10 players and adjust the settings.
2. Everyone gets one starting card on their timeline.
3. **Turn:** press _Start game_ / _Next player_. The song starts playing immediately. Song details are not shown anywhere.
4. The player picks a place on the timeline (by clicking or with the arrow keys) and presses _Lock in_ (Enter).
5. **Challenge:** the other players can spend a stone and pick a different place. If the active player is wrong, the first correct challenger in turn order gets the card.
6. **Reveal:** the song title, artist and year are shown. The host ticks whether the player guessed the title and artist. When both are correct, the player gets a stone (at most 5). If only one is correct, the player gets a pebble (🪨). In a tie, normal stones break the tie first, followed by pebbles.
7. When everyone has had their turn, the **round standings** are shown: rankings, card counts, stones and each round's result.

The same year is valid on both sides of a card. A stone can also be used to skip a song (−1 🪙) before placing. If the year is clearly wrong, fix it in the reveal view (_Wrong year? Fix it_).

An unfinished game is saved in the browser and can be resumed after reloading the page.

## Screenshots

**Setup** — choose base lists, your own Spotify playlists, players, and game settings:

![Setup screen with track sources and playlists](example%20UI/SetupScreen.png)

**Settings** — connect Spotify, switch to test mode, and pick or test the playback device:

![Settings screen with Spotify connection and playback device selection](example%20UI/SettingsScreen.png)

**Standings** — starting cards dealt and round-by-round rankings, card counts, and stones:

![Standings screen showing player rankings, card counts, and stones](example%20UI/StandingScreen.png)

**Gameplay** — listen to the mystery song, control playback, and place the card on your timeline:

![Game screen while a song is playing with timeline and playback controls](example%20UI/GameScreenSongIsPlaying.png)

## Playback device

Choose the device in the _Player_ section on the **Settings** page or from the _Playback device_ list in the game. The _Test sound_ button in Settings plays a short test track so you can check that sound works before starting. The choice is remembered.

- **Automatic (default):** the song plays on the device Spotify is currently playing on (e.g. Sonos, Chromecast, a smart speaker or a TV). Start music on the device you want in the Spotify app before the game. If nothing is playing, the song plays on the device the game last used, and in the browser the first time. If you move playback to another device in Spotify mid-game, the game follows.
- **This browser or a specific device:** the song always plays on the chosen device regardless of which device is active in Spotify. Press ↻ if the device does not show up. If the chosen device is not found, the game says so and plays the song in the browser.
- Pause, resume, restart and volume control the device the song is playing on, and the device can be changed mid-song.
- Spotify only lets third-party apps control some devices: Sonos and other LAN speakers are missing from the list or greyed out (_Spotify does not allow control_) and cannot be controlled. This is a Spotify limitation. The workaround is to choose _This browser_ and set the speaker as the computer's audio output via AirPlay (macOS: Control Centre → Sound).

## Track sources and release year

- **Base lists:** about 4,500 built-in tracks (Finnish, English and other languages) that can be combined: _Mixed_, _Finnish_, _English_, _Other languages_, _Rock_, _Pop_, _Disco and dance_, _Hip hop and R&B_, _Iskelmä_ and _Classics_. The lists intentionally overlap, and duplicate tracks are merged.
- **A new deck every game:** the game draws a deck from the base lists (and the selected own playlists) with far more tracks than needed (3 × players × target cards, at least 60). The deck is sampled so release years are distributed as evenly as possible.
- **Classics:** the original list of over 200 tracks with verified release years.
- **Own playlists:** select your own or collaborative playlists or paste a link. Spotify only provides tracks from these; someone else's playlist cannot be read, so copy it to your own library first.
- **Original year:** base list years are from memory, so they are not trusted. Spotify's album year is also often a compilation or remaster year. The app therefore looks up the earliest release year from [MusicBrainz](https://musicbrainz.org) using the track's ISRC and uses it if it is earlier. The check is on by default.

### Editing the base lists

Base lists are text files in `src/game/catalog/`, each line in the form `Title | Artist | Original release year`. Add a track to a suitable file (`fi-rock.txt`, `en-pop.txt`, etc.); the lists are assembled in `src/game/catalog/index.ts`.

### Translations

Translations are typed TypeScript files in `src/i18n/locales/`. `fi.ts` is the source and `en.ts` must match its structure. Base list names are under `catalog.lists.<id>`.

## Test mode

_Test mode (no sound)_ plays tracks from the base lists without Spotify. It suits trying out the game and development.

## Commands

```bash
npm run dev        # development server
npm test           # unit tests (Vitest)
npm run typecheck  # TypeScript check
npm run build      # production build into dist/
npm run preview    # preview the production build at 127.0.0.1:5173
```

## Troubleshooting

- **"A Spotify Premium account is required":** browser playback only works with a Premium account, and in development mode the app owner needs Premium too.
- **Sign-in fails (INVALID_CLIENT: Invalid redirect URI):** the Redirect URI does not match the one in the dashboard, which is `http://127.0.0.1:5173/` including the trailing slash.
- **No sound:** press a button on the page when starting the game, because the browser only allows sound after a click. Also check the volume in the game's player.
- **Playlist does not load (403):** Spotify only returns tracks from your own and collaborative playlists.
