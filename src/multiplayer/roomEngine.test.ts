import { describe, expect, it } from "vitest";
import { activePlayer, currentChallengerId } from "../game/reducer";
import type { Candidate, Card, GameSettings } from "../game/types";
import { isValidRoomCode, ROOM_CODE_ALPHABET } from "./protocol";
import {
  authenticateViewer,
  buildRoomSnapshot,
  createRoomState,
  handleRoomMessage,
  joinRoom,
} from "./roomEngine";

const baseSettings: GameSettings = {
  targetCards: 5,
  startTokens: 2,
  finishRound: true,
};

const card = (year: number, title = `Track ${year}`): Card => ({
  key: `${title}|${year}`,
  title,
  artist: "Artist",
  year,
  uri: `spotify:track:${year}`,
});

const deck: Candidate[] = [
  { key: "c1", title: "C1", artist: "A", year: 1975, trusted: true, uri: "spotify:track:1975" },
  { key: "c2", title: "C2", artist: "A", year: 1995, trusted: true, uri: "spotify:track:1995" },
];

describe("RoomEngine", () => {
  it("luo huoneen, liittää pelaajat ja pitää kappaledatan piilossa muilta kuin paljastuksessa", () => {
    const created = createRoomState("K7M2PX", {
      hostName: "Isäntä",
      hostParticipates: true,
      mode: "spotify",
      checkOriginalYear: true,
      settings: baseSettings,
    });
    let state = created.state;
    const hostAuth = authenticateViewer(state, "host", created.hostToken)!;
    expect(hostAuth).toEqual({ role: "host", playerId: 1 });

    const joinBob = joinRoom(state, "Bob");
    expect(joinBob.ok).toBe(true);
    if (!joinBob.ok) throw new Error();
    state = joinBob.state;

    // Duplicate name rejected.
    const dup = joinRoom(state, "bob");
    expect(dup.ok).toBe(false);

    const bobAuth = authenticateViewer(state, "player", joinBob.token)!;
    const tvAuth = authenticateViewer(state, "tv", null)!;
    expect(bobAuth).toEqual({ role: "player", playerId: 2 });
    expect(tvAuth).toEqual({ role: "tv", playerId: null });

    // Start game
    let res = handleRoomMessage(state, hostAuth, {
      type: "START_GAME",
      deck,
      startCards: [card(1980), card(1990)],
    });
    expect(res.error).toBeUndefined();
    state = res.state;
    expect(state.status).toBe("playing");

    // Begin round -> loading
    res = handleRoomMessage(state, hostAuth, {
      type: "GAME_ACTION",
      action: { type: "BEGIN_ROUND" },
    });
    state = res.state;
    expect(state.game?.phase).toBe("loading");

    const presence = { hostConnected: true, connectedPlayerIds: new Set([1, 2]) };
    const hostSnapLoading = buildRoomSnapshot(state, hostAuth, presence);
    const bobSnapLoading = buildRoomSnapshot(state, bobAuth, presence);
    expect(hostSnapLoading.hostControl?.drawBatch).toHaveLength(2);
    expect(bobSnapLoading.hostControl).toBeUndefined();

    // Host draws card -> placing
    res = handleRoomMessage(state, hostAuth, {
      type: "CARD_DRAWN",
      card: card(1985),
      consumed: 1,
    });
    state = res.state;
    expect(state.game?.phase).toBe("placing");

    const bobSnapPlacing = buildRoomSnapshot(state, bobAuth, presence);
    const tvSnapPlacing = buildRoomSnapshot(state, tvAuth, presence);
    const hostSnapPlacing = buildRoomSnapshot(state, hostAuth, presence);
    expect(bobSnapPlacing.game?.turn?.card).toBeNull();
    expect(tvSnapPlacing.game?.turn?.card).toBeNull();
    expect(hostSnapPlacing.game?.turn?.card).toBeNull();
    expect(hostSnapPlacing.hostControl?.playUri).toBe("spotify:track:1985");
    expect(hostSnapPlacing.hostControl?.drawBatch).toBeUndefined();

    // Bob cannot act during Host's placing turn, nor can TV.
    const bobEarly = handleRoomMessage(state, bobAuth, {
      type: "GAME_ACTION",
      action: { type: "SELECT_SLOT", slot: 0 },
    });
    expect(bobEarly.error?.code).toBe("NOT_YOUR_TURN");
    const tvAttempt = handleRoomMessage(state, tvAuth, {
      type: "GAME_ACTION",
      action: { type: "BEGIN_ROUND" },
    });
    expect(tvAttempt.error?.code).toBe("FORBIDDEN");

    // Host places and locks slot -> challenge turn for Bob
    state = handleRoomMessage(state, hostAuth, {
      type: "GAME_ACTION",
      action: { type: "SELECT_SLOT", slot: 0 },
    }).state;
    state = handleRoomMessage(state, hostAuth, {
      type: "GAME_ACTION",
      action: { type: "LOCK_SLOT" },
    }).state;
    expect(state.game?.phase).toBe("challenge");
    expect(currentChallengerId(state.game!)).toBe(2);

    // Bob cannot spoof another player's ID or call ADVANCE.
    const bobSpoof = handleRoomMessage(state, bobAuth, {
      type: "GAME_ACTION",
      action: { type: "ADVANCE" },
    });
    expect(bobSpoof.error?.code).toBe("FORBIDDEN");

    // Bob challenges slot 1 -> auto-reveals!
    state = handleRoomMessage(state, bobAuth, {
      type: "GAME_ACTION",
      action: { type: "SET_CHALLENGE", playerId: 999, slot: 1 },
    }).state;
    expect(state.game?.phase).toBe("reveal");
    expect(state.game?.turn?.challenges).toEqual([{ playerId: 2, slot: 1 }]);

    // Now card info is visible to players and TV.
    expect(buildRoomSnapshot(state, bobAuth, presence).game?.turn?.card?.year).toBe(1985);
    expect(buildRoomSnapshot(state, tvAuth, presence).game?.turn?.card?.title).toBe("Track 1985");
  });

  it("tukee isäntää pelkkänä musiikinohjaajana ilman omaa pelaajapaikkaa", () => {
    const created = createRoomState("M9P4QR", {
      hostName: "DJ",
      hostParticipates: false,
      mode: "demo",
      checkOriginalYear: false,
      settings: baseSettings,
    });
    let state = created.state;
    const hostAuth = authenticateViewer(state, "host", created.hostToken)!;
    expect(hostAuth.playerId).toBeNull();
    expect(state.lobbyPlayers).toEqual([]);

    const a = joinRoom(state, "Aino");
    const b = joinRoom(a.ok ? a.state : state, "Bella");
    if (!a.ok || !b.ok) throw new Error();
    state = b.state;

    state = handleRoomMessage(state, hostAuth, {
      type: "START_GAME",
      deck,
      startCards: [card(1980), card(1990)],
    }).state;
    expect(state.game?.players.map((p) => p.name)).toEqual(["Aino", "Bella"]);
    expect(activePlayer(state.game!).id).toBe(a.playerId);

    // Host cannot select slot for Aino when host is not playing.
    state = handleRoomMessage(state, hostAuth, {
      type: "GAME_ACTION",
      action: { type: "BEGIN_ROUND" },
    }).state;
    state = handleRoomMessage(state, hostAuth, {
      type: "CARD_DRAWN",
      card: card(1985),
      consumed: 1,
    }).state;
    const hostPlace = handleRoomMessage(state, hostAuth, {
      type: "GAME_ACTION",
      action: { type: "SELECT_SLOT", slot: 0 },
    });
    expect(hostPlace.error?.code).toBe("NOT_YOUR_TURN");
  });

  it("poistaa pelaajan aulasta ja epää poistetun tokenin", () => {
    const created = createRoomState("C4D5E6", {
      hostName: "Host",
      hostParticipates: true,
      mode: "demo",
      checkOriginalYear: false,
      settings: baseSettings,
    });
    let state = created.state;
    const hostAuth = authenticateViewer(state, "host", created.hostToken)!;
    const joined = joinRoom(state, "Kalle");
    if (!joined.ok) throw new Error();
    state = joined.state;

    expect(authenticateViewer(state, "player", joined.token)).not.toBeNull();
    state = handleRoomMessage(state, hostAuth, {
      type: "REMOVE_LOBBY_PLAYER",
      playerId: joined.playerId,
    }).state;
    expect(authenticateViewer(state, "player", joined.token)).toBeNull();
    expect(state.lobbyPlayers).toHaveLength(1);
  });

  it("tarkistaa huonekoodiaakkoston ilman sekaantuvia merkkejä", () => {
    expect(isValidRoomCode("K7M2PX")).toBe(true);
    expect(isValidRoomCode("0OIL12")).toBe(false);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[0O1IL]/);
  });
});
