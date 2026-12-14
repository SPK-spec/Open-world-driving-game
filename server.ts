import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  SPAWN_POINT,
  type CarId,
  type CarTuning,
  type ChatMessage,
  type ClientToServerMessage,
  type PlayerTransform,
  type RemotePlayer,
  type ServerToClientMessage,
} from './src/types/game.ts';
import { CAR_SPECS } from './src/game/cars.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

interface ConnectedClient {
  id: string;
  ws: WebSocket;
  player: RemotePlayer;
  isAlive: boolean;
  lastPongMs: number;
}

const clients = new Map<string, ConnectedClient>();
const chatHistory: ChatMessage[] = [];
const MAX_CHAT_HISTORY = 50;

let nextIdCounter = 1;

function makeId(prefix: string): string {
  nextIdCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${nextIdCounter.toString(36)}`;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function sendTo(ws: WebSocket, msg: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcast(msg: ServerToClientMessage, excludeId?: string): void {
  const payload = JSON.stringify(msg);
  for (const [id, client] of clients.entries()) {
    if (id !== excludeId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function pushChat(message: ChatMessage): void {
  chatHistory.push(message);
  if (chatHistory.length > MAX_CHAT_HISTORY) {
    chatHistory.shift();
  }
  broadcast({ type: 'chat:message', message });
}

function isValidCarId(id: unknown): id is CarId {
  return typeof id === 'string' && Boolean(CAR_SPECS[id]);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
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
    paintColor: typeof obj.paintColor === 'string' && hexRegex.test(obj.paintColor) ? obj.paintColor : '#e11d48',
    paintFinish:
      obj.paintFinish === 'metallic' ||
      obj.paintFinish === 'matte' ||
      obj.paintFinish === 'pearl' ||
      obj.paintFinish === 'chrome'
        ? obj.paintFinish
        : 'metallic',
    rimColor: typeof obj.rimColor === 'string' && hexRegex.test(obj.rimColor) ? obj.rimColor : '#cbd5e1',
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
      typeof obj.underglowColor === 'string' && hexRegex.test(obj.underglowColor) ? obj.underglowColor : null,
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

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, playersOnline: clients.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const removeClient = (targetId: string): void => {
    const removed = clients.get(targetId);
    if (!removed) return;
    clients.delete(targetId);
    broadcast({ type: 'player:left', playerId: targetId });
    pushChat({
      id: makeId('msg'),
      senderId: 'system',
      senderName: 'Server',
      text: `${removed.player.name} left the server`,
      kind: 'system',
      timestamp: Date.now(),
    });
  };

  const HEARTBEAT_INTERVAL_MS = 4000;
  const OFFLINE_TIMEOUT_MS = 10000;
  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, client] of clients.entries()) {
      if (
        client.ws.readyState !== WebSocket.OPEN ||
        !client.isAlive ||
        now - client.lastPongMs > OFFLINE_TIMEOUT_MS
      ) {
        removeClient(id);
        try {
          client.ws.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      client.isAlive = false;
      try {
        client.ws.ping();
      } catch {
        removeClient(id);
        try {
          client.ws.terminate();
        } catch {
          // ignore
        }
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => {
    clearInterval(heartbeatTimer);
  });

  wss.on('connection', (ws) => {
    const playerId = makeId('drv');
    let joined = false;

    ws.on('pong', () => {
      const client = clients.get(playerId);
      if (client) {
        const now = Date.now();
        client.isAlive = true;
        client.lastPongMs = now;
        client.player.lastSeen = now;
      }
    });

    ws.on('message', (rawData) => {
      const existingClient = clients.get(playerId);
      if (existingClient) {
        const now = Date.now();
        existingClient.isAlive = true;
        existingClient.lastPongMs = now;
        existingClient.player.lastSeen = now;
      }

      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(rawData.toString()) as ClientToServerMessage;
      } catch {
        return;
      }

      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'join') {
        const name = sanitizeText(msg.name, 20) || `Driver ${playerId.slice(-4).toUpperCase()}`;
        const carId: CarId = isValidCarId(msg.carId) ? msg.carId : 'valkyrie';
        const tuning = sanitizeTuning(msg.tuning);
        const state = sanitizeTransform(msg.state);
        const now = Date.now();

        const player: RemotePlayer = {
          id: playerId,
          name,
          carId,
          tuning,
          state,
          lastSeen: now,
        };

        const existingPlayers = Array.from(clients.values()).map((c) => c.player);
        clients.set(playerId, {
          id: playerId,
          ws,
          player,
          isAlive: true,
          lastPongMs: now,
        });
        joined = true;

        sendTo(ws, {
          type: 'welcome',
          playerId,
          players: existingPlayers,
          chatHistory,
        });

        broadcast({ type: 'player:joined', player }, playerId);
        pushChat({
          id: makeId('msg'),
          senderId: 'system',
          senderName: 'Server',
          text: `${name} entered the server`,
          kind: 'system',
          timestamp: now,
        });
        return;
      }

      const client = clients.get(playerId);
      if (!client || !joined) return;

      if (msg.type === 'state') {
        client.player.state = sanitizeTransform(msg.state);
        client.player.lastSeen = Date.now();
        broadcast(
          {
            type: 'player:state',
            playerId,
            state: client.player.state,
          },
          playerId
        );
      } else if (msg.type === 'profile') {
        const prevCar = client.player.carId;
        client.player.name = sanitizeText(msg.name, 20) || client.player.name;
        if (isValidCarId(msg.carId)) {
          client.player.carId = msg.carId;
        }
        client.player.tuning = sanitizeTuning(msg.tuning);
        broadcast(
          {
            type: 'player:profile',
            playerId,
            name: client.player.name,
            carId: client.player.carId,
            tuning: client.player.tuning,
          },
          playerId
        );
        if (prevCar !== client.player.carId) {
          pushChat({
            id: makeId('msg'),
            senderId: 'system',
            senderName: 'Server',
            text: `${client.player.name} switched vehicles`,
            kind: 'system',
            timestamp: Date.now(),
          });
        }
      } else if (msg.type === 'horn') {
        broadcast(
          {
            type: 'player:horn',
            playerId,
            active: Boolean(msg.active),
          },
          playerId
        );
      } else if (msg.type === 'chat') {
        const text = sanitizeText(msg.text, 240);
        if (!text) return;
        pushChat({
          id: makeId('msg'),
          senderId: playerId,
          senderName: client.player.name,
          text,
          kind: 'chat',
          timestamp: Date.now(),
        });
      }
    });

    ws.on('close', () => {
      removeClient(playerId);
    });

    ws.on('error', () => {
      removeClient(playerId);
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Horizon server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
