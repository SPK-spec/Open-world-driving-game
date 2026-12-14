import { useCallback, useEffect, useRef, useState } from 'react';
import PeerPkg, { type DataConnection, type Peer } from 'peerjs';

const PeerCtor: typeof PeerPkg =
  typeof PeerPkg === 'function'
    ? PeerPkg
    : (PeerPkg as unknown as { Peer: typeof PeerPkg }).Peer;
import { CAR_SPECS } from '../game/cars';
import {
  SPAWN_POINT,
  type CarId,
  type CarTuning,
  type ChatMessage,
  type PeerPacket,
  type PlayerTransform,
  type RemotePlayer,
} from '../types/game';

interface UseMultiplayerOptions {
  driverName: string;
  carId: CarId;
  tuning: CarTuning;
  roomCode: string;
  getInitialTransform: () => PlayerTransform;
  onRejoinResetSpawn?: () => void;
  onRemoteHorn?: (playerId: string) => void;
}

const PEER_PREFIX = 'apexhz1';
const BEACON_SLOTS = [0, 1, 2] as const;
const OFFLINE_TIMEOUT_MS = 10_000;
const HEARTBEAT_IDLE_MS = 2_200;
const MAINTENANCE_INTERVAL_MS = 3_000;
const MAX_CHAT_HISTORY = 60;

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export function sanitizeRoomCode(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 20);
  return cleaned || 'global';
}

function makeShortToken(len = 8): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function makeMsgId(): string {
  return `m_${Date.now().toString(36)}_${makeShortToken(6)}`;
}

function beaconIdFor(room: string, slot: number): string {
  return `${PEER_PREFIX}-${room}-b${slot}`;
}

function isBeaconPeerId(id: string): boolean {
  return /-b[0-2]$/.test(id);
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function isValidCarId(id: unknown): id is CarId {
  return typeof id === 'string' && Boolean(CAR_SPECS[id]);
}

function sanitizeTransform(raw: unknown): PlayerTransform {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    x: clampNum(obj.x, -13000, 13000, SPAWN_POINT.x),
    y: clampNum(obj.y, -30, 600, SPAWN_POINT.y),
    z: clampNum(obj.z, -13000, 13000, SPAWN_POINT.z),
    heading: clampNum(obj.heading, -100, 100, SPAWN_POINT.heading),
    pitch: clampNum(obj.pitch, -1.5, 1.5, 0),
    roll: clampNum(obj.roll, -1.5, 1.5, 0),
    speed: clampNum(obj.speed, -120, 180, 0),
    steerAngle: clampNum(obj.steerAngle, -1, 1, 0),
    drifting: Boolean(obj.drifting),
    boosting: Boolean(obj.boosting),
    braking: Boolean(obj.braking),
    headlights: obj.headlights !== false,
    crushLevel: clampNum(obj.crushLevel, 0, 1, 0),
    crushBiasX: clampNum(obj.crushBiasX, -1, 1, 0),
    crushBiasZ: clampNum(obj.crushBiasZ, -1, 1, 0),
  };
}

function sanitizeTuning(raw: unknown): CarTuning {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const hexRegex = /^#[0-9a-fA-F]{6}$/;
  return {
    paintColor:
      typeof obj.paintColor === 'string' && hexRegex.test(obj.paintColor)
        ? obj.paintColor
        : '#e11d48',
    paintFinish:
      obj.paintFinish === 'metallic' ||
      obj.paintFinish === 'matte' ||
      obj.paintFinish === 'pearl' ||
      obj.paintFinish === 'chrome'
        ? obj.paintFinish
        : 'metallic',
    rimColor:
      typeof obj.rimColor === 'string' && hexRegex.test(obj.rimColor)
        ? obj.rimColor
        : '#cbd5e1',
    wheelStyle:
      obj.wheelStyle === 'sport5' ||
      obj.wheelStyle === 'mesh' ||
      obj.wheelStyle === 'turbofan' ||
      obj.wheelStyle === 'beadlock'
        ? obj.wheelStyle
        : 'sport5',
    spoilerStyle:
      obj.spoilerStyle === 'none' ||
      obj.spoilerStyle === 'lip' ||
      obj.spoilerStyle === 'street' ||
      obj.spoilerStyle === 'gt'
        ? obj.spoilerStyle
        : 'street',
    underglowColor:
      typeof obj.underglowColor === 'string' && hexRegex.test(obj.underglowColor)
        ? obj.underglowColor
        : null,
    windowTint: clampNum(obj.windowTint, 0.2, 0.95, 0.65),
    rideHeight: clampNum(obj.rideHeight, -0.14, 0.28, 0),
    camber: clampNum(obj.camber, 0, 14, 2),
    trackWidth: clampNum(obj.trackWidth, -0.06, 0.14, 0.02),
    powerMult: clampNum(obj.powerMult, 0.7, 1.6, 1.05),
    driftBias: clampNum(obj.driftBias, 0.2, 1.0, 0.5),
    suspensionStiffness: clampNum(obj.suspensionStiffness, 0.5, 1.8, 1.05),
    steeringResponse: clampNum(obj.steeringResponse, 0.7, 1.5, 1.05),
    exhaustPitch: clampNum(obj.exhaustPitch, 0.75, 1.4, 1.05),
  };
}

function sanitizeChatMessage(raw: unknown): ChatMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeText(obj.id, 64);
  const senderId = sanitizeText(obj.senderId, 80);
  const senderName = sanitizeText(obj.senderName, 24) || 'Driver';
  const text = sanitizeText(obj.text, 240);
  const kind = obj.kind === 'system' ? 'system' : 'chat';
  const timestamp =
    typeof obj.timestamp === 'number' && Number.isFinite(obj.timestamp)
      ? obj.timestamp
      : Date.now();
  if (!id || !text) return null;
  return { id, senderId, senderName, text, kind, timestamp };
}

export function useMultiplayer({
  driverName,
  carId,
  tuning,
  roomCode,
  getInitialTransform,
  onRejoinResetSpawn,
  onRemoteHorn,
}: UseMultiplayerOptions) {
  const normalizedRoom = sanitizeRoomCode(roomCode);

  const [connected, setConnected] = useState(false);
  const [localId, setLocalId] = useState<string | null>(null);
  const [remotePlayers, setRemotePlayers] = useState<RemotePlayer[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);

  const personalPeerRef = useRef<Peer | null>(null);
  const beaconPeerRef = useRef<Peer | null>(null);
  const beaconSlotRef = useRef<number | null>(null);

  const localIdRef = useRef<string | null>(null);
  const connectionsMapRef = useRef<Map<string, DataConnection>>(new Map());
  const pendingConnectRef = useRef<Set<string>>(new Set());
  const playersMapRef = useRef<Map<string, RemotePlayer>>(new Map());
  const chatHistoryRef = useRef<ChatMessage[]>([]);
  const lastLocalBroadcastMsRef = useRef<number>(0);
  const hasJoinedOnceRef = useRef(false);
  const needsRespawnOnJoinRef = useRef(false);
  const prevRoomRef = useRef(normalizedRoom);

  const profileRef = useRef({ name: driverName, carId, tuning });
  profileRef.current = { name: driverName, carId, tuning };

  const onRemoteHornRef = useRef(onRemoteHorn);
  onRemoteHornRef.current = onRemoteHorn;

  const getInitialTransformRef = useRef(getInitialTransform);
  getInitialTransformRef.current = getInitialTransform;

  const onRejoinResetSpawnRef = useRef(onRejoinResetSpawn);
  onRejoinResetSpawnRef.current = onRejoinResetSpawn;

  const syncPlayersList = useCallback(() => {
    setRemotePlayers(Array.from(playersMapRef.current.values()));
  }, []);

  const appendChatMessages = useCallback((incoming: ChatMessage[]) => {
    if (incoming.length === 0) return;
    const mergedMap = new Map<string, ChatMessage>();
    for (const m of chatHistoryRef.current) {
      mergedMap.set(m.id, m);
    }
    let changed = false;
    for (const raw of incoming) {
      const clean = sanitizeChatMessage(raw);
      if (clean && !mergedMap.has(clean.id)) {
        mergedMap.set(clean.id, clean);
        changed = true;
      }
    }
    if (!changed) return;
    const sorted = Array.from(mergedMap.values())
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-MAX_CHAT_HISTORY);
    chatHistoryRef.current = sorted;
    setChatMessages(sorted);
  }, []);

  const broadcastMesh = useCallback((packet: PeerPacket) => {
    for (const conn of connectionsMapRef.current.values()) {
      if (conn.open) {
        try {
          conn.send(packet);
        } catch {
          // ignore transient send errors
        }
      }
    }
  }, []);

  useEffect(() => {
    if (prevRoomRef.current !== normalizedRoom) {
      prevRoomRef.current = normalizedRoom;
      needsRespawnOnJoinRef.current = false;
      hasJoinedOnceRef.current = false;
      chatHistoryRef.current = [];
      setChatMessages([]);
    }
  }, [normalizedRoom]);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer = 0;
    let disconnectedTimer = 0;
    let backoff = 900;
    let joinedAtMs = 0;
    let lastBeaconProbeMs = 0;
    let discoveringBeacon = false;

    const beaconProbeResolvers = new Map<string, () => void>();

    const peerOptions = {
      debug: 0,
      pingInterval: 5000,
      config: { iceServers: ICE_SERVERS },
    };

    const clearRemotePlayers = () => {
      if (playersMapRef.current.size > 0) {
        playersMapRef.current.clear();
        syncPlayersList();
      }
    };

    const buildLocalSnapshot = (overrideState?: PlayerTransform): RemotePlayer => {
      const prof = profileRef.current;
      return {
        id: localIdRef.current ?? 'local',
        name: sanitizeText(prof.name, 20) || 'Driver',
        carId: isValidCarId(prof.carId) ? prof.carId : 'valkyrie',
        tuning: sanitizeTuning(prof.tuning),
        state: sanitizeTransform(overrideState ?? getInitialTransformRef.current()),
        lastSeen: Date.now(),
      };
    };

    const removeRemotePeer = (peerId: string, emitLeaveChat = true) => {
      const existingConn = connectionsMapRef.current.get(peerId);
      if (existingConn) {
        connectionsMapRef.current.delete(peerId);
        try {
          if (existingConn.open) existingConn.close();
        } catch {
          // ignore
        }
      }
      pendingConnectRef.current.delete(peerId);
      const removed = playersMapRef.current.get(peerId);
      if (removed) {
        playersMapRef.current.delete(peerId);
        syncPlayersList();
        if (emitLeaveChat) {
          appendChatMessages([
            {
              id: makeMsgId(),
              senderId: 'system',
              senderName: 'Room',
              text: `${removed.name} went offline`,
              kind: 'system',
              timestamp: Date.now(),
            },
          ]);
        }
      }
    };

    const sendByeToAll = () => {
      broadcastMesh({ type: 'bye' });
    };

    const destroyBeaconPeer = () => {
      if (beaconPeerRef.current) {
        try {
          beaconPeerRef.current.destroy();
        } catch {
          // ignore
        }
        beaconPeerRef.current = null;
        beaconSlotRef.current = null;
      }
    };

    const destroyAllPeers = () => {
      window.clearTimeout(disconnectedTimer);
      disconnectedTimer = 0;
      sendByeToAll();
      for (const conn of connectionsMapRef.current.values()) {
        try {
          conn.close();
        } catch {
          // ignore
        }
      }
      connectionsMapRef.current.clear();
      pendingConnectRef.current.clear();

      destroyBeaconPeer();

      if (personalPeerRef.current) {
        try {
          personalPeerRef.current.destroy();
        } catch {
          // ignore
        }
        personalPeerRef.current = null;
      }
    };

    const connectToMeshPeer = (targetPeerId: string) => {
      const peer = personalPeerRef.current;
      const myId = localIdRef.current;
      if (
        disposed ||
        !peer ||
        !peer.open ||
        !myId ||
        !targetPeerId ||
        targetPeerId === myId ||
        isBeaconPeerId(targetPeerId)
      ) {
        return;
      }

      const existing = connectionsMapRef.current.get(targetPeerId);
      if (existing?.open || pendingConnectRef.current.has(targetPeerId)) {
        return;
      }

      pendingConnectRef.current.add(targetPeerId);
      try {
        const conn = peer.connect(targetPeerId, {
          reliable: true,
          serialization: 'json',
        });
        wireMeshConnection(conn, false);
      } catch {
        pendingConnectRef.current.delete(targetPeerId);
      }
    };

    const wireMeshConnection = (conn: DataConnection, incoming: boolean) => {
      const remoteId = conn.peer;
      if (!remoteId || remoteId === localIdRef.current || isBeaconPeerId(remoteId)) {
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }

      const openTimeout = window.setTimeout(() => {
        pendingConnectRef.current.delete(remoteId);
        if (!conn.open) {
          try {
            conn.close();
          } catch {
            // ignore
          }
        }
      }, 7500);

      conn.on('open', () => {
        window.clearTimeout(openTimeout);
        pendingConnectRef.current.delete(remoteId);
        if (disposed) {
          try {
            conn.close();
          } catch {
            // ignore
          }
          return;
        }

        const prevConn = connectionsMapRef.current.get(remoteId);
        const myId = localIdRef.current ?? '';
        const preferredIsIncoming = remoteId < myId;
        if (prevConn && prevConn !== conn && prevConn.open) {
          if (incoming !== preferredIsIncoming) {
            try {
              conn.close();
            } catch {
              // ignore
            }
            return;
          }
          connectionsMapRef.current.set(remoteId, conn);
          try {
            prevConn.close();
          } catch {
            // ignore
          }
        } else {
          connectionsMapRef.current.set(remoteId, conn);
        }

        try {
          conn.send({
            type: 'hello',
            player: buildLocalSnapshot(),
            chatHistory: chatHistoryRef.current.slice(-30),
          } satisfies PeerPacket);
        } catch {
          // ignore
        }
      });

      conn.on('data', (raw) => {
        if (disposed || !raw || typeof raw !== 'object') return;
        const pkt = raw as PeerPacket;

        if (pkt.type === 'hello') {
          const rawPlayer = pkt.player;
          if (!rawPlayer || typeof rawPlayer !== 'object') return;
          const wasPresent = playersMapRef.current.has(remoteId);
          const cleanName = sanitizeText(rawPlayer.name, 20) || `Driver ${remoteId.slice(-4).toUpperCase()}`;
          const cleanPlayer: RemotePlayer = {
            id: remoteId,
            name: cleanName,
            carId: isValidCarId(rawPlayer.carId) ? rawPlayer.carId : 'valkyrie',
            tuning: sanitizeTuning(rawPlayer.tuning),
            state: sanitizeTransform(rawPlayer.state),
            lastSeen: Date.now(),
          };
          playersMapRef.current.set(remoteId, cleanPlayer);
          syncPlayersList();

          if (Array.isArray(pkt.chatHistory)) {
            appendChatMessages(pkt.chatHistory);
          }
          if (!wasPresent) {
            appendChatMessages([
              {
                id: `join_${remoteId}_${Math.floor(Date.now() / 15000)}`,
                senderId: 'system',
                senderName: 'Room',
                text: `${cleanName} joined the room`,
                kind: 'system',
                timestamp: Date.now(),
              },
            ]);
          }
        } else if (pkt.type === 'state') {
          const existing = playersMapRef.current.get(remoteId);
          if (existing) {
            existing.state = sanitizeTransform(pkt.state);
            existing.lastSeen = Date.now();
          }
        } else if (pkt.type === 'profile') {
          const existing = playersMapRef.current.get(remoteId);
          if (existing) {
            const prevCar = existing.carId;
            const nextName = sanitizeText(pkt.name, 20) || existing.name;
            const nextCar = isValidCarId(pkt.carId) ? pkt.carId : existing.carId;
            const nextTuning = sanitizeTuning(pkt.tuning);
            const changed =
              existing.name !== nextName || existing.carId !== nextCar || JSON.stringify(existing.tuning) !== JSON.stringify(nextTuning);
            existing.name = nextName;
            existing.carId = nextCar;
            existing.tuning = nextTuning;
            existing.lastSeen = Date.now();
            if (changed) {
              syncPlayersList();
            }
            if (prevCar !== nextCar) {
              appendChatMessages([
                {
                  id: makeMsgId(),
                  senderId: 'system',
                  senderName: 'Room',
                  text: `${nextName} switched vehicles`,
                  kind: 'system',
                  timestamp: Date.now(),
                },
              ]);
            }
          }
        } else if (pkt.type === 'horn') {
          const existing = playersMapRef.current.get(remoteId);
          if (existing) existing.lastSeen = Date.now();
          if (pkt.active) {
            onRemoteHornRef.current?.(remoteId);
          }
        } else if (pkt.type === 'chat') {
          const existing = playersMapRef.current.get(remoteId);
          if (existing) existing.lastSeen = Date.now();
          const clean = sanitizeChatMessage(pkt.message);
          if (clean) {
            appendChatMessages([clean]);
          }
        } else if (pkt.type === 'ping') {
          const existing = playersMapRef.current.get(remoteId);
          if (existing) existing.lastSeen = Date.now();
        } else if (pkt.type === 'bye') {
          removeRemotePeer(remoteId, true);
        } else if (pkt.type === 'beacon:peer-joined') {
          if (typeof pkt.peerId === 'string') {
            connectToMeshPeer(pkt.peerId);
          }
        }
      });

      conn.on('close', () => {
        window.clearTimeout(openTimeout);
        pendingConnectRef.current.delete(remoteId);
        if (connectionsMapRef.current.get(remoteId) === conn) {
          removeRemotePeer(remoteId, true);
        }
      });

      conn.on('error', () => {
        window.clearTimeout(openTimeout);
        pendingConnectRef.current.delete(remoteId);
        if (connectionsMapRef.current.get(remoteId) === conn) {
          removeRemotePeer(remoteId, true);
        }
      });
    };

    const handleDirectoryPacket = (pkt: Extract<PeerPacket, { type: 'beacon:directory' }>) => {
      if (Array.isArray(pkt.chatHistory)) {
        appendChatMessages(pkt.chatHistory);
      }
      if (typeof pkt.hostPersonalId === 'string') {
        connectToMeshPeer(pkt.hostPersonalId);
      }
      if (Array.isArray(pkt.peerIds)) {
        for (const pid of pkt.peerIds) {
          if (typeof pid === 'string') {
            connectToMeshPeer(pid);
          }
        }
      }
    };

    const probeBeaconSlot = (slot: number, timeoutMs = 6000): Promise<boolean> => {
      const peer = personalPeerRef.current;
      if (disposed || !peer || !peer.open) return Promise.resolve(false);
      const targetBeaconId = beaconIdFor(normalizedRoom, slot);

      return new Promise((resolve) => {
        let settled = false;
        let conn: DataConnection | null = null;
        let closeDelayTimer = 0;

        const finish = (found: boolean) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          beaconProbeResolvers.delete(targetBeaconId);
          if (conn) {
            const activeConn = conn;
            closeDelayTimer = window.setTimeout(() => {
              if (disposed) return;
              try {
                if (activeConn.open) activeConn.close();
              } catch {
                // ignore
              }
            }, 350);
          }
          resolve(found);
        };

        beaconProbeResolvers.set(targetBeaconId, () => finish(false));

        const timer = window.setTimeout(() => {
          window.clearTimeout(closeDelayTimer);
          finish(false);
        }, timeoutMs);

        try {
          const probeConn = peer.connect(targetBeaconId, {
            reliable: true,
            serialization: 'json',
          });
          conn = probeConn;
          probeConn.on('open', () => {
            if (disposed || settled) return;
            try {
              probeConn.send({
                type: 'beacon:hello',
                peerId: localIdRef.current ?? peer.id,
              } satisfies PeerPacket);
            } catch {
              // ignore
            }
          });
          probeConn.on('data', (raw) => {
            if (disposed || !raw || typeof raw !== 'object') return;
            const pkt = raw as PeerPacket;
            if (pkt.type === 'beacon:directory') {
              handleDirectoryPacket(pkt);
              finish(true);
            }
          });
          probeConn.on('error', () => finish(false));
          probeConn.on('close', () => finish(false));
        } catch {
          finish(false);
        }
      });
    };

    const wireBeaconHostEvents = (bPeer: Peer, slot: number) => {
      bPeer.on('connection', (conn) => {
        const newcomerId = conn.peer;
        const myId = localIdRef.current;
        if (!newcomerId || newcomerId === myId || isBeaconPeerId(newcomerId)) {
          conn.on('error', () => {});
          try {
            conn.close();
          } catch {
            // ignore
          }
          return;
        }

        let sentDir = false;
        const autoCloseTimer = window.setTimeout(() => {
          if (!disposed) {
            try {
              if (conn.open) conn.close();
            } catch {
              // ignore
            }
          }
        }, 3000);

        const sendDirectory = () => {
          if (disposed || sentDir || !conn.open) return;
          const activeMyId = localIdRef.current;
          if (!activeMyId) return;
          sentDir = true;
          const peerIds = [activeMyId, ...Array.from(playersMapRef.current.keys())];
          try {
            conn.send({
              type: 'beacon:directory',
              beaconSlot: slot,
              hostPersonalId: activeMyId,
              peerIds,
              chatHistory: chatHistoryRef.current.slice(-50),
            } satisfies PeerPacket);
          } catch {
            // ignore
          }
          broadcastMesh({ type: 'beacon:peer-joined', peerId: newcomerId });
          connectToMeshPeer(newcomerId);
        };

        if (conn.open) {
          sendDirectory();
        }
        conn.on('open', sendDirectory);
        conn.on('data', (raw) => {
          if (disposed || !raw || typeof raw !== 'object') return;
          const pkt = raw as PeerPacket;
          if (pkt.type === 'beacon:hello' && typeof pkt.peerId === 'string') {
            sendDirectory();
            connectToMeshPeer(pkt.peerId);
          } else if (pkt.type === 'beacon:directory') {
            handleDirectoryPacket(pkt);
          }
        });
        conn.on('close', () => window.clearTimeout(autoCloseTimer));
        conn.on('error', () => window.clearTimeout(autoCloseTimer));
      });

      bPeer.on('disconnected', () => {
        if (disposed || beaconPeerRef.current !== bPeer) return;
        try {
          bPeer.reconnect();
        } catch {
          destroyBeaconPeer();
        }
      });

      bPeer.on('error', (err) => {
        if (err.type === 'peer-unavailable') return;
        if (beaconPeerRef.current === bPeer) {
          destroyBeaconPeer();
        } else {
          try {
            bPeer.destroy();
          } catch {
            // ignore
          }
        }
      });

      bPeer.on('close', () => {
        if (beaconPeerRef.current === bPeer) {
          beaconPeerRef.current = null;
          beaconSlotRef.current = null;
        }
      });
    };

    // Claim-first discovery: avoids queued OFFERs / self-boomerang on PeerJS cloud
    const tryClaimBeaconSlot = (slot: number): Promise<'claimed' | 'taken' | 'failed'> => {
      if (disposed || !personalPeerRef.current?.open) return Promise.resolve('failed');
      const desiredId = beaconIdFor(normalizedRoom, slot);

      return new Promise((resolve) => {
        let settled = false;
        let bPeer: Peer | null = null;

        const finish = (outcome: 'claimed' | 'taken' | 'failed') => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          resolve(outcome);
        };

        const timeout = window.setTimeout(() => {
          if (bPeer) {
            try {
              bPeer.destroy();
            } catch {
              // ignore
            }
          }
          finish('failed');
        }, 5000);

        try {
          bPeer = new PeerCtor(desiredId, peerOptions);
        } catch {
          window.clearTimeout(timeout);
          finish('failed');
          return;
        }

        bPeer.on('open', () => {
          if (disposed || !personalPeerRef.current?.open || settled) {
            try {
              bPeer?.destroy();
            } catch {
              // ignore
            }
            finish('failed');
            return;
          }
          // Replace any higher-slot backup beacon if upgrading to slot 0
          if (beaconPeerRef.current && beaconPeerRef.current !== bPeer) {
            destroyBeaconPeer();
          }
          beaconPeerRef.current = bPeer;
          beaconSlotRef.current = slot;
          if (bPeer) {
            wireBeaconHostEvents(bPeer, slot);
          }
          finish('claimed');
        });

        bPeer.on('error', (err) => {
          if (settled) return;
          try {
            bPeer?.destroy();
          } catch {
            // ignore
          }
          finish(err.type === 'unavailable-id' ? 'taken' : 'failed');
        });
      });
    };

    const discoverOrClaimRoom = async () => {
      if (disposed || discoveringBeacon || beaconPeerRef.current || !personalPeerRef.current?.open) {
        return;
      }
      discoveringBeacon = true;
      lastBeaconProbeMs = Date.now();
      try {
        for (const slot of BEACON_SLOTS) {
          if (disposed || !personalPeerRef.current?.open) break;
          const claimOutcome = await tryClaimBeaconSlot(slot);
          if (claimOutcome === 'claimed') {
            break;
          }
          if (claimOutcome === 'taken') {
            const connectedToBeacon = await probeBeaconSlot(slot, 6000);
            if (connectedToBeacon) {
              break;
            }
            // Host on signaling server didn't respond within 6s (likely zombie tab); try next slot
            continue;
          }
          break;
        }
      } finally {
        discoveringBeacon = false;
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
      if (personalPeerRef.current && !personalPeerRef.current.destroyed) {
        return;
      }

      const personalId = `${PEER_PREFIX}-${normalizedRoom}-p-${makeShortToken(8)}`;
      const peer = new PeerCtor(personalId, peerOptions);
      personalPeerRef.current = peer;

      peer.on('open', (assignedId) => {
        window.clearTimeout(disconnectedTimer);
        disconnectedTimer = 0;
        if (disposed || personalPeerRef.current !== peer) {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          return;
        }

        backoff = 900;
        joinedAtMs = Date.now();
        localIdRef.current = assignedId;
        setLocalId(assignedId);
        setConnected(true);

        const shouldRespawn = needsRespawnOnJoinRef.current;
        if (shouldRespawn) {
          needsRespawnOnJoinRef.current = false;
          onRejoinResetSpawnRef.current?.();
        }
        hasJoinedOnceRef.current = true;

        if (!beaconPeerRef.current && !discoveringBeacon) {
          void discoverOrClaimRoom();
        }
      });

      peer.on('connection', (conn) => {
        wireMeshConnection(conn, true);
      });

      peer.on('disconnected', () => {
        if (disposed || personalPeerRef.current !== peer) return;
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          try {
            peer.reconnect();
          } catch {
            // handled by recovery timer below
          }
          window.clearTimeout(disconnectedTimer);
          disconnectedTimer = window.setTimeout(() => {
            if (disposed || personalPeerRef.current !== peer) return;
            if (peer.disconnected && !peer.destroyed) {
              setConnected(false);
              localIdRef.current = null;
              setLocalId(null);
              clearRemotePlayers();
              if (hasJoinedOnceRef.current) {
                needsRespawnOnJoinRef.current = true;
              }
              destroyAllPeers();
              connect();
            }
          }, 4500);
        }
      });

      peer.on('error', (err) => {
        if (disposed) return;
        if (err.type === 'peer-unavailable') {
          const msg = err.message || '';
          for (const [bId, resolveProbe] of beaconProbeResolvers.entries()) {
            if (msg.includes(bId)) {
              resolveProbe();
            }
          }
          return;
        }

        // Fatal signaling/network error
        if (
          err.type === 'network' ||
          err.type === 'server-error' ||
          err.type === 'socket-error' ||
          err.type === 'socket-closed' ||
          err.type === 'unavailable-id' ||
          err.type === 'ssl-unavailable'
        ) {
          setConnected(false);
          localIdRef.current = null;
          setLocalId(null);
          clearRemotePlayers();
          if (hasJoinedOnceRef.current) {
            needsRespawnOnJoinRef.current = true;
          }
          destroyAllPeers();
          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            window.clearTimeout(reconnectTimer);
            reconnectTimer = window.setTimeout(connect, backoff);
            backoff = Math.min(backoff * 1.5, 6000);
          }
        }
      });

      peer.on('close', () => {
        window.clearTimeout(disconnectedTimer);
        disconnectedTimer = 0;
        if (personalPeerRef.current === peer) {
          personalPeerRef.current = null;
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
      });
    };

    const maintenanceTimer = window.setInterval(() => {
      if (disposed) return;
      const peer = personalPeerRef.current;
      const myId = localIdRef.current;
      if (!peer || !peer.open || !myId) return;

      const now = Date.now();

      // 1. Send idle heartbeat so parked cars never expire
      if (now - lastLocalBroadcastMsRef.current >= HEARTBEAT_IDLE_MS) {
        lastLocalBroadcastMsRef.current = now;
        broadcastMesh({ type: 'ping' });
      }

      // 2. Remove stale/offline players after 10s without packets
      let pruned = false;
      for (const [pid, rp] of playersMapRef.current.entries()) {
        if (now - rp.lastSeen > OFFLINE_TIMEOUT_MS) {
          removeRemotePeer(pid, true);
          pruned = true;
        }
      }

      // 3. Beacon failover & split-brain convergence (zero dangling OFFERs)
      const currentBeaconSlot = beaconSlotRef.current;
      if (
        currentBeaconSlot !== null &&
        currentBeaconSlot > 0 &&
        !discoveringBeacon &&
        now - lastBeaconProbeMs > 12_000
      ) {
        discoveringBeacon = true;
        lastBeaconProbeMs = now;
        void tryClaimBeaconSlot(0)
          .then(async (outcome) => {
            if (disposed || outcome === 'claimed') return;
            if (outcome === 'taken') {
              const b0Alive = await probeBeaconSlot(0, 6000);
              if (!disposed && b0Alive && beaconPeerRef.current && beaconSlotRef.current !== 0) {
                destroyBeaconPeer();
              }
            }
          })
          .finally(() => {
            discoveringBeacon = false;
          });
      } else if (
        currentBeaconSlot === null &&
        !discoveringBeacon &&
        now - joinedAtMs > 2800 &&
        (pruned || now - lastBeaconProbeMs > 12_000)
      ) {
        const allIds = [myId, ...Array.from(playersMapRef.current.keys())].sort();
        if (allIds[0] === myId || now - lastBeaconProbeMs > 15_000) {
          void discoverOrClaimRoom();
        }
      }
    }, MAINTENANCE_INTERVAL_MS);

    const handleOffline = () => {
      if (hasJoinedOnceRef.current) {
        needsRespawnOnJoinRef.current = true;
      }
      window.clearTimeout(reconnectTimer);
      setConnected(false);
      localIdRef.current = null;
      setLocalId(null);
      clearRemotePlayers();
      destroyAllPeers();
    };

    const handleOnline = () => {
      window.clearTimeout(reconnectTimer);
      backoff = 900;
      connect();
    };

    const handlePageHide = () => {
      if (hasJoinedOnceRef.current) {
        needsRespawnOnJoinRef.current = true;
      }
      window.clearTimeout(reconnectTimer);
      setConnected(false);
      localIdRef.current = null;
      setLocalId(null);
      clearRemotePlayers();
      destroyAllPeers();
    };

    const handlePageShow = () => {
      if (disposed) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      window.clearTimeout(reconnectTimer);
      backoff = 900;
      connect();
    };

    const handleBeforeUnload = () => {
      destroyAllPeers();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('beforeunload', handleBeforeUnload);

    connect();

    return () => {
      disposed = true;
      window.clearInterval(maintenanceTimer);
      window.clearTimeout(reconnectTimer);
      window.clearTimeout(disconnectedTimer);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      destroyAllPeers();
      clearRemotePlayers();
    };
  }, [appendChatMessages, broadcastMesh, normalizedRoom, syncPlayersList]);

  const sendState = useCallback(
    (state: PlayerTransform) => {
      lastLocalBroadcastMsRef.current = Date.now();
      broadcastMesh({ type: 'state', state });
    },
    [broadcastMesh]
  );

  const sendProfile = useCallback(
    (name: string, nextCarId: CarId, nextTuning: CarTuning) => {
      broadcastMesh({
        type: 'profile',
        name: sanitizeText(name, 20) || 'Driver',
        carId: nextCarId,
        tuning: nextTuning,
      });
    },
    [broadcastMesh]
  );

  const sendChat = useCallback(
    (text: string) => {
      const trimmed = sanitizeText(text, 240);
      if (!trimmed) return;
      const message: ChatMessage = {
        id: makeMsgId(),
        senderId: localIdRef.current ?? 'local',
        senderName: sanitizeText(profileRef.current.name, 20) || 'Driver',
        text: trimmed,
        kind: 'chat',
        timestamp: Date.now(),
      };
      appendChatMessages([message]);
      broadcastMesh({ type: 'chat', message });
    },
    [appendChatMessages, broadcastMesh]
  );

  const sendHorn = useCallback(
    (active: boolean) => {
      broadcastMesh({ type: 'horn', active });
    },
    [broadcastMesh]
  );

  return {
    connected,
    localId,
    roomCode: normalizedRoom,
    remotePlayers,
    remotePlayersMapRef: playersMapRef,
    chatMessages,
    sendState,
    sendProfile,
    sendChat,
    sendHorn,
  };
}
