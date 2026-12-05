import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BROWSER_PREFERENCE } from "./api";
import { SpotifyPlayer, type PlayerEvents } from "./player";

vi.mock("./auth", () => ({ getAccessToken: async () => "token" }));

const BROWSER_ID = "browser-id";

class FakeSdkPlayer {
  static last: FakeSdkPlayer;
  private handlers: Record<string, (data: unknown) => void> = {};
  constructor() {
    FakeSdkPlayer.last = this;
  }
  emit(event: string, data: unknown) {
    this.handlers[event]?.(data);
  }
  addListener(event: string, handler: (data: unknown) => void) {
    this.handlers[event] = handler;
  }
  async connect() {
    queueMicrotask(() => this.handlers.ready?.({ device_id: BROWSER_ID }));
    return true;
  }
  activateElement = async () => undefined;
  pause = vi.fn(async () => undefined);
  togglePlay = vi.fn(async () => undefined);
  seek = vi.fn(async () => undefined);
  resume = vi.fn(async () => undefined);
  disconnect = vi.fn();
}

const devices = [
  { id: "mac-id", name: "MacBook", type: "Computer", is_active: true, is_restricted: false },
  { id: "speaker-id", name: "Olohuone", type: "Speaker", is_active: false, is_restricted: false },
  {
    id: BROWSER_ID,
    name: "HitsIt (selain)",
    type: "Computer",
    is_active: false,
    is_restricted: false,
  },
  { id: "sonos-id", name: "Sonos", type: "Speaker", is_active: false, is_restricted: true },
];

describe("SpotifyPlayer soittolaite", () => {
  let calls: { url: string; method: string }[];
  let events: PlayerEvents;
  let gone: string[];
  let failPlays: number;
  let playback: { is_playing: boolean; device: (typeof devices)[number] } | undefined;

  beforeEach(() => {
    calls = [];
    playback = undefined;
    gone = [];
    failPlays = 0;
    events = {
      onPlayingChange: vi.fn(),
      onError: vi.fn(),
      onOutputChange: vi.fn(),
      onProgressChange: vi.fn(),
    };
    vi.stubGlobal("window", { Spotify: {} });
    vi.stubGlobal("Spotify", { Player: FakeSdkPlayer });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        calls.push({ url, method: init.method ?? "GET" });
        if (failPlays > 0 && url.includes("/me/player/play")) {
          failPlays--;
          return new Response(
            JSON.stringify({ error: { status: 404, message: "Device not found" } }),
            { status: 404 },
          );
        }
        if (
          gone.some(
            (id) => url.includes(`device_id=${id}`) || String(init.body ?? "").includes(`"${id}"`),
          )
        ) {
          return new Response(
            JSON.stringify({ error: { status: 404, message: "Device not found" } }),
            { status: 404 },
          );
        }
        const body = url.endsWith("/me/player/devices")
          ? JSON.stringify({ devices })
          : url.endsWith("/me/player") && !init.method && playback
            ? JSON.stringify(playback)
            : url.includes("/search")
              ? JSON.stringify({
                  tracks: {
                    items: [
                      {
                        uri: "spotify:track:test",
                        name: "Jailhouse Rock",
                        artists: [{ name: "Elvis Presley" }],
                      },
                    ],
                  },
                })
              : "";
        return new Response(body || null, { status: body ? 200 : 204 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const playCall = () => calls.find((c) => c.url.includes("/me/player/play"));

  it("soittaa valitulle laitteelle, vaikka Spotifyn aktiivinen laite on tämä kone", async () => {
    const player = await SpotifyPlayer.create(events, { name: "Olohuone", type: "Speaker" });
    await player.play("spotify:track:1");
    expect(playCall()?.url).toContain("device_id=speaker-id");
    expect(events.onOutputChange).toHaveBeenLastCalledWith("Olohuone");
  });

  it("soittaa selaimessa, kun se on valittu, eikä hae laitelistaa tai soiton tilaa", async () => {
    playback = { is_playing: true, device: devices[1] };
    const player = await SpotifyPlayer.create(events, BROWSER_PREFERENCE);
    await player.play("spotify:track:1");
    expect(playCall()?.url).toContain(`device_id=${BROWSER_ID}`);
    expect(
      calls.some((c) => c.url.endsWith("/me/player/devices") || c.url.endsWith("/me/player")),
    ).toBe(false);
  });

  it("automaattinen valinta jatkaa laitteella, jolla musiikki soi, vaikka laite ei ole listassa", async () => {
    playback = {
      is_playing: true,
      device: {
        id: "cast-id",
        name: "Vierashuone",
        type: "CastAudio",
        is_active: true,
        is_restricted: false,
      },
    };
    const player = await SpotifyPlayer.create(events, null);
    await player.play("spotify:track:1");
    expect(playCall()?.url).toContain("device_id=cast-id");
    expect(events.onOutputChange).toHaveBeenLastCalledWith("Vierashuone");
    expect(events.onError).not.toHaveBeenCalled();
    player.disconnect();
  });

  it("automaattinen valinta soittaa selaimessa, kun mikään ei soi, ja pysyy sen jälkeen samalla laitteella", async () => {
    playback = { is_playing: false, device: devices[0] };
    const player = await SpotifyPlayer.create(events, null);
    await player.play("spotify:track:1");
    expect(playCall()?.url).toContain(`device_id=${BROWSER_ID}`);

    playback = { is_playing: true, device: devices[1] };
    calls.length = 0;
    await player.play("spotify:track:2");
    expect(playCall()?.url).toContain("device_id=speaker-id");

    playback = { is_playing: false, device: devices[0] };
    calls.length = 0;
    await player.play("spotify:track:3");
    expect(playCall()?.url).toContain("device_id=speaker-id");
    player.disconnect();
  });

  it("automaattinen valinta ilmoittaa, jos soiva laite on rajoitettu, ja käyttää viimeksi käytettyä laitetta", async () => {
    playback = { is_playing: true, device: devices[3] };
    const player = await SpotifyPlayer.create(events, null);
    await player.play("spotify:track:1");
    expect(events.onError).toHaveBeenCalledOnce();
    expect(playCall()?.url).toContain(`device_id=${BROWSER_ID}`);
    player.disconnect();
  });

  it("ohittaa aiemman selainsoittimen, joka näkyy vielä soivana mutta on jo sulkeutunut", async () => {
    playback = {
      is_playing: true,
      device: {
        id: "old-browser-id",
        name: "HitsIt (selain)",
        type: "Computer",
        is_active: true,
        is_restricted: false,
      },
    };
    const player = await SpotifyPlayer.create(events, null);
    await player.play("spotify:track:1");
    expect(playCall()?.url).toContain(`device_id=${BROWSER_ID}`);
    expect(events.onError).not.toHaveBeenCalled();
    player.disconnect();
  });

  it("soittaa selaimessa ja ilmoittaa, jos soiva laite ei enää löydy", async () => {
    gone = ["cast-id"];
    playback = {
      is_playing: true,
      device: {
        id: "cast-id",
        name: "Vierashuone",
        type: "CastAudio",
        is_active: true,
        is_restricted: false,
      },
    };
    const player = await SpotifyPlayer.create(events, null);
    await player.play("spotify:track:1");
    expect(events.onError).toHaveBeenCalledOnce();
    const plays = calls.filter((c) => c.url.includes("/me/player/play"));
    expect(plays.at(-1)?.url).toContain(`device_id=${BROWSER_ID}`);
    expect(events.onOutputChange).toHaveBeenLastCalledWith("Tämä selain");
    player.disconnect();
  });

  it("ei ohjaa selainsoitinta ennen ensimmäistä kappaletta eikä näytä sen tyhjän listan virhettä", async () => {
    const player = await SpotifyPlayer.create(events, null);
    const sdk = FakeSdkPlayer.last;
    await player.pause();
    await player.togglePlay();
    await player.restart();
    expect(sdk.pause).not.toHaveBeenCalled();
    expect(sdk.togglePlay).not.toHaveBeenCalled();
    expect(sdk.seek).not.toHaveBeenCalled();

    sdk.emit("playback_error", { message: "Cannot perform operation; no list was loaded." });
    expect(events.onError).not.toHaveBeenCalled();
    sdk.emit("playback_error", { message: "Cannot load track" });
    expect(events.onError).toHaveBeenCalledWith("Soitto epäonnistui: Cannot load track");

    await player.play("spotify:track:1");
    await player.pause();
    expect(sdk.pause).toHaveBeenCalledOnce();
    player.disconnect();
  });

  it("yrittää uudelleen, kun tuore selainlaite ei vielä löydy Spotifysta", async () => {
    failPlays = 1;
    const player = await SpotifyPlayer.create(events, null);
    await player.play("spotify:track:1");
    expect(calls.filter((c) => c.url.includes("/me/player/play"))).toHaveLength(2);
    expect(events.onError).not.toHaveBeenCalled();
    player.disconnect();
  });

  it("käyttää selaimen uutta laite-id:tä, kun SDK yhdistyy uudelleen", async () => {
    const player = await SpotifyPlayer.create(events, null);
    FakeSdkPlayer.last.emit("ready", { device_id: "new-browser-id" });
    await player.play("spotify:track:1");
    expect(playCall()?.url).toContain("device_id=new-browser-id");
    player.disconnect();
  });

  it("siirtää tapahtumat uudelle näkymälle, kun sama soitin otetaan käyttöön uudelleen", async () => {
    const player = await SpotifyPlayer.create(events, null);
    const next: PlayerEvents = {
      onPlayingChange: vi.fn(),
      onError: vi.fn(),
      onOutputChange: vi.fn(),
      onProgressChange: vi.fn(),
    };
    player.attach(next);
    expect(next.onOutputChange).toHaveBeenCalledWith("Tämä selain");
    expect(next.onPlayingChange).toHaveBeenCalledWith(false);

    FakeSdkPlayer.last.emit("playback_error", { message: "Cannot load track" });
    expect(next.onError).toHaveBeenCalledOnce();
    expect(events.onError).not.toHaveBeenCalled();
    player.disconnect();
  });

  it("seuraa soiton siirtoa toiselle laitteelle kesken kappaleen", async () => {
    vi.useFakeTimers();
    try {
      const player = await SpotifyPlayer.create(events, null);
      await player.play("spotify:track:1");
      playback = { is_playing: true, device: devices[1] };
      await vi.advanceTimersByTimeAsync(3100);
      expect(events.onOutputChange).toHaveBeenLastCalledWith("Olohuone");

      await player.pause();
      expect(calls.find((c) => c.url.includes("/me/player/pause"))?.url).toContain(
        "device_id=speaker-id",
      );
      player.disconnect();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ilmoittaa puuttuvasta laitteesta ja soittaa selaimessa", async () => {
    const player = await SpotifyPlayer.create(events, { name: "Keittiö", type: "Speaker" });
    await player.play("spotify:track:1");
    expect(events.onError).toHaveBeenCalledOnce();
    expect(playCall()?.url).toContain(`device_id=${BROWSER_ID}`);
  });

  it("ohjaa taukoa valitulle laitteelle eikä selaimelle", async () => {
    const player = await SpotifyPlayer.create(events, { name: "Olohuone", type: "Speaker" });
    await player.play("spotify:track:1");
    await player.pause();
    const pause = calls.find((c) => c.url.includes("/me/player/pause"));
    expect(pause?.url).toContain("device_id=speaker-id");
    player.disconnect();
  });

  it("siirtää soiton heti, kun laite vaihtuu kesken kappaleen", async () => {
    const player = await SpotifyPlayer.create(events, null);
    await player.play("spotify:track:1");
    await player.setOutput({ name: "Olohuone", type: "Speaker" });
    const transfer = calls.find((c) => c.url.endsWith("/me/player") && c.method === "PUT");
    expect(transfer).toBeDefined();
    expect(events.onOutputChange).toHaveBeenLastCalledWith("Olohuone");
    player.disconnect();
  });

  it("testikappale soi valitulla laitteella ja pysähtyy, kun näkymä vaihtuu", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const player = await SpotifyPlayer.create(events, { name: "Olohuone", type: "Speaker" });
    await player.playTest();
    expect(playCall()?.url).toContain("device_id=speaker-id");

    player.disconnect();
    await vi.waitFor(() => {
      const pause = calls.find((c) => c.url.includes("/me/player/pause"));
      expect(pause?.url).toContain("device_id=speaker-id");
    });
    vi.restoreAllMocks();
  });

  it("näyttää rajoitetun laitteen listassa mutta ei tätä selainta, eikä soita rajoitetulle laitteelle", async () => {
    const player = await SpotifyPlayer.create(events, { name: "Sonos", type: "Speaker" });
    const listed = await player.listDevices();
    expect(listed.map((d) => d.name)).toEqual(["MacBook", "Olohuone", "Sonos"]);

    await player.play("spotify:track:1");
    expect(events.onError).toHaveBeenCalledOnce();
    expect(playCall()?.url).toContain(`device_id=${BROWSER_ID}`);
  });

  it("ei kaadu, kun play/pause/transfer palauttaa 200 OK ja ei-JSON-tekstin", async () => {
    const baseFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        if (init.method === "PUT" && url.includes("/me/player")) {
          calls.push({ url, method: init.method });
          return new Response("oO_zMkho6LjZoUmZNNdURma8waE", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
          });
        }
        return baseFetch(url, init);
      }),
    );

    const player = await SpotifyPlayer.create(events, { name: "Olohuone", type: "Speaker" });
    await player.play("spotify:track:1");
    await player.pause();
    await player.setOutput({ name: "MacBook", type: "Computer" });
    expect(events.onError).not.toHaveBeenCalled();
    player.disconnect();
  });
});
