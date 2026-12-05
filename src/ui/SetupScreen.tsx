import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { BASE_LISTS, catalogCandidates } from "../game/catalog";
import { deckSizeFor, drawCards, mergeCandidates, sampleDeck, shuffle } from "../game/deck";
import { createGame } from "../game/reducer";
import type { Candidate } from "../game/types";
import { LanguageSwitcher } from "../i18n/LanguageSwitcher";
import logo from "../HtsIt-logo1.png";
import {
  createSessionResolver,
  saveSession,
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
} from "../spotify/api";
import { isLoggedIn } from "../spotify/auth";

interface Props {
  settings: Settings;
  loggedIn: boolean;
  resume: Session | null;
  onUpdate: (patch: Partial<Settings>) => void;
  onLogout: () => void;
  onOpenSettings: () => void;
  onStart: (session: Session) => void;
  onResume: (session: Session) => void;
  onDiscard: () => void;
}

const MAX_PLAYERS = 10;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function SetupScreen({
  settings,
  loggedIn,
  resume,
  onUpdate,
  onLogout,
  onOpenSettings,
  onStart,
  onResume,
  onDiscard,
}: Props) {
  const { t } = useTranslation();
  const [ownPlaylists, setOwnPlaylists] = useState<PlaylistRef[]>([]);
  const [playlistUrl, setPlaylistUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const spotify = settings.mode === "spotify";

  useEffect(() => {
    if (!loggedIn || !spotify) return;
    let cancelled = false;
    getProfile()
      .then((me) => getMyPlaylists(me.id))
      .then((playlists) => {
        if (!cancelled) setOwnPlaylists(playlists);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(t("setup.errors.profile", { error: errorText(e) }));
        if (!isLoggedIn()) onLogout();
      });
    return () => {
      cancelled = true;
    };
  }, [loggedIn, spotify, t, onLogout]);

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
    onUpdate({ playerNames: names.map((n, i) => (i === index ? value : n)) });

  const sourceTracks =
    catalogSize +
    (spotify ? selectedPlaylists.reduce((sum, p) => sum + (p.trackCount ?? 50), 0) : 0);
  const estimatedTracks = Math.min(sourceTracks, deckSizeFor(names.length, settings.targetCards));

  const toggleBaseList = (id: string) =>
    onUpdate({
      baseListIds: settings.baseListIds.includes(id)
        ? settings.baseListIds.filter((x) => x !== id)
        : [...settings.baseListIds, id],
    });

  const addPlaylist = async () => {
    const id = parsePlaylistId(playlistUrl);
    if (!id) return setError(t("setup.errors.badPlaylistLink"));
    setError(null);
    setBusy(t("setup.busy.checkingPlaylist"));
    try {
      const info = await getPlaylistInfo(id);
      onUpdate({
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
    onUpdate({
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

  return (
    <div className="setup">
      <header className="setup-hero">
        <div className="setup-toolbar">
          <button type="button" className="secondary" onClick={onOpenSettings}>
            ⚙ {t("setup.openSettings")}
          </button>
          <LanguageSwitcher />
        </div>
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

        {spotify && !loggedIn && (
          <div className="row">
            <span className="muted">{t("setup.errors.needSpotify")}</span>
            <button type="button" className="secondary" onClick={onOpenSettings}>
              {t("setup.openSettings")}
            </button>
          </div>
        )}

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
                onChange={(e) => onUpdate({ checkOriginalYear: e.target.checked })}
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
                onClick={() => onUpdate({ playerNames: names.filter((_, j) => j !== i) })}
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
              onUpdate({
                playerNames: [...names, t("setup.players.defaultName", { n: names.length + 1 })],
              })
            }
          >
            {t("setup.players.add")}
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => onUpdate({ playerNames: shuffle(names) })}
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
                onUpdate({ targetCards: Math.min(20, Math.max(3, Number(e.target.value) || 10)) })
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
                onUpdate({ startTokens: Math.min(5, Math.max(0, Number(e.target.value) || 0)) })
              }
            />
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.finishRound}
            onChange={(e) => onUpdate({ finishRound: e.target.checked })}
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
