import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { drawCard } from '../game/deck';
import { gameReducer, type Action } from '../game/reducer';
import { createSessionResolver, saveSession, type Session } from '../session';
import { errorMessage as message, useOutputControl, useSpotifyPlayer } from './usePlayer';

/** Yhdistää pelilogiikan (reducer), kappaleiden haun ja Spotify-soiton. */
export function useGame(session: Session) {
  const { t } = useTranslation();
  const [state, dispatch] = useReducer(gameReducer, session.state);
  const resolver = useMemo(
    () => createSessionResolver(session.mode, session.checkOriginalYear),
    [session.mode, session.checkOriginalYear],
  );

  const [notice, setNotice] = useState<string | null>(null);
  const { player, status: playerStatus, playing, outputName, progress } = useSpotifyPlayer(session.mode === 'spotify', setNotice);
  const output = useOutputControl(player, outputName, setNotice);
  const [drawError, setDrawError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const playedKey = useRef<string | null>(null);

  // Kortin nosto: vuorossa olevalle pelaajalle haetaan seuraava soitettava kappale.
  useEffect(() => {
    if (state.phase !== 'loading') return;
    let cancelled = false;
    setDrawError(null);
    drawCard(state.deck, resolver)
      .then((draw) => {
        if (cancelled) return;
        dispatch(draw ? { type: 'CARD_DRAWN', card: draw.card, deck: draw.deck } : { type: 'DECK_EMPTY' });
      })
      .catch((e) => !cancelled && setDrawError(message(e)));
    return () => {
      cancelled = true;
    };
  }, [state.phase, retry]);

  // Kappale alkaa soida heti kun kortti on nostettu eli kun "seuraava pelaaja" on painettu.
  const card = state.turn?.card;
  useEffect(() => {
    if (state.phase !== 'placing' || !card?.uri || !player || playedKey.current === card.key) return;
    playedKey.current = card.key;
    setNotice(null);
    player.play(card.uri).catch((e) => setNotice(t('errors.useGame.playFailed', { message: message(e) })));
  }, [state.phase, card, player]);

  // Seuraava kappale haetaan taustalla valmiiksi, jotta vuoronvaihto on nopea.
  useEffect(() => {
    if (state.phase === 'placing' && state.deck[0]) resolver(state.deck[0]).catch(() => undefined);
  }, [state.phase, state.deck, resolver]);

  useEffect(() => {
    if (['ready', 'standings', 'finished'].includes(state.phase)) player?.pause().catch(() => undefined);
  }, [state.phase, player]);

  useEffect(() => {
    saveSession({ ...session, state });
  }, [session, state]);

  /** Kutsutaan napin painalluksessa: selain sallii äänen vasta käyttäjän toiminnon jälkeen. */
  const send = useCallback(
    (action: Action) => {
      player?.activate();
      dispatch(action);
    },
    [player],
  );

  return {
    state,
    dispatch,
    send,
    playerStatus,
    playing,
    progress,
    notice,
    dismissNotice: () => setNotice(null),
    output,
    drawError,
    retryDraw: () => setRetry((n) => n + 1),
    controls: {
      toggle: () => player?.togglePlay().catch((e) => setNotice(message(e))),
      restart: () => player?.restart().catch((e) => setNotice(message(e))),
      volume: (v: number) => player?.setVolume(v).catch(() => undefined),
    },
  };
}
