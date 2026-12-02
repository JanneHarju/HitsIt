import { BROWSER_PREFERENCE, isBrowserPreference, isSameDevice, isUsableDevice } from '../spotify/api';
import type { OutputControl } from './usePlayer';

const AUTO_VALUE = '';
const deviceValue = (d: { name: string; type: string }) => `${d.type}::${d.name}`;

/** Soittolaitteen valinta ja laitelistan päivitys. */
export function DevicePicker({ output }: { output: OutputControl }) {
  const { devices, preference, refresh, select } = output;
  const missing = preference !== null && !isBrowserPreference(preference) && !devices.some((d) => isSameDevice(d, preference));
  const choose = (value: string) => {
    if (value === AUTO_VALUE) return null;
    if (value === deviceValue(BROWSER_PREFERENCE)) return BROWSER_PREFERENCE;
    return devices.find((d) => deviceValue(d) === value) ?? preference;
  };

  return (
    <>
      <select
        className="device-select"
        aria-label="Soittolaite"
        value={preference ? deviceValue(preference) : AUTO_VALUE}
        onChange={(e) => select(choose(e.target.value))}
      >
        <option value={AUTO_VALUE}>Automaattinen (jatka siellä missä soi)</option>
        <option value={deviceValue(BROWSER_PREFERENCE)}>{BROWSER_PREFERENCE.name}</option>
        {missing && preference && <option value={deviceValue(preference)}>{preference.name} (ei löydy)</option>}
        {devices.map((d) => (
          <option key={deviceValue(d)} value={deviceValue(d)} disabled={!isUsableDevice(d)}>
            {d.name}
            {!isUsableDevice(d) && ' (Spotify ei salli ohjausta)'}
          </option>
        ))}
      </select>
      <button type="button" className="icon-btn small" onClick={refresh} title="Päivitä laitelista">
        ↻
      </button>
    </>
  );
}
