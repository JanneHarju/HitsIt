import { useEffect, useState } from "react";
import { loadSession, saveSession, type Session } from "./session";
import { completeLoginFromUrl } from "./spotify/auth";
import { GameScreen } from "./ui/GameScreen";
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
    <SetupScreen
      authError={authError}
      resume={resume}
      onStart={setSession}
      onResume={setSession}
      onDiscard={() => {
        saveSession(null);
        setResume(null);
      }}
    />
  );
}
