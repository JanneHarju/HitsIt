import { useCallback, useEffect, useState } from "react";
import {
  loadSession,
  loadSettings,
  needsInitialSettings,
  saveSession,
  saveSettings,
  type Session,
  type Settings,
} from "./session";
import { completeLoginFromUrl, isLoggedIn } from "./spotify/auth";
import { GameScreen } from "./ui/GameScreen";
import { SettingsScreen } from "./ui/SettingsScreen";
import { SetupScreen } from "./ui/SetupScreen";

export function App() {
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState<string>();
  const [session, setSession] = useState<Session | null>(null);
  const [resume, setResume] = useState<Session | null>(() => loadSession());

  useEffect(() => {
    completeLoginFromUrl().then((result) => {
      if (result?.error) setAuthError(result.error);
      setReady(true);
    });
  }, []);

  if (!ready)
    return (
      <div className="loading">
        <div className="spinner" />
      </div>
    );

  if (session) {
    return (
      <GameScreen
        session={session}
        onExit={() => {
          saveSession(null);
          setResume(null);
          setSession(null);
        }}
      />
    );
  }

  return (
    <Lobby
      authError={authError}
      resume={resume}
      onClearAuthError={() => setAuthError(undefined)}
      onStart={setSession}
      onResume={setSession}
      onDiscard={() => {
        saveSession(null);
        setResume(null);
      }}
    />
  );
}

function Lobby({
  authError,
  resume,
  onClearAuthError,
  onStart,
  onResume,
  onDiscard,
}: {
  authError?: string;
  resume: Session | null;
  onClearAuthError: () => void;
  onStart: (session: Session) => void;
  onResume: (session: Session) => void;
  onDiscard: () => void;
}) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [loggedIn, setLoggedIn] = useState<boolean>(isLoggedIn);
  const [page, setPage] = useState<"setup" | "settings">(() =>
    needsInitialSettings(settings, loggedIn, authError) ? "settings" : "setup",
  );

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })),
    [],
  );
  const handleLogout = useCallback(() => setLoggedIn(false), []);
  useEffect(() => saveSettings(settings), [settings]);

  if (page === "settings") {
    return (
      <SettingsScreen
        settings={settings}
        loggedIn={loggedIn}
        authError={authError}
        onUpdate={updateSettings}
        onLogout={handleLogout}
        onClearAuthError={onClearAuthError}
        onBack={() => {
          onClearAuthError();
          setPage("setup");
        }}
      />
    );
  }

  return (
    <SetupScreen
      settings={settings}
      loggedIn={loggedIn}
      resume={resume}
      onUpdate={updateSettings}
      onLogout={handleLogout}
      onOpenSettings={() => setPage("settings")}
      onStart={onStart}
      onResume={onResume}
      onDiscard={onDiscard}
    />
  );
}
