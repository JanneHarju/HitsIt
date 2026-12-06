import { describe, expect, it } from "vitest";
import { builtinCandidates } from "./builtinTracks";
import {
  candidateKey,
  deckSizeFor,
  drawCard,
  drawCards,
  mergeCandidates,
  normalizeText,
  sampleDeck,
  shuffle,
} from "./deck";
import { toPublicGameView } from "./publicView";
import {
  activePlayer,
  computeOutcome,
  createGame,
  currentChallengerId,
  gameReducer,
  tiebreakerReason,
  type Action,
  type GameState,
} from "./reducer";
import { createCardResolver } from "./resolver";
import { insertSorted, isSlotCorrect, validSlotRange } from "./rules";
import type { Candidate, Card, GameSettings } from "./types";

const card = (year: number, title = `Song ${year}`): Card => ({
  key: `${title}|x`,
  title,
  artist: "Artist",
  year,
});
const settings: GameSettings = { targetCards: 3, startTokens: 1, finishRound: true };

function run(state: GameState, ...actions: Action[]): GameState {
  return actions.reduce(gameReducer, state);
}

function newGame(
  names: string[],
  start: number[],
  overrides: Partial<GameSettings> = {},
): GameState {
  return createGame(
    names,
    { ...settings, ...overrides },
    [],
    start.map((y) => card(y)),
  );
}

/** Advances the turn to the placing phase with the given card. */
function withCard(state: GameState, c: Card): GameState {
  return run(state, { type: "BEGIN_ROUND" }, { type: "CARD_DRAWN", card: c, deck: [] });
}

describe("rules", () => {
  const timeline = [card(1970), card(1980), card(1980), card(1990)];

  it("laskee sallitun slottivälin ja hyväksyy samat vuodet molemmin puolin", () => {
    expect(validSlotRange(timeline, 1980)).toEqual([1, 3]);
    expect(validSlotRange(timeline, 1960)).toEqual([0, 0]);
    expect(validSlotRange(timeline, 2000)).toEqual([4, 4]);
    expect(validSlotRange(timeline, 1975)).toEqual([1, 1]);
  });

  it("tarkistaa sijoituksen", () => {
    expect(isSlotCorrect(timeline, 1, 1975)).toBe(true);
    expect(isSlotCorrect(timeline, 2, 1975)).toBe(false);
    expect(isSlotCorrect(timeline, 2, 1980)).toBe(true);
    expect(isSlotCorrect(timeline, 0, 1980)).toBe(false);
    expect(isSlotCorrect([], 0, 1999)).toBe(true);
  });

  it("lisää kortin järjestykseen", () => {
    expect(insertSorted(timeline, card(1985)).map((c) => c.year)).toEqual([
      1970, 1980, 1980, 1985, 1990,
    ]);
    expect(insertSorted(timeline, card(1950)).map((c) => c.year)[0]).toBe(1950);
  });
});

describe("peli", () => {
  it("jakaa jokaiselle aloituskortin ja tokenit", () => {
    const game = newGame(["A", "B"], [1980, 1990]);
    expect(game.players.map((p) => p.timeline.map((c) => c.year))).toEqual([[1980], [1990]]);
    expect(game.players.map((p) => p.tokens)).toEqual([1, 1]);
    expect(game.players.map((p) => p.pebbles)).toEqual([0, 0]);
    expect(game.phase).toBe("ready");
  });

  it("oikea sijoitus antaa kortin, väärä ei", () => {
    let game = withCard(newGame(["A", "B"], [1980, 1990], { startTokens: 0 }), card(1970));
    game = run(game, { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });
    expect(game.phase).toBe("reveal");
    game = run(game, { type: "ADVANCE" });
    expect(game.players[0].timeline.map((c) => c.year)).toEqual([1970, 1980]);
    expect(game.phase).toBe("loading");
    expect(game.turnIndex).toBe(1);

    game = run(
      game,
      { type: "CARD_DRAWN", card: card(1950), deck: [] },
      { type: "SELECT_SLOT", slot: 1 },
    );
    game = run(game, { type: "LOCK_SLOT" }, { type: "ADVANCE" });
    expect(game.players[1].timeline).toHaveLength(1);
    expect(game.results.map((r) => r.activeCorrect)).toEqual([true, false]);
  });

  it("kierroksen päätteeksi näytetään tilanne ja seuraava kierros alkaa ensimmäisestä pelaajasta", () => {
    let game = withCard(newGame(["A", "B"], [1980, 1990], { startTokens: 0 }), card(1970));
    game = run(game, { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" }, { type: "ADVANCE" });
    game = run(
      game,
      { type: "CARD_DRAWN", card: card(2000), deck: [] },
      { type: "SELECT_SLOT", slot: 1 },
    );
    game = run(game, { type: "LOCK_SLOT" }, { type: "ADVANCE" });
    expect(game.phase).toBe("standings");
    expect(game.turnIndex).toBe(0);
    expect(game.round).toBe(1);

    game = run(game, { type: "BEGIN_ROUND" });
    expect(game.phase).toBe("loading");
    expect(game.round).toBe(2);
  });

  it("ei hyväksy lukitusta ilman valittua paikkaa tai virheellistä slottia", () => {
    const game = withCard(newGame(["A", "B"], [1980, 1990]), card(1970));
    expect(run(game, { type: "LOCK_SLOT" }).phase).toBe("placing");
    expect(run(game, { type: "SELECT_SLOT", slot: 5 }).turn?.slot).toBeNull();
  });

  describe("tokenit", () => {
    it("kappaleen ja esittäjän arvaus antaa tokenin, vain toinen antaa pikkukiven", () => {
      const base = withCard(newGame(["A", "B"], [1980, 1990], { startTokens: 0 }), card(1970));
      const locked = run(base, { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });

      const both = run(
        locked,
        { type: "TOGGLE_GUESS", field: "title" },
        { type: "TOGGLE_GUESS", field: "artist" },
        { type: "ADVANCE" },
      );
      expect(both.players[0].tokens).toBe(1);
      expect(both.players[0].pebbles).toBe(0);
      expect(both.results[0]).toMatchObject({ tokenEarned: true, pebbleEarned: false });

      const onlyTitle = run(locked, { type: "TOGGLE_GUESS", field: "title" }, { type: "ADVANCE" });
      expect(onlyTitle.players[0].tokens).toBe(0);
      expect(onlyTitle.players[0].pebbles).toBe(1);
      expect(onlyTitle.results[0]).toMatchObject({ tokenEarned: false, pebbleEarned: true });

      const onlyArtist = run(
        locked,
        { type: "TOGGLE_GUESS", field: "artist" },
        { type: "ADVANCE" },
      );
      expect(onlyArtist.players[0].tokens).toBe(0);
      expect(onlyArtist.players[0].pebbles).toBe(1);
      expect(onlyArtist.results[0]).toMatchObject({ tokenEarned: false, pebbleEarned: true });

      const neither = run(locked, { type: "ADVANCE" });
      expect(neither.players[0].tokens).toBe(0);
      expect(neither.players[0].pebbles).toBe(0);
      expect(neither.results[0]).toMatchObject({ tokenEarned: false, pebbleEarned: false });
    });

    it("tokenit rajoittuvat viiteen", () => {
      let game = newGame(["A", "B"], [1980, 1990], { startTokens: 5 });
      game = withCard(game, card(1970));
      game = run(game, { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });
      game = run(game, { type: "REVEAL" });
      game = run(
        game,
        { type: "TOGGLE_GUESS", field: "title" },
        { type: "TOGGLE_GUESS", field: "artist" },
        { type: "ADVANCE" },
      );
      expect(game.players[0].tokens).toBe(5);
    });

    it("kortin ohitus maksaa tokenin ja nostaa uuden kortin", () => {
      let game = withCard(newGame(["A", "B"], [1980, 1990]), card(1970));
      game = run(game, { type: "SKIP_CARD" });
      expect(game.phase).toBe("loading");
      expect(game.players[0].tokens).toBe(0);
      expect(game.turn).toBeNull();
      game = run(game, { type: "CARD_DRAWN", card: card(1999), deck: [] }, { type: "SKIP_CARD" });
      expect(game.phase).toBe("placing");
    });

    it("ilmainen uudelleennosto ei maksa tokenia", () => {
      const game = run(withCard(newGame(["A", "B"], [1980, 1990]), card(1970)), { type: "REDRAW" });
      expect(game.phase).toBe("loading");
      expect(game.players[0].tokens).toBe(1);
    });
  });

  describe("haasteet", () => {
    // A's timeline is 1980, 1990; card 1985 belongs in slot 1.
    const challengeState = () => {
      let game = newGame(["A", "B", "C"], [1980, 2000, 2000]);
      game = {
        ...game,
        players: game.players.map((p, i) =>
          i === 0 ? { ...p, timeline: [card(1980), card(1990)] } : p,
        ),
      };
      return withCard(game, card(1985));
    };

    it("haastovaihe alkaa vain jos jollain muulla on tokeneita", () => {
      const noTokens = newGame(["A", "B"], [1980, 1990], { startTokens: 0 });
      expect(
        run(withCard(noTokens, card(1970)), { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" })
          .phase,
      ).toBe("reveal");
      expect(
        run(challengeState(), { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" }).phase,
      ).toBe("challenge");
    });

    it("haastaja ei voi valita samaa paikkaa eikä ilman tokenia", () => {
      let game = run(challengeState(), { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });
      game = run(game, { type: "SET_CHALLENGE", playerId: 1, slot: 0 });
      expect(game.turn?.challenges).toEqual([]);
      game = run(
        game,
        { type: "SET_CHALLENGE", playerId: 1, slot: 1 },
        { type: "SET_CHALLENGE", playerId: 2, slot: 1 },
      );
      expect(game.turn?.challenges).toEqual([{ playerId: 1, slot: 1 }]);
      expect(
        run(game, { type: "SET_CHALLENGE", playerId: 0, slot: 2 }).turn?.challenges,
      ).toHaveLength(1);
    });

    it("oikein haastanut vie kortin, kaikki haastajat maksavat tokenin", () => {
      let game = run(challengeState(), { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });
      game = run(
        game,
        { type: "SET_CHALLENGE", playerId: 1, slot: 2 },
        { type: "SET_CHALLENGE", playerId: 2, slot: 1 },
      );
      game = run(game, { type: "REVEAL" });
      expect(game.players.map((p) => p.tokens)).toEqual([1, 0, 0]);
      expect(computeOutcome(game)).toMatchObject({ activeCorrect: false, winnerId: 2 });

      game = run(game, { type: "ADVANCE" });
      expect(game.players[0].timeline).toHaveLength(2);
      expect(game.players[2].timeline.map((c) => c.year)).toEqual([1985, 2000]);
      expect(game.results[0]).toMatchObject({ playerId: 0, winnerId: 2, activeCorrect: false });
    });

    it("vuorojärjestyksessä ensimmäinen oikein haastanut voittaa", () => {
      // Year 1990 fits in slots 1 and 2, so both challengers can be right.
      let game = run(
        challengeState(),
        { type: "REDRAW" },
        { type: "CARD_DRAWN", card: card(1990), deck: [] },
      );
      game = run(game, { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });
      // C (id 2) places first, but B (id 1) is first in turn order.
      game = run(
        game,
        { type: "SET_CHALLENGE", playerId: 2, slot: 1 },
        { type: "SET_CHALLENGE", playerId: 1, slot: 2 },
      );
      const outcome = computeOutcome(run(game, { type: "REVEAL" }));
      expect(outcome?.challengeResults.map((c) => [c.playerId, c.correct])).toEqual([
        [1, true],
        [2, true],
      ]);
      expect(outcome?.winnerId).toBe(1);
    });

    it("oikea vuorossa oleva pitää kortin ja haastajat menettävät tokenin", () => {
      let game = run(challengeState(), { type: "SELECT_SLOT", slot: 1 }, { type: "LOCK_SLOT" });
      game = run(
        game,
        { type: "SET_CHALLENGE", playerId: 1, slot: 0 },
        { type: "REVEAL" },
        { type: "ADVANCE" },
      );
      expect(game.players[0].timeline.map((c) => c.year)).toEqual([1980, 1985, 1990]);
      expect(game.players[1].tokens).toBe(0);
      expect(game.players[1].timeline).toHaveLength(1);
    });

    it("lukituksen voi perua, jolloin haasteet nollataan", () => {
      let game = run(challengeState(), { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });
      game = run(game, { type: "SET_CHALLENGE", playerId: 1, slot: 2 }, { type: "UNLOCK_SLOT" });
      expect(game.phase).toBe("placing");
      expect(game.turn?.challenges).toEqual([]);
    });
  });

  describe("pelaajan poisto", () => {
    const remove = (playerId: number): Action => ({ type: "REMOVE_PLAYER", playerId });

    it("vuorossa olevan poisto hylkää vuoron ja seuraava pelaaja saa uuden kortin", () => {
      const game = run(
        withCard(newGame(["A", "B", "C"], [1980, 1990, 2000]), card(1970)),
        remove(0),
      );
      expect(game.players.map((p) => p.name)).toEqual(["B", "C"]);
      expect(game.phase).toBe("loading");
      expect(game.turn).toBeNull();
      expect(activePlayer(game).name).toBe("B");
    });

    it("aiemmin vuorossa olleen poisto siirtää vuoroindeksiä", () => {
      let game = withCard(
        newGame(["A", "B", "C"], [1980, 1990, 2000], { startTokens: 0 }),
        card(1970),
      );
      game = run(
        game,
        { type: "SELECT_SLOT", slot: 0 },
        { type: "LOCK_SLOT" },
        { type: "ADVANCE" },
      );
      expect(activePlayer(game).name).toBe("B");
      game = run(game, remove(0));
      expect(game.turnIndex).toBe(0);
      expect(activePlayer(game).name).toBe("B");
      expect(game.phase).toBe("loading");
    });

    it("myöhemmin vuorossa olevan poisto ei muuta vuoroa", () => {
      const base = withCard(newGame(["A", "B", "C"], [1980, 1990, 2000]), card(1970));
      const game = run(base, remove(2));
      expect(game.phase).toBe("placing");
      expect(game.turn?.card).toEqual(base.turn?.card);
      expect(activePlayer(game).name).toBe("A");
    });

    it("poistetun haaste perutaan", () => {
      let game = run(
        withCard(newGame(["A", "B", "C"], [1980, 2000, 2000]), card(1985)),
        { type: "SELECT_SLOT", slot: 0 },
        { type: "LOCK_SLOT" },
      );
      game = run(game, { type: "SET_CHALLENGE", playerId: 1, slot: 1 }, remove(1));
      expect(game.phase).toBe("challenge");
      expect(game.turn?.challenges).toEqual([]);
    });

    it("viimeisen vuorossa olleen poisto päättää kierroksen", () => {
      const play = (state: GameState) =>
        run(
          state,
          { type: "CARD_DRAWN", card: card(1970), deck: [] },
          { type: "SELECT_SLOT", slot: 0 },
          { type: "LOCK_SLOT" },
          { type: "ADVANCE" },
        );
      let game = run(newGame(["A", "B", "C"], [1980, 1990, 2000], { startTokens: 0 }), {
        type: "BEGIN_ROUND",
      });
      game = run(play(play(game)), { type: "CARD_DRAWN", card: card(1960), deck: [] });
      expect(game.turnIndex).toBe(2);
      game = run(game, remove(2));
      expect(game.phase).toBe("standings");
      expect(game.turnIndex).toBe(0);
    });

    it("paljastuksessa vuorossa olevan poisto palauttaa haastajien tokenit", () => {
      let game = run(
        withCard(newGame(["A", "B", "C"], [1980, 2000, 2000]), card(1985)),
        { type: "SELECT_SLOT", slot: 0 },
        { type: "LOCK_SLOT" },
      );
      game = run(game, { type: "SET_CHALLENGE", playerId: 1, slot: 1 }, { type: "REVEAL" });
      expect(game.players[1].tokens).toBe(0);
      game = run(game, remove(0));
      expect(game.players.map((p) => p.tokens)).toEqual([1, 1]);
      expect(game.phase).toBe("loading");
    });

    it("aloitusvaiheessa ensimmäisen poisto siirtää aloitusvuoron seuraavalle", () => {
      const game = run(newGame(["A", "B", "C"], [1980, 1990, 2000]), remove(0));
      expect(game.phase).toBe("ready");
      expect(activePlayer(game).name).toBe("B");
    });

    it("viimeiseksi jäänyt pelaaja voittaa", () => {
      const game = run(withCard(newGame(["A", "B"], [1980, 1990]), card(1970)), remove(0));
      expect(game.phase).toBe("finished");
      expect(game.winners).toEqual([1]);
      expect(activePlayer(game).name).toBe("B");
    });

    it("kierroksen lopussa voitto ratkeaa jos joku on jo ylittänyt rajan", () => {
      let game = newGame(["A", "B", "C"], [1980, 1990, 2000], { startTokens: 0, targetCards: 2 });
      game = run(
        game,
        { type: "BEGIN_ROUND" },
        { type: "CARD_DRAWN", card: card(1970), deck: [] },
        { type: "SELECT_SLOT", slot: 0 },
        { type: "LOCK_SLOT" },
        { type: "ADVANCE" },
      );
      expect(game.phase).toBe("loading");
      game = run(
        game,
        { type: "CARD_DRAWN", card: card(2020), deck: [] },
        { type: "SELECT_SLOT", slot: 0 },
        { type: "LOCK_SLOT" },
        { type: "ADVANCE" },
      );
      game = run(game, { type: "CARD_DRAWN", card: card(2030), deck: [] });
      game = run(game, remove(2));
      expect(game.phase).toBe("finished");
      expect(game.winners).toEqual([0]);
    });

    it("tuntematon tai päättyneen pelin poisto ei tee mitään", () => {
      const game = newGame(["A", "B", "C"], [1980, 1990, 2000]);
      expect(run(game, remove(9))).toBe(game);
      const finished = run(game, { type: "DECK_EMPTY" });
      expect(run(finished, remove(0))).toBe(finished);
    });
  });

  it("vuoden korjaus muuttaa tuloksen", () => {
    let game = withCard(newGame(["A", "B"], [1980, 1990], { startTokens: 0 }), card(1970));
    game = run(game, { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });
    expect(computeOutcome(game)?.activeCorrect).toBe(true);
    game = run(game, { type: "SET_YEAR", year: 1985 });
    expect(computeOutcome(game)?.activeCorrect).toBe(false);
    expect(run(game, { type: "SET_YEAR", year: 12 }).turn?.yearOverride).toBe(1985);
    game = run(game, { type: "SET_YEAR", year: 1995 });
    expect(computeOutcome(game)).toMatchObject({ year: 1995, activeCorrect: false });
  });

  describe("voitto", () => {
    const winRound = (state: GameState, year: number, slot: number) =>
      run(
        state,
        { type: "CARD_DRAWN", card: card(year), deck: [] },
        { type: "SELECT_SLOT", slot },
        { type: "LOCK_SLOT" },
        { type: "ADVANCE" },
      );

    it("peli päättyy kierroksen lopussa kun finishRound on päällä", () => {
      let game = newGame(["A", "B"], [1980, 1990], { startTokens: 0, targetCards: 2 });
      game = run(game, { type: "BEGIN_ROUND" });
      game = winRound(game, 1970, 0); // A gets 2 cards
      expect(game.phase).toBe("loading");
      game = winRound(game, 2000, 0); // B guesses wrong
      expect(game.phase).toBe("finished");
      expect(game.winners).toEqual([0]);
    });

    it("peli päättyy heti ilman finishRound-asetusta", () => {
      let game = newGame(["A", "B"], [1980, 1990], {
        startTokens: 0,
        targetCards: 2,
        finishRound: false,
      });
      game = run(game, { type: "BEGIN_ROUND" });
      game = winRound(game, 1970, 0);
      expect(game.phase).toBe("finished");
    });

    it("tasatilanne jakaa voiton kun kivet ja pikkukivetkin ovat tasan", () => {
      let game = newGame(["A", "B"], [1980, 1990], { startTokens: 0, targetCards: 2 });
      game = run(game, { type: "BEGIN_ROUND" });
      game = winRound(game, 1970, 0);
      game = winRound(game, 1960, 0);
      expect(game.phase).toBe("finished");
      expect(game.winners).toEqual([0, 1]);
      expect(tiebreakerReason(game.players, game.winners)).toBeNull();
    });

    it("normaalit kivet ratkaisevat tasapelin ennen pikkukiviä", () => {
      let game = newGame(["A", "B"], [1980, 1990], { startTokens: 0, targetCards: 2 });
      game = run(game, { type: "BEGIN_ROUND" });
      // A places correctly and knows both -> +1 normal stone.
      game = run(
        game,
        { type: "CARD_DRAWN", card: card(1970), deck: [] },
        { type: "SELECT_SLOT", slot: 0 },
        { type: "LOCK_SLOT" },
        { type: "TOGGLE_GUESS", field: "title" },
        { type: "TOGGLE_GUESS", field: "artist" },
        { type: "ADVANCE" },
      );
      // B places correctly and knows artist -> +1 pebble, 0 normal stones.
      game = run(
        game,
        { type: "CARD_DRAWN", card: card(1960), deck: [] },
        { type: "SELECT_SLOT", slot: 0 },
        { type: "LOCK_SLOT" },
        { type: "REVEAL" },
        { type: "TOGGLE_GUESS", field: "artist" },
        { type: "ADVANCE" },
      );
      expect(game.phase).toBe("finished");
      expect(game.players.map((p) => [p.timeline.length, p.tokens, p.pebbles])).toEqual([
        [2, 1, 0],
        [2, 0, 1],
      ]);
      expect(game.winners).toEqual([0]);
      expect(tiebreakerReason(game.players, game.winners)).toBe("tokens");
    });

    it("pikkukivet ratkaisevat tasatilanteen kun kivetkin ovat tasan", () => {
      let game = newGame(["A", "B"], [1980, 1990], { startTokens: 0, targetCards: 2 });
      game = run(game, { type: "BEGIN_ROUND" });
      // A places correctly with 0 guesses.
      game = winRound(game, 1970, 0);
      // B places correctly and knows the artist -> +1 pebble.
      game = run(
        game,
        { type: "CARD_DRAWN", card: card(1960), deck: [] },
        { type: "SELECT_SLOT", slot: 0 },
        { type: "LOCK_SLOT" },
        { type: "TOGGLE_GUESS", field: "artist" },
        { type: "ADVANCE" },
      );
      expect(game.phase).toBe("finished");
      expect(game.players.map((p) => p.pebbles)).toEqual([0, 1]);
      expect(game.winners).toEqual([1]);
      expect(tiebreakerReason(game.players, game.winners)).toBe("pebbles");
    });

    it("korttimäärä ratkaisee ennen kiviä ja pikkukiviä", () => {
      let game = newGame(["A", "B"], [1980, 1990], { startTokens: 0, targetCards: 2 });
      game = run(game, { type: "BEGIN_ROUND" });
      game = winRound(game, 1970, 0); // A reaches 2 cards, 0 pebbles
      // B places wrong, but knows title -> 1 card, 1 pebble
      game = run(
        game,
        { type: "CARD_DRAWN", card: card(2000), deck: [] },
        { type: "SELECT_SLOT", slot: 0 },
        { type: "LOCK_SLOT" },
        { type: "TOGGLE_GUESS", field: "title" },
        { type: "ADVANCE" },
      );
      expect(game.phase).toBe("finished");
      expect(game.players.map((p) => [p.timeline.length, p.pebbles])).toEqual([
        [2, 0],
        [1, 1],
      ]);
      expect(game.winners).toEqual([0]);
      expect(tiebreakerReason(game.players, game.winners)).toBeNull();
    });

    it("pakan loppuminen ratkaisee tasapelin pikkukivillä", () => {
      let game = withCard(newGame(["A", "B"], [1980, 1990], { startTokens: 0 }), card(1970));
      // A gets 1 pebble on a missed placement, then B draws and deck runs out.
      game = run(
        game,
        { type: "SELECT_SLOT", slot: 1 },
        { type: "LOCK_SLOT" },
        { type: "TOGGLE_GUESS", field: "title" },
        { type: "ADVANCE" },
        { type: "DECK_EMPTY" },
      );
      expect(game.phase).toBe("finished");
      expect(game.winners).toEqual([0]);
      expect(tiebreakerReason(game.players, game.winners)).toBe("pebbles");
    });

    it("pakan loppuminen päättää pelin eniten kortteja keränneen voitolla", () => {
      const game = run(withCard(newGame(["A", "B"], [1980, 1990]), card(1970)), {
        type: "DECK_EMPTY",
      });
      expect(game.phase).toBe("finished");
      expect(game.winners).toEqual([0, 1]);
      expect(activePlayer(game).name).toBe("A");
    });
  });
});

describe("pakka", () => {
  const candidate = (title: string, artist = "X", extra: Partial<Candidate> = {}): Candidate => ({
    key: candidateKey(title, artist),
    title,
    artist,
    ...extra,
  });

  it("normalisoi nimet", () => {
    expect(normalizeText("Don’t Stop Me Now - Remastered 2011")).toBe("don t stop me now");
    expect(normalizeText("Hey Jude (Remastered 2015)")).toBe("hey jude");
    expect(normalizeText("Beyoncé")).toBe("beyonce");
    expect(candidateKey("Sugar", "Maroon 5, Someone")).toBe(candidateKey("SUGAR", "maroon 5"));
  });

  it("yhdistää duplikaatit ja säilyttää luotettavan vuoden sekä URI:n", () => {
    const merged = mergeCandidates([
      [candidate("Hey Jude", "The Beatles", { uri: "spotify:track:1", year: 2015, isrc: "AAA" })],
      [
        candidate("Hey Jude (Remastered)", "The Beatles", { year: 1968, trusted: true }),
        candidate("Other"),
      ],
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({
      uri: "spotify:track:1",
      year: 1968,
      trusted: true,
      isrc: "AAA",
    });
  });

  it("sisäänrakennetussa listassa ei ole duplikaatteja ja vuodet ovat järkeviä", () => {
    const list = builtinCandidates();
    expect(new Set(list.map((c) => c.key)).size).toBe(list.length);
    expect(list.length).toBeGreaterThan(150);
    expect(list.every((c) => c.year! >= 1950 && c.year! <= 2025 && c.trusted)).toBe(true);
  });

  it("sekoittaa pitäen alkiot", () => {
    const items = [1, 2, 3, 4, 5, 6];
    const shuffled = shuffle(items, () => 0.3);
    expect([...shuffled].sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6]);
  });

  describe("pakan poiminta", () => {
    const track = (index: number, year: number): Candidate => ({
      key: `k${index}`,
      title: `T${index}`,
      artist: "X",
      year,
    });
    // Ten years, where year 2000 has 30 tracks and the others have 5.
    const pool = Array.from({ length: 10 }, (_, y) =>
      Array.from({ length: y === 0 ? 30 : 5 }, (_, i) => track(y * 100 + i, 2000 + y)),
    ).flat();
    const countByYear = (deck: Candidate[]) =>
      deck.reduce(
        (acc, c) => acc.set(c.year!, (acc.get(c.year!) ?? 0) + 1),
        new Map<number, number>(),
      );

    it("jakaa vuodet tasaisesti, vaikka pohjalistassa yksi vuosi olisi yliedustettu", () => {
      const counts = countByYear(sampleDeck(pool, 40));
      expect([...counts.values()]).toEqual(Array(10).fill(4));
    });

    it("pakan alkuosa on vuosien suhteen tasapainoinen ja kappaleet ovat eri kappaleita", () => {
      const deck = sampleDeck(pool, 40);
      expect(new Set(deck.map((c) => c.key)).size).toBe(40);
      for (const start of [0, 10, 20, 30])
        expect(new Set(deck.slice(start, start + 10).map((c) => c.year)).size).toBe(10);
    });

    it("ottaa tasaisesti niin pitkälle kuin kappaleita riittää", () => {
      const counts = countByYear(sampleDeck(pool, 60));
      expect(counts.get(2000)).toBe(60 - 9 * 5);
      expect(counts.get(2005)).toBe(5);
      expect(sampleDeck(pool, 1000)).toHaveLength(pool.length);
      expect(sampleDeck([], 10)).toEqual([]);
    });

    it("arpoo eri kappaleet eri kerroilla, mutta ei muuta pohjalistaa", () => {
      const copy = [...pool];
      const first = sampleDeck(pool, 20, () => 0.1).map((c) => c.key);
      const second = sampleDeck(pool, 20, () => 0.9).map((c) => c.key);
      expect(first).not.toEqual(second);
      expect(pool).toEqual(copy);
    });

    it("pakan koko kasvaa pelaajamäärän ja voittorajan mukana", () => {
      expect(deckSizeFor(5, 10)).toBeGreaterThanOrEqual(100);
      expect(deckSizeFor(2, 3)).toBeGreaterThanOrEqual(40);
      expect(deckSizeFor(6, 10)).toBeGreaterThan(deckSizeFor(5, 10));
      expect(deckSizeFor(5, 12)).toBeGreaterThan(deckSizeFor(5, 10));
    });
  });
  it("nostaa ensimmäisen ratkaistavissa olevan kortin ja ohittaa muut", async () => {
    const deck = [candidate("A", "x"), candidate("B", "x"), candidate("C", "x")];
    const resolve = async (c: Candidate) =>
      c.title === "A" ? null : { key: c.key, title: c.title, artist: c.artist, year: 2000 };
    const draw = await drawCard(deck, resolve);
    expect(draw?.card.title).toBe("B");
    expect(draw?.deck.map((c) => c.title)).toEqual(["C"]);
    expect(await drawCard([candidate("A", "x")], resolve)).toBeNull();
    const many = await drawCards(
      deck,
      async (c) => ({ key: c.key, title: c.title, artist: c.artist, year: 1 }),
      2,
    );
    expect(many?.cards).toHaveLength(2);
    expect(await drawCards(deck, async () => null, 2)).toBeNull();
  });

  describe("resolver", () => {
    it("hakee URI:n ja käyttää MusicBrainzin aikaisempaa vuotta", async () => {
      const resolver = createCardResolver({
        search: async () => ({ uri: "spotify:track:abc", year: 2011, isrc: "ISRC1" }),
        firstYear: async () => 1975,
      });
      const result = await resolver(candidate("Bohemian Rhapsody", "Queen"));
      expect(result).toMatchObject({ uri: "spotify:track:abc", year: 1975, spotifyYear: 2011 });
    });

    it("ei luota MusicBrainzin myöhempään vuoteen eikä kaadu sen virheeseen", async () => {
      const later = createCardResolver({ firstYear: async () => 2020 });
      expect(await later(candidate("A", "x", { year: 2000, isrc: "I" }))).toMatchObject({
        year: 2000,
      });
      const failing = createCardResolver({
        firstYear: async () => {
          throw new Error("503");
        },
      });
      expect(await failing(candidate("A", "x", { year: 2000, isrc: "I" }))).toMatchObject({
        year: 2000,
        spotifyYear: undefined,
      });
    });

    it("luotettavaa vuotta ei tarkisteta uudelleen", async () => {
      let lookups = 0;
      const resolver = createCardResolver({
        search: async () => ({ uri: "spotify:track:t", isrc: "I" }),
        firstYear: async () => {
          lookups++;
          return 1950;
        },
      });
      expect(await resolver(candidate("A", "x", { year: 1999, trusted: true }))).toMatchObject({
        year: 1999,
        uri: "spotify:track:t",
      });
      expect(lookups).toBe(0);
    });

    it("hylkää kappaleen jota ei löydy tai jolla ei ole vuotta, ja muistaa tuloksen", async () => {
      let searches = 0;
      const resolver = createCardResolver({
        search: async () => {
          searches++;
          return null;
        },
      });
      const c = candidate("Nope", "x", { year: 1999 });
      expect(await resolver(c)).toBeNull();
      expect(await resolver(c)).toBeNull();
      expect(searches).toBe(1);
      expect(await createCardResolver({})(candidate("NoYear"))).toBeNull();
    });

    it("verkkovirhettä ei jää välimuistiin", async () => {
      let calls = 0;
      const resolver = createCardResolver({
        search: async () => {
          if (++calls === 1) throw new Error("network");
          return { uri: "spotify:track:ok", year: 1990 };
        },
      });
      const c = candidate("Retry", "x");
      await expect(resolver(c)).rejects.toThrow("network");
      expect(await resolver(c)).toMatchObject({ uri: "spotify:track:ok" });
    });

    it("testitilassa (ilman hakua) kortit tehdään suoraan listan tiedoista", async () => {
      expect(
        await createCardResolver({})(candidate("Demo", "x", { year: 1984, trusted: true })),
      ).toMatchObject({ year: 1984, uri: undefined });
    });
  });
});

describe("moninpeli ja julkinen näkymä", () => {
  it("muodostaa haastojonon vuorojärjestyksessä ja siirtyy automaattisesti paljastukseen", () => {
    let game = newGame(["A", "B", "C", "D"], [1980, 1990, 2000, 2010], {
      sequentialChallenge: true,
      startTokens: 1,
    });
    // Remove tokens from C (id 2) so queue should only contain [1, 3].
    game = {
      ...game,
      players: game.players.map((p) => (p.id === 2 ? { ...p, tokens: 0 } : p)),
    };
    game = withCard(game, card(1985));
    game = run(game, { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });

    expect(game.phase).toBe("challenge");
    expect(game.turn?.challengeQueue).toEqual([1, 3]);
    expect(currentChallengerId(game)).toBe(1);

    // Out-of-order challenger (3) is ignored in sequential mode.
    expect(run(game, { type: "SET_CHALLENGE", playerId: 3, slot: 1 }).turn?.challenges).toEqual([]);
    expect(run(game, { type: "PASS_CHALLENGE", playerId: 3 }).turn?.challengeQueue).toEqual([1, 3]);

    // Player 1 challenges slot 1 -> turn moves to player 3.
    game = run(game, { type: "SET_CHALLENGE", playerId: 1, slot: 1 });
    expect(game.phase).toBe("challenge");
    expect(currentChallengerId(game)).toBe(3);

    // Player 3 passes -> queue empty -> auto-reveals.
    game = run(game, { type: "PASS_CHALLENGE", playerId: 3 });
    expect(game.phase).toBe("reveal");
    expect(game.players[1].tokens).toBe(0);
    expect(game.players[3].tokens).toBe(1);
  });

  it("ohittaa jumittuneen haastajan ja paljastaa kun jono tyhjenee", () => {
    let game = newGame(["A", "B", "C"], [1980, 1990, 2000], { sequentialChallenge: true });
    game = withCard(game, card(1985));
    game = run(game, { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });
    expect(currentChallengerId(game)).toBe(1);

    game = run(game, { type: "SKIP_CHALLENGER" });
    expect(game.phase).toBe("challenge");
    expect(currentChallengerId(game)).toBe(2);

    game = run(game, { type: "SKIP_CHALLENGER" });
    expect(game.phase).toBe("reveal");
  });

  it("piilottaa pakan ja kappaleen tiedot julkisessa näkymässä ennen paljastusta", () => {
    let game = newGame(["A", "B"], [1980, 1990], { sequentialChallenge: true });
    game = {
      ...game,
      deck: [{ key: "secret", title: "Secret Song", artist: "Secret", year: 1977 }],
    };
    game = withCard(game, card(1985));

    const placingView = toPublicGameView(game);
    expect("deck" in placingView).toBe(false);
    expect(placingView.turn?.card).toBeNull();

    game = run(game, { type: "SELECT_SLOT", slot: 0 }, { type: "LOCK_SLOT" });
    expect(toPublicGameView(game).turn?.card).toBeNull();

    game = run(game, { type: "PASS_CHALLENGE", playerId: 1 });
    expect(game.phase).toBe("reveal");
    expect(toPublicGameView(game).turn?.card).toMatchObject({ title: "Song 1985", year: 1985 });
  });
});
