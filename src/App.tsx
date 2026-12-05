import { useCallback, useEffect, useState } from "react";
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  RouterProvider,
  useLocation,
  useNavigate,
  useOutletContext,
} from "react-router";
import {
  canResumeSession,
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
import { JoinScreen } from "./ui/JoinScreen";
import { RoomScreen } from "./ui/RoomScreen";
import { SettingsScreen } from "./ui/SettingsScreen";
import { SetupScreen } from "./ui/SetupScreen";
import { TvScreen } from "./ui/TvScreen";

interface AppContext {
  authError?: string;
  settings: Settings;
  loggedIn: boolean;
  session: Session | null;
  resume: Session | null;
  updateSettings: (patch: Partial<Settings>) => void;
  handleLogout: () => void;
  clearAuthError: () => void;
  startSession: (session: Session) => void;
  exitGame: () => void;
  leaveGame: () => void;
  discardResume: () => void;
}

function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState<string>();
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [loggedIn, setLoggedIn] = useState<boolean>(isLoggedIn);
  const [session, setSession] = useState<Session | null>(null);
  const [resume, setResume] = useState<Session | null>(() => loadSession());

  useEffect(() => {
    completeLoginFromUrl().then((result) => {
      if (result?.error) setAuthError(result.error);
      setLoggedIn(isLoggedIn());
      setReady(true);
    });
  }, []);

  useEffect(() => saveSettings(settings), [settings]);

  useEffect(() => {
    if (location.pathname === "/setup") {
      setResume(loadSession());
    }
  }, [location.pathname]);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })),
    [],
  );
  const handleLogout = useCallback(() => setLoggedIn(false), []);
  const clearAuthError = useCallback(() => setAuthError(undefined), []);

  const startSession = useCallback(
    (nextSession: Session) => {
      setSession(nextSession);
      navigate("/game");
    },
    [navigate],
  );

  const exitGame = useCallback(() => {
    saveSession(null);
    setResume(null);
    setSession(null);
    navigate("/setup", { replace: true });
  }, [navigate]);

  const leaveGame = useCallback(() => {
    setSession(null);
    setResume(loadSession());
  }, []);

  const discardResume = useCallback(() => {
    saveSession(null);
    setResume(null);
  }, []);

  if (!ready) {
    return (
      <div className="loading">
        <div className="spinner" />
      </div>
    );
  }

  const context: AppContext = {
    authError,
    settings,
    loggedIn,
    session,
    resume,
    updateSettings,
    handleLogout,
    clearAuthError,
    startSession,
    exitGame,
    leaveGame,
    discardResume,
  };

  return <Outlet context={context} />;
}

function InitialRedirect() {
  const { authError } = useOutletContext<AppContext>();
  const target = authError ? "/settings" : "/setup";
  return <Navigate to={target} replace />;
}

function SetupRoute() {
  const navigate = useNavigate();
  const { settings, loggedIn, resume, updateSettings, handleLogout, startSession, discardResume } =
    useOutletContext<AppContext>();

  return (
    <SetupScreen
      settings={settings}
      loggedIn={loggedIn}
      resume={resume}
      onUpdate={updateSettings}
      onLogout={handleLogout}
      onOpenSettings={() => navigate("/settings")}
      onStart={startSession}
      onResume={startSession}
      onDiscard={discardResume}
    />
  );
}

function SettingsRoute() {
  const navigate = useNavigate();
  const { settings, loggedIn, authError, updateSettings, handleLogout, clearAuthError } =
    useOutletContext<AppContext>();

  return (
    <SettingsScreen
      settings={settings}
      loggedIn={loggedIn}
      authError={authError}
      onUpdate={updateSettings}
      onLogout={handleLogout}
      onClearAuthError={clearAuthError}
      onBack={() => {
        clearAuthError();
        navigate("/setup");
      }}
    />
  );
}

function GameRoute() {
  const { settings, loggedIn, authError, session, resume, exitGame, leaveGame } =
    useOutletContext<AppContext>();

  const activeSession = session ?? (canResumeSession(resume, loggedIn) ? resume : null);
  if (!activeSession) {
    const fallback = needsInitialSettings(settings, loggedIn, authError) ? "/settings" : "/setup";
    return <Navigate to={fallback} replace />;
  }

  return <GameScreen session={activeSession} onExit={exitGame} onLeave={leaveGame} />;
}

function RoomRoute() {
  const navigate = useNavigate();
  const { settings, loggedIn } = useOutletContext<AppContext>();
  return (
    <RoomScreen
      settings={settings}
      loggedIn={loggedIn}
      onOpenSettings={() => navigate("/settings")}
    />
  );
}

const router = createBrowserRouter([
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <InitialRedirect /> },
      { path: "setup", element: <SetupRoute /> },
      { path: "settings", element: <SettingsRoute /> },
      { path: "game", element: <GameRoute /> },
      { path: "join", element: <JoinScreen /> },
      { path: "join/:code", element: <JoinScreen /> },
      { path: "room/:code", element: <RoomRoute /> },
      { path: "tv", element: <TvScreen /> },
      { path: "tv/:code", element: <TvScreen /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
