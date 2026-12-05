import {
  normalizeRoomCode,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type JoinRoomResponse,
  type RoomInfoResponse,
  type RoomRole,
} from "./protocol";

export class RoomApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function apiBase(): string {
  const configured = import.meta.env.VITE_MULTIPLAYER_URL?.trim();
  return configured ? configured.replace(/\/+$/, "") : "";
}

function wsBase(): string {
  const base = apiBase();
  if (base) {
    return base.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}`;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
  if (!res.ok) {
    throw new RoomApiError(
      data.code ?? "REQUEST_FAILED",
      data.message ?? `HTTP ${res.status}`,
      res.status,
    );
  }
  return data as T;
}

export async function createRoom(req: CreateRoomRequest): Promise<CreateRoomResponse> {
  const res = await fetch(`${apiBase()}/api/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
  });
  return parseJson<CreateRoomResponse>(res);
}

export async function fetchRoomInfo(roomCode: string): Promise<RoomInfoResponse> {
  const code = encodeURIComponent(normalizeRoomCode(roomCode));
  const res = await fetch(`${apiBase()}/api/rooms/${code}`);
  return parseJson<RoomInfoResponse>(res);
}

export async function joinRoomApi(roomCode: string, name: string): Promise<JoinRoomResponse> {
  const code = encodeURIComponent(normalizeRoomCode(roomCode));
  const res = await fetch(`${apiBase()}/api/rooms/${code}/join`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  return parseJson<JoinRoomResponse>(res);
}

export function roomWebSocketUrl(roomCode: string, role: RoomRole, token?: string | null): string {
  const code = encodeURIComponent(normalizeRoomCode(roomCode));
  const params = new URLSearchParams({ role });
  if (token) params.set("token", token);
  return `${wsBase()}/api/rooms/${code}/ws?${params.toString()}`;
}
