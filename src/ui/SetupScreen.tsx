import { useCallback, useEffect, useMemo, useState } from 'react';
import { BASE_LISTS, catalogCandidates } from '../game/catalog';
import { deckSizeFor, drawCards, mergeCandidates, sampleDeck, shuffle } from '../game/deck';
import { createGame } from '../game/reducer';
import type { Candidate } from '../game/types';
import {
  createSessionResolver,
  loadSettings,
  saveSession,
  saveSettings,
  type PlaylistRef,
  type Session,
  type Settings,
} from '../session';
import { getMyPlaylists, getPlaylistCandidates, getPlaylistInfo, getProfile, parsePlaylistId, type Profile } from '../spotify/api';
import { isLoggedIn, logout, redirectUri, startLogin } from '../spotify/auth';
import { DevicePicker } from './DevicePicker';
import { useOutputControl, useSpotifyPlayer } from './usePlayer';

interface Props {
  authError?: string;
  resume: Session | null;
  onStart: (session: Session) => void;
  onResume: (session: Session) => void;
  onDiscard: () => void;
}

const MAX_PLAYERS = 10;
const CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/i;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function SetupScreen({ authError, resume, onStart, onResume, onDiscard }: Props) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [loggedIn, setLoggedIn] = useState(isLoggedIn);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ownPlaylists, setOwnPlaylists] = useState<PlaylistRef[]>([]);
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(authError ?? null);

  const update = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
  useEffect(() => saveSettings(settings), [settings]);

  const spotify = settings.mode === 'spotify';

  // Soitin luodaan jo etusivulla, jotta soittolaitteen voi valita ja testata ennen peliä.
  const showError = useCallback((message: string) => setError(message), []);
  const { player, status: playerStatus, playing, outputName } = useSpotifyPlayer(spotify && loggedIn, showError);
  const output = useOutputControl(player, outputName, showError);

  const testSound = () => {
    if (!player) return;
    // Selain sallii äänen vasta käyttäjän toiminnon jälkeen.
    player.activate();
    setError(null);
    const action = playing ? player.pause() : player.playTest();
    action.catch((e) => setError(errorText(e)));
  };

  useEffect(() => {
    if (!loggedIn || !spotify) return;
    let cancelled = false;
    getProfile()
      .then(async (me) => {
        if (cancelled) return;
        setProfile(me);
        const playlists = await getMyPlaylists(me.id);
        if (!cancelled) setOwnPlaylists(playlists);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(`Spotify-tietojen haku epäonnistui: ${errorText(e)}`);
        if (!isLoggedIn()) setLoggedIn(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loggedIn, spotify]);

  const playlists = useMemo(() => {
    const own = new Set(ownPlaylists.map((p) => p.id));
    return [...ownPlaylists, ...settings.extraPlaylists.filter((p) => !own.has(p.id))];
  }, [ownPlaylists, settings.extraPlaylists]);

  const selectedPlaylists = playlists.filter((p) => settings.selectedPlaylistIds.includes(p.id));
  const catalogSize = useMemo(() => catalogCandidates(settings.baseListIds).length, [settings.baseListIds]);

  const names = settings.playerNames;
  const setName = (index: number, value: string) => update({ playerNames: names.map((n, i) => (i === index ? value : n)) });

  const sourceTracks = catalogSize + (spotify ? selectedPlaylists.reduce((sum, p) => sum + (p.trackCount ?? 50), 0) : 0);
  const estimatedTracks = Math.min(sourceTracks, deckSizeFor(names.length, settings.targetCards));

  const toggleBaseList = (id: string) =>
    update({
      baseListIds: settings.baseListIds.includes(id) ? settings.baseListIds.filter((x) => x !== id) : [...settings.baseListIds, id],
    });

  const login = async () => {
    setError(null);
    try {
      await startLogin(settings.clientId.trim());
    } catch (e) {
      setError(errorText(e));
    }
  };

  const addPlaylist = async () => {
    const id = parsePlaylistId(playlistUrl);
    if (!id) return setError('Soittolistan linkkiä ei tunnistettu. Kopioi linkki Spotifysta (Jaa → Kopioi soittolistan linkki).');
    setError(null);
    setBusy('Tarkistetaan soittolistaa…');
    try {
      const info = await getPlaylistInfo(id);
      update({
        extraPlaylists: [...settings.extraPlaylists.filter((p) => p.id !== id), info],
        selectedPlaylistIds: [...new Set([...settings.selectedPlaylistIds, id])],
      });
      setPlaylistUrl('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const togglePlaylist = (id: string) =>
    update({
      selectedPlaylistIds: settings.selectedPlaylistIds.includes(id)
        ? settings.selectedPlaylistIds.filter((x) => x !== id)
        : [...settings.selectedPlaylistIds, id],
    });

  const validate = (): string | null => {
    const trimmed = names.map((n) => n.trim());
    if (trimmed.some((n) => !n)) return 'Anna jokaiselle pelaajalle nimi.';
    if (new Set(trimmed.map((n) => n.toLowerCase())).size !== trimmed.length) return 'Pelaajien nimien pitää olla erilaisia.';
    if (spotify && !loggedIn) return 'Yhdistä ensin Spotify tai valitse testitila.';
    if (settings.baseListIds.length === 0 && !(spotify && selectedPlaylists.length > 0)) return 'Valitse vähintään yksi kappalelähde.';
    return null;
  };

  const start = async () => {
    const problem = validate();
    if (problem) return setError(problem);
    setError(null);

    try {
      const lists: Candidate[][] = [];
      if (spotify) {
        for (const playlist of selectedPlaylists) {
          setBusy(`Haetaan soittolistaa "${playlist.name}"…`);
          lists.push(await getPlaylistCandidates(playlist.id));
        }
      }
      // Soittolistat ensin, jotta niiden Spotify-URI:t säilyvät ja pohjalistat tarkentavat vuoden.
      lists.push(catalogCandidates(settings.baseListIds));

      const playerCount = names.length;
      // Pakka poimitaan jokaiselle pelille uudelleen niin, että vuodet jakautuvat tasaisesti.
      const deck = sampleDeck(mergeCandidates(lists), deckSizeFor(playerCount, settings.targetCards));
      if (deck.length < playerCount + 10) {
        throw new Error(`Kappaleita on liian vähän (${deck.length}). Lisää kappalelähteitä tai vähennä pelaajia.`);
      }

      setBusy('Jaetaan aloituskortit…');
      const resolver = createSessionResolver(settings.mode, settings.checkOriginalYear, true);
      const dealt = await drawCards(deck, resolver, playerCount);
      if (!dealt) throw new Error('Aloituskorttien jakaminen epäonnistui. Kokeile toista kappalelähdettä.');

      const state = createGame(
        names.map((n) => n.trim()),
        { targetCards: settings.targetCards, startTokens: settings.startTokens, finishRound: settings.finishRound },
        dealt.deck,
        dealt.cards,
      );
      const session: Session = { mode: settings.mode, checkOriginalYear: settings.checkOriginalYear, state };
      saveSession(session);
      onStart(session);
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
    }
  };

  const clientIdValid = CLIENT_ID_PATTERN.test(settings.clientId.trim());

  return (
    <div className="setup">
      <header className="setup-hero">
        <h1>🎵 Hitser</h1>
        <p>Arvaa kappaleen julkaisuvuosi ja rakenna aikajanasi. Ensimmäinen, jolla on {settings.targetCards} oikein sijoitettua korttia, voittaa.</p>
      </header>

      {resume && (
        <section className="panel resume">
          <div>
            <strong>Keskeneräinen peli löytyi</strong>
            <span>
              {resume.state.players.map((p) => p.name).join(', ')} · kierros {resume.state.round}
            </span>
          </div>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={resume.mode === 'spotify' && !loggedIn}
              title={resume.mode === 'spotify' && !loggedIn ? 'Yhdistä Spotify ensin' : undefined}
              onClick={() => onResume(resume)}
            >
              Jatka peliä
            </button>
            <button type="button" className="ghost" onClick={onDiscard}>
              Hylkää
            </button>
          </div>
        </section>
      )}

      {error && (
        <div className="notice" role="alert">
          <span>{error}</span>
          <button type="button" className="ghost" onClick={() => setError(null)}>
            ✕
          </button>
        </div>
      )}

      <section className="panel">
        <h2>1. Soitin</h2>
        <div className="segmented">
          <button type="button" className={spotify ? 'on' : ''} onClick={() => update({ mode: 'spotify' })}>
            Spotify
          </button>
          <button type="button" className={!spotify ? 'on' : ''} onClick={() => update({ mode: 'demo' })}>
            Testitila (ei ääntä)
          </button>
        </div>

        {!spotify && <p className="muted">Testitilassa pelataan pohjalistojen kappaleilla ilman musiikkia – hyödyllinen pelin kokeiluun.</p>}

        {spotify && loggedIn && (
          <div className="row">
            <span className="ok">✓ Yhdistetty Spotifyyn{profile ? ` (${profile.display_name ?? profile.id})` : ''}</span>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                logout();
                setLoggedIn(false);
                setProfile(null);
                setOwnPlaylists([]);
              }}
            >
              Kirjaudu ulos
            </button>
          </div>
        )}

        {spotify && loggedIn && (
          <>
            <h3>Soittolaite</h3>
            {playerStatus === 'ready' ? (
              <div className="row">
                <DevicePicker output={output} />
                <button type="button" className="secondary" onClick={testSound}>
                  {playing ? '⏹ Pysäytä testi' : '🔊 Testaa ääni'}
                </button>
              </div>
            ) : (
              <p className="muted">
                {playerStatus === 'error' ? 'Spotify-soitin ei ole käytettävissä.' : 'Yhdistetään Spotify-soittimeen…'}
              </p>
            )}
            <p className="muted">
              Automaattisessa valinnassa kappaleet jatkuvat laitteella, jolla Spotify soittaa juuri nyt: aloita musiikki haluamallasi
              kaiuttimella Spotify-sovelluksessa ennen peliä. Jos mikään ei soi, kappale soi selaimessa. Testi soittaa lyhyen pätkän,
              jotta näet toimiiko ääni.
            </p>
            <details className="how-to">
              <summary>Kaiutin (esim. Sonos) ei toimi?</summary>
              <ul>
                <li>
                  Spotify antaa ulkopuolisille sovelluksille vain osan laitteista. Jos kaiutin soittaa musiikkia mutta peli ilmoittaa, ettei Spotify salli sen
                  ohjausta, tai kaiutin on listassa harmaana, ohjausta ei voi ottaa käyttöön.
                </li>
                <li>
                  Valitse silloin <em>Tämä selain</em> ja aseta kaiutin tietokoneen äänilähdöksi (macOS: ohjauskeskus → Ääni → AirPlay-kaiutin). Äänilähtö toimii
                  kaikilla AirPlay-kaiuttimilla, myös useimmilla Sonos-malleilla.
                </li>
                <li>Paina ↻, jos laite on käynnistetty mutta ei näy listassa.</li>
              </ul>
            </details>
          </>
        )}

        {spotify && !loggedIn && (
          <>
            <details className="how-to" open={!settings.clientId}>
              <summary>Näin yhdistät Spotifyn (kerran)</summary>
              <ol>
                <li>
                  Avaa{' '}
                  <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
                    developer.spotify.com/dashboard
                  </a>{' '}
                  ja luo sovellus (vaatii Spotify Premiumin).
                </li>
                <li>
                  Lisää <em>Redirect URI</em> täsmälleen: <code>{redirectUri()}</code>
                </li>
                <li>
                  Valitse <em>Web API</em> ja <em>Web Playback SDK</em>, tallenna ja kopioi <em>Client ID</em> alle.
                </li>
              </ol>
            </details>
            <div className="row">
              <input
                type="text"
                placeholder="Spotify Client ID"
                value={settings.clientId}
                onChange={(e) => update({ clientId: e.target.value })}
                spellCheck={false}
              />
              <button type="button" className="primary" disabled={!clientIdValid} onClick={login}>
                Yhdistä Spotify
              </button>
            </div>
            {settings.clientId && !clientIdValid && <p className="muted">Client ID on 32 merkkiä pitkä (0–9, a–f).</p>}
          </>
        )}
      </section>

      <section className="panel">
        <h2>2. Kappaleet</h2>
        <h3>Pohjalistat</h3>
        {BASE_LISTS.map((list) => (
          <label key={list.id} className="check">
            <input type="checkbox" checked={settings.baseListIds.includes(list.id)} onChange={() => toggleBaseList(list.id)} />
            {list.name}
            <span className="muted"> · {list.tracks.length} kpl</span>
          </label>
        ))}
        <p className="muted">Joka peliin poimitaan pohjalistoista uusi pakka, jossa vuodet jakautuvat tasaisesti.</p>

        {spotify && loggedIn && (
          <>
            <h3>Omat soittolistasi</h3>
            {playlists.length === 0 && <p className="muted">Ei soittolistoja vielä – lisää linkillä alla.</p>}
            <div className="playlist-list">
              {playlists.map((p) => (
                <label key={p.id} className="check">
                  <input type="checkbox" checked={settings.selectedPlaylistIds.includes(p.id)} onChange={() => togglePlaylist(p.id)} />
                  {p.name}
                  {p.trackCount !== undefined && <span className="muted"> · {p.trackCount} kpl</span>}
                </label>
              ))}
            </div>
            <div className="row">
              <input
                type="text"
                placeholder="Lisää soittolista linkillä"
                value={playlistUrl}
                onChange={(e) => setPlaylistUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addPlaylist()}
              />
              <button type="button" className="secondary" disabled={!playlistUrl.trim() || !!busy} onClick={addPlaylist}>
                Lisää
              </button>
            </div>
            <p className="muted">
              Spotify antaa kappaleet vain omista tai yhteiskäyttöisistä soittolistoista. Toisen tekemän listan voit kopioida omaksesi.
            </p>
            <label className="check">
              <input type="checkbox" checked={settings.checkOriginalYear} onChange={(e) => update({ checkOriginalYear: e.target.checked })} />
              Tarkista alkuperäinen julkaisuvuosi MusicBrainzista (Spotifyn albumivuosi on usein kokoelman vuosi)
            </label>
          </>
        )}
      </section>

      <section className="panel">
        <h2>3. Pelaajat</h2>
        <div className="players">
          {names.map((name, i) => (
            <div key={i} className="row">
              <input type="text" value={name} maxLength={20} onChange={(e) => setName(i, e.target.value)} aria-label={`Pelaaja ${i + 1}`} />
              <button
                type="button"
                className="ghost"
                disabled={names.length <= 2}
                onClick={() => update({ playerNames: names.filter((_, j) => j !== i) })}
                aria-label={`Poista ${name}`}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        <div className="row">
          <button
            type="button"
            className="secondary"
            disabled={names.length >= MAX_PLAYERS}
            onClick={() => update({ playerNames: [...names, `Pelaaja ${names.length + 1}`] })}
          >
            + Lisää pelaaja
          </button>
          <button type="button" className="ghost" onClick={() => update({ playerNames: shuffle(names) })}>
            🔀 Sekoita järjestys
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>4. Asetukset</h2>
        <div className="grid-2">
          <label>
            Kortteja voittoon
            <input
              type="number"
              min={3}
              max={20}
              value={settings.targetCards}
              onChange={(e) => update({ targetCards: Math.min(20, Math.max(3, Number(e.target.value) || 10)) })}
            />
          </label>
          <label>
            Aloitustokenit
            <input
              type="number"
              min={0}
              max={5}
              value={settings.startTokens}
              onChange={(e) => update({ startTokens: Math.min(5, Math.max(0, Number(e.target.value) || 0)) })}
            />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={settings.finishRound} onChange={(e) => update({ finishRound: e.target.checked })} />
          Pelaa kierros loppuun (kaikki saavat yhtä monta vuoroa)
        </label>
      </section>

      <div className="actions center">
        <button type="button" className="primary big" disabled={!!busy} onClick={start}>
          {busy ?? `Aloita peli (~${estimatedTracks} kappaleen pakka)`}
        </button>
      </div>
    </div>
  );
}
