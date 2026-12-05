import { useState, type CSSProperties, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { activePlayer, computeOutcome, currentChallengerId } from "../game/reducer";
import { validSlotRange } from "../game/rules";
import logo from "../HtsIt-logo1.png";
import { LanguageSwitcher } from "../i18n/LanguageSwitcher";
import { fetchRoomInfo, RoomApiError } from "../multiplayer/api";
import { isValidRoomCode, normalizeRoomCode, type RoomSnapshot } from "../multiplayer/protocol";
import { useRoomSocket } from "../multiplayer/useRoomSocket";
import { useWakeLock } from "../multiplayer/useWakeLock";
import { playerColor } from "./colors";
import { NowPlaying } from "./NowPlaying";
import { QrCode } from "./QrCode";
import { Scoreboard, Standings } from "./Standings";
import { CardFace, Timeline, type SlotMarker } from "./Timeline";

function TvCodeEntry() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalized = normalizeRoomCode(code);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isValidRoomCode(normalized)) {
      setError(t("join.errors.invalidCode"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await fetchRoomInfo(normalized);
      navigate(`/tv/${normalized}`);
    } catch (err) {
      if (err instanceof RoomApiError && err.code === "ROOM_NOT_FOUND") {
        setError(t("join.errors.notFound"));
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
      setBusy(false);
    }
  };

  return (
    <div className="setup join-page">
      <header className="setup-hero">
        <div className="setup-toolbar">
          <button type="button" className="ghost" onClick={() => navigate("/setup")}>
            {t("settingsPage.back")}
          </button>
          <LanguageSwitcher />
        </div>
        <h1>
          <img className="hero-logo" src={logo} alt={t("app.name")} />
        </h1>
        <p>{t("tv.entrySubtitle")}</p>
      </header>

      {error && (
        <div className="notice" role="alert">
          <span>{error}</span>
          <button type="button" className="ghost" onClick={() => setError(null)}>
            ✕
          </button>
        </div>
      )}

      <form className="panel" onSubmit={submit}>
        <h2>{t("tv.entryHeading")}</h2>
        <div className="join-fields">
          <label>
            {t("join.codeLabel")}
            <input
              type="text"
              className="code-input"
              value={code}
              onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
              maxLength={6}
              placeholder="K7M2PX"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
            />
          </label>
        </div>
        <div className="actions center">
          <button type="submit" className="primary big" disabled={busy}>
            {busy ? t("tv.connecting") : t("tv.open")}
          </button>
        </div>
      </form>
    </div>
  );
}

function TvRoomView({ roomCode }: { roomCode: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { snapshot, status, closedReason } = useRoomSocket({
    roomCode,
    role: "tv",
    enabled: true,
  });

  useWakeLock(true);

  const joinUrl = `${window.location.origin}/join/${roomCode}`;

  if (closedReason) {
    return (
      <div className="setup">
        <div className="panel">
          <h2>{t("room.closedTitle")}</h2>
          <p className="muted">{t("room.closedMessage")}</p>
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
        <p>{status === "error" ? t("tv.roomNotFound", { code: roomCode }) : t("tv.connecting")}</p>
      </div>
    );
  }

  const game = snapshot.game;
  const active = game ? activePlayer(game) : null;
  const themeColor = active ? playerColor(active.id) : "#ff4fa3";

  return (
    <div className="game tv-view" style={{ "--c": themeColor } as CSSProperties}>
      <header className="topbar">
        <img className="brand-logo" src={logo} alt={t("app.name")} />
        <span className="room-pill">{snapshot.roomCode}</span>
        {game && game.phase !== "finished" && (
          <span className="round">{t("game.round", { round: game.round })}</span>
        )}
        <span className="badge tv-badge">{t("tv.badge")}</span>
        {status === "reconnecting" && (
          <span className="conn-pill warn">{t("room.reconnecting")}</span>
        )}
        <span className="spacer" />
        <div className="tv-corner-qr" title={joinUrl}>
          <QrCode value={joinUrl} size={56} label={joinUrl} />
        </div>
      </header>

      {snapshot.status === "lobby" || !game ? (
        <div className="layout">
          <main className="stage tv-lobby">
            <div className="lobby-hero panel">
              <div className="lobby-code-block">
                <span className="muted">{t("room.codeLabel")}</span>
                <div className="room-code-big">{snapshot.roomCode}</div>
                <p className="muted">{t("tv.scanToJoin")}</p>
              </div>
              <QrCode value={joinUrl} size={220} label={joinUrl} />
            </div>
            <div className="panel">
              <h2>{t("room.playersJoined", { count: snapshot.lobbyPlayers.length })}</h2>
              <ul className="lobby-players">
                {snapshot.lobbyPlayers.map((p) => (
                  <li key={p.id} style={{ "--c": playerColor(p.id) } as CSSProperties}>
                    <span className="dot" />
                    <span className="name">{p.name}</span>
                    {p.isHost && <span className="badge">{t("room.hostBadge")}</span>}
                  </li>
                ))}
              </ul>
            </div>
          </main>
        </div>
      ) : (
        <TvPlayingStage snapshot={snapshot} />
      )}
    </div>
  );
}

function TvPlayingStage({ snapshot }: { snapshot: RoomSnapshot }) {
  const { t } = useTranslation();
  const game = snapshot.game!;
  const active = activePlayer(game);
  const showBoard = ["placing", "challenge", "reveal"].includes(game.phase);
  const challengerId = currentChallengerId(game);
  const challenger =
    challengerId !== null ? (game.players.find((p) => p.id === challengerId) ?? null) : null;

  const markers: Record<number, SlotMarker[]> = {};
  if (game.turn) {
    if (game.phase === "reveal" && game.turn.slot !== null) {
      const outcome = computeOutcome(game);
      if (outcome) {
        markers[game.turn.slot] = [
          {
            label: t(outcome.activeCorrect ? "game.marker.correct" : "game.marker.wrong", {
              name: active.name,
            }),
            color: playerColor(active.id),
          },
        ];
        for (const c of outcome.challengeResults) {
          const name = game.players.find((p) => p.id === c.playerId)?.name ?? "";
          (markers[c.slot] ??= []).push({
            label: t(c.correct ? "game.marker.correct" : "game.marker.wrong", { name }),
            color: playerColor(c.playerId),
          });
        }
      }
    } else {
      if (game.turn.slot !== null) {
        markers[game.turn.slot] = [{ label: active.name, color: playerColor(active.id) }];
      }
      for (const c of game.turn.challenges) {
        const name = game.players.find((p) => p.id === c.playerId)?.name ?? "";
        (markers[c.slot] ??= []).push({ label: name, color: playerColor(c.playerId) });
      }
    }
  }

  return (
    <div className={`layout${showBoard ? " with-board" : ""}`}>
      <main className="stage">
        {game.phase === "ready" && (
          <Standings state={game} title={t("game.ready.title")} detailed />
        )}

        {game.phase === "loading" && (
          <div className="loading">
            <div className="spinner" />
            <p>{t("game.loading", { name: active.name })}</p>
          </div>
        )}

        {(game.phase === "placing" || game.phase === "challenge") && game.turn && (
          <>
            <div className="turn-header">
              <span className="turn-name">
                {game.phase === "challenge" && challenger
                  ? t("tv.challengerTurn", { name: challenger.name })
                  : t("tv.listeningTurn", { name: active.name })}
              </span>
              <span className="turn-sub">
                {t("game.turn.stats", {
                  cards: active.timeline.length,
                  target: game.settings.targetCards,
                  tokens: active.tokens,
                })}
              </span>
            </div>
            <NowPlaying
              status={snapshot.playback.status}
              playing={snapshot.playback.playing}
              progress={snapshot.playback.progress}
              readOnly
            />
            {game.phase === "challenge" && (
              <div className="challengers tv-challengers">
                {game.turn.challenges.map((c) => {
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
                {challenger && (
                  <span
                    className="chip picking"
                    style={{ "--c": playerColor(challenger.id) } as CSSProperties}
                  >
                    {challenger.name} {t("room.decidingBadge")}
                  </span>
                )}
              </div>
            )}
            <Timeline cards={active.timeline} markers={markers} />
          </>
        )}

        {game.phase === "reveal" &&
          game.turn &&
          game.turn.card &&
          (() => {
            const outcome = computeOutcome(game)!;
            const winner = game.players.find((p) => p.id === outcome.winnerId);
            const card = { ...game.turn.card, year: outcome.year };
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
                    {game.turn.card.spotifyYear && (
                      <p className="note">
                        {t("game.originalYear", {
                          year: game.turn.card.year,
                          spotifyYear: game.turn.card.spotifyYear,
                        })}
                      </p>
                    )}
                  </div>
                </div>
                <Timeline
                  cards={active.timeline}
                  markers={markers}
                  correctRange={validSlotRange(active.timeline, outcome.year)}
                />
              </>
            );
          })()}

        {game.phase === "standings" && (
          <Standings
            state={game}
            title={t("game.standingsTitle", { round: game.round })}
            showRound={game.round}
          />
        )}

        {game.phase === "finished" &&
          (() => {
            const names = game.players
              .filter((p) => game.winners.includes(p.id))
              .map((p) => p.name);
            return (
              <>
                <div className="winner-banner">
                  <div className="trophy">🏆</div>
                  <h1>
                    {names.length > 1
                      ? t("game.win.tie", { names: names.join(" & ") })
                      : t("game.win.single", { name: names[0] })}
                  </h1>
                </div>
                <Standings state={game} title={t("game.finalResult")} detailed />
              </>
            );
          })()}
      </main>
      {showBoard && <Scoreboard state={game} connectedPlayerIds={snapshot.connectedPlayerIds} />}
    </div>
  );
}

export function TvScreen() {
  const params = useParams<{ code?: string }>();
  const code = params.code ? normalizeRoomCode(params.code) : "";
  if (code && isValidRoomCode(code)) {
    return <TvRoomView roomCode={code} />;
  }
  return <TvCodeEntry />;
}
