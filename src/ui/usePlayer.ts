import { useCallback, useEffect, useRef, useState } from "react";
import { loadOutputDevice, saveOutputDevice } from "../session";
import type { DevicePreference, SpotifyDevice } from "../spotify/api";
import { SpotifyPlayer, type PlayerEvents, type Progress } from "../spotify/player";

export type PlayerStatus = "off" | "connecting" | "ready" | "error";

export interface OutputControl {
  devices: SpotifyDevice[];
  preference: DevicePreference | null;
  /** Device on which the track is playing or last played. */
  name: string | null;
  refresh: () => void;
  select: (preference: DevicePreference | null) => void;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

const CLOSE_DELAY_MS = 5000;

interface SharedPlayer {
  player: Promise<SpotifyPlayer>;
  users: number;
  closeTimer?: ReturnType<typeof setTimeout>;
}

let shared: SharedPlayer | null = null;

/**
 * The same Spotify player serves both the setup screen and the game. If the previous player were closed and a new one
 * created immediately after, the new browser device would not register in Spotify in time and the first playback would fail ("Device not found").
 * The player is only closed after it has been unused for a short while.
 */
function acquirePlayer(events: PlayerEvents): {
  player: Promise<SpotifyPlayer>;
  release: () => void;
} {
  let lease = shared;
  let player: Promise<SpotifyPlayer>;
  if (lease) {
    clearTimeout(lease.closeTimer);
    lease.closeTimer = undefined;
    lease.users++;
    player = lease.player.then((p) => {
      p.attach(events);
      return p;
    });
  } else {
    const created = SpotifyPlayer.create(events, loadOutputDevice());
    const fresh: SharedPlayer = { player: created, users: 1 };
    lease = fresh;
    shared = fresh;
    created.catch(() => {
      if (shared === fresh) shared = null;
    });
    player = created;
  }

  const held = lease;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    held.users--;
    if (held.users > 0) return;
    held.closeTimer = setTimeout(() => {
      if (shared === held) shared = null;
      held.player.then(
        (p) => p.disconnect(),
        () => undefined,
      );
    }, CLOSE_DELAY_MS);
  };
  return { player, release };
}

/** Enables the Spotify player (browser as a Spotify device) when `enabled` is true, and releases it when the view unmounts. */
export function useSpotifyPlayer(enabled: boolean, onNotice: (message: string) => void) {
  const [player, setPlayer] = useState<SpotifyPlayer | null>(null);
  const [status, setStatus] = useState<PlayerStatus>(enabled ? "connecting" : "off");
  const [playing, setPlaying] = useState(false);
  const [outputName, setOutputName] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const notice = useRef(onNotice);
  useEffect(() => {
    notice.current = onNotice;
  });

  useEffect(() => {
    if (!enabled) {
      setPlayer(null);
      setStatus("off");
      setPlaying(false);
      setProgress(null);
      return;
    }
    setStatus("connecting");
    let cancelled = false;
    const lease = acquirePlayer({
      onPlayingChange: setPlaying,
      onError: (m) => notice.current(m),
      onOutputChange: setOutputName,
      onProgressChange: setProgress,
    });
    lease.player
      .then((p) => {
        if (cancelled) return;
        setPlayer(p);
        setStatus("ready");
      })
      .catch((e) => {
        if (cancelled) return;
        setStatus("error");
        notice.current(errorMessage(e));
      });
    return () => {
      cancelled = true;
      lease.release();
    };
  }, [enabled]);

  return { player, status, playing, outputName, progress };
}

/** List of playback devices and the user's selection. The selection is saved and used on both the setup screen and in-game. */
export function useOutputControl(
  player: SpotifyPlayer | null,
  name: string | null,
  onNotice: (message: string) => void,
): OutputControl {
  const [devices, setDevices] = useState<SpotifyDevice[]>([]);
  const [preference, setPreference] = useState<DevicePreference | null>(loadOutputDevice);

  const refresh = useCallback(() => {
    player
      ?.listDevices()
      .then(setDevices)
      .catch((e) => onNotice(errorMessage(e)));
  }, [player, onNotice]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const select = useCallback(
    (next: DevicePreference | null) => {
      saveOutputDevice(next);
      setPreference(next);
      player?.setOutput(next).catch((e) => onNotice(errorMessage(e)));
    },
    [player, onNotice],
  );

  return { devices, preference, name, refresh, select };
}
