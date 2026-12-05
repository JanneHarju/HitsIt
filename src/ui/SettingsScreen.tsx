import { useCallback, useEffect, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { LanguageSwitcher } from "../i18n/LanguageSwitcher";
import type { Settings } from "../session";
import { getProfile, type Profile } from "../spotify/api";
import { isLoggedIn, logout, redirectUri, startLogin } from "../spotify/auth";
import { DevicePicker } from "./DevicePicker";
import { useOutputControl, useSpotifyPlayer } from "./usePlayer";

interface Props {
  settings: Settings;
  loggedIn: boolean;
  authError?: string;
  onUpdate: (patch: Partial<Settings>) => void;
  onLogout: () => void;
  onClearAuthError: () => void;
  onBack: () => void;
}

const CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/i;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function SpotifyHowTo({ defaultOpen }: { defaultOpen: boolean }) {
  const { t } = useTranslation();
  return (
    <details className="how-to" open={defaultOpen}>
      <summary>{t("setup.connect.heading")}</summary>
      <ol>
        <li>
          <Trans
            i18nKey="setup.connect.step1"
            components={{
              a: (
                <a
                  href="https://developer.spotify.com/dashboard"
                  target="_blank"
                  rel="noreferrer"
                />
              ),
            }}
          />
        </li>
        <li>
          <Trans
            i18nKey="setup.connect.step2"
            values={{ uri: redirectUri() }}
            components={{ em: <em />, code: <code /> }}
          />
        </li>
        <li>
          <Trans i18nKey="setup.connect.step3" components={{ em: <em /> }} />
        </li>
      </ol>
    </details>
  );
}

function ClientIdForm({
  clientId,
  buttonLabel,
  onChange,
  onConnect,
}: {
  clientId: string;
  buttonLabel: string;
  onChange: (value: string) => void;
  onConnect: () => void;
}) {
  const { t } = useTranslation();
  const valid = CLIENT_ID_PATTERN.test(clientId.trim());
  return (
    <>
      <div className="row">
        <input
          type="text"
          placeholder={t("setup.connect.clientIdPlaceholder")}
          value={clientId}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
        />
        <button type="button" className="primary" disabled={!valid} onClick={onConnect}>
          {buttonLabel}
        </button>
      </div>
      {clientId && !valid && <p className="muted">{t("setup.connect.clientIdFormat")}</p>}
    </>
  );
}

export function SettingsScreen({
  settings,
  loggedIn,
  authError,
  onUpdate,
  onLogout,
  onClearAuthError,
  onBack,
}: Props) {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(authError ?? null);

  const spotify = settings.mode === "spotify";

  const showError = useCallback((message: string) => setError(message), []);
  const {
    player,
    status: playerStatus,
    playing,
    outputName,
  } = useSpotifyPlayer(spotify && loggedIn, showError);
  const output = useOutputControl(player, outputName, showError);

  const testSound = () => {
    if (!player) return;
    // Browsers only allow audio after a user action.
    player.activate();
    setError(null);
    const action = playing ? player.pause() : player.playTest();
    action.catch((e) => setError(errorText(e)));
  };

  useEffect(() => {
    if (!loggedIn || !spotify) return;
    let cancelled = false;
    getProfile()
      .then((me) => {
        if (!cancelled) setProfile(me);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(t("setup.errors.profile", { error: errorText(e) }));
        if (!isLoggedIn()) onLogout();
      });
    return () => {
      cancelled = true;
    };
  }, [loggedIn, spotify, t, onLogout]);

  const login = async () => {
    setError(null);
    onClearAuthError();
    try {
      await startLogin(settings.clientId.trim());
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className="setup">
      <div className="setup-toolbar">
        <button type="button" className="ghost" onClick={onBack}>
          {t("settingsPage.back")}
        </button>
        <LanguageSwitcher />
      </div>

      <header className="settings-header">
        <h1>{t("settingsPage.title")}</h1>
        <p className="muted">{t("settingsPage.subtitle")}</p>
      </header>

      {error && (
        <div className="notice" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setError(null);
              onClearAuthError();
            }}
          >
            ✕
          </button>
        </div>
      )}

      <section className="panel">
        <h2>{t("setup.player.heading")}</h2>
        <div className="segmented">
          <button
            type="button"
            className={spotify ? "on" : ""}
            onClick={() => onUpdate({ mode: "spotify" })}
          >
            {t("setup.player.spotify")}
          </button>
          <button
            type="button"
            className={!spotify ? "on" : ""}
            onClick={() => onUpdate({ mode: "demo" })}
          >
            {t("setup.player.test")}
          </button>
        </div>

        {!spotify && <p className="muted">{t("setup.player.testHelp")}</p>}

        {spotify && loggedIn && (
          <>
            <div className="row">
              <span className="ok">
                {t("setup.spotify.connected", {
                  profile: profile ? ` (${profile.display_name ?? profile.id})` : "",
                })}
              </span>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  logout();
                  onLogout();
                  setProfile(null);
                }}
              >
                {t("setup.spotify.logout")}
              </button>
            </div>

            <h3>{t("setup.device.label")}</h3>
            {playerStatus === "ready" ? (
              <div className="row">
                <DevicePicker output={output} />
                <button type="button" className="secondary" onClick={testSound}>
                  {playing ? t("setup.device.stopTest") : t("setup.device.testSound")}
                </button>
              </div>
            ) : (
              <p className="muted">
                {playerStatus === "error"
                  ? t("setup.device.unavailable")
                  : t("setup.device.connecting")}
              </p>
            )}
            <p className="muted">{t("setup.device.autoHelp")}</p>
            <details className="how-to">
              <summary>{t("setup.device.speakerTrouble")}</summary>
              <ul>
                <li>{t("setup.device.restricted")}</li>
                <li>
                  <Trans i18nKey="setup.device.workaround" components={{ em: <em /> }} />
                </li>
                <li>{t("setup.device.refreshHint")}</li>
              </ul>
            </details>

            <details className="how-to">
              <summary>{t("setup.connect.clientIdSummary")}</summary>
              <ClientIdForm
                clientId={settings.clientId}
                buttonLabel={t("setup.connect.reconnect")}
                onChange={(clientId) => onUpdate({ clientId })}
                onConnect={login}
              />
            </details>
          </>
        )}

        {spotify && !loggedIn && (
          <>
            <SpotifyHowTo defaultOpen={!settings.clientId} />
            <ClientIdForm
              clientId={settings.clientId}
              buttonLabel={t("setup.connect.button")}
              onChange={(clientId) => onUpdate({ clientId })}
              onConnect={login}
            />
          </>
        )}
      </section>

      <div className="actions center">
        <button type="button" className="primary" onClick={onBack}>
          {t("settingsPage.done")}
        </button>
      </div>
    </div>
  );
}
