import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useParams } from "react-router";
import logo from "../HtsIt-logo1.png";
import { drawCard } from "../game/deck";
import { prepareGameDeck } from "../game/prepareDeck";
import { previewNextAdvance, type PublicGameView } from "../game/publicView";
import { activePlayer, computeOutcome, currentChallengerId, type Action } from "../game/reducer";
import { validSlotRange } from "../game/rules";
import type { Player } from "../game/types";
import { createSessionResolver, type PlaylistRef, type Settings } from "../session";
import { getMyPlaylists, getProfile } from "../spotify/api";
import {
  isValidRoomCode,
  normalizeRoomCode,
  type ClientMessage,
  type RoomSnapshot,
} from "../multiplayer/protocol";
import { playTurnChime, unlockAudio } from "../multiplayer/sound";
import {
  loadChimeMuted,
  loadRoomCredentials,
  saveChimeMuted,
  saveRoomCredentials,
  type RoomCredentials,
} from "../multiplayer/storage";
import { useRoomSocket } from "../multiplayer/useRoomSocket";
import { useWakeLock } from "../multiplayer/useWakeLock";
import { playerColor } from "./colors";
import { ConfirmModal } from "./ConfirmModal";
import { NowPlaying } from "./NowPlaying";
import { QrCode } from "./QrCode";
import { Scoreboard, Standings, WinnerBanner } from "./Standings";
import { CardFace, Timeline, type SlotMarker } from "./Timeline";
import { errorMessage, useOutputControl, useSpotifyPlayer } from "./usePlayer";

interface RoomScreenProps {
  settings: Settings;
  loggedIn: boolean;
  onOpenSettings: () => void;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export function RoomScreen({ settings, loggedIn, onOpenSettings }: RoomScreenProps) {
  const params = useParams<{ code?: string }>();
  const roomCode = params.code ? normalizeRoomCode(params.code) : "";
  const creds = isValidRoomCode(roomCode) ? loadRoomCredentials(roomCode) : null;

  if (!isValidRoomCode(roomCode)) {
    return <Navigate to="/setup" replace />;
  }
  if (!creds) {
    return <Navigate to={`/join/${roomCode}`} replace />;
  }

  return (
    <ConnectedRoom
      roomCode={roomCode}
      creds={creds}
      settings={settings}
      loggedIn={loggedIn}
      onOpenSettings={onOpenSettings}
    />
  );
}

function ConnectedRoom({
  roomCode,
  creds,
  settings,
  loggedIn,
  onOpenSettings,
}: {
  roomCode: string;
  creds: RoomCredentials;
  settings: Settings;
  loggedIn: boolean;
  onOpenSettings: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isHost = creds.role === "host";
  const { snapshot, status, error, closedReason, send, clearError } = useRoomSocket({
    roomCode,
    role: creds.role,
    token: creds.token,
    enabled: true,
  });

  useWakeLock(true);

  const [muted, setMuted] = useState(loadChimeMuted);
  const [notice, setNotice] = useState<string | null>(null);
  const [drawError, setDrawError] = useState<string | null>(null);
  const [drawRetry, setDrawRetry] = useState(0);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // Spotify player & output control for the host only.
  const spotifyEnabled = isHost && snapshot?.mode === "spotify" && loggedIn;
  const {
    player,
    status: playerStatus,
    playing,
    outputName,
    progress,
  } = useSpotifyPlayer(spotifyEnabled, setNotice);
  const output = useOutputControl(player, outputName, setNotice);

  const resolver = useMemo(
    () =>
      createSessionResolver(
        snapshot?.mode ?? settings.mode,
        snapshot?.checkOriginalYear ?? settings.checkOriginalYear,
      ),
    [snapshot?.mode, snapshot?.checkOriginalYear, settings.mode, settings.checkOriginalYear],
  );

  // Clear credentials if room was closed or credentials revoked.
  useEffect(() => {
    if (closedReason) {
      saveRoomCredentials(roomCode, null);
    }
  }, [closedReason, roomCode]);

  // Sync host playback state to the Durable Object so players & TV see progress/status.
  useEffect(() => {
    if (!isHost || !snapshot) return;
    send({
      type: "PLAYBACK_STATE",
      playback: {
        status: snapshot.mode === "demo" ? "off" : loggedIn ? playerStatus : "error",
        playing,
        outputName,
        progress,
      },
    });
  }, [isHost, snapshot?.mode, loggedIn, playerStatus, playing, outputName, progress, send]);

  // Host card drawing when game enters "loading" phase.
  const game = snapshot?.game ?? null;
  const drawBatch = snapshot?.hostControl?.drawBatch;
  const drawBatchKey =
    isHost && game?.phase === "loading" && drawBatch
      ? `${game.round}:${game.turnIndex}:${drawBatch.length}`
      : null;

  useEffect(() => {
    if (!drawBatchKey || !drawBatch) return;
    let cancelled = false;
    setDrawError(null);
    drawCard(drawBatch, resolver)
      .then((draw) => {
        if (cancelled) return;
        if (draw) {
          send({
            type: "CARD_DRAWN",
            card: draw.card,
            consumed: drawBatch.length - draw.deck.length,
          });
        } else {
          send({ type: "DECK_EMPTY" });
        }
      })
      .catch((e) => {
        if (!cancelled) setDrawError(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [drawBatchKey, drawRetry, resolver, send]);

  // Host Spotify playback start / prefetch / pause.
  const playedTurnRef = useRef<string | null>(null);
  const playUri = snapshot?.hostControl?.playUri ?? null;

  useEffect(() => {
    if (!isHost || !game || game.phase !== "placing" || !playUri || !player) return;
    const key = `${game.round}:${game.turnIndex}:${playUri}`;
    if (playedTurnRef.current === key) return;
    playedTurnRef.current = key;
    setNotice(null);
    player
      .play(playUri)
      .catch((e) => setNotice(t("errors.useGame.playFailed", { message: errorMessage(e) })));
  }, [isHost, game?.phase, game?.round, game?.turnIndex, playUri, player, t]);

  const prefetchCandidate = snapshot?.hostControl?.prefetchCandidate;
  useEffect(() => {
    if (isHost && game?.phase === "placing" && prefetchCandidate) {
      resolver(prefetchCandidate).catch(() => undefined);
    }
  }, [isHost, game?.phase, prefetchCandidate, resolver]);

  useEffect(() => {
    if (!isHost) return;
    if (!game || ["ready", "standings", "finished"].includes(game.phase)) {
      playedTurnRef.current = null;
      player?.pause().catch(() => undefined);
    }
  }, [isHost, game?.phase, player]);

  // Turn audio chime + vibration when it becomes the local player's turn.
  const myPlayerId = snapshot?.viewer.playerId ?? creds.playerId;
  const activeId = game ? activePlayer(game).id : null;
  const challengerId = game ? currentChallengerId(game) : null;
  const prevTurnSignalRef = useRef<string | null>(null);

  useEffect(() => {
    if (!game || myPlayerId === null) {
      prevTurnSignalRef.current = null;
      return;
    }
    const signalKey = `${game.round}:${game.turnIndex}:${game.phase}:${activeId}:${challengerId}`;
    if (prevTurnSignalRef.current === signalKey) return;
    prevTurnSignalRef.current = signalKey;

    if (game.phase === "placing" && activeId === myPlayerId) {
      playTurnChime("turn");
    } else if (game.phase === "challenge" && challengerId === myPlayerId) {
      playTurnChime("challenge");
    }
  }, [game?.round, game?.turnIndex, game?.phase, activeId, challengerId, myPlayerId]);

  const sendAction = useCallback(
    (action: Action) => {
      unlockAudio();
      if (isHost) player?.activate();
      send({ type: "GAME_ACTION", action });
    },
    [isHost, player, send],
  );

  const toggleMute = () => {
    unlockAudio();
    const next = !muted;
    setMuted(next);
    saveChimeMuted(next);
  };

  const leaveLocally = () => {
    saveRoomCredentials(roomCode, null);
    navigate("/setup", { replace: true });
  };

  if (closedReason) {
    return (
      <div className="setup">
        <div className="panel">
          <h2>{t("room.closedTitle")}</h2>
          <p className="muted">
            {closedReason === "REMOVED" ? t("room.removedMessage") : t("room.closedMessage")}
          </p>
          <div className="actions">
            <button type="button" className="primary" onClick={() => navigate("/setup")}>
              {t("room.backToStart")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="loading">
        <div className="spinner" />
        <p>{status === "error" ? t("room.connectError") : t("room.connecting")}</p>
        <button type="button" className="ghost" onClick={leaveLocally}>
          {t("room.backToStart")}
        </button>
      </div>
    );
  }

  const themeColor = activeId !== null ? playerColor(activeId) : "#ff4fa3";
  const showBoard =
    snapshot.status === "playing" &&
    game &&
    ["placing", "challenge", "reveal"].includes(game.phase);

  const requestRemovePlayer = (playerToRemove: Player) => {
    if (!game) return;
    const last = game.players.length === 2;
    setConfirmDialog({
      title: t("game.removeConfirmTitle"),
      message: last
        ? t("game.removeConfirmEnds", { name: playerToRemove.name })
        : t("game.removeConfirm", { name: playerToRemove.name }),
      confirmLabel: t("game.removePlayer"),
      onConfirm: () => sendAction({ type: "REMOVE_PLAYER", playerId: playerToRemove.id }),
    });
  };

  const requestCloseRoom = () => {
    setConfirmDialog({
      title: t("room.closeConfirmTitle"),
      message: t("room.closeConfirm"),
      confirmLabel: t("room.closeRoom"),
      onConfirm: () => {
        send({ type: "CLOSE_ROOM" });
        leaveLocally();
      },
    });
  };

  return (
    <div className="game" style={{ "--c": themeColor } as CSSProperties}>
      <header className="topbar">
        <img className="brand-logo" src={logo} alt={t("app.name")} />
        <span className="room-pill">{snapshot.roomCode}</span>
        {game && game.phase !== "finished" && (
          <span className="round">{t("game.round", { round: game.round })}</span>
        )}
        {status === "reconnecting" && (
          <span className="conn-pill warn">{t("room.reconnecting")}</span>
        )}
        {!snapshot.hostConnected && !isHost && (
          <span className="conn-pill warn">{t("room.hostOffline")}</span>
        )}
        <span className="spacer" />
        {myPlayerId !== null && (
          <button
            type="button"
            className="ghost"
            onClick={toggleMute}
            title={muted ? t("room.chimeUnmute") : t("room.chimeMute")}
          >
            {muted ? "🔕" : "🔔"}
          </button>
        )}
        {isHost && game && game.phase !== "finished" && (
          <RemovePlayerDropdown state={game} onRemove={requestRemovePlayer} />
        )}
        {isHost ? (
          <button type="button" className="ghost" onClick={requestCloseRoom}>
            {t("room.closeRoom")}
          </button>
        ) : (
          <button type="button" className="ghost" onClick={leaveLocally}>
            {t("room.leaveRoom")}
          </button>
        )}
      </header>

      {(error || notice) && (
        <div className="layout">
          {error && (
            <div className="notice" role="alert">
              <span>{error.message}</span>
              <button type="button" className="ghost" onClick={clearError}>
                ✕
              </button>
            </div>
          )}
          {notice && (
            <div className="notice" role="alert">
              <span>{notice}</span>
              {isHost && game?.phase === "placing" && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => sendAction({ type: "REDRAW" })}
                >
                  {t("game.fetchNew")}
                </button>
              )}
              <button type="button" className="ghost" onClick={() => setNotice(null)}>
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {snapshot.status === "lobby" || !game ? (
        <LobbyView
          snapshot={snapshot}
          isHost={isHost}
          settings={settings}
          loggedIn={loggedIn}
          playerStatus={playerStatus}
          playing={playing}
          progress={progress}
          output={output}
          onOpenSettings={onOpenSettings}
          onActivateAudio={() => {
            unlockAudio();
            player?.activate();
          }}
          onTogglePlay={() => player?.togglePlay().catch((e) => setNotice(errorMessage(e)))}
          onRestartPlay={() => player?.restart().catch((e) => setNotice(errorMessage(e)))}
          onVolume={(v) => player?.setVolume(v).catch(() => undefined)}
          send={send}
        />
      ) : (
        <div className={`layout${showBoard ? " with-board" : ""}`}>
          <main className="stage">
            <MultiplayerStage
              game={game}
              isHost={isHost}
              myPlayerId={myPlayerId}
              drawError={drawError}
              onRetryDraw={() => setDrawRetry((n) => n + 1)}
              playerStatus={
                isHost
                  ? snapshot.mode === "demo"
                    ? "off"
                    : playerStatus
                  : snapshot.playback.status
              }
              playing={isHost ? playing : snapshot.playback.playing}
              progress={isHost ? progress : snapshot.playback.progress}
              output={isHost ? output : undefined}
              onTogglePlay={() => player?.togglePlay().catch((e) => setNotice(errorMessage(e)))}
              onRestartPlay={() => player?.restart().catch((e) => setNotice(errorMessage(e)))}
              onVolume={(v) => player?.setVolume(v).catch(() => undefined)}
              sendAction={sendAction}
              sendMessage={send}
              onLeave={leaveLocally}
              onCloseRoom={requestCloseRoom}
            />
          </main>
          {showBoard && (
            <Scoreboard state={game} connectedPlayerIds={snapshot.connectedPlayerIds} />
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmDialog !== null}
        title={confirmDialog?.title ?? ""}
        message={confirmDialog?.message ?? ""}
        confirmLabel={confirmDialog?.confirmLabel ?? ""}
        cancelLabel={t("common.cancel")}
        danger
        onConfirm={() => {
          const action = confirmDialog?.onConfirm;
          setConfirmDialog(null);
          action?.();
        }}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
}

function RemovePlayerDropdown({
  state,
  onRemove,
}: {
  state: PublicGameView;
  onRemove: (player: Player) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details className="remove-player" ref={ref}>
      <summary>{t("game.removePlayer")}</summary>
      <ul>
        {state.players.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className="ghost"
              style={{ "--c": playerColor(p.id) } as CSSProperties}
              onClick={() => {
                if (ref.current) ref.current.open = false;
                onRemove(p);
              }}
            >
              <span className="dot" />
              {p.name}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function LobbyView({
  snapshot,
  isHost,
  settings,
  loggedIn,
  playerStatus,
  playing,
  progress,
  output,
  onOpenSettings,
  onActivateAudio,
  onTogglePlay,
  onRestartPlay,
  onVolume,
  send,
}: {
  snapshot: RoomSnapshot;
  isHost: boolean;
  settings: Settings;
  loggedIn: boolean;
  playerStatus: ReturnType<typeof useSpotifyPlayer>["status"];
  playing: boolean;
  progress: ReturnType<typeof useSpotifyPlayer>["progress"];
  output: ReturnType<typeof useOutputControl>;
  onOpenSettings: () => void;
  onActivateAudio: () => void;
  onTogglePlay: () => void;
  onRestartPlay: () => void;
  onVolume: (v: number) => void;
  send: (msg: ClientMessage) => boolean;
}) {
  const { t } = useTranslation();
  const [hostName, setHostName] = useState(
    snapshot.lobbyPlayers.find((p) => p.isHost)?.name ?? settings.playerNames[0] ?? "Host",
  );
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [ownPlaylists, setOwnPlaylists] = useState<PlaylistRef[]>([]);

  useEffect(() => {
    if (!isHost || snapshot.mode !== "spotify" || !loggedIn) return;
    let cancelled = false;
    getProfile()
      .then((me) => getMyPlaylists(me.id))
      .then((list) => {
        if (!cancelled) setOwnPlaylists(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isHost, snapshot.mode, loggedIn]);

  const playlists = useMemo(() => {
    const own = new Set(ownPlaylists.map((p) => p.id));
    return [...ownPlaylists, ...settings.extraPlaylists.filter((p) => !own.has(p.id))];
  }, [ownPlaylists, settings.extraPlaylists]);
  const selectedPlaylists = playlists.filter((p) => settings.selectedPlaylistIds.includes(p.id));

  const joinUrl = `${window.location.origin}/join/${snapshot.roomCode}`;
  const tvUrl = `${window.location.origin}/tv/${snapshot.roomCode}`;

  const copyJoinLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure.
    }
  };

  const startGame = async () => {
    onActivateAudio();
    if (snapshot.mode === "spotify" && !loggedIn) {
      setStartError(t("setup.errors.needSpotify"));
      return;
    }
    if (snapshot.lobbyPlayers.length < 2) {
      setStartError(t("room.needTwoPlayers"));
      return;
    }
    if (
      settings.baseListIds.length === 0 &&
      !(snapshot.mode === "spotify" && selectedPlaylists.length > 0)
    ) {
      setStartError(t("setup.errors.needSource"));
      return;
    }

    setStartError(null);
    setBusy(t("setup.busy.dealing"));
    try {
      const { deck, startCards } = await prepareGameDeck({
        mode: snapshot.mode,
        checkOriginalYear: snapshot.checkOriginalYear,
        baseListIds: settings.baseListIds,
        playlists: selectedPlaylists,
        playerCount: snapshot.lobbyPlayers.length,
        targetCards: settings.targetCards,
        onProgress: setBusy,
      });
      send({
        type: "START_GAME",
        deck,
        startCards,
        settings: {
          targetCards: settings.targetCards,
          startTokens: settings.startTokens,
          finishRound: settings.finishRound,
          sequentialChallenge: true,
          testMode: false,
        },
      });
    } catch (e) {
      setStartError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="setup lobby">
      <div className="lobby-hero panel">
        <div className="lobby-code-block">
          <span className="muted">{t("room.codeLabel")}</span>
          <div className="room-code-big">{snapshot.roomCode}</div>
          {isHost && (
            <div className="actions">
              <button type="button" className="secondary" onClick={copyJoinLink}>
                {copied ? t("room.linkCopied") : t("room.copyLink")}
              </button>
              <a className="button-link secondary" href={tvUrl} target="_blank" rel="noreferrer">
                {t("room.openTv")}
              </a>
            </div>
          )}
        </div>
        <QrCode value={joinUrl} size={180} label={joinUrl} />
      </div>

      {startError && (
        <div className="notice" role="alert">
          <span>{startError}</span>
          <button type="button" className="ghost" onClick={() => setStartError(null)}>
            ✕
          </button>
        </div>
      )}

      {isHost && snapshot.mode === "spotify" && (
        <section className="panel">
          <h2>{t("setup.player.heading")}</h2>
          {!loggedIn ? (
            <div className="row">
              <span className="muted">{t("setup.errors.needSpotify")}</span>
              <button type="button" className="secondary" onClick={onOpenSettings}>
                {t("setup.openSettings")}
              </button>
            </div>
          ) : (
            <NowPlaying
              status={playerStatus}
              playing={playing}
              progress={progress}
              output={output}
              onToggle={onTogglePlay}
              onRestart={onRestartPlay}
              onVolume={onVolume}
            />
          )}
        </section>
      )}

      {isHost && (
        <section className="panel">
          <h2>{t("room.hostOptionsTitle")}</h2>
          <label className="check">
            <input
              type="checkbox"
              checked={snapshot.hostParticipates}
              onChange={(e) =>
                send({
                  type: "SET_HOST_PARTICIPATION",
                  participates: e.target.checked,
                  name: hostName,
                })
              }
            />
            {t("room.hostParticipates")}
          </label>
          {snapshot.hostParticipates && (
            <div className="row">
              <input
                type="text"
                value={hostName}
                maxLength={24}
                onChange={(e) => setHostName(e.target.value)}
                onBlur={() =>
                  send({
                    type: "SET_HOST_PARTICIPATION",
                    participates: true,
                    name: hostName,
                  })
                }
                aria-label={t("room.hostNameLabel")}
              />
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  send({
                    type: "SET_HOST_PARTICIPATION",
                    participates: true,
                    name: hostName,
                  })
                }
              >
                {t("room.updateName")}
              </button>
            </div>
          )}
        </section>
      )}

      <section className="panel">
        <h2>{t("room.playersJoined", { count: snapshot.lobbyPlayers.length })}</h2>
        {snapshot.lobbyPlayers.length === 0 ? (
          <p className="muted">{t("room.waitingForPlayers")}</p>
        ) : (
          <ul className="lobby-players">
            {snapshot.lobbyPlayers.map((p) => (
              <li
                key={p.id}
                className={p.id === snapshot.viewer.playerId ? "me" : ""}
                style={{ "--c": playerColor(p.id) } as CSSProperties}
              >
                <span className={`dot${p.connected ? "" : " offline"}`} />
                <span className="name">{p.name}</span>
                {p.isHost && <span className="badge">{t("room.hostBadge")}</span>}
                {p.id === snapshot.viewer.playerId && (
                  <span className="badge me">{t("room.youBadge")}</span>
                )}
                {!p.connected && <span className="muted">({t("room.offlineShort")})</span>}
                {isHost && !p.isHost && (
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => send({ type: "REMOVE_LOBBY_PLAYER", playerId: p.id })}
                    aria-label={t("setup.players.remove", { name: p.name })}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {isHost ? (
        <div className="actions center">
          <button
            type="button"
            className="primary big"
            disabled={!!busy || snapshot.lobbyPlayers.length < 2}
            onClick={startGame}
          >
            {busy ??
              (snapshot.lobbyPlayers.length < 2
                ? t("room.needTwoPlayers")
                : t("room.startGame", { count: snapshot.lobbyPlayers.length }))}
          </button>
        </div>
      ) : (
        <div className="panel waiting-panel">
          <p>{t("room.waitingHostStart")}</p>
        </div>
      )}
    </div>
  );
}

function MultiplayerStage({
  game,
  isHost,
  myPlayerId,
  drawError,
  onRetryDraw,
  playerStatus,
  playing,
  progress,
  output,
  onTogglePlay,
  onRestartPlay,
  onVolume,
  sendAction,
  sendMessage,
  onLeave,
  onCloseRoom,
}: {
  game: PublicGameView;
  isHost: boolean;
  myPlayerId: number | null;
  drawError: string | null;
  onRetryDraw: () => void;
  playerStatus: ReturnType<typeof useSpotifyPlayer>["status"];
  playing: boolean;
  progress: ReturnType<typeof useSpotifyPlayer>["progress"];
  output?: ReturnType<typeof useOutputControl>;
  onTogglePlay: () => void;
  onRestartPlay: () => void;
  onVolume: (v: number) => void;
  sendAction: (action: Action) => void;
  sendMessage: (msg: ClientMessage) => boolean;
  onLeave: () => void;
  onCloseRoom: () => void;
}) {
  const { t } = useTranslation();
  const active = activePlayer(game);
  const challengerId = currentChallengerId(game);
  const isMyPlacingTurn = game.phase === "placing" && myPlayerId === active.id;
  const isMyChallengeTurn = game.phase === "challenge" && myPlayerId === challengerId;
  const [challengeSlot, setChallengeSlot] = useState<number | null>(null);

  useEffect(() => {
    setChallengeSlot(null);
  }, [game.phase, challengerId, game.turnIndex]);

  // Keyboard shortcuts for active player during placing phase.
  useEffect(() => {
    if (!isMyPlacingTurn || !game.turn) return;
    const max = active.timeline.length;
    const current = game.turn.slot;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      if (e.key === "ArrowLeft")
        sendAction({
          type: "SELECT_SLOT",
          slot: current === null ? max : Math.max(0, current - 1),
        });
      else if (e.key === "ArrowRight")
        sendAction({
          type: "SELECT_SLOT",
          slot: current === null ? 0 : Math.min(max, current + 1),
        });
      else if (e.key === "Enter" && current !== null) sendAction({ type: "LOCK_SLOT" });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMyPlacingTurn, game.turn?.slot, active.timeline.length, sendAction]);

  if (game.phase === "ready") {
    return (
      <>
        <Standings state={game} title={t("game.ready.title")} detailed />
        <div className="actions center">
          {isHost ? (
            <button
              type="button"
              className="primary big"
              onClick={() => sendAction({ type: "BEGIN_ROUND" })}
            >
              {t("game.ready.start", { name: active.name })}
            </button>
          ) : (
            <p className="muted">{t("room.waitingHost")}</p>
          )}
        </div>
      </>
    );
  }

  if (game.phase === "loading") {
    return (
      <div className="loading">
        {isHost && drawError ? (
          <>
            <p className="error">{drawError}</p>
            <div className="actions center">
              <button type="button" className="primary" onClick={onRetryDraw}>
                {t("game.retry")}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="spinner" />
            <p>{t("game.loading", { name: active.name })}</p>
          </>
        )}
      </div>
    );
  }

  if ((game.phase === "placing" || game.phase === "challenge") && game.turn) {
    const turn = game.turn;
    const markers: Record<number, SlotMarker[]> = {};
    const addMarker = (slot: number | null, marker: SlotMarker) => {
      if (slot !== null) (markers[slot] ??= []).push(marker);
    };
    addMarker(turn.slot, { label: active.name, color: playerColor(active.id) });
    for (const c of turn.challenges) {
      const name = game.players.find((p) => p.id === c.playerId)?.name ?? "";
      addMarker(c.slot, { label: name, color: playerColor(c.playerId) });
    }
    if (isMyChallengeTurn && challengeSlot !== null) {
      const me = game.players.find((p) => p.id === myPlayerId);
      if (me) addMarker(challengeSlot, { label: me.name, color: playerColor(me.id) });
    }

    const disabledSlots = [turn.slot, ...turn.challenges.map((c) => c.slot)].filter(
      (s): s is number => s !== null,
    );
    const currentChallenger =
      challengerId !== null ? (game.players.find((p) => p.id === challengerId) ?? null) : null;

    return (
      <>
        <div className="turn-header">
          <span className="turn-name">
            {isMyPlacingTurn
              ? t("room.yourTurn")
              : isMyChallengeTurn
                ? t("room.yourChallengeTurn")
                : active.name}
          </span>
          <span className="turn-sub">
            {game.phase === "challenge" ? t("game.turn.locked") : t("game.turn.active")} ·{" "}
            {t("game.turn.stats", {
              cards: active.timeline.length,
              target: game.settings.targetCards,
              tokens: active.tokens,
            })}
            {(active.pebbles ?? 0) > 0 &&
              ` · ${t("game.turn.pebbles", { pebbles: active.pebbles })}`}
          </span>
        </div>

        <NowPlaying
          status={playerStatus}
          playing={playing}
          progress={progress}
          output={output}
          readOnly={!isHost}
          onToggle={onTogglePlay}
          onRestart={onRestartPlay}
          onVolume={onVolume}
        />

        {game.phase === "placing" ? (
          isMyPlacingTurn ? (
            <>
              <p className="hint">{t("game.hint")}</p>
              <Timeline
                cards={active.timeline}
                selectedSlot={turn.slot}
                markers={markers}
                onSelect={(slot) => sendAction({ type: "SELECT_SLOT", slot })}
              />
              <div className="actions">
                <button
                  type="button"
                  className="primary big"
                  disabled={turn.slot === null}
                  onClick={() => sendAction({ type: "LOCK_SLOT" })}
                >
                  {t("game.lock")}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={active.tokens < 1}
                  onClick={() => sendAction({ type: "SKIP_CARD" })}
                  title={t("game.skipTitle")}
                >
                  {t("game.skip")}
                </button>
                {isHost && (
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => sendAction({ type: "REDRAW" })}
                  >
                    {t("game.fetchNew")}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="turn-banner waiting">
                {t("room.playerThinking", { name: active.name })}
              </div>
              <Timeline cards={active.timeline} markers={markers} />
              {isHost && (
                <div className="actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => sendAction({ type: "REDRAW" })}
                  >
                    {t("game.fetchNew")}
                  </button>
                </div>
              )}
            </>
          )
        ) : (
          <>
            <div className="challengers">
              {turn.challenges.map((c) => {
                const p = game.players.find((x) => x.id === c.playerId);
                if (!p) return null;
                return (
                  <span
                    key={p.id}
                    className="chip set"
                    style={{ "--c": playerColor(p.id) } as CSSProperties}
                  >
                    {p.name} {t("room.challengedBadge")}
                  </span>
                );
              })}
              {turn.challengeQueue.map((pid, idx) => {
                const p = game.players.find((x) => x.id === pid);
                if (!p) return null;
                return (
                  <span
                    key={p.id}
                    className={`chip${idx === 0 ? " picking" : ""}`}
                    style={{ "--c": playerColor(p.id) } as CSSProperties}
                  >
                    {p.name} · {p.tokens} 🪙{" "}
                    {idx === 0 ? t("room.decidingBadge") : t("room.queuedBadge")}
                  </span>
                );
              })}
            </div>

            {isMyChallengeTurn ? (
              <>
                <div className="turn-banner your-turn">{t("room.yourChallengePrompt")}</div>
                <Timeline
                  cards={active.timeline}
                  selectedSlot={challengeSlot}
                  markers={markers}
                  disabledSlots={disabledSlots}
                  onSelect={(slot) => setChallengeSlot(slot)}
                />
                <div className="actions">
                  <button
                    type="button"
                    className="primary big"
                    disabled={challengeSlot === null}
                    onClick={() => {
                      if (challengeSlot !== null && myPlayerId !== null) {
                        sendAction({
                          type: "SET_CHALLENGE",
                          playerId: myPlayerId,
                          slot: challengeSlot,
                        });
                      }
                    }}
                  >
                    {t("room.challengeButton")}
                  </button>
                  <button
                    type="button"
                    className="secondary big"
                    onClick={() => {
                      if (myPlayerId !== null) {
                        sendAction({ type: "PASS_CHALLENGE", playerId: myPlayerId });
                      }
                    }}
                  >
                    {t("room.passChallengeButton")}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="turn-banner waiting">
                  {t("room.waitingChallenger", {
                    name: currentChallenger?.name ?? "",
                  })}
                </div>
                <Timeline cards={active.timeline} markers={markers} />
              </>
            )}

            {isHost && turn.challengeQueue.length > 0 && (
              <div className="actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => sendAction({ type: "SKIP_CHALLENGER" })}
                >
                  {t("room.skipChallenger", { name: currentChallenger?.name ?? "" })}
                </button>
              </div>
            )}
          </>
        )}
      </>
    );
  }

  if (game.phase === "reveal" && game.turn && game.turn.card) {
    const turn = game.turn;
    const outcome = computeOutcome(game)!;
    const winner = game.players.find((p) => p.id === outcome.winnerId);
    const card = { ...turn.card!, year: outcome.year };

    const markers: Record<number, SlotMarker[]> = {
      [turn.slot!]: [
        {
          label: t(outcome.activeCorrect ? "game.marker.correct" : "game.marker.wrong", {
            name: active.name,
          }),
          color: playerColor(active.id),
        },
      ],
    };
    for (const c of outcome.challengeResults) {
      const name = game.players.find((p) => p.id === c.playerId)?.name ?? "";
      (markers[c.slot] ??= []).push({
        label: t(c.correct ? "game.marker.correct" : "game.marker.wrong", { name }),
        color: playerColor(c.playerId),
      });
    }

    const preview = previewNextAdvance(game);
    const nextLabel = preview
      ? preview.phase === "finished"
        ? t("game.next.finalResult")
        : preview.phase === "standings"
          ? t("game.next.roundDone", { round: game.round })
          : t("game.next.player", { name: preview.players[preview.turnIndex].name })
      : t("game.reveal");

    return (
      <>
        <div className="reveal">
          <CardFace card={card} />
          <div className="reveal-info">
            <div
              className={`verdict ${winner ? (outcome.activeCorrect ? "ok" : "stolen") : "miss"}`}
            >
              {outcome.activeCorrect
                ? t("game.outcome.correct", { name: active.name })
                : winner
                  ? t("game.outcome.stolen", { active: active.name, winner: winner.name })
                  : t("game.outcome.nobody", { name: active.name })}
            </div>
            {turn.card!.spotifyYear && (
              <p className="note">
                {t("game.originalYear", {
                  year: turn.card!.year,
                  spotifyYear: turn.card!.spotifyYear,
                })}
              </p>
            )}
            {isHost ? (
              <>
                <div className="guesses">
                  <label>
                    <input
                      type="checkbox"
                      checked={turn.titleOk}
                      onChange={() => sendAction({ type: "TOGGLE_GUESS", field: "title" })}
                    />
                    {t("game.bonus.title")}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={turn.artistOk}
                      onChange={() => sendAction({ type: "TOGGLE_GUESS", field: "artist" })}
                    />
                    {t("game.bonus.artist")}
                  </label>
                  <span
                    className={`bonus${outcome.tokenEarned || outcome.pebbleEarned ? " on" : ""}`}
                  >
                    {outcome.tokenEarned
                      ? t("game.bonus.single", { name: active.name })
                      : outcome.pebbleEarned
                        ? t("game.bonus.pebble", { name: active.name })
                        : t("game.bonus.both")}
                  </span>
                </div>
                <HostYearEditor
                  key={`${game.round}-${game.turnIndex}-${turn.card!.year}`}
                  baseYear={turn.card!.year}
                  currentYear={turn.yearOverride ?? turn.card!.year}
                  onSetYear={(year) => sendAction({ type: "SET_YEAR", year })}
                />
              </>
            ) : (
              <div className="guesses">
                <span
                  className={`bonus${outcome.tokenEarned || outcome.pebbleEarned ? " on" : ""}`}
                >
                  {outcome.tokenEarned
                    ? t("game.bonus.single", { name: active.name })
                    : outcome.pebbleEarned
                      ? t("game.bonus.pebble", { name: active.name })
                      : t("game.bonus.both")}
                </span>
              </div>
            )}
          </div>
        </div>

        <Timeline
          cards={active.timeline}
          markers={markers}
          correctRange={validSlotRange(active.timeline, outcome.year)}
        />

        <div className="actions">
          {isHost ? (
            <button
              type="button"
              className="primary big"
              onClick={() => sendAction({ type: "ADVANCE" })}
            >
              {nextLabel}
            </button>
          ) : (
            <p className="muted">{t("room.waitingHost")}</p>
          )}
        </div>
      </>
    );
  }

  if (game.phase === "standings") {
    return (
      <>
        <Standings
          state={game}
          title={t("game.standingsTitle", { round: game.round })}
          showRound={game.round}
        />
        <div className="actions center">
          {isHost ? (
            <button
              type="button"
              className="primary big"
              onClick={() => sendAction({ type: "BEGIN_ROUND" })}
            >
              {t("game.nextRound", { name: active.name })}
            </button>
          ) : (
            <p className="muted">{t("room.waitingHost")}</p>
          )}
        </div>
      </>
    );
  }

  // finished
  return (
    <>
      <WinnerBanner state={game} />
      <Standings state={game} title={t("game.finalResult")} detailed />
      <div className="actions center">
        {isHost ? (
          <>
            <button
              type="button"
              className="primary big"
              onClick={() => sendMessage({ type: "RETURN_TO_LOBBY" })}
            >
              {t("room.returnToLobby")}
            </button>
            <button type="button" className="secondary" onClick={onCloseRoom}>
              {t("room.closeRoom")}
            </button>
          </>
        ) : (
          <button type="button" className="primary big" onClick={onLeave}>
            {t("room.backToStart")}
          </button>
        )}
      </div>
    </>
  );
}

function HostYearEditor({
  baseYear,
  currentYear,
  onSetYear,
}: {
  baseYear: number;
  currentYear: number;
  onSetYear: (year: number | undefined) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(String(currentYear));
  return (
    <details className="year-fix">
      <summary>{t("game.fixYear.toggle")}</summary>
      <input
        type="text"
        inputMode="numeric"
        value={text}
        aria-label={t("game.fixYear.label")}
        onChange={(e) => {
          setText(e.target.value);
          if (/^\d{4}$/.test(e.target.value)) {
            onSetYear(Number(e.target.value));
          }
        }}
      />
      <button
        type="button"
        className="ghost"
        onClick={() => {
          setText(String(baseYear));
          onSetYear(undefined);
        }}
      >
        {t("game.fixYear.reset")}
      </button>
    </details>
  );
}
