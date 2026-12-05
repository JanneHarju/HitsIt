import { useCallback, useEffect, useRef, useState } from "react";
import { roomWebSocketUrl } from "./api";
import type { ClientMessage, RoomRole, RoomSnapshot, ServerMessage } from "./protocol";

export type SocketStatus = "connecting" | "connected" | "reconnecting" | "closed" | "error";

interface UseRoomSocketOptions {
  roomCode: string;
  role: RoomRole;
  token?: string | null;
  enabled?: boolean;
}

export function useRoomSocket({ roomCode, role, token, enabled = true }: UseRoomSocketOptions) {
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTriggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    let permanentlyClosed = false;

    const clearTimers = () => {
      clearTimeout(reconnectTimer);
      clearInterval(pingTimer);
    };

    const connect = () => {
      if (disposed || permanentlyClosed) return;
      clearTimers();
      setStatus((prev) => (prev === "connected" || attempt > 0 ? "reconnecting" : "connecting"));

      const url = roomWebSocketUrl(roomCode, role, token);
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        attempt = 0;
        setStatus("connected");
        setError(null);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "PING" } satisfies ClientMessage));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        if (disposed || typeof event.data !== "string") return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(event.data) as ServerMessage;
        } catch {
          return;
        }
        if (msg.type === "STATE") {
          setSnapshot(msg.snapshot);
        } else if (msg.type === "ERROR") {
          setError({ code: msg.code, message: msg.message });
        } else if (msg.type === "ROOM_CLOSED") {
          permanentlyClosed = true;
          setClosedReason(msg.reason);
          setStatus("closed");
          clearTimers();
        }
      };

      ws.onerror = () => {
        if (!disposed && !permanentlyClosed) {
          setStatus((s) => (s === "connected" ? "reconnecting" : "error"));
        }
      };

      ws.onclose = (ev) => {
        clearTimers();
        if (wsRef.current === ws) wsRef.current = null;
        if (disposed || permanentlyClosed) return;
        if (ev.code === 4000 || ev.code === 4001 || ev.code === 4002 || ev.code === 4004) {
          permanentlyClosed = true;
          setClosedReason(ev.reason || "CLOSED");
          setStatus("closed");
          return;
        }
        attempt++;
        const delay = Math.min(5000, 400 * 2 ** Math.min(attempt - 1, 4));
        setStatus("reconnecting");
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    const forceReconnectIfNeeded = () => {
      if (disposed || permanentlyClosed) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        attempt = 0;
        connect();
      } else if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "PING" } satisfies ClientMessage));
      }
    };

    reconnectTriggerRef.current = forceReconnectIfNeeded;

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        forceReconnectIfNeeded();
      }
    };
    const onOnline = () => forceReconnectIfNeeded();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    connect();

    return () => {
      disposed = true;
      reconnectTriggerRef.current = null;
      clearTimers();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [roomCode, role, token, enabled]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { snapshot, status, error, closedReason, send, clearError };
}
