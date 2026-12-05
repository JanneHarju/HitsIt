import { builtinCandidates } from "../game/builtinTracks";
import i18n from "../i18n";
import {
  BROWSER_PREFERENCE,
  deviceLabel,
  findPreferredDevice,
  getDevices,
  getPlaybackState,
  isBrowserPreference,
  searchTrack,
  SpotifyApiError,
  spotifyCommand,
  type DevicePreference,
  type SpotifyDevice,
} from "./api";
import { getAccessToken } from "./auth";

export interface PlayerEvents {
  onPlayingChange: (playing: boolean) => void;
  onError: (message: string) => void;
  /** Device on which tracks are played. Emitted whenever it changes. */
  onOutputChange: (name: string) => void;
  onProgressChange: (progress: Progress | null) => void;
}

/** Track position at measurement time `at` (ms). Subsequent progress is calculated with `progressAt`. */
export interface Progress {
  positionMs: number;
  /** 0 when the track duration is not yet known. */
  durationMs: number;
  playing: boolean;
  at: number;
}

export function progressAt(progress: Progress, now: number): number {
  const position = progress.positionMs + (progress.playing ? now - progress.at : 0);
  return progress.durationMs > 0 ? Math.min(position, progress.durationMs) : position;
}

/** The event listener changes when the same player moves from the setup screen to the game. */
interface EventHub {
  events: PlayerEvents;
}

interface Output {
  id: string;
  name: string;
}

const SDK_DEVICE_NAME = "HitsIt (selain)";
const SDK_URL = "https://sdk.scdn.co/spotify-player.js";

function loadSdk(): Promise<void> {
  if (window.Spotify) return Promise.resolve();
  return new Promise((resolve, reject) => {
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.onerror = () => reject(new Error(i18n.t("errors.player.sdkLoad")));
    document.head.appendChild(script);
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isDeviceGone = (e: unknown): boolean => e instanceof SpotifyApiError && e.status === 404;

const POLL_MS = 3000;
const VOLUME_DEBOUNCE_MS = 150;
const TEST_MS = 10_000;
const TEST_SEARCH_ATTEMPTS = 3;

/**
 * The browser acts as its own Spotify device, so track info is not shown anywhere outside the game.
 * Playback goes to the user's selected device (e.g. external speakers) or to the browser.
 * Without a selection (automatic), playback continues on whichever device Spotify is currently playing on, and otherwise on the device the game last played on.
 * Spotify's plain "active device" is not used because it changes on pause and across other Spotify apps.
 */
export class SpotifyPlayer {
  /** True when the track is playing on a device other than the browser. The SDK cannot see playback then, so control and state go through the Web API. */
  private remote = false;
  private playing = false;
  private hasTrack = false;
  private progress: Progress | null = null;
  private outputId: string;
  private outputName: string = BROWSER_PREFERENCE.name;
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private volumeTimer: ReturnType<typeof setTimeout> | undefined;
  private testTimer: ReturnType<typeof setTimeout> | undefined;

  private constructor(
    private readonly player: Spotify.Player,
    private deviceId: string,
    private readonly hub: EventHub,
    private preference: DevicePreference | null,
  ) {
    this.outputId = deviceId;
    this.events.onOutputChange(preference?.name ?? BROWSER_PREFERENCE.name);
  }

  private get events(): PlayerEvents {
    return this.hub.events;
  }

  static async create(
    initialEvents: PlayerEvents,
    preference: DevicePreference | null,
  ): Promise<SpotifyPlayer> {
    await loadSdk();
    const hub: EventHub = { events: initialEvents };
    let instance: SpotifyPlayer | undefined;
    const player = new Spotify.Player({
      name: SDK_DEVICE_NAME,
      getOAuthToken: (callback) => {
        getAccessToken().then(callback, (e) => hub.events.onError(String(e.message ?? e)));
      },
      volume: 0.8,
    });

    const deviceId = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error(i18n.t("errors.player.noResponse"))),
        20_000,
      );
      player.addListener("ready", ({ device_id }) => {
        clearTimeout(timeout);
        // The SDK may reconnect with a new device ID.
        if (instance) instance.rebind(device_id);
        else resolve(device_id);
      });
      player.addListener("initialization_error", ({ message }) => {
        clearTimeout(timeout);
        reject(new Error(i18n.t("errors.player.unsupported", { message })));
      });
      player.addListener("authentication_error", ({ message }) =>
        hub.events.onError(i18n.t("errors.player.auth", { message })),
      );
      player.addListener("account_error", () =>
        hub.events.onError(i18n.t("errors.player.premium")),
      );
      player.addListener("playback_error", ({ message }) => {
        // The SDK complains about this when pause or seek is requested before the first track. It is not a real error.
        if (!/no list was loaded/i.test(message))
          hub.events.onError(i18n.t("errors.player.playFailed", { message }));
      });
      player.addListener("player_state_changed", (state) => {
        if (!state || !instance || instance.remote) return;
        instance.setPlaying(!state.paused);
        instance.setProgress({
          positionMs: state.position,
          durationMs: state.duration,
          playing: !state.paused,
          at: Date.now(),
        });
      });
      player.connect().then((ok) => {
        if (!ok) {
          clearTimeout(timeout);
          reject(new Error(i18n.t("errors.player.connect")));
        }
      });
    });

    instance = new SpotifyPlayer(player, deviceId, hub, preference);
    return instance;
  }

  /** Attaches the player to a new view and reports its current state. */
  attach(events: PlayerEvents): void {
    this.hub.events = events;
    events.onOutputChange(
      this.hasTrack ? this.outputName : (this.preference?.name ?? BROWSER_PREFERENCE.name),
    );
    events.onPlayingChange(this.playing);
    events.onProgressChange(this.progress);
  }

  private rebind(deviceId: string): void {
    if (deviceId === this.deviceId) return;
    if (this.outputId === this.deviceId) this.outputId = deviceId;
    this.deviceId = deviceId;
  }

  /** Browsers only allow audio after a user click, so this is called on a button press. */
  activate(): void {
    void this.player.activateElement();
  }

  async play(uri: string): Promise<void> {
    clearTimeout(this.testTimer);
    this.testTimer = undefined;
    let output = await this.findOutput();
    if (!output) {
      this.events.onError(i18n.t("errors.player.deviceFallback", { name: this.preference?.name }));
      output = this.browserOutput();
    }
    try {
      await this.startOn(output, uri);
    } catch (e) {
      if (!isDeviceGone(e) || output.id === this.deviceId) throw e;
      this.events.onError(i18n.t("errors.player.deviceNoResponse", { name: output.name }));
      await this.startOn(this.browserOutput(), uri);
    }
    this.hasTrack = true;
    if (this.remote) {
      this.setProgress({ positionMs: 0, durationMs: 0, playing: true, at: Date.now() });
      this.setPlaying(true);
    }
  }

  private async startOn(output: Output, uri: string): Promise<void> {
    this.useOutput(output);
    const start = () =>
      this.command(
        "play",
        {},
        { method: "PUT", body: JSON.stringify({ uris: [uri], position_ms: 0 }) },
      );
    // A newly created browser device may not appear in Spotify's API right away, so retry more often for it.
    const retryDelays = output.id === this.deviceId ? [600, 1500] : [600];
    let failure: unknown;
    for (const delay of [0, ...retryDelays]) {
      if (delay) {
        // A device sometimes needs to be transferred to active first. The next playback attempt will report any error.
        await this.transfer(output.id, false).catch(() => undefined);
        await sleep(delay);
      }
      try {
        return await start();
      } catch (e) {
        if (!isDeviceGone(e)) throw e;
        failure = e;
      }
    }
    throw failure;
  }

  /** Plays a short test track on the selected device so audio can be verified before the game. */
  async playTest(): Promise<void> {
    const tracks = builtinCandidates();
    let uri: string | undefined;
    for (let i = 0; i < TEST_SEARCH_ATTEMPTS && !uri; i++) {
      const pick = tracks[Math.floor(Math.random() * tracks.length)];
      uri = (await searchTrack(pick.title, pick.artist))?.uri;
    }
    if (!uri) throw new Error(i18n.t("errors.player.testTrackMissing"));
    await this.play(uri);
    this.testTimer = setTimeout(() => {
      this.testTimer = undefined;
      this.pause().catch(() => undefined);
    }, TEST_MS);
  }

  /** Switches the playback device. If a track is playing, playback is transferred immediately to the new device. */
  async setOutput(preference: DevicePreference | null): Promise<void> {
    this.preference = preference;
    if (!this.hasTrack) {
      this.events.onOutputChange(preference?.name ?? BROWSER_PREFERENCE.name);
      return;
    }
    const output = await this.findOutput();
    if (!output) throw new Error(i18n.t("errors.player.deviceMissing", { name: preference?.name }));
    // In automatic mode the track is already playing on the discovered device, so no transfer is needed.
    if (output.id !== this.outputId && !this.following)
      await this.transfer(output.id, this.playing);
    this.useOutput(output);
  }

  /** All devices returned by Spotify excluding this browser. Restricted ones cannot be selected, but are shown so the reason a device is missing is visible. */
  async listDevices(): Promise<SpotifyDevice[]> {
    const devices = await getDevices();
    return devices.filter((d) => d.id !== this.deviceId);
  }

  async pause(): Promise<void> {
    clearTimeout(this.testTimer);
    this.testTimer = undefined;
    if (!this.remote) return this.hasTrack ? this.player.pause() : undefined;
    if (!this.playing) return;
    await this.command("pause");
    this.setPlaying(false);
  }

  async togglePlay(): Promise<void> {
    if (!this.remote) return this.hasTrack ? this.player.togglePlay() : undefined;
    if (this.playing) await this.pause();
    else await this.resume();
  }

  async restart(): Promise<void> {
    if (!this.remote) {
      if (!this.hasTrack) return;
      await this.player.seek(0);
      return this.player.resume();
    }
    await this.command("seek", { position_ms: "0" });
    if (this.progress) this.setProgress({ ...this.progress, positionMs: 0, at: Date.now() });
    if (!this.playing) await this.resume();
  }

  async setVolume(volume: number): Promise<void> {
    if (!this.remote) return this.player.setVolume(volume);
    // The slider emits values rapidly, so requests are coalesced to avoid rate limits.
    clearTimeout(this.volumeTimer);
    this.volumeTimer = setTimeout(() => {
      this.command("volume", { volume_percent: String(Math.round(volume * 100)) }).catch(
        () => undefined,
      );
    }, VOLUME_DEBOUNCE_MS);
  }

  disconnect(): void {
    this.stopPolling();
    clearTimeout(this.volumeTimer);
    // Otherwise a remote device would keep playing the test track after the view has already changed.
    if (this.testTimer && this.remote) this.command("pause").catch(() => undefined);
    clearTimeout(this.testTimer);
    this.player.disconnect();
  }

  private browserOutput(): Output {
    return { id: this.deviceId, name: BROWSER_PREFERENCE.name };
  }

  private get following(): boolean {
    return this.preference === null;
  }

  /** Returns null if the selected device is not found. */
  private async findOutput(): Promise<Output | null> {
    if (!this.preference) return this.followOutput();
    if (isBrowserPreference(this.preference)) return this.browserOutput();
    const device = findPreferredDevice(await getDevices(), this.preference);
    return device?.id ? { id: device.id, name: device.name } : null;
  }

  /** Playback continues on the device currently playing music. If nothing is playing, uses the device the game last played on (browser first). */
  private async followOutput(): Promise<Output> {
    try {
      const state = await getPlaybackState();
      const device = state?.device;
      if (state?.is_playing && device?.id && !this.isStaleBrowser(device)) {
        if (!device.is_restricted) return { id: device.id, name: device.name };
        this.events.onError(
          i18n.t("errors.player.deviceRestricted", {
            device: device.name,
            output: deviceLabel(this.outputName),
          }),
        );
      }
    } catch {
      // Fall back to the last used device if playback state could not be fetched.
    }
    return { id: this.outputId, name: this.outputName };
  }

  /** A browser player from a previous page or test may still appear in Spotify's playback state after closing, but it can no longer be played to. */
  private isStaleBrowser(device: SpotifyDevice): boolean {
    return device.name === SDK_DEVICE_NAME && device.id !== this.deviceId;
  }

  private useOutput(output: Output): void {
    this.outputId = output.id;
    this.outputName = output.name;
    this.remote = output.id !== this.deviceId;
    this.events.onOutputChange(output.name);
    // In automatic mode, state is also polled in the browser so transferring playback to another device is noticed.
    if (this.remote || this.following) this.startPolling();
    else this.stopPolling();
  }

  private transfer(id: string, play: boolean): Promise<void> {
    return spotifyCommand("/me/player", {
      method: "PUT",
      body: JSON.stringify({ device_ids: [id], play }),
    });
  }

  /** Commands are always targeted specifically at the playback device so they don't hit Spotify's currently active device. */
  private command(
    path: string,
    params: Record<string, string> = {},
    init: RequestInit = { method: "PUT" },
  ): Promise<void> {
    const query = new URLSearchParams({ ...params, device_id: this.outputId });
    return spotifyCommand(`/me/player/${path}?${query}`, init);
  }

  private setPlaying(playing: boolean): void {
    this.playing = playing;
    this.events.onPlayingChange(playing);
    const progress = this.progress;
    if (progress && progress.playing !== playing) {
      const now = Date.now();
      this.setProgress({ ...progress, positionMs: progressAt(progress, now), playing, at: now });
    }
  }

  private setProgress(progress: Progress | null): void {
    this.progress = progress;
    this.events.onProgressChange(progress);
  }

  private async resume(): Promise<void> {
    await this.command("play");
    this.setPlaying(true);
  }

  private startPolling(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => void this.syncState(), POLL_MS);
  }

  private stopPolling(): void {
    clearInterval(this.pollTimer);
    this.pollTimer = undefined;
  }

  /** The SDK does not report playback on another device, so state is read from the Web API. */
  private async syncState(): Promise<void> {
    if (!this.hasTrack) return;
    try {
      const state = await getPlaybackState();
      const device = state?.device;
      if (!state || !device) return;
      // The user transferred playback in Spotify to another device, so the game follows along.
      if (
        this.following &&
        state.is_playing &&
        device.id &&
        device.id !== this.outputId &&
        !device.is_restricted &&
        !this.isStaleBrowser(device)
      ) {
        this.useOutput({ id: device.id, name: device.name });
      }
      if (this.remote && state.is_playing !== this.playing) this.setPlaying(state.is_playing);
      if (this.remote && device.id === this.outputId && state.item) {
        this.setProgress({
          positionMs: state.progress_ms ?? 0,
          durationMs: state.item.duration_ms,
          playing: state.is_playing,
          at: Date.now(),
        });
      }
    } catch {
      // The next poll will fix the state.
    }
  }
}
