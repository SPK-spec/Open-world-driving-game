import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Navigation,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import type { ChatMessage, RemotePlayer } from '../types/game';
import { CAR_SPECS } from '../game/cars';
import { getZoneAt } from '../game/world';
import { sanitizeRoomCode } from '../network/useMultiplayer';
import { WorldOverviewMap } from './WorldOverviewMap';

interface CommsPanelProps {
  isOpen: boolean;
  connected: boolean;
  roomCode: string;
  driverName: string;
  carName: string;
  localCoords: { x: number; z: number; heading: number };
  localZone: string;
  remotePlayers: RemotePlayer[];
  chatMessages: ChatMessage[];
  trackedPlayerId: string | null;
  requestedTab?: { tab: 'chat' | 'drivers'; seq: number } | null;
  onChangeRoomCode: (room: string) => void;
  onUpdateDriverName: (name: string) => void;
  onSendChat: (text: string) => void;
  onTrackPlayer: (playerId: string | null) => void;
  onTeleportToPlayer: (player: RemotePlayer) => void;
  onInputFocusChange: (focused: boolean) => void;
  onClose: () => void;
  focusChatTrigger: number;
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function formatDistanceAndBearing(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number
): { distMeters: number; distText: string; bearing: string; angleDeg: number } {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const distMeters = Math.hypot(dx, dz);
  const distText =
    distMeters < 1000 ? `${Math.round(distMeters)} m` : `${(distMeters / 1000).toFixed(1)} km`;
  const angleRad = Math.atan2(dx, -dz);
  const angleDeg = ((angleRad * 180) / Math.PI + 360) % 360;
  const idx = Math.round(angleDeg / 45) % 8;
  return { distMeters, distText, bearing: COMPASS_POINTS[idx], angleDeg };
}

export const CommsPanel: React.FC<CommsPanelProps> = ({
  isOpen,
  connected,
  roomCode,
  driverName,
  carName,
  localCoords,
  localZone,
  remotePlayers,
  chatMessages,
  trackedPlayerId,
  requestedTab,
  onChangeRoomCode,
  onUpdateDriverName,
  onSendChat,
  onTrackPlayer,
  onTeleportToPlayer,
  onInputFocusChange,
  onClose,
  focusChatTrigger,
}) => {
  const [view, setView] = useState<'chat' | 'drivers'>('chat');
  const [draft, setDraft] = useState('');
  const [nameDraft, setNameDraft] = useState(driverName);
  const [roomDraft, setRoomDraft] = useState(roomCode);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [playerQuery, setPlayerQuery] = useState('');
  const [showOverviewMap, setShowOverviewMap] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNameDraft(driverName);
  }, [driverName]);

  useEffect(() => {
    setRoomDraft(roomCode);
  }, [roomCode]);

  useEffect(() => {
    if (requestedTab) {
      setView(requestedTab.tab);
    }
  }, [requestedTab]);

  useEffect(() => {
    if (view === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, isOpen, view]);

  useEffect(() => {
    if (focusChatTrigger > 0 && isOpen && view === 'chat') {
      window.setTimeout(() => chatInputRef.current?.focus(), 30);
    }
  }, [focusChatTrigger, isOpen, view]);

  const trimmedQuery = playerQuery.trim().toLowerCase();

  const enrichedPlayers = useMemo(() => {
    return remotePlayers
      .map((rp) => {
        const spec = CAR_SPECS[rp.carId];
        const vehicleLabel = spec ? `${spec.make} ${spec.name}` : rp.carId;
        const zone = getZoneAt(rp.state.x, rp.state.z);
        const speedKmh = Math.round(Math.abs(rp.state.speed) * 3.6);
        const nav = formatDistanceAndBearing(
          localCoords.x,
          localCoords.z,
          rp.state.x,
          rp.state.z
        );
        return {
          rp,
          vehicleLabel,
          zone,
          speedKmh,
          ...nav,
        };
      })
      .sort((a, b) => {
        if (a.rp.id === trackedPlayerId) return -1;
        if (b.rp.id === trackedPlayerId) return 1;
        return a.distMeters - b.distMeters;
      });
  }, [remotePlayers, localCoords.x, localCoords.z, trackedPlayerId]);

  const filteredPlayers = useMemo(() => {
    if (!trimmedQuery) return enrichedPlayers;
    return enrichedPlayers.filter(
      (item) =>
        item.rp.name.toLowerCase().includes(trimmedQuery) ||
        item.vehicleLabel.toLowerCase().includes(trimmedQuery) ||
        item.zone.toLowerCase().includes(trimmedQuery)
    );
  }, [enrichedPlayers, trimmedQuery]);

  const highlightedMapIds = useMemo(() => {
    if (!trimmedQuery) return new Set<string>();
    return new Set(filteredPlayers.map((item) => item.rp.id));
  }, [filteredPlayers, trimmedQuery]);

  const matchesSelf =
    !trimmedQuery ||
    driverName.toLowerCase().includes(trimmedQuery) ||
    carName.toLowerCase().includes(trimmedQuery) ||
    localZone.toLowerCase().includes(trimmedQuery);

  if (!isOpen) return null;

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendChat(draft);
    setDraft('');
  };

  const commitName = () => {
    const clean = nameDraft.trim().slice(0, 20);
    if (clean && clean !== driverName) {
      onUpdateDriverName(clean);
    } else {
      setNameDraft(driverName);
    }
  };

  const commitRoom = () => {
    const clean = sanitizeRoomCode(roomDraft);
    setRoomDraft(clean);
    if (clean !== roomCode) {
      onChangeRoomCode(clean);
    }
  };

  const handleCopyInvite = () => {
    try {
      const url = new URL(window.location.href);
      if (roomCode === 'global') {
        url.searchParams.delete('room');
      } else {
        url.searchParams.set('room', roomCode);
      }
      const inviteText = url.toString();
      const markCopied = () => {
        setCopiedInvite(true);
        window.setTimeout(() => setCopiedInvite(false), 1800);
      };
      const fallbackCopy = () => {
        try {
          const ta = document.createElement('textarea');
          ta.value = inviteText;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          markCopied();
        } catch {
          // ignore
        }
      };

      if (navigator.clipboard?.writeText) {
        void navigator.clipboard
          .writeText(inviteText)
          .then(markCopied)
          .catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
    } catch {
      // ignore
    }
  };

  return (
    <aside
      aria-label="Live Text Chat and Online Players"
      className="fixed inset-x-2 sm:inset-x-auto sm:left-4 bottom-20 sm:bottom-24 w-auto sm:w-[390px] max-h-[72vh] z-25 flex flex-col bg-[#0B0E14]/95 border border-white/12 rounded-xl shadow-2xl overflow-hidden pointer-events-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10">
        <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setView('chat')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'chat' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Live Chat
          </button>
          <button
            type="button"
            onClick={() => setView('drivers')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              view === 'drivers' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Online ({remotePlayers.length + 1})
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Panel"
          className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Driver Handle & P2P Room Strip */}
      <div className="px-3.5 py-2 bg-white/[0.02] border-b border-white/10 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="driver-name-input" className="text-slate-400 whitespace-nowrap">
            Driver Handle
          </label>
          <input
            id="driver-name-input"
            type="text"
            maxLength={20}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitName();
                (e.target as HTMLInputElement).blur();
              }
            }}
            onFocus={() => onInputFocusChange(true)}
            onBlurCapture={() => onInputFocusChange(false)}
            className="w-44 px-2.5 py-1.5 rounded-md bg-white/5 border border-white/12 text-white text-xs focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <label htmlFor="p2p-room-input" className="text-slate-400 whitespace-nowrap">
            Lobby Room
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="p2p-room-input"
              type="text"
              maxLength={20}
              value={roomDraft}
              placeholder="global"
              onChange={(e) => setRoomDraft(e.target.value)}
              onBlur={commitRoom}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitRoom();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              onFocus={() => onInputFocusChange(true)}
              onBlurCapture={() => onInputFocusChange(false)}
              className="w-28 px-2.5 py-1 rounded-md bg-white/5 border border-white/12 text-cyan-300 font-mono-num text-xs focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={handleCopyInvite}
              title="Copy Room Invite Link"
              className="px-2 py-1 rounded-md bg-white/6 hover:bg-white/14 border border-white/12 text-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {copiedInvite ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Invite</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {view === 'chat' ? (
        <>
          {/* Chat Log */}
          <div className="flex-1 min-h-[180px] max-h-[290px] overflow-y-auto hud-scroll p-3.5 space-y-2 text-xs">
            {!connected && (
              <div className="text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
                Connecting to PeerJS lobby...
              </div>
            )}
            {chatMessages.length === 0 && connected && (
              <div className="text-slate-400 py-4 text-center">
                No messages yet. Say hello to other drivers in {roomCode}.
              </div>
            )}
            {chatMessages.map((msg) => (
              <div key={msg.id} className={msg.kind === 'system' ? 'text-slate-400 italic' : 'text-slate-100'}>
                {msg.kind === 'system' ? (
                  <span>{msg.text}</span>
                ) : (
                  <div className="leading-relaxed break-words">
                    <span className="font-semibold text-cyan-400 mr-1.5">{msg.senderName}:</span>
                    <span>{msg.text}</span>
                  </div>
                )}
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          {/* Chat Input */}
          <form onSubmit={submitChat} className="p-3 border-t border-white/10 flex items-center gap-2">
            <input
              ref={chatInputRef}
              type="text"
              value={draft}
              maxLength={240}
              placeholder={`Message drivers in ${roomCode}...`}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => onInputFocusChange(true)}
              onBlur={() => onInputFocusChange(false)}
              className="flex-1 px-3 py-2.5 rounded-lg bg-white/5 border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              aria-label="Send message"
              className="p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Search Online Players Bar */}
          <div className="p-3 border-b border-white/10 space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={playerQuery}
                  onChange={(e) => setPlayerQuery(e.target.value)}
                  onFocus={() => onInputFocusChange(true)}
                  onBlur={() => onInputFocusChange(false)}
                  placeholder="Search player name, car, or area..."
                  aria-label="Search online players"
                  className="w-full pl-8 pr-8 py-2 rounded-lg bg-white/5 border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
                {playerQuery && (
                  <button
                    type="button"
                    aria-label="Clear player search"
                    onClick={() => setPlayerQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowOverviewMap((v) => !v)}
                className={`flex items-center gap-1.5 px-2.5 py-2 min-h-[36px] rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  showOverviewMap
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/5 border-white/12 text-slate-300 hover:text-white'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                Map
              </button>
            </div>

            {showOverviewMap && (
              <WorldOverviewMap
                localX={localCoords.x}
                localZ={localCoords.z}
                localHeading={localCoords.heading}
                remotePlayers={remotePlayers}
                highlightedIds={highlightedMapIds}
                trackedPlayerId={trackedPlayerId}
                onSelectPlayer={(pid) => onTrackPlayer(trackedPlayerId === pid ? null : pid)}
              />
            )}
          </div>

          {/* Scrollable Player Results */}
          <div className="flex-1 overflow-y-auto hud-scroll p-3 space-y-2 max-h-[270px]">
            {matchesSelf && (
              <div className="px-3 py-2.5 rounded-lg border bg-white/[0.03] border-white/10 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-white truncate">
                    {driverName} <span className="text-amber-400 font-normal">· You</span>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                    X {Math.round(localCoords.x)} · Z {Math.round(localCoords.z)}
                  </span>
                </div>
                <div className="text-slate-400 truncate mt-0.5">
                  {carName} · {localZone}
                </div>
              </div>
            )}

            {filteredPlayers.map(({ rp, vehicleLabel, zone, speedKmh, distText, bearing }) => {
              const isTracked = rp.id === trackedPlayerId;
              return (
                <div
                  key={rp.id}
                  className={`px-3 py-2.5 rounded-lg border text-xs transition-colors ${
                    isTracked
                      ? 'bg-cyan-950/35 border-cyan-400/60'
                      : 'bg-white/[0.03] border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-sm border border-white/30 shrink-0"
                        style={{ backgroundColor: rp.tuning.paintColor }}
                      />
                      <span className="font-semibold text-white truncate">{rp.name}</span>
                    </div>
                    <span className="font-mono-num text-[11px] text-cyan-300 shrink-0">
                      {distText} {bearing}
                    </span>
                  </div>

                  <div className="text-slate-300 truncate mt-1">{vehicleLabel}</div>

                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 truncate">
                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{zone}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num shrink-0">{speedKmh} km/h</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num shrink-0">
                      ({Math.round(rp.state.x)}, {Math.round(rp.state.z)})
                    </span>
                  </div>

                  <div className="flex items-center gap-2 mt-2.5">
                    <button
                      type="button"
                      onClick={() => onTrackPlayer(isTracked ? null : rp.id)}
                      className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        isTracked
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-white/8 hover:bg-white/15 text-slate-100 border border-white/12'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      {isTracked ? 'Tracking Vehicle' : 'Locate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onTeleportToPlayer(rp)}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] rounded-md bg-amber-500/90 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      Go To
                    </button>
                  </div>
                </div>
              );
            })}

            {remotePlayers.length === 0 && (
              <div className="text-slate-400 text-xs text-center py-3 px-2 border border-dashed border-white/10 rounded-lg">
                No other drivers are online right now. Open another tab or share the app link to see and locate friends live.
              </div>
            )}

            {remotePlayers.length > 0 && filteredPlayers.length === 0 && !matchesSelf && (
              <div className="text-slate-400 text-xs text-center py-4">
                No online drivers match "{playerQuery}".
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
