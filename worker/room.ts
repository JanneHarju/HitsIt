import { DurableObject } from "cloudflare:workers";
import type {
  ClientMessage,
  CreateRoomRequest,
  JoinRoomRequest,
  RoomRole,
  ServerMessage,
} from "../src/multiplayer/protocol";
import {
  authenticateViewer,
  buildRoomSnapshot,
  createRoomState,
  getRoomInfo,
  handleRoomMessage,
  joinRoom,
  type RoomPresence,
  type StoredRoomState,
} from "../src/multiplayer/roomEngine";

interface WsAttachment {
  role: RoomRole;
  token: string | null;
}

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export class GameRoom extends DurableObject {
  private roomState: StoredRoomState | null = null;

  private async loadState(): Promise<StoredRoomState | null> {
    if (!this.roomState) {
      this.roomState = (await this.ctx.storage.get<StoredRoomState>("room")) ?? null;
    }
    return this.roomState;
  }

  private async saveState(state: StoredRoomState): Promise<void> {
    this.roomState = state;
    await this.ctx.storage.put("room", state);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
  }

  private getPresence(state: StoredRoomState, exclude?: WebSocket): RoomPresence {
    let hostConnected = false;
    const connectedPlayerIds = new Set<number>();

    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (!att) continue;
      const auth = authenticateViewer(state, att.role, att.token);
      if (!auth) continue;
      if (auth.role === "host") {
        hostConnected = true;
        if (auth.playerId !== null) connectedPlayerIds.add(auth.playerId);
      } else if (auth.role === "player" && auth.playerId !== null) {
        connectedPlayerIds.add(auth.playerId);
      }
    }

    return { hostConnected, connectedPlayerIds };
  }

  private broadcastState(state: StoredRoomState, exclude?: WebSocket): void {
    const presence = this.getPresence(state, exclude);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (!att) continue;
      const auth = authenticateViewer(state, att.role, att.token);
      if (!auth) {
        try {
          ws.send(
            JSON.stringify({ type: "ROOM_CLOSED", reason: "REMOVED" } satisfies ServerMessage),
          );
          ws.close(4001, "Removed from room");
        } catch {
          // Socket already closed.
        }
        continue;
      }
      const snapshot = buildRoomSnapshot(state, auth, presence);
      try {
        ws.send(JSON.stringify({ type: "STATE", snapshot } satisfies ServerMessage));
      } catch {
        // Ignore dead socket; webSocketClose/webSocketError will clean up.
      }
    }
  }

  async alarm(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(JSON.stringify({ type: "ROOM_CLOSED", reason: "EXPIRED" } satisfies ServerMessage));
        ws.close(4002, "Room expired");
      } catch {
        // Ignore.
      }
    }
    this.roomState = null;
    await this.ctx.storage.deleteAll();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/init") {
      const existing = await this.loadState();
      if (existing) {
        return jsonResponse({ code: "ROOM_EXISTS", message: "Room already exists." }, 409);
      }
      const body = (await request.json()) as { roomCode: string } & CreateRoomRequest;
      const created = createRoomState(body.roomCode, body);
      await this.saveState(created.state);
      return jsonResponse(
        {
          roomCode: body.roomCode,
          hostToken: created.hostToken,
          playerId: created.playerId,
        },
        201,
      );
    }

    const state = await this.loadState();
    if (!state) {
      return jsonResponse({ code: "ROOM_NOT_FOUND", message: "Room not found." }, 404);
    }

    if (request.method === "GET" && url.pathname === "/info") {
      return jsonResponse(getRoomInfo(state));
    }

    if (request.method === "POST" && url.pathname === "/join") {
      const body = (await request.json()) as JoinRoomRequest;
      const result = joinRoom(state, body.name ?? "");
      if (!result.ok) {
        return jsonResponse({ code: result.code, message: result.message }, result.status);
      }
      await this.saveState(result.state);
      this.broadcastState(result.state);
      return jsonResponse({
        roomCode: result.state.roomCode,
        role: "player",
        playerId: result.playerId,
        token: result.token,
      });
    }

    if (request.method === "GET" && url.pathname === "/ws") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return jsonResponse({ code: "UPGRADE_REQUIRED", message: "Expected WebSocket." }, 426);
      }
      const roleParam = url.searchParams.get("role");
      const token = url.searchParams.get("token");
      if (roleParam !== "host" && roleParam !== "player" && roleParam !== "tv") {
        return jsonResponse({ code: "INVALID_ROLE", message: "Invalid role." }, 400);
      }
      const auth = authenticateViewer(state, roleParam, token);
      if (!auth) {
        return jsonResponse({ code: "UNAUTHORIZED", message: "Invalid room credentials." }, 401);
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ role: roleParam, token } satisfies WsAttachment);

      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
      this.broadcastState(state);

      return new Response(null, { status: 101, webSocket: client });
    }

    return jsonResponse({ code: "NOT_FOUND", message: "Not found." }, 404);
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    let parsed: ClientMessage;
    try {
      parsed = JSON.parse(message) as ClientMessage;
    } catch {
      ws.send(
        JSON.stringify({
          type: "ERROR",
          code: "BAD_JSON",
          message: "Invalid message payload.",
        } satisfies ServerMessage),
      );
      return;
    }

    if (parsed.type === "PING") {
      ws.send(JSON.stringify({ type: "PONG" } satisfies ServerMessage));
      return;
    }

    const state = await this.loadState();
    if (!state) {
      ws.send(JSON.stringify({ type: "ROOM_CLOSED", reason: "NOT_FOUND" } satisfies ServerMessage));
      ws.close(4004, "Room not found");
      return;
    }

    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (!att) {
      ws.close(4001, "Missing attachment");
      return;
    }
    const auth = authenticateViewer(state, att.role, att.token);
    if (!auth) {
      ws.send(
        JSON.stringify({ type: "ROOM_CLOSED", reason: "UNAUTHORIZED" } satisfies ServerMessage),
      );
      ws.close(4001, "Unauthorized");
      return;
    }

    const result = handleRoomMessage(state, auth, parsed);
    if (result.closedReason) {
      for (const client of this.ctx.getWebSockets()) {
        try {
          client.send(
            JSON.stringify({
              type: "ROOM_CLOSED",
              reason: result.closedReason,
            } satisfies ServerMessage),
          );
          client.close(4000, "Room closed");
        } catch {
          // Ignore.
        }
      }
      this.roomState = null;
      await this.ctx.storage.deleteAll();
      return;
    }

    if (result.error) {
      ws.send(
        JSON.stringify({
          type: "ERROR",
          code: result.error.code,
          message: result.error.message,
        } satisfies ServerMessage),
      );
      return;
    }

    if (result.state !== state) {
      await this.saveState(result.state);
    }
    if (result.broadcast) {
      this.broadcastState(result.state);
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const state = await this.loadState();
    if (state) {
      this.broadcastState(state, ws);
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    const state = await this.loadState();
    if (state) {
      this.broadcastState(state, ws);
    }
  }
}
