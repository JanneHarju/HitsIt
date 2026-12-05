import { useCallback, useEffect, useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { BASE_LISTS, catalogCandidates } from "../game/catalog";
import { deckSizeFor, drawCards, mergeCandidates, sampleDeck, shuffle } from "../game/deck";
import { createGame } from "../game/reducer";
import type { Candidate } from "../game/types";
import {
  createSessionResolver,
  loadSettings,
  saveSession,
  saveSettings,
  type PlaylistRef,
  type Session,
  type Settings,
} from "../session";
import {
  getMyPlaylists,
  getPlaylistCandidates,
  getPlaylistInfo,
  getProfile,
  parsePlaylistId,
  type Profile,
} from "../spotify/api";
import { isLoggedIn, logout, redirectUri, startLogin } from "../spotify/auth";
import logo from "../HtsIt-logo1.png";
import { DevicePicker } from "./DevicePicker";
import { LanguageSwitcher } from "../i18n/LanguageSwitcher";
import { useOutputControl, useSpotifyPlayer } from "./usePlayer";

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
  const { t } = useTranslation();
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [loggedIn, setLoggedIn] = useState(isLoggedIn);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ownPlaylists, setOwnPlaylists] = useState<PlaylistRef[]>([]);
  const [playlistUrl, setPlaylistUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(authError ?? null);

  const update = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
  useEffect(() => saveSettings(settings), [settings]);

  const spotify = settings.mode === "spotify";

  // The player is created on the setup screen so the playback device can be selected and tested before the game.
  const showError = useCallback((message: string) => setError(message), []);
  const {
    player,
    status: playerStatus,
    playing,
    outputName,
  } = useSpotifyPlayer(spotify && loggedIn, showError);
  const output = useOutputControl(player, outputName, showError);

  const testSound = () => {
    if (!player) return;
    // Browsers only allow audio after a user action.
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
        setError(t("setup.errors.profile", { error: errorText(e) }));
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
  const catalogSize = useMemo(
    () => catalogCandidates(settings.baseListIds).length,
    [settings.baseListIds],
  );

  const names = settings.playerNames;
  const setName = (index: number, value: string) =>
    update({ playerNames: names.map((n, i) => (i === index ? value : n)) });

  const sourceTracks =
    catalogSize +
    (spotify ? selectedPlaylists.reduce((sum, p) => sum + (p.trackCount ?? 50), 0) : 0);
  const estimatedTracks = Math.min(sourceTracks, deckSizeFor(names.length, settings.targetCards));

  const toggleBaseList = (id: string) =>
    update({
      baseListIds: settings.baseListIds.includes(id)
        ? settings.baseListIds.filter((x) => x !== id)
        : [...settings.baseListIds, id],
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
    if (!id) return setError(t("setup.errors.badPlaylistLink"));
    setError(null);
    setBusy(t("setup.busy.checkingPlaylist"));
    try {
      const info = await getPlaylistInfo(id);
      update({
        extraPlaylists: [...settings.extraPlaylists.filter((p) => p.id !== id), info],
        selectedPlaylistIds: [...new Set([...settings.selectedPlaylistIds, id])],
      });
      setPlaylistUrl("");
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
    if (trimmed.some((n) => !n)) return t("setup.errors.nameRequired");
    if (new Set(trimmed.map((n) => n.toLowerCase())).size !== trimmed.length)
      return t("setup.errors.nameUnique");
    if (spotify && !loggedIn) return t("setup.errors.needSpotify");
    if (settings.baseListIds.length === 0 && !(spotify && selectedPlaylists.length > 0))
      return t("setup.errors.needSource");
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
          setBusy(t("setup.busy.fetchingPlaylist", { name: playlist.name }));
          lists.push(await getPlaylistCandidates(playlist.id));
        }
      }
      // Playlists first so their Spotify URIs are preserved and base lists refine the year.
      lists.push(catalogCandidates(settings.baseListIds));

      const playerCount = names.length;
      // The deck is sampled anew for each game so that years are distributed evenly.
      const deck = sampleDeck(
        mergeCandidates(lists),
        deckSizeFor(playerCount, settings.targetCards),
      );
      if (deck.length < playerCount + 10) {
        throw new Error(t("setup.errors.deckTooSmall", { count: deck.length }));
      }

      setBusy(t("setup.busy.dealing"));
      const resolver = createSessionResolver(settings.mode, settings.checkOriginalYear, true);
      const dealt = await drawCards(deck, resolver, playerCount);
      if (!dealt) throw new Error(t("setup.errors.dealFailed"));

      const state = createGame(
        names.map((n) => n.trim()),
        {
          targetCards: settings.targetCards,
          startTokens: settings.startTokens,
          finishRound: settings.finishRound,
          testMode: settings.mode === "demo",
        },
        dealt.deck,
        dealt.cards,
      );
      const session: Session = {
        mode: settings.mode,
        checkOriginalYear: settings.checkOriginalYear,
        state,
      };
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
        <LanguageSwitcher />
        <h1>
          <img className="hero-logo" src={logo} alt={t("app.name")} />
        </h1>
        <p>{t("setup.intro", { count: settings.targetCards })}</p>
      </header>

      {resume && (
        <section className="panel resume">
          <div>
            <strong>{t("setup.resume.title")}</strong>
            <span>
              {t("setup.resume.summary", {
                players: resume.state.players.map((p) => p.name).join(", "),
                round: resume.state.round,
              })}
            </span>
          </div>
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={resume.mode === "spotify" && !loggedIn}
              title={
                resume.mode === "spotify" && !loggedIn ? t("setup.resume.connectFirst") : undefined
              }
              onClick={() => onResume(resume)}
            >
              {t("setup.resume.continue")}
            </button>
            <button type="button" className="ghost" onClick={onDiscard}>
              {t("setup.resume.discard")}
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
        <h2>{t("setup.player.heading")}</h2>
        <div className="segmented">
          <button
            type="button"
            className={spotify ? "on" : ""}
            onClick={() => update({ mode: "spotify" })}
          >
            {t("setup.player.spotify")}
          </button>
          <button
            type="button"
            className={!spotify ? "on" : ""}
            onClick={() => update({ mode: "demo" })}
          >
            {t("setup.player.test")}
          </button>
        </div>

        {!spotify && <p className="muted">{t("setup.player.testHelp")}</p>}

        {spotify && loggedIn && (
          <div className="row">
            <span className="ok">
              {t("setup.spotify.connected", {
                profile: profile ? ` (${profile.display_name ?? profile.id})` : "",
              })}
            </span>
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
              {t("setup.spotify.logout")}
            </button>
          </div>
        )}

        {spotify && loggedIn && (
          <>
            <h3>{t("setup.device.label")}</h3>
            {playerStatus === "ready" ? (
              <div className="row">
                <DevicePicker output={output} />
                <button type="button" className="secondary" onClick={testSound}>
                  {playing ? t("setup.device.stopTest") : t("setup.device.testSound")}
                </button>
              </div>
            ) : (
              <p className="muted">
                {playerStatus === "error"
                  ? t("setup.device.unavailable")
                  : t("setup.device.connecting")}
              </p>
            )}
            <p className="muted">{t("setup.device.autoHelp")}</p>
            <details className="how-to">
              <summary>{t("setup.device.speakerTrouble")}</summary>
              <ul>
                <li>{t("setup.device.restricted")}</li>
                <li>
                  <Trans i18nKey="setup.device.workaround" components={{ em: <em /> }} />
                </li>
                <li>{t("setup.device.refreshHint")}</li>
              </ul>
            </details>
          </>
        )}

        {spotify && !loggedIn && (
          <>
            <details className="how-to" open={!settings.clientId}>
              <summary>{t("setup.connect.heading")}</summary>
              <ol>
                <li>
                  <Trans
                    i18nKey="setup.connect.step1"
                    components={{
                      a: (
                        <a
                          href="https://developer.spotify.com/dashboard"
                          target="_blank"
                          rel="noreferrer"
                        />
                      ),
                    }}
                  />
                </li>
                <li>
                  <Trans
                    i18nKey="setup.connect.step2"
                    values={{ uri: redirectUri() }}
                    components={{ em: <em />, code: <code /> }}
                  />
                </li>
                <li>
                  <Trans i18nKey="setup.connect.step3" components={{ em: <em /> }} />
                </li>
              </ol>
            </details>
            <div className="row">
              <input
                type="text"
                placeholder={t("setup.connect.clientIdPlaceholder")}
                value={settings.clientId}
                onChange={(e) => update({ clientId: e.target.value })}
                spellCheck={false}
              />
              <button type="button" className="primary" disabled={!clientIdValid} onClick={login}>
                {t("setup.connect.button")}
              </button>
            </div>
            {settings.clientId && !clientIdValid && (
              <p className="muted">{t("setup.connect.clientIdFormat")}</p>
            )}
          </>
        )}
      </section>

      <section className="panel">
        <h2>{t("setup.tracks.heading")}</h2>
        <h3>{t("setup.tracks.baseLists")}</h3>
        {BASE_LISTS.map((list) => (
          <label key={list.id} className="check">
            <input
              type="checkbox"
              checked={settings.baseListIds.includes(list.id)}
              onChange={() => toggleBaseList(list.id)}
            />
            {t(`catalog.lists.${list.id}` as "catalog.lists.mixed")}
            <span className="muted"> · {t("common.tracks", { count: list.tracks.length })}</span>
          </label>
        ))}
        <p className="muted">{t("setup.tracks.baseListsHelp")}</p>

        {spotify && loggedIn && (
          <>
            <h3>{t("setup.tracks.myPlaylists")}</h3>
            {playlists.length === 0 && <p className="muted">{t("setup.tracks.noPlaylists")}</p>}
            <div className="playlist-list">
              {playlists.map((p) => (
                <label key={p.id} className="check">
                  <input
                    type="checkbox"
                    checked={settings.selectedPlaylistIds.includes(p.id)}
                    onChange={() => togglePlaylist(p.id)}
                  />
                  {p.name}
                  {p.trackCount !== undefined && (
                    <span className="muted"> · {t("common.tracks", { count: p.trackCount })}</span>
                  )}
                </label>
              ))}
            </div>
            <div className="row">
              <input
                type="text"
                placeholder={t("setup.tracks.addPlaceholder")}
                value={playlistUrl}
                onChange={(e) => setPlaylistUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addPlaylist()}
              />
              <button
                type="button"
                className="secondary"
                disabled={!playlistUrl.trim() || !!busy}
                onClick={addPlaylist}
              >
                {t("setup.tracks.add")}
              </button>
            </div>
            <p className="muted">{t("setup.tracks.accessHelp")}</p>
            <label className="check">
              <input
                type="checkbox"
                checked={settings.checkOriginalYear}
                onChange={(e) => update({ checkOriginalYear: e.target.checked })}
              />
              {t("setup.tracks.verifyYears")}
            </label>
          </>
        )}
      </section>

      <section className="panel">
        <h2>{t("setup.players.heading")}</h2>
        <div className="players">
          {names.map((name, i) => (
            <div key={i} className="row">
              <input
                type="text"
                value={name}
                maxLength={20}
                onChange={(e) => setName(i, e.target.value)}
                aria-label={t("setup.players.nameLabel", { n: i + 1 })}
              />
              <button
                type="button"
                className="ghost"
                disabled={names.length <= 2}
                onClick={() => update({ playerNames: names.filter((_, j) => j !== i) })}
                aria-label={t("setup.players.remove", { name })}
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
            onClick={() =>
              update({
                playerNames: [...names, t("setup.players.defaultName", { n: names.length + 1 })],
              })
            }
          >
            {t("setup.players.add")}
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => update({ playerNames: shuffle(names) })}
          >
            {t("setup.players.shuffle")}
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>{t("setup.settings.heading")}</h2>
        <div className="grid-2">
          <label>
            {t("setup.settings.targetCards")}
            <input
              type="number"
              min={3}
              max={20}
              value={settings.targetCards}
              onChange={(e) =>
                update({ targetCards: Math.min(20, Math.max(3, Number(e.target.value) || 10)) })
              }
            />
          </label>
          <label>
            {t("setup.settings.startTokens")}
            <input
              type="number"
              min={0}
              max={5}
              value={settings.startTokens}
              onChange={(e) =>
                update({ startTokens: Math.min(5, Math.max(0, Number(e.target.value) || 0)) })
              }
            />
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.finishRound}
            onChange={(e) => update({ finishRound: e.target.checked })}
          />
          {t("setup.settings.finishRound")}
        </label>
      </section>

      <div className="actions center">
        <button type="button" className="primary big" disabled={!!busy} onClick={start}>
          {busy ?? t("setup.start", { count: estimatedTracks })}
        </button>
      </div>
    </div>
  );
}
