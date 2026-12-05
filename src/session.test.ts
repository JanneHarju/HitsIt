import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, needsInitialSettings } from "./session";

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
