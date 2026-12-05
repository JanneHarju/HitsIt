import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  type CreateRoomRequest,
} from "../src/multiplayer/protocol";

export { GameRoom } from "./room";

export interface Env {
  GAME_ROOM: DurableObjectNamespace;
  ASSETS?: Fetcher;
}

const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

function withCors(response: Response): Response {
  if (response.status === 101) return response;
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, { status: response.status, headers });
}

function jsonError(code: string, message: string, status: number): Response {
  return withCors(
    new Response(JSON.stringify({ code, message }), {
      status,
      headers: { "content-type": "application/json; charset=utf-8" },
    }),
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      if (request.method === "POST" && url.pathname === "/api/rooms") {
        let body: CreateRoomRequest;
        try {
          body = (await request.json()) as CreateRoomRequest;
        } catch {
          return jsonError("BAD_JSON", "Invalid JSON body.", 400);
        }

        for (let attempt = 0; attempt < 5; attempt++) {
          const roomCode = generateRoomCode();
          const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(roomCode));
          const res = await stub.fetch("https://room/init", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...body, roomCode }),
          });
          if (res.status !== 409) {
            return withCors(res);
          }
        }
        return jsonError("ALLOCATION_FAILED", "Could not allocate room code.", 503);
      }

      const match = url.pathname.match(/^\/api\/rooms\/([^/]+)(?:\/(join|ws))?$/);
      if (match) {
        const roomCode = normalizeRoomCode(decodeURIComponent(match[1]));
        if (!isValidRoomCode(roomCode)) {
          return jsonError("INVALID_ROOM_CODE", "Invalid room code.", 400);
        }
        const action = match[2];
        const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(roomCode));

        if (!action && request.method === "GET") {
          return withCors(await stub.fetch("https://room/info", { method: "GET" }));
        }
        if (action === "join" && request.method === "POST") {
          const body = await request.text();
          return withCors(
            await stub.fetch("https://room/join", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body,
            }),
          );
        }
        if (action === "ws" && request.method === "GET") {
          const targetUrl = new URL("https://room/ws");
          targetUrl.search = url.search;
          return stub.fetch(new Request(targetUrl.toString(), request));
        }
      }

      return jsonError("NOT_FOUND", "API endpoint not found.", 404);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
};
