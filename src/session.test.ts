import { describe, expect, it } from "vitest";
import type { GameState } from "./game/reducer";
import { canResumeSession, DEFAULT_SETTINGS, needsInitialSettings, type Session } from "./session";

describe("needsInitialSettings", () => {
  it("ohjaa asetuksiin, jos Spotify-tilassa clientId tai kirjautuminen puuttuu", () => {
    expect(needsInitialSettings(DEFAULT_SETTINGS, false)).toBe(true);
    expect(needsInitialSettings({ ...DEFAULT_SETTINGS, clientId: "a".repeat(32) }, false)).toBe(
      true,
    );
    expect(needsInitialSettings({ ...DEFAULT_SETTINGS, clientId: "   " }, true)).toBe(true);
  });

  it("ohittaa asetukset, kun Spotify on yhdistetty ja clientId asetettu", () => {
    expect(needsInitialSettings({ ...DEFAULT_SETTINGS, clientId: "a".repeat(32) }, true)).toBe(
      false,
    );
  });

  it("ohittaa asetukset testitilassa ilman Spotify-asetuksia", () => {
    expect(needsInitialSettings({ ...DEFAULT_SETTINGS, mode: "demo" }, false)).toBe(false);
  });

  it("ohjaa asetuksiin kirjautumisvirheen yhteydessä", () => {
    expect(
      needsInitialSettings(
        { ...DEFAULT_SETTINGS, mode: "demo", clientId: "a".repeat(32) },
        true,
        "Kirjautuminen peruttiin.",
      ),
    ).toBe(true);
  });
});

describe("canResumeSession", () => {
  const demoSession: Session = {
    mode: "demo",
    checkOriginalYear: false,
    state: {} as GameState,
  };
  const spotifySession: Session = {
    mode: "spotify",
    checkOriginalYear: true,
    state: {} as GameState,
  };

  it("palauttaa false kun sessiota ei ole", () => {
    expect(canResumeSession(null, true)).toBe(false);
    expect(canResumeSession(null, false)).toBe(false);
  });

  it("sallii demo-pelin palautuksen ilman Spotify-kirjautumista", () => {
    expect(canResumeSession(demoSession, false)).toBe(true);
    expect(canResumeSession(demoSession, true)).toBe(true);
  });

  it("vaatii Spotify-kirjautumisen Spotify-pelin palautukseen", () => {
    expect(canResumeSession(spotifySession, false)).toBe(false);
    expect(canResumeSession(spotifySession, true)).toBe(true);
  });
});
