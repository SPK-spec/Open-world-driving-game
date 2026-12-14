import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SPAWN_POINT,
  type CarId,
  type CarTuning,
  type ChatMessage,
  type ClientToServerMessage,
  type PlayerTransform,
  type RemotePlayer,
  type ServerToClientMessage,
} from '../types/game';

interface UseMultiplayerOptions {
  driverName: string;
  carId: CarId;
  tuning: CarTuning;
  getInitialTransform: () => PlayerTransform;
  onRejoinResetSpawn?: () => void;
  onRemoteHorn?: (playerId: string) => void;
}

export function useMultiplayer({
  driverName,
  carId,
  tuning,
  getInitialTransform,
  onRejoinResetSpawn,
  onRemoteHorn,
}: UseMultiplayerOptions) {
  const [connected, setConnected] = useState(false);
  const [localId, setLocalId] = useState<string | null>(null);
  const [remotePlayers, setRemotePlayers] = useState<RemotePlayer[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const localIdRef = useRef<string | null>(null);
  const playersMapRef = useRef<Map<string, RemotePlayer>>(new Map());
  const hasJoinedOnceRef = useRef(false);
  const needsRespawnOnJoinRef = useRef(false);

  const profileRef = useRef({ name: driverName, carId, tuning });
  profileRef.current = { name: driverName, carId, tuning };

  const onRemoteHornRef = useRef(onRemoteHorn);
  onRemoteHornRef.current = onRemoteHorn;

  const getInitialTransformRef = useRef(getInitialTransform);
  getInitialTransformRef.current = getInitialTransform;

  const onRejoinResetSpawnRef = useRef(onRejoinResetSpawn);
  onRejoinResetSpawnRef.current = onRejoinResetSpawn;

  const sendRaw = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const syncPlayersList = useCallback(() => {
    setRemotePlayers(Array.from(playersMapRef.current.values()));
  }, []);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer = 0;
    let backoff = 800;

    const clearRemotePlayers = () => {
      if (playersMapRef.current.size > 0) {
        playersMapRef.current.clear();
        syncPlayersList();
      }
    };

    const connect = () => {
      if (disposed) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (hasJoinedOnceRef.current) {
          needsRespawnOnJoinRef.current = true;
        }
        return;
      }
      const existingWs = wsRef.current;
      if (
        existingWs &&
        (existingWs.readyState === WebSocket.OPEN ||
          existingWs.readyState === WebSocket.CONNECTING)
      ) {
        return;
      }

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        backoff = 800;
        setConnected(true);

        const shouldRespawn = needsRespawnOnJoinRef.current;
        if (shouldRespawn) {
          needsRespawnOnJoinRef.current = false;
          onRejoinResetSpawnRef.current?.();
        }

        const currentTransform = getInitialTransformRef.current();
        const joinState: PlayerTransform = shouldRespawn
          ? {
              x: SPAWN_POINT.x,
              y: SPAWN_POINT.y,
              z: SPAWN_POINT.z,
              heading: SPAWN_POINT.heading,
              pitch: 0,
              roll: 0,
              speed: 0,
              steerAngle: 0,
              drifting: false,
              boosting: false,
              braking: false,
              headlights: currentTransform.headlights,
              crushLevel: 0,
              crushBiasX: 0,
              crushBiasZ: 0,
            }
          : currentTransform;

        const prof = profileRef.current;
        hasJoinedOnceRef.current = true;
        ws.send(
          JSON.stringify({
            type: 'join',
            name: prof.name,
            carId: prof.carId,
            tuning: prof.tuning,
            state: joinState,
          } satisfies ClientToServerMessage)
        );
      };

      ws.onmessage = (event) => {
        let msg: ServerToClientMessage;
        try {
          msg = JSON.parse(event.data as string) as ServerToClientMessage;
        } catch {
          return;
        }

        if (msg.type === 'welcome') {
          localIdRef.current = msg.playerId;
          setLocalId(msg.playerId);
          playersMapRef.current.clear();
          for (const p of msg.players) {
            if (p.id !== msg.playerId) {
              playersMapRef.current.set(p.id, p);
            }
          }
          setChatMessages(msg.chatHistory);
          syncPlayersList();
        } else if (msg.type === 'player:joined') {
          if (msg.player.id === localIdRef.current) return;
          playersMapRef.current.set(msg.player.id, msg.player);
          syncPlayersList();
        } else if (msg.type === 'player:left') {
          if (playersMapRef.current.delete(msg.playerId)) {
            syncPlayersList();
          }
        } else if (msg.type === 'player:state') {
          const existing = playersMapRef.current.get(msg.playerId);
          if (existing) {
            existing.state = msg.state;
            existing.lastSeen = Date.now();
          }
        } else if (msg.type === 'player:profile') {
          const existing = playersMapRef.current.get(msg.playerId);
          if (existing) {
            existing.name = msg.name;
            existing.carId = msg.carId;
            existing.tuning = msg.tuning;
            syncPlayersList();
          }
        } else if (msg.type === 'player:horn') {
          if (msg.active) {
            onRemoteHornRef.current?.(msg.playerId);
          }
        } else if (msg.type === 'chat:message') {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev.slice(-60), msg.message];
          });
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setConnected(false);
        localIdRef.current = null;
        setLocalId(null);
        clearRemotePlayers();
        if (hasJoinedOnceRef.current) {
          needsRespawnOnJoinRef.current = true;
        }
        if (!disposed && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = window.setTimeout(connect, backoff);
          backoff = Math.min(backoff * 1.5, 6000);
        }
      };
    };

    const handleOffline = () => {
      if (hasJoinedOnceRef.current) {
        needsRespawnOnJoinRef.current = true;
      }
      window.clearTimeout(reconnectTimer);
      setConnected(false);
      localIdRef.current = null;
      setLocalId(null);
      clearRemotePlayers();
      const ws = wsRef.current;
      if (ws && ws.readyState !== WebSocket.CLOSED && ws.readyState !== WebSocket.CLOSING) {
        ws.close();
      }
    };

    const handleOnline = () => {
      window.clearTimeout(reconnectTimer);
      backoff = 800;
      connect();
    };

    const handlePageHide = () => {
      if (hasJoinedOnceRef.current) {
        needsRespawnOnJoinRef.current = true;
      }
      window.clearTimeout(reconnectTimer);
      setConnected(false);
      clearRemotePlayers();
      const ws = wsRef.current;
      if (ws && ws.readyState !== WebSocket.CLOSED && ws.readyState !== WebSocket.CLOSING) {
        ws.close();
      }
    };

    const handlePageShow = () => {
      if (disposed) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      window.clearTimeout(reconnectTimer);
      backoff = 800;
      connect();
    };

    const handleBeforeUnload = () => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('beforeunload', handleBeforeUnload);

    connect();

    return () => {
      disposed = true;
      window.clearTimeout(reconnectTimer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [syncPlayersList]);

  const sendState = useCallback(
    (state: PlayerTransform) => {
      sendRaw({ type: 'state', state });
    },
    [sendRaw]
  );

  const sendProfile = useCallback(
    (name: string, nextCarId: CarId, nextTuning: CarTuning) => {
      sendRaw({ type: 'profile', name, carId: nextCarId, tuning: nextTuning });
    },
    [sendRaw]
  );

  const sendChat = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      sendRaw({ type: 'chat', text: trimmed });
    },
    [sendRaw]
  );

  const sendHorn = useCallback(
    (active: boolean) => {
      sendRaw({ type: 'horn', active });
    },
    [sendRaw]
  );

  return {
    connected,
    localId,
    remotePlayers,
    remotePlayersMapRef: playersMapRef,
    chatMessages,
    sendState,
    sendProfile,
    sendChat,
    sendHorn,
  };
}

