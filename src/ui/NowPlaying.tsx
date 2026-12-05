import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { deviceLabel } from "../spotify/api";
import { progressAt, type Progress } from "../spotify/player";
import { DevicePicker } from "./DevicePicker";
import type { OutputControl, PlayerStatus } from "./usePlayer";

interface Props {
  status: PlayerStatus;
  playing: boolean;
  progress: Progress | null;
  output?: OutputControl;
  readOnly?: boolean;
  onToggle?: () => void;
  onRestart?: () => void;
  onVolume?: (volume: number) => void;
}

const formatTime = (ms: number) => {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

/** Track progress bar and timestamps. Display-only; seeking is not allowed. */
function ProgressBar({ progress }: { progress: Progress }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!progress.playing) return;
    let frame = requestAnimationFrame(function tick() {
      setNow(Date.now());
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [progress]);

  const position = progressAt(progress, now);
  const ratio = progress.durationMs > 0 ? position / progress.durationMs : 0;
  return (
    <div className="np-progress-wrap">
      <div
        className="np-progress"
        role="progressbar"
        aria-label={t("player.progress")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
      >
        <div className="np-progress-fill" style={{ width: `${ratio * 100}%` }} />
      </div>
      <div className="np-times">
        <span>{formatTime(position)}</span>
        <span>{progress.durationMs > 0 ? formatTime(progress.durationMs) : "–:––"}</span>
      </div>
    </div>
  );
}

/** Track info is hidden: only playback state and controls are shown. */
export function NowPlaying({
  status,
  playing,
  progress,
  output,
  readOnly = false,
  onToggle,
  onRestart,
  onVolume,
}: Props) {
  const { t } = useTranslation();
  const label =
    status === "off"
      ? t("player.testMode")
      : status === "connecting"
        ? t("player.connecting")
        : status === "error"
          ? t("player.unavailable")
          : playing
            ? output?.name
              ? t("player.playingOn", { name: deviceLabel(output.name) })
              : t("player.playing")
            : t("player.paused");

  return (
    <div className="now-playing">
      <div className={`mystery${playing ? " playing" : ""}`} aria-hidden>
        <div className="eq">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <span className="question">?</span>
      </div>
      <div className="np-side">
        <span className="np-label">{label}</span>
        {status === "ready" && progress && <ProgressBar progress={progress} />}
        {!readOnly && status === "ready" && onToggle && onRestart && onVolume && (
          <div className="np-controls">
            <button
              type="button"
              className="icon-btn"
              onClick={onToggle}
              title={t("player.togglePause")}
            >
              {playing ? "⏸" : "▶"}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onRestart}
              title={t("player.restart")}
            >
              ↺
            </button>
            <input
              type="range"
              min={0}
              max={100}
              defaultValue={80}
              aria-label={t("player.volume")}
              onChange={(e) => onVolume(Number(e.target.value) / 100)}
            />
          </div>
        )}
        {!readOnly && status === "ready" && output && (
          <div className="np-controls">
            <DevicePicker output={output} />
          </div>
        )}
      </div>
    </div>
  );
}
