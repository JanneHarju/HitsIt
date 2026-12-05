import i18n from "../i18n";

const SCOPES = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-read-playback-state",
  "user-modify-playback-state",
  "playlist-read-private",
  "playlist-read-collaborative",
];

const AUTH_KEY = "hitsIt.spotify.auth";
const PENDING_KEY = "hitsIt.spotify.pending";
const VERIFIER_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";

interface StoredAuth {
  clientId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

/** Spotify only allows https URLs or the 127.0.0.1 loopback, so the app is always opened from 127.0.0.1. */
export function redirectUri(): string {
  return `${window.location.origin}/`;
}

export function randomString(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => VERIFIER_CHARS[b % VERIFIER_CHARS.length]).join("");
}

export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  let binary = "";
  new Uint8Array(digest).forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function readAuth(): StoredAuth | null {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) ?? "null");
  } catch {
    return null;
  }
}

export function isLoggedIn(): boolean {
  return readAuth() !== null;
}

export function loggedInClientId(): string | null {
  return readAuth()?.clientId ?? null;
}

export function logout(): void {
  localStorage.removeItem(AUTH_KEY);
}

export async function startLogin(clientId: string): Promise<void> {
  const verifier = randomString(96);
  const state = randomString(16);
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, clientId }));

  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    scope: SCOPES.join(" "),
    redirect_uri: redirectUri(),
    state,
    code_challenge_method: "S256",
    code_challenge: await codeChallenge(verifier),
  });
  window.location.assign(`https://accounts.spotify.com/authorize?${params}`);
}

async function requestToken(body: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(
      detail.error_description ??
        detail.error ??
        i18n.t("errors.auth.exchangeFailed", { status: response.status }),
    );
  }
  return response.json();
}

function storeTokens(clientId: string, tokens: TokenResponse, previousRefresh?: string): void {
  const auth: StoredAuth = {
    clientId,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? previousRefresh ?? "",
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
  localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
}

/** Handles Spotify's redirect (?code=...). Returns null if the page is not a callback URL. */
export async function completeLoginFromUrl(): Promise<{ error?: string } | null> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const error = params.get("error");
  if (!code && !error) return null;

  window.history.replaceState(null, "", window.location.pathname);
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null");
  sessionStorage.removeItem(PENDING_KEY);

  if (error)
    return {
      error:
        error === "access_denied"
          ? i18n.t("errors.auth.cancelled")
          : i18n.t("errors.auth.providerError", { error }),
    };
  if (!pending || pending.state !== params.get("state"))
    return { error: i18n.t("errors.auth.stateMismatch") };

  try {
    const tokens = await requestToken({
      grant_type: "authorization_code",
      code: code!,
      redirect_uri: redirectUri(),
      client_id: pending.clientId,
      code_verifier: pending.verifier,
    });
    storeTokens(pending.clientId, tokens);
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

let refreshing: Promise<string> | null = null;

async function refresh(auth: StoredAuth): Promise<string> {
  try {
    const tokens = await requestToken({
      grant_type: "refresh_token",
      refresh_token: auth.refreshToken,
      client_id: auth.clientId,
    });
    storeTokens(auth.clientId, tokens, auth.refreshToken);
    return tokens.access_token;
  } catch (e) {
    logout();
    throw e;
  }
}

/** Returns a valid token, refreshing it if needed. */
export async function getAccessToken(forceRefresh = false): Promise<string> {
  const auth = readAuth();
  if (!auth) throw new Error(i18n.t("errors.auth.notSignedIn"));
  if (!forceRefresh && auth.expiresAt - Date.now() > 60_000) return auth.accessToken;
  refreshing ??= refresh(auth).finally(() => (refreshing = null));
  return refreshing;
}
