import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { useBlocker } from "react-router";
import {
  activePlayer,
  canChallenge,
  computeOutcome,
  gameReducer,
  type GameState,
} from "../game/reducer";
import { validSlotRange } from "../game/rules";
import type { Player } from "../game/types";
import type { Session } from "../session";
import logo from "../HtsIt-logo1.png";
import { playerColor } from "./colors";
import { ConfirmModal } from "./ConfirmModal";
import { NowPlaying } from "./NowPlaying";
import { Scoreboard, Standings } from "./Standings";
import { CardFace, Timeline, type SlotMarker } from "./Timeline";
import { useGame } from "./useGame";

interface Props {
  session: Session;
  onExit: () => void;
  onLeave?: () => void;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export function GameScreen({ session, onExit, onLeave }: Props) {
  const { t } = useTranslation();
  const game = useGame(session);
  const { state, send } = game;
  const active = activePlayer(state);
  const showBoard = ["placing", "challenge", "reveal"].includes(state.phase);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const exitingRef = useRef(false);

  const confirmExit = () => {
    exitingRef.current = true;
    onExit();
  };

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !exitingRef.current &&
      state.phase !== "finished" &&
      currentLocation.pathname !== nextLocation.pathname,
  );

  const exit = () => {
    if (state.phase === "finished") {
      confirmExit();
      return;
    }
    setConfirmDialog({
      title: t("game.endConfirmTitle"),
      message: t("game.endConfirm"),
      confirmLabel: t("game.end"),
      onConfirm: confirmExit,
    });
  };

  const requestRemovePlayer = (player: Player) => {
    const last = state.players.length === 2;
    setConfirmDialog({
      title: t("game.removeConfirmTitle"),
      message: last
        ? t("game.removeConfirmEnds", { name: player.name })
        : t("game.removeConfirm", { name: player.name }),
      confirmLabel: t("game.removePlayer"),
      onConfirm: () => send({ type: "REMOVE_PLAYER", playerId: player.id }),
    });
  };

  return (
    <div className="game" style={{ "--c": playerColor(active.id) } as CSSProperties}>
      <header className="topbar">
        <img className="brand-logo" src={logo} alt={t("app.name")} />
        {state.phase !== "finished" && (
          <span className="round">{t("game.round", { round: state.round })}</span>
        )}
        <span className="spacer" />
        {state.phase !== "finished" && (
          <RemovePlayer state={state} onRemove={requestRemovePlayer} />
        )}
        <button type="button" className="ghost" onClick={exit}>
          {t("game.end")}
        </button>
      </header>

      <div className={`layout${showBoard ? " with-board" : ""}`}>
        <main className="stage">
          {state.phase === "ready" && (
            <>
              <Standings state={state} title={t("game.ready.title")} detailed />
              <div className="actions center">
                <button
                  type="button"
                  className="primary big"
                  onClick={() => send({ type: "BEGIN_ROUND" })}
                >
                  {t("game.ready.start", { name: active.name })}
                </button>
              </div>
            </>
          )}

          {state.phase === "loading" && (
            <div className="loading">
              {game.drawError ? (
                <>
                  <p className="error">{game.drawError}</p>
                  <div className="actions center">
                    <button type="button" className="primary" onClick={game.retryDraw}>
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
          )}

          {(state.phase === "placing" || state.phase === "challenge") && state.turn && (
            <TurnView game={game} />
          )}

          {state.phase === "reveal" && state.turn && <RevealView game={game} />}

          {state.phase === "standings" && (
            <>
              <Standings
                state={state}
                title={t("game.standingsTitle", { round: state.round })}
                showRound={state.round}
              />
              <div className="actions center">
                <button
                  type="button"
                  className="primary big"
                  onClick={() => send({ type: "BEGIN_ROUND" })}
                >
                  {t("game.nextRound", { name: active.name })}
                </button>
              </div>
            </>
          )}

          {state.phase === "finished" && <FinishedView state={state} onExit={confirmExit} />}
        </main>
        {showBoard && <Scoreboard state={state} />}
      </div>

      {(() => {
        const leaveBlocked = confirmDialog === null && blocker.state === "blocked";
        return (
          <ConfirmModal
            open={confirmDialog !== null || leaveBlocked}
            title={leaveBlocked ? t("game.leaveConfirmTitle") : (confirmDialog?.title ?? "")}
            message={leaveBlocked ? t("game.leaveConfirm") : (confirmDialog?.message ?? "")}
            confirmLabel={
              leaveBlocked ? t("game.leaveConfirmButton") : (confirmDialog?.confirmLabel ?? "")
            }
            cancelLabel={t("common.cancel")}
            danger={!leaveBlocked}
            onConfirm={() => {
              if (leaveBlocked) {
                onLeave?.();
                blocker.proceed();
                return;
              }
              const action = confirmDialog?.onConfirm;
              setConfirmDialog(null);
              action?.();
            }}
            onCancel={() => {
              if (leaveBlocked) {
                blocker.reset();
                return;
              }
              setConfirmDialog(null);
            }}
          />
        );
      })()}
    </div>
  );
}

type GameApi = ReturnType<typeof useGame>;

function RemovePlayer({
  state,
  onRemove,
}: {
  state: GameState;
  onRemove: (player: Player) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDetailsElement>(null);
  const remove = (player: Player) => {
    if (ref.current) ref.current.open = false;
    onRemove(player);
  };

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
              onClick={() => remove(p)}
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

function Notice({ game }: { game: GameApi }) {
  const { t } = useTranslation();
  if (!game.notice) return null;
  return (
    <div className="notice" role="alert">
      <span>{game.notice}</span>
      {game.state.phase === "placing" && (
        <button
          type="button"
          className="secondary"
          onClick={() => game.dispatch({ type: "REDRAW" })}
        >
          {t("game.fetchNew")}
        </button>
      )}
      <button type="button" className="ghost" onClick={game.dismissNotice}>
        ✕
      </button>
    </div>
  );
}

function TurnHeader({ state }: { state: GameState }) {
  const { t } = useTranslation();
  const active = activePlayer(state);
  return (
    <div className="turn-header">
      <span className="turn-name">{active.name}</span>
      <span className="turn-sub">
        {state.phase === "challenge" ? t("game.turn.locked") : t("game.turn.active")} ·{" "}
        {t("game.turn.stats", {
          cards: active.timeline.length,
          target: state.settings.targetCards,
          tokens: active.tokens,
        })}
      </span>
    </div>
  );
}

function TurnView({ game }: { game: GameApi }) {
  const { t } = useTranslation();
  const { state, dispatch, send } = game;
  const active = activePlayer(state);
  const turn = state.turn!;
  const challenging = state.phase === "challenge";
  const [picking, setPicking] = useState<number | null>(null);

  useEffect(() => setPicking(null), [state.phase, state.players.length]);

  // Arrow keys move the selection and Enter locks it in.
  useEffect(() => {
    if (state.phase !== "placing") return;
    const max = active.timeline.length;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      const current = turn.slot;
      if (e.key === "ArrowLeft")
        dispatch({ type: "SELECT_SLOT", slot: current === null ? max : Math.max(0, current - 1) });
      else if (e.key === "ArrowRight")
        dispatch({ type: "SELECT_SLOT", slot: current === null ? 0 : Math.min(max, current + 1) });
      else if (e.key === "Enter" && current !== null) dispatch({ type: "LOCK_SLOT" });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.phase, active.timeline.length, turn.slot, dispatch]);

  const markers: Record<number, SlotMarker[]> = {};
  const addMarker = (slot: number | null, marker: SlotMarker) => {
    if (slot !== null) (markers[slot] ??= []).push(marker);
  };
  addMarker(turn.slot, { label: active.name, color: playerColor(active.id) });
  for (const c of turn.challenges) {
    addMarker(c.slot, {
      label: state.players.find((p) => p.id === c.playerId)!.name,
      color: playerColor(c.playerId),
    });
  }

  const n = state.players.length;
  const challengers = [
    ...state.players.slice(state.turnIndex + 1),
    ...state.players.slice(0, state.turnIndex),
  ].filter((p) => canChallenge(state, p.id));
  const orderOf = (playerId: number) =>
    (state.players.findIndex((p) => p.id === playerId) - state.turnIndex + n) % n;
  const disabledSlots = [turn.slot, ...turn.challenges.map((c) => c.slot)].filter(
    (s): s is number => s !== null,
  );

  return (
    <>
      <TurnHeader state={state} />
      <NowPlaying
        status={game.playerStatus}
        playing={game.playing}
        progress={game.progress}
        output={game.output}
        onToggle={() => game.controls.toggle()}
        onRestart={() => game.controls.restart()}
        onVolume={game.controls.volume}
      />
      <Notice game={game} />

      {!challenging ? (
        <>
          <p className="hint">{t("game.hint")}</p>
          <Timeline
            cards={active.timeline}
            selectedSlot={turn.slot}
            markers={markers}
            onSelect={(slot) => dispatch({ type: "SELECT_SLOT", slot })}
          />
          <div className="actions">
            <button
              type="button"
              className="primary big"
              disabled={turn.slot === null}
              onClick={() => dispatch({ type: "LOCK_SLOT" })}
            >
              {t("game.lock")}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={active.tokens < 1}
              onClick={() => send({ type: "SKIP_CARD" })}
              title={t("game.skipTitle")}
            >
              {t("game.skip")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">{t("game.challengeHelp", { name: active.name })}</p>
          <div className="challengers">
            {challengers.map((p) => {
              const existing = turn.challenges.find((c) => c.playerId === p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`chip${picking === p.id ? " picking" : ""}${existing ? " set" : ""}`}
                  style={{ "--c": playerColor(p.id) } as CSSProperties}
                  onClick={() => {
                    if (existing) dispatch({ type: "CLEAR_CHALLENGE", playerId: p.id });
                    setPicking(existing ? null : picking === p.id ? null : p.id);
                  }}
                >
                  <span className="order">{orderOf(p.id)}.</span> {p.name} · {p.tokens} 🪙{" "}
                  {existing
                    ? t("game.challenger.challenging")
                    : picking === p.id
                      ? t("game.challenger.pickSpot")
                      : ""}
                </button>
              );
            })}
          </div>
          <Timeline
            cards={active.timeline}
            markers={markers}
            disabledSlots={
              picking === null
                ? active.timeline.map((_, i) => i).concat(active.timeline.length)
                : disabledSlots
            }
            onSelect={(slot) => {
              if (picking === null) return;
              dispatch({ type: "SET_CHALLENGE", playerId: picking, slot });
              setPicking(null);
            }}
          />
          <div className="actions">
            <button
              type="button"
              className="primary big"
              onClick={() => dispatch({ type: "REVEAL" })}
            >
              {turn.challenges.length ? t("game.reveal") : t("game.revealNoChallenge")}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => dispatch({ type: "UNLOCK_SLOT" })}
            >
              {t("game.unlock")}
            </button>
          </div>
        </>
      )}
    </>
  );
}

function YearEditor({ game }: { game: GameApi }) {
  const { t } = useTranslation();
  const turn = game.state.turn!;
  const [text, setText] = useState(String(turn.yearOverride ?? turn.card.year));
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
          if (/^\d{4}$/.test(e.target.value))
            game.dispatch({ type: "SET_YEAR", year: Number(e.target.value) });
        }}
      />
      <button
        type="button"
        className="ghost"
        onClick={() => {
          setText(String(turn.card.year));
          game.dispatch({ type: "SET_YEAR", year: undefined });
        }}
      >
        {t("game.fixYear.reset")}
      </button>
    </details>
  );
}

function RevealView({ game }: { game: GameApi }) {
  const { t } = useTranslation();
  const { state, dispatch, send } = game;
  const active = activePlayer(state);
  const turn = state.turn!;
  const outcome = computeOutcome(state)!;
  const winner = state.players.find((p) => p.id === outcome.winnerId);
  const card = { ...turn.card, year: outcome.year };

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
    const name = state.players.find((p) => p.id === c.playerId)!.name;
    (markers[c.slot] ??= []).push({
      label: t(c.correct ? "game.marker.correct" : "game.marker.wrong", { name }),
      color: playerColor(c.playerId),
    });
  }

  const preview = gameReducer(state, { type: "ADVANCE" });
  const nextLabel =
    preview.phase === "finished"
      ? t("game.next.finalResult")
      : preview.phase === "standings"
        ? t("game.next.roundDone", { round: state.round })
        : t("game.next.player", { name: preview.players[preview.turnIndex].name });

  return (
    <>
      <div className="reveal">
        <CardFace card={card} />
        <div className="reveal-info">
          <div className={`verdict ${winner ? (outcome.activeCorrect ? "ok" : "stolen") : "miss"}`}>
            {outcome.activeCorrect
              ? t("game.outcome.correct", { name: active.name })
              : winner
                ? t("game.outcome.stolen", { active: active.name, winner: winner.name })
                : t("game.outcome.nobody", { name: active.name })}
          </div>
          {turn.card.spotifyYear && (
            <p className="note">
              {t("game.originalYear", { year: turn.card.year, spotifyYear: turn.card.spotifyYear })}
            </p>
          )}
          <div className="guesses">
            <label>
              <input
                type="checkbox"
                checked={turn.titleOk}
                onChange={() => dispatch({ type: "TOGGLE_GUESS", field: "title" })}
              />
              {t("game.bonus.title")}
            </label>
            <label>
              <input
                type="checkbox"
                checked={turn.artistOk}
                onChange={() => dispatch({ type: "TOGGLE_GUESS", field: "artist" })}
              />
              {t("game.bonus.artist")}
            </label>
            <span className={`bonus${outcome.tokenEarned ? " on" : ""}`}>
              {outcome.tokenEarned
                ? t("game.bonus.single", { name: active.name })
                : t("game.bonus.both")}
            </span>
          </div>
          <YearEditor game={game} />
        </div>
      </div>

      <Timeline
        cards={active.timeline}
        markers={markers}
        correctRange={validSlotRange(active.timeline, outcome.year)}
      />

      <div className="actions">
        <button type="button" className="primary big" onClick={() => send({ type: "ADVANCE" })}>
          {nextLabel}
        </button>
      </div>
    </>
  );
}

function FinishedView({ state, onExit }: { state: GameState; onExit: () => void }) {
  const { t } = useTranslation();
  const names = state.players.filter((p) => state.winners.includes(p.id)).map((p) => p.name);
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
      <Standings state={state} title={t("game.finalResult")} detailed />
      <div className="actions center">
        <button type="button" className="primary big" onClick={onExit}>
          {t("game.newGame")}
        </button>
      </div>
    </>
  );
}
