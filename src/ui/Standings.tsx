import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { PublicGameView } from "../game/publicView";
import type { GameState } from "../game/reducer";
import type { Player } from "../game/types";
import { playerColor } from "./colors";

const tokens = (n: number) => (n > 0 ? "🪙".repeat(n) : "–");

function ranked(players: Player[]): Player[] {
  return [...players].sort(
    (a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens || a.id - b.id,
  );
}

/** Compact standings board on the side of the game screen. */
export function Scoreboard({
  state,
  connectedPlayerIds,
}: {
  state: GameState | PublicGameView;
  connectedPlayerIds?: number[];
}) {
  const { t } = useTranslation();
  const active = state.phase === "finished" ? -1 : state.players[state.turnIndex].id;
  const connected = connectedPlayerIds ? new Set(connectedPlayerIds) : null;
  return (
    <aside className="scoreboard">
      <h3>{t("standings.title")}</h3>
      <ul>
        {state.players.map((p) => {
          const offline = connected !== null && !connected.has(p.id);
          return (
            <li
              key={p.id}
              className={`${p.id === active ? "active" : ""}${offline ? " offline" : ""}`}
              style={{ "--c": playerColor(p.id) } as CSSProperties}
            >
              <span className="dot" />
              <span className="name">
                {p.name}
                {offline ? ` (${t("room.offlineShort")})` : ""}
              </span>
              <span className="count">
                {p.timeline.length}/{state.settings.targetCards}
              </span>
              <span className="tokens" title={t("standings.tokens")}>
                {tokens(p.tokens)}
              </span>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

interface StandingsProps {
  state: GameState | PublicGameView;
  title: string;
  /** Show round results per player. */
  showRound?: number;
  /** Timeline chips show the track title in addition to the year. */
  detailed?: boolean;
}

/** Full standings view: rankings, progress, tokens, and players' timelines. */
export function Standings({ state, title, showRound, detailed }: StandingsProps) {
  const { t } = useTranslation();
  const target = state.settings.targetCards;
  const winners = new Set(state.winners);

  return (
    <section className="standings">
      <h2>{title}</h2>
      <ol>
        {ranked(state.players).map((p, rank) => {
          const result =
            showRound === undefined
              ? undefined
              : state.results.find((r) => r.round === showRound && r.playerId === p.id);
          const winner =
            result?.winnerId !== null && result?.winnerId !== undefined
              ? state.players.find((x) => x.id === result.winnerId)
              : undefined;
          return (
            <li
              key={p.id}
              className={winners.has(p.id) ? "winner" : ""}
              style={{ "--c": playerColor(p.id) } as CSSProperties}
            >
              <span className="rank">{winners.has(p.id) ? "🏆" : rank + 1}</span>
              <div className="who">
                <div className="who-head">
                  <span className="name">{p.name}</span>
                  <span className="count">
                    {t("standings.cards", { current: p.timeline.length, target })}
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
                <div className={`last ${result.activeCorrect ? "ok" : winner ? "stolen" : "miss"}`}>
                  <strong>
                    {result.activeCorrect
                      ? t("standings.correct")
                      : winner
                        ? t("standings.stolen", { name: winner.name })
                        : t("standings.wrong")}
                  </strong>
                  <span>
                    {result.card.title} ({result.card.year})
                  </span>
                  {result.tokenEarned && <span>{t("standings.bonus")}</span>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
