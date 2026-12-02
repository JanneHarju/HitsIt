import type { CSSProperties } from 'react';
import type { GameState } from '../game/reducer';
import type { Player } from '../game/types';
import { playerColor } from './colors';

const tokens = (n: number) => (n > 0 ? '🪙'.repeat(n) : '–');

function ranked(players: Player[]): Player[] {
  return [...players].sort((a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens || a.id - b.id);
}

/** Pieni tilannetaulu pelinäkymän reunassa. */
export function Scoreboard({ state }: { state: GameState }) {
  const active = state.phase === 'finished' ? -1 : state.players[state.turnIndex].id;
  return (
    <aside className="scoreboard">
      <h3>Tilanne</h3>
      <ul>
        {state.players.map((p) => (
          <li key={p.id} className={p.id === active ? 'active' : ''} style={{ '--c': playerColor(p.id) } as CSSProperties}>
            <span className="dot" />
            <span className="name">{p.name}</span>
            <span className="count">
              {p.timeline.length}/{state.settings.targetCards}
            </span>
            <span className="tokens" title="Tokenit">
              {tokens(p.tokens)}
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

interface StandingsProps {
  state: GameState;
  title: string;
  /** Näytetään kierroksen tulokset pelaajittain. */
  showRound?: number;
  /** Aikajanan chipeissä näytetään vuoden lisäksi kappaleen nimi. */
  detailed?: boolean;
}

/** Koko tilannenäkymä: sijoitukset, edistyminen, tokenit ja pelaajien aikajanat. */
export function Standings({ state, title, showRound, detailed }: StandingsProps) {
  const target = state.settings.targetCards;
  const winners = new Set(state.winners);

  return (
    <section className="standings">
      <h2>{title}</h2>
      <ol>
        {ranked(state.players).map((p, rank) => {
          const result = showRound === undefined ? undefined : state.results.find((r) => r.round === showRound && r.playerId === p.id);
          const winner = result?.winnerId !== null && result?.winnerId !== undefined ? state.players.find((x) => x.id === result.winnerId) : undefined;
          return (
            <li key={p.id} className={winners.has(p.id) ? 'winner' : ''} style={{ '--c': playerColor(p.id) } as CSSProperties}>
              <span className="rank">{winners.has(p.id) ? '🏆' : rank + 1}</span>
              <div className="who">
                <div className="who-head">
                  <span className="name">{p.name}</span>
                  <span className="count">
                    {p.timeline.length} / {target} korttia
                  </span>
                  <span className="tokens">{tokens(p.tokens)}</span>
                </div>
                <div className="bar">
                  <div style={{ width: `${Math.min(100, (p.timeline.length / target) * 100)}%` }} />
                </div>
                <div className="years">
                  {p.timeline.map((c, i) => (
                    <span key={c.key + i} title={`${c.title} – ${c.artist}`}>
                      {detailed ? `${c.year} · ${c.title}` : c.year}
                    </span>
                  ))}
                </div>
              </div>
              {result && (
                <div className={`last ${result.activeCorrect ? 'ok' : winner ? 'stolen' : 'miss'}`}>
                  <strong>{result.activeCorrect ? '✓ Oikein' : winner ? `✗ ${winner.name} varasti` : '✗ Väärin'}</strong>
                  <span>
                    {result.card.title} ({result.card.year})
                  </span>
                  {result.tokenEarned && <span>+🪙 nimi ja esittäjä</span>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
