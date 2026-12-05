import { useTranslation } from "react-i18next";
import {
  BROWSER_PREFERENCE,
  deviceLabel,
  isBrowserPreference,
  isSameDevice,
  isUsableDevice,
} from "../spotify/api";
import type { OutputControl } from "./usePlayer";

const AUTO_VALUE = "";
const deviceValue = (d: { name: string; type: string }) => `${d.type}::${d.name}`;

/** Playback device selection and device list refresh. */
export function DevicePicker({ output }: { output: OutputControl }) {
  const { t } = useTranslation();
  const { devices, preference, refresh, select } = output;
  const missing =
    preference !== null &&
    !isBrowserPreference(preference) &&
    !devices.some((d) => isSameDevice(d, preference));
  const choose = (value: string) => {
    if (value === AUTO_VALUE) return null;
    if (value === deviceValue(BROWSER_PREFERENCE)) return BROWSER_PREFERENCE;
    return devices.find((d) => deviceValue(d) === value) ?? preference;
  };

  return (
    <>
      <select
        className="device-select"
        aria-label={t("device.label")}
        value={preference ? deviceValue(preference) : AUTO_VALUE}
        onChange={(e) => select(choose(e.target.value))}
      >
        <option value={AUTO_VALUE}>{t("device.auto")}</option>
        <option value={deviceValue(BROWSER_PREFERENCE)}>{t("common.thisBrowser")}</option>
        {missing && preference && (
          <option value={deviceValue(preference)}>
            {t("device.missing", { name: preference.name })}
          </option>
        )}
        {devices.map((d) => (
          <option key={deviceValue(d)} value={deviceValue(d)} disabled={!isUsableDevice(d)}>
            {deviceLabel(d.name)}
            {!isUsableDevice(d) && ` ${t("device.restricted")}`}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="icon-btn small"
        onClick={refresh}
        title={t("device.refresh")}
      >
        ↻
      </button>
    </>
  );
}
