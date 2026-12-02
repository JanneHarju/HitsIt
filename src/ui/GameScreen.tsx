import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { activePlayer, canChallenge, computeOutcome, gameReducer, type GameState } from '../game/reducer';
import { validSlotRange } from '../game/rules';
import type { Player } from '../game/types';
import type { Session } from '../session';
import { playerColor } from './colors';
import { NowPlaying } from './NowPlaying';
import { Scoreboard, Standings } from './Standings';
import { CardFace, Timeline, type SlotMarker } from './Timeline';
import { useGame } from './useGame';

interface Props {
  session: Session;
  onExit: () => void;
}

export function GameScreen({ session, onExit }: Props) {
  const game = useGame(session);
  const { state, send } = game;
  const active = activePlayer(state);
  const showBoard = ['placing', 'challenge', 'reveal'].includes(state.phase);

  const exit = () => {
    if (state.phase === 'finished' || window.confirm('Lopetetaanko peli? Keskeneräinen peli menetetään.')) onExit();
  };

  return (
    <div className="game" style={{ '--c': playerColor(active.id) } as CSSProperties}>
      <header className="topbar">
        <span className="brand">🎵 Hitser</span>
        {state.phase !== 'finished' && <span className="round">Kierros {state.round}</span>}
        <span className="spacer" />
        {state.phase !== 'finished' && <RemovePlayer state={state} onRemove={(id) => send({ type: 'REMOVE_PLAYER', playerId: id })} />}
        <button type="button" className="ghost" onClick={exit}>
          Lopeta peli
        </button>
      </header>

      <div className={`layout${showBoard ? ' with-board' : ''}`}>
        <main className="stage">
          {state.phase === 'ready' && (
            <>
              <Standings state={state} title="Aloituskortit jaettu" detailed />
              <div className="actions center">
                <button type="button" className="primary big" onClick={() => send({ type: 'BEGIN_ROUND' })}>
                  Aloita peli – {active.name} ensin ▶
                </button>
              </div>
            </>
          )}

          {state.phase === 'loading' && (
            <div className="loading">
              {game.drawError ? (
                <>
                  <p className="error">{game.drawError}</p>
                  <div className="actions center">
                    <button type="button" className="primary" onClick={game.retryDraw}>
                      Yritä uudelleen
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="spinner" />
                  <p>Haetaan kappaletta pelaajalle {active.name}…</p>
                </>
              )}
            </div>
          )}

          {(state.phase === 'placing' || state.phase === 'challenge') && state.turn && (
            <TurnView game={game} />
          )}

          {state.phase === 'reveal' && state.turn && <RevealView game={game} />}

          {state.phase === 'standings' && (
            <>
              <Standings state={state} title={`Kierros ${state.round} päättyi – tilanne`} showRound={state.round} />
              <div className="actions center">
                <button type="button" className="primary big" onClick={() => send({ type: 'BEGIN_ROUND' })}>
                  Seuraava kierros – {active.name} aloittaa ▶
                </button>
              </div>
            </>
          )}

          {state.phase === 'finished' && <FinishedView state={state} onExit={onExit} />}
        </main>
        {showBoard && <Scoreboard state={state} />}
      </div>
    </div>
  );
}

type GameApi = ReturnType<typeof useGame>;

function RemovePlayer({ state, onRemove }: { state: GameState; onRemove: (playerId: number) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const remove = (player: Player) => {
    if (ref.current) ref.current.open = false;
    const last = state.players.length === 2;
    const message = last
      ? `Poistetaanko ${player.name}? Peli päättyy ja toinen pelaaja voittaa.`
      : `Poistetaanko ${player.name} pelistä? Hänen korttinsa ja kivensä poistuvat.`;
    if (window.confirm(message)) onRemove(player.id);
  };

  return (
    <details className="remove-player" ref={ref}>
      <summary>Poista pelaaja</summary>
      <ul>
        {state.players.map((p) => (
          <li key={p.id}>
            <button type="button" className="ghost" style={{ '--c': playerColor(p.id) } as CSSProperties} onClick={() => remove(p)}>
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
  if (!game.notice) return null;
  return (
    <div className="notice" role="alert">
      <span>{game.notice}</span>
      {game.state.phase === 'placing' && (
        <button type="button" className="secondary" onClick={() => game.dispatch({ type: 'REDRAW' })}>
          Hae uusi kappale
        </button>
      )}
      <button type="button" className="ghost" onClick={game.dismissNotice}>
        ✕
      </button>
    </div>
  );
}

function TurnHeader({ state }: { state: GameState }) {
  const active = activePlayer(state);
  return (
    <div className="turn-header">
      <span className="turn-name">{active.name}</span>
      <span className="turn-sub">
        {state.phase === 'challenge' ? 'on lukinnut valintansa' : 'vuorossa'} · {active.timeline.length}/{state.settings.targetCards} korttia ·{' '}
        {active.tokens} 🪙
      </span>
    </div>
  );
}

function TurnView({ game }: { game: GameApi }) {
  const { state, dispatch, send } = game;
  const active = activePlayer(state);
  const turn = state.turn!;
  const challenging = state.phase === 'challenge';
  const [picking, setPicking] = useState<number | null>(null);

  useEffect(() => setPicking(null), [state.phase, state.players.length]);

  // Nuolinäppäimet siirtävät valintaa ja Enter lukitsee sen.
  useEffect(() => {
    if (state.phase !== 'placing') return;
    const max = active.timeline.length;
    const onKey = (e: KeyboardEvent) => {
      const current = turn.slot;
      if (e.key === 'ArrowLeft') dispatch({ type: 'SELECT_SLOT', slot: current === null ? max : Math.max(0, current - 1) });
      else if (e.key === 'ArrowRight') dispatch({ type: 'SELECT_SLOT', slot: current === null ? 0 : Math.min(max, current + 1) });
      else if (e.key === 'Enter' && current !== null) dispatch({ type: 'LOCK_SLOT' });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.phase, active.timeline.length, turn.slot, dispatch]);

  const markers: Record<number, SlotMarker[]> = {};
  const addMarker = (slot: number | null, marker: SlotMarker) => {
    if (slot !== null) (markers[slot] ??= []).push(marker);
  };
  addMarker(turn.slot, { label: active.name, color: playerColor(active.id) });
  for (const c of turn.challenges) {
    addMarker(c.slot, { label: state.players.find((p) => p.id === c.playerId)!.name, color: playerColor(c.playerId) });
  }

  const n = state.players.length;
  const challengers = [...state.players.slice(state.turnIndex + 1), ...state.players.slice(0, state.turnIndex)].filter((p) =>
    canChallenge(state, p.id),
  );
  const orderOf = (playerId: number) => (state.players.findIndex((p) => p.id === playerId) - state.turnIndex + n) % n;
  const disabledSlots = [turn.slot, ...turn.challenges.map((c) => c.slot)].filter((s): s is number => s !== null);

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
          <p className="hint">Valitse aikajanalta paikka, johon kappale kuuluu (← → ja Enter toimivat myös).</p>
          <Timeline
            cards={active.timeline}
            selectedSlot={turn.slot}
            markers={markers}
            onSelect={(slot) => dispatch({ type: 'SELECT_SLOT', slot })}
          />
          <div className="actions">
            <button type="button" className="primary big" disabled={turn.slot === null} onClick={() => dispatch({ type: 'LOCK_SLOT' })}>
              Lukitse valinta
            </button>
            <button
              type="button"
              className="secondary"
              disabled={active.tokens < 1}
              onClick={() => send({ type: 'SKIP_CARD' })}
              title="Maksaa yhden kiven ja hakee uuden kappaleen"
            >
              Ohita kappale (−1 🪙)
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">
            Muut voivat haastaa käyttämällä kiven: valitse haastaja ja sitten eri paikka. Jos {active.name} on väärässä,
            kortin saa haastejärjestyksessä ensimmäinen oikein haastanut.
          </p>
          <div className="challengers">
            {challengers.map((p) => {
              const existing = turn.challenges.find((c) => c.playerId === p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`chip${picking === p.id ? ' picking' : ''}${existing ? ' set' : ''}`}
                  style={{ '--c': playerColor(p.id) } as CSSProperties}
                  onClick={() => {
                    if (existing) dispatch({ type: 'CLEAR_CHALLENGE', playerId: p.id });
                    setPicking(existing ? null : picking === p.id ? null : p.id);
                  }}
                >
                  <span className="order">{orderOf(p.id)}.</span> {p.name} · {p.tokens} 🪙 {existing ? '· haastaa (peru)' : picking === p.id ? '· valitse paikka' : ''}
                </button>
              );
            })}
          </div>
          <Timeline
            cards={active.timeline}
            markers={markers}
            disabledSlots={picking === null ? active.timeline.map((_, i) => i).concat(active.timeline.length) : disabledSlots}
            onSelect={(slot) => {
              if (picking === null) return;
              dispatch({ type: 'SET_CHALLENGE', playerId: picking, slot });
              setPicking(null);
            }}
          />
          <div className="actions">
            <button type="button" className="primary big" onClick={() => dispatch({ type: 'REVEAL' })}>
              {turn.challenges.length ? 'Paljasta vastaus' : 'Ei haastajia – paljasta vastaus'}
            </button>
            <button type="button" className="secondary" onClick={() => dispatch({ type: 'UNLOCK_SLOT' })}>
              ← Peru lukitus
            </button>
          </div>
        </>
      )}
    </>
  );
}

function YearEditor({ game }: { game: GameApi }) {
  const turn = game.state.turn!;
  const [text, setText] = useState(String(turn.yearOverride ?? turn.card.year));
  return (
    <details className="year-fix">
      <summary>Vuosi väärin? Korjaa</summary>
      <input
        type="text"
        inputMode="numeric"
        value={text}
        aria-label="Julkaisuvuosi"
        onChange={(e) => {
          setText(e.target.value);
          if (/^\d{4}$/.test(e.target.value)) game.dispatch({ type: 'SET_YEAR', year: Number(e.target.value) });
        }}
      />
      <button
        type="button"
        className="ghost"
        onClick={() => {
          setText(String(turn.card.year));
          game.dispatch({ type: 'SET_YEAR', year: undefined });
        }}
      >
        Palauta
      </button>
    </details>
  );
}

function RevealView({ game }: { game: GameApi }) {
  const { state, dispatch, send } = game;
  const active = activePlayer(state);
  const turn = state.turn!;
  const outcome = computeOutcome(state)!;
  const winner = state.players.find((p) => p.id === outcome.winnerId);
  const card = { ...turn.card, year: outcome.year };

  const markers: Record<number, SlotMarker[]> = {
    [turn.slot!]: [{ label: `${active.name} ${outcome.activeCorrect ? '✓' : '✗'}`, color: playerColor(active.id) }],
  };
  for (const c of outcome.challengeResults) {
    const name = state.players.find((p) => p.id === c.playerId)!.name;
    (markers[c.slot] ??= []).push({ label: `${name} ${c.correct ? '✓' : '✗'}`, color: playerColor(c.playerId) });
  }

  const preview = gameReducer(state, { type: 'ADVANCE' });
  const nextLabel =
    preview.phase === 'finished'
      ? 'Näytä lopputulos ▶'
      : preview.phase === 'standings'
        ? `Kierros ${state.round} valmis – näytä tilanne ▶`
        : `Seuraava pelaaja: ${preview.players[preview.turnIndex].name} ▶`;

  return (
    <>
      <div className="reveal">
        <CardFace card={card} />
        <div className="reveal-info">
          <div className={`verdict ${winner ? (outcome.activeCorrect ? 'ok' : 'stolen') : 'miss'}`}>
            {outcome.activeCorrect
              ? `Oikein! ${active.name} saa kortin.`
              : winner
                ? `${active.name} oli väärässä – ${winner.name} haastoi oikein ja saa kortin!`
                : `${active.name} oli väärässä. Kortti ei mene kenellekään.`}
          </div>
          {turn.card.spotifyYear && (
            <p className="note">Alkuperäinen julkaisuvuosi {turn.card.year} (Spotifyn albumi: {turn.card.spotifyYear}).</p>
          )}
          <div className="guesses">
            <label>
              <input type="checkbox" checked={turn.titleOk} onChange={() => dispatch({ type: 'TOGGLE_GUESS', field: 'title' })} />
              Kappaleen nimi oikein
            </label>
            <label>
              <input type="checkbox" checked={turn.artistOk} onChange={() => dispatch({ type: 'TOGGLE_GUESS', field: 'artist' })} />
              Esittäjä oikein
            </label>
            <span className={`bonus${outcome.tokenEarned ? ' on' : ''}`}>
              {outcome.tokenEarned ? `+1 🪙 ${active.name}lle` : 'Molemmat oikein → +1 🪙'}
            </span>
          </div>
          <YearEditor game={game} />
        </div>
      </div>

      <Timeline cards={active.timeline} markers={markers} correctRange={validSlotRange(active.timeline, outcome.year)} />

      <div className="actions">
        <button type="button" className="primary big" onClick={() => send({ type: 'ADVANCE' })}>
          {nextLabel}
        </button>
      </div>
    </>
  );
}

function FinishedView({ state, onExit }: { state: GameState; onExit: () => void }) {
  const names = state.players.filter((p) => state.winners.includes(p.id)).map((p) => p.name);
  return (
    <>
      <div className="winner-banner">
        <div className="trophy">🏆</div>
        <h1>{names.length > 1 ? `Tasapeli: ${names.join(' & ')}` : `${names[0]} voitti!`}</h1>
      </div>
      <Standings state={state} title="Lopputulos" detailed />
      <div className="actions center">
        <button type="button" className="primary big" onClick={onExit}>
          Uusi peli
        </button>
      </div>
    </>
  );
}
