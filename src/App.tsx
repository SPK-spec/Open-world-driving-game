import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  CarFront,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Lightbulb,
  MessageSquare,
  Moon,
  RotateCcw,
  Sliders,
  Sun,
  Sunset,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  SPAWN_POINT,
  type CameraMode,
  type CarId,
  type CarTuning,
  type HudTelemetry,
  type PlayerTransform,
  type TimeOfDay,
} from './types/game';
import { CAR_LIST, CAR_SPECS, getInitialTuning, saveCarTuning } from './game/cars';
import { sanitizeRoomCode, useMultiplayer } from './network/useMultiplayer';
import {
  GameViewport,
  type GearControlActions,
  type TouchInputState,
} from './components/GameViewport';
import { GaragePanel } from './components/GaragePanel';
import { CommsPanel, formatDistanceAndBearing } from './components/CommsPanel';
import { Minimap } from './components/Minimap';
import { SpeedometerHud } from './components/SpeedometerHud';
import { MobileDriveControls } from './components/MobileDriveControls';
import { getZoneAt } from './game/world';

const DRIVER_NAME_KEY = 'apex_horizon_driver_name_v1';
const ACTIVE_CAR_KEY = 'apex_horizon_active_car_v1';

function loadDriverName(): string {
  try {
    const saved = localStorage.getItem(DRIVER_NAME_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 20);
  } catch {
    // ignore
  }
  const code = Math.floor(1000 + Math.random() * 9000);
  return `Driver ${code}`;
}

function loadInitialCarId(): CarId {
  try {
    const saved = localStorage.getItem(ACTIVE_CAR_KEY) as CarId | null;
    if (saved && CAR_SPECS[saved]) return saved;
  } catch {
    // ignore
  }
  return 'valkyrie';
}

function loadInitialRoomCode(): string {
  if (typeof window === 'undefined') return 'global';
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('room');
    if (fromUrl) return sanitizeRoomCode(fromUrl);
  } catch {
    // ignore
  }
  return 'global';
}

function detectTouchOrTablet(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const touchPts = (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || touchPts || window.innerWidth < 1024;
}

export default function App() {
  const [driverName, setDriverName] = useState<string>(loadDriverName);
  const [roomCode, setRoomCode] = useState<string>(loadInitialRoomCode);
  const [carId, setCarId] = useState<CarId>(loadInitialCarId);
  const [tuning, setTuning] = useState<CarTuning>(() => getInitialTuning(loadInitialCarId()));

  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [headlights, setHeadlights] = useState(true);
  const [audioMuted, setAudioMuted] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(detectTouchOrTablet);
  const [showDriveOverlay, setShowDriveOverlay] = useState(true);

  const [garageTab, setGarageTab] = useState<'cars' | 'tuning' | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [commsTabRequest, setCommsTabRequest] = useState<{
    tab: 'chat' | 'drivers';
    seq: number;
  } | null>(null);
  const [trackedPlayerId, setTrackedPlayerId] = useState<string | null>(null);
  const [teleportTarget, setTeleportTarget] = useState<{
    x: number;
    z: number;
    heading: number;
    seq: number;
  } | null>(null);
  const [unreadChat, setUnreadChat] = useState(0);
  const [isTyping, setIsTyping] = useState(false);
  const [focusChatTrigger, setFocusChatTrigger] = useState(0);
  const [resetSignal, setResetSignal] = useState(0);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const updateDeviceClass = () => {
      setIsTouchDevice(detectTouchOrTablet());
    };
    window.addEventListener('resize', updateDeviceClass);
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', updateDeviceClass);
    return () => {
      window.removeEventListener('resize', updateDeviceClass);
      mq?.removeEventListener?.('change', updateDeviceClass);
    };
  }, []);

  useEffect(() => {
    if (!chatOpen && !garageTab) {
      setIsTyping(false);
    }
  }, [chatOpen, garageTab]);

  useEffect(() => {
    const resetTouch = () => {
      touchInputRef.current.throttle = 0;
      touchInputRef.current.brake = 0;
      touchInputRef.current.steer = 0;
      touchInputRef.current.handbrake = false;
      touchInputRef.current.boost = false;
    };
    window.addEventListener('blur', resetTouch);
    return () => window.removeEventListener('blur', resetTouch);
  }, []);

  const [speakerShout, setSpeakerShout] = useState<{ phrase: string; seq: number } | null>(null);
  const shoutBannerTimerRef = useRef<number>(0);

  const handleSpeakerShout = useCallback((phrase: string) => {
    window.clearTimeout(shoutBannerTimerRef.current);
    setSpeakerShout((prev) => ({ phrase, seq: (prev?.seq ?? 0) + 1 }));
    shoutBannerTimerRef.current = window.setTimeout(() => {
      setSpeakerShout(null);
    }, 3100);
  }, []);

  useEffect(() => () => window.clearTimeout(shoutBannerTimerRef.current), []);

  const prevCameraBeforeTuneRef = useRef<CameraMode>('chase');
  const remoteHornFnRef = useRef<(() => void) | null>(null);
  const gearActionsRef = useRef<GearControlActions | null>(null);
  const resetCarFnRef = useRef<(() => void) | null>(null);
  const lastTransformRef = useRef<PlayerTransform>({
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
    headlights: true,
    crushLevel: 0,
    crushBiasX: 0,
    crushBiasZ: 0,
  });

  const touchInputRef = useRef<TouchInputState>({
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    boost: false,
  });

  const [telemetry, setTelemetry] = useState<HudTelemetry>({
    speedKmh: 0,
    rpm: 900,
    gear: 'N',
    transmission: 'auto',
    nitro: 100,
    drifting: false,
    driftAngleDeg: 0,
    airborne: false,
    zone: 'Downtown Metropolis',
    x: SPAWN_POINT.x,
    z: SPAWN_POINT.z,
    heading: SPAWN_POINT.heading,
    damage: 0,
    crushLevel: 0,
  });

  const getInitialTransform = useCallback(() => lastTransformRef.current, []);

  const handleRemoteHorn = useCallback(() => {
    remoteHornFnRef.current?.();
  }, []);

  const handleBindRemoteHorn = useCallback((fn: () => void) => {
    remoteHornFnRef.current = fn;
  }, []);

  const handleBindGearActions = useCallback((actions: GearControlActions) => {
    gearActionsRef.current = actions;
  }, []);

  const handleBindResetCar = useCallback((fn: () => void) => {
    resetCarFnRef.current = fn;
  }, []);

  const handleRejoinResetSpawn = useCallback(() => {
    lastTransformRef.current = {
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
      headlights: lastTransformRef.current.headlights,
      crushLevel: 0,
      crushBiasX: 0,
      crushBiasZ: 0,
    };
    if (resetCarFnRef.current) {
      resetCarFnRef.current();
    } else {
      setResetSignal((n) => n + 1);
    }
  }, []);

  const {
    connected,
    roomCode: activeRoomCode,
    remotePlayers,
    remotePlayersMapRef,
    chatMessages,
    sendState,
    sendProfile,
    sendChat,
    sendHorn,
  } = useMultiplayer({
    driverName,
    carId,
    tuning,
    roomCode,
    getInitialTransform,
    onRejoinResetSpawn: handleRejoinResetSpawn,
    onRemoteHorn: handleRemoteHorn,
  });

  const handleChangeRoomCode = useCallback((nextRaw: string) => {
    const clean = sanitizeRoomCode(nextRaw);
    setRoomCode(clean);
    setTrackedPlayerId(null);
    setUnreadChat(0);
    try {
      const url = new URL(window.location.href);
      if (clean === 'global') {
        url.searchParams.delete('room');
      } else {
        url.searchParams.set('room', clean);
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  }, []);

  // Track unread chat messages when chat drawer is closed
  const lastChatCountRef = useRef(0);
  useEffect(() => {
    if (chatMessages.length > lastChatCountRef.current) {
      if (!chatOpen) {
        const diff = chatMessages.length - lastChatCountRef.current;
        setUnreadChat((u) => Math.min(99, u + diff));
      }
      lastChatCountRef.current = chatMessages.length;
    }
  }, [chatMessages.length, chatOpen]);

  // Clear unread when opening chat
  useEffect(() => {
    if (chatOpen) {
      setUnreadChat(0);
    }
  }, [chatOpen]);

  // Broadcast profile/tuning changes (debounced lightly for slider drags)
  const profileSyncTimerRef = useRef<number>(0);
  useEffect(() => {
    window.clearTimeout(profileSyncTimerRef.current);
    profileSyncTimerRef.current = window.setTimeout(() => {
      sendProfile(driverName, carId, tuning);
    }, 90);
    return () => window.clearTimeout(profileSyncTimerRef.current);
  }, [driverName, carId, tuning, sendProfile]);

  const handleSelectCar = useCallback((nextId: CarId) => {
    setCarId(nextId);
    const nextTuning = getInitialTuning(nextId);
    setTuning(nextTuning);
    try {
      localStorage.setItem(ACTIVE_CAR_KEY, nextId);
    } catch {
      // ignore
    }
  }, []);

  const handleQuickSwitchCar = useCallback(
    (index: number) => {
      const spec = CAR_LIST[index];
      if (spec) handleSelectCar(spec.id);
    },
    [handleSelectCar]
  );

  const handleChangeTuning = useCallback(
    (next: CarTuning) => {
      setTuning(next);
      saveCarTuning(carId, next);
    },
    [carId]
  );

  const handleResetStock = useCallback(() => {
    const stock = { ...CAR_SPECS[carId].defaultTuning };
    setTuning(stock);
    saveCarTuning(carId, stock);
  }, [carId]);

  const handleUpdateDriverName = useCallback((nextName: string) => {
    setDriverName(nextName);
    try {
      localStorage.setItem(DRIVER_NAME_KEY, nextName);
    } catch {
      // ignore
    }
  }, []);

  const openGarageTab = useCallback(
    (tab: 'cars' | 'tuning') => {
      setGarageTab((curr) => {
        const next = curr === tab ? null : tab;
        if (next === 'tuning') {
          prevCameraBeforeTuneRef.current = cameraMode;
          setCameraMode('orbit');
        } else if (curr === 'tuning' && next === null && cameraMode === 'orbit') {
          setCameraMode(prevCameraBeforeTuneRef.current === 'orbit' ? 'chase' : prevCameraBeforeTuneRef.current);
        }
        return next;
      });
    },
    [cameraMode]
  );

  const closeGarage = useCallback(() => {
    if (garageTab === 'tuning' && cameraMode === 'orbit') {
      setCameraMode(prevCameraBeforeTuneRef.current === 'orbit' ? 'chase' : prevCameraBeforeTuneRef.current);
    }
    setGarageTab(null);
  }, [cameraMode, garageTab]);

  const handleCycleCamera = useCallback(() => {
    const order: CameraMode[] = ['chase', 'far', 'hood', 'orbit'];
    setCameraMode((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  }, []);

  const handleCycleTime = useCallback(() => {
    const order: TimeOfDay[] = ['sunset', 'night', 'day'];
    setTimeOfDay((prev) => order[(order.indexOf(prev) + 1) % order.length]);
  }, []);

  const handleStateBroadcast = useCallback(
    (tr: PlayerTransform) => {
      lastTransformRef.current = tr;
      sendState(tr);
    },
    [sendState]
  );

  // Clear tracked player if they disconnect
  useEffect(() => {
    if (trackedPlayerId && !remotePlayers.some((rp) => rp.id === trackedPlayerId)) {
      setTrackedPlayerId(null);
    }
  }, [remotePlayers, trackedPlayerId]);

  const openCommsTab = useCallback((tab: 'chat' | 'drivers') => {
    setGarageTab(null);
    setChatOpen(true);
    setCommsTabRequest((prev) => ({ tab, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const handleTeleportToPlayer = useCallback(
    (rp: (typeof remotePlayers)[number]) => {
      setTrackedPlayerId(rp.id);
      setTeleportTarget((prev) => ({
        x: rp.state.x,
        z: rp.state.z,
        heading: rp.state.heading,
        seq: (prev?.seq ?? 0) + 1,
      }));
      if (isTouchDevice) {
        setChatOpen(false);
      }
    },
    [isTouchDevice]
  );

  // Global Keyboard Shortcuts for Text Chat (T / Enter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const activeText = Boolean(
        el &&
          (el.isContentEditable ||
            el.tagName === 'TEXTAREA' ||
            el.tagName === 'SELECT' ||
            (el.tagName === 'INPUT' &&
              !['range', 'button', 'checkbox', 'radio', 'color', 'submit', 'reset'].includes(
                ((el as HTMLInputElement).type || 'text').toLowerCase()
              )))
      );

      if (isTyping || activeText) {
        if (e.key === 'Escape') {
          el?.blur();
          setIsTyping(false);
        }
        return;
      }

      if (e.code === 'KeyT' || e.code === 'Enter') {
        e.preventDefault();
        openCommsTab('chat');
        setFocusChatTrigger((n) => n + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTyping, openCommsTab]);

  const recentPreviewMessages = useMemo(() => chatMessages.slice(-2), [chatMessages]);
  const activeCarSpec = CAR_SPECS[carId] ?? CAR_SPECS.valkyrie;
  const playersOnline = remotePlayers.length + 1;
  const anyDrawerOpenOnMobile = isTouchDevice && (Boolean(garageTab) || chatOpen);

  const trackedPlayer = useMemo(
    () => (trackedPlayerId ? remotePlayers.find((rp) => rp.id === trackedPlayerId) ?? null : null),
    [remotePlayers, trackedPlayerId]
  );

  const trackedNav = useMemo(() => {
    if (!trackedPlayer) return null;
    const nav = formatDistanceAndBearing(
      telemetry.x,
      telemetry.z,
      trackedPlayer.state.x,
      trackedPlayer.state.z
    );
    const relativeDeg = nav.angleDeg + (telemetry.heading * 180) / Math.PI;
    const zone = getZoneAt(trackedPlayer.state.x, trackedPlayer.state.z);
    const spec = CAR_SPECS[trackedPlayer.carId];
    return {
      ...nav,
      relativeDeg,
      zone,
      vehicleLabel: spec ? `${spec.make} ${spec.name}` : trackedPlayer.carId,
      speedKmh: Math.round(Math.abs(trackedPlayer.state.speed) * 3.6),
    };
  }, [trackedPlayer, telemetry.x, telemetry.z, telemetry.heading]);

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#080A0F] text-slate-100">
      {/* 100% Unobstructed 3D World Viewport */}
      {webglError ? (
        <div className="w-full h-full flex items-center justify-center p-6 text-center">
          <div className="max-w-md p-6 rounded-xl bg-[#0B0E14] border border-white/12">
            <h1 className="font-display text-xl font-bold text-white mb-2">3D Viewport Unavailable</h1>
            <p className="text-sm text-slate-400">{webglError}</p>
          </div>
        </div>
      ) : (
        <GameViewport
          carId={carId}
          tuning={tuning}
          timeOfDay={timeOfDay}
          cameraMode={cameraMode}
          headlights={headlights}
          audioMuted={audioMuted}
          isTyping={isTyping}
          remotePlayersMapRef={remotePlayersMapRef}
          remotePlayers={remotePlayers}
          touchInputRef={touchInputRef}
          resetSignal={resetSignal}
          trackedPlayerId={trackedPlayerId}
          teleportTarget={teleportTarget}
          onTelemetry={setTelemetry}
          onStateBroadcast={handleStateBroadcast}
          onHornChange={sendHorn}
          onCycleCamera={handleCycleCamera}
          onToggleHeadlights={() => setHeadlights((v) => !v)}
          onQuickSwitchCar={handleQuickSwitchCar}
          onRemoteHornBind={handleBindRemoteHorn}
          onGearActionsBind={handleBindGearActions}
          onResetCarBind={handleBindResetCar}
          onSpeakerShout={handleSpeakerShout}
          onWebglError={setWebglError}
        />
      )}

      {/* PA Speaker Tower Shout Banner */}
      {speakerShout && (
        <div
          key={speakerShout.seq}
          className={`fixed ${
            isTouchDevice ? 'top-[132px]' : 'top-4'
          } left-1/2 -translate-x-1/2 z-20 pointer-events-none px-4 py-1.5 rounded-lg bg-[#0B0E14]/92 border border-amber-400/60 shadow-xl flex items-center gap-2 text-xs sm:text-sm font-display font-bold tracking-wide text-amber-300 max-w-[90vw]`}
        >
          <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="truncate">{speakerShout.phrase}</span>
        </div>
      )}

      {/* Top-Left Minimal Telemetry & Radar Overlay */}
      <div className="fixed top-3 sm:top-4 left-3 sm:left-4 z-10 pointer-events-none flex flex-col items-start gap-2">
        <div
          className={`flex items-start gap-2.5 sm:gap-3.5 ${
            isTouchDevice
              ? 'max-w-[calc(100vw-204px)] sm:max-w-[calc(100vw-236px)]'
              : 'max-w-none'
          }`}
        >
          <Minimap
            x={telemetry.x}
            z={telemetry.z}
            heading={telemetry.heading}
            remotePlayers={remotePlayers}
            trackedPlayerId={trackedPlayerId}
            compact={isTouchDevice}
          />
          <div className="pt-0.5 min-w-0">
            <div className="font-display font-bold text-sm sm:text-lg tracking-tight text-white leading-tight truncate">
              Apex Horizon
            </div>
            <div className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs text-slate-300 mt-0.5 truncate">
              <span className="truncate">{telemetry.zone}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => openCommsTab('drivers')}
                className="pointer-events-auto font-mono-num text-cyan-300 hover:text-cyan-200 underline decoration-cyan-400/40 underline-offset-2 shrink-0 cursor-pointer"
              >
                {connected ? `${playersOnline} Online` : 'Connecting'}
              </button>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-amber-400 font-medium mt-0.5 truncate">
              <span className="truncate">
                {activeCarSpec.make} {activeCarSpec.name}
              </span>
              {!isTouchDevice && (
                <>
                  <span aria-hidden="true" className="text-slate-500 hidden lg:inline">
                    ·
                  </span>
                  <span className="text-slate-400 font-normal hidden lg:inline">
                    WASD / Arrows Drive · E/Q Gears · G Auto/Man
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {trackedPlayer && trackedNav && (
          <div className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14]/92 border border-cyan-400/50 text-xs pointer-events-auto flex items-center gap-2 max-w-[calc(100vw-24px)] sm:max-w-[330px]">
            <div
              aria-hidden="true"
              className="w-6 h-6 rounded-md bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0"
            >
              <ArrowUp
                className="w-3.5 h-3.5 text-cyan-300 transition-transform duration-100"
                style={{ transform: `rotate(${trackedNav.relativeDeg}deg)` }}
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-white font-semibold truncate">
                {trackedPlayer.name} ·{' '}
                <span className="font-mono-num text-cyan-300">
                  {trackedNav.distText} {trackedNav.bearing}
                </span>
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {trackedNav.vehicleLabel} · {trackedNav.zone} · {trackedNav.speedKmh} km/h
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleTeleportToPlayer(trackedPlayer)}
              className="px-2.5 py-1.5 min-h-[34px] rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold shrink-0 cursor-pointer"
            >
              Go To
            </button>
            <button
              type="button"
              aria-label="Stop Tracking Player"
              onClick={() => setTrackedPlayerId(null)}
              className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Subtle Passive Chat Feed when Chat Panel is Closed */}
      {!chatOpen && !dockCollapsed && !isTouchDevice && recentPreviewMessages.length > 0 && (
        <div
          className={`fixed left-4 ${
            showDriveOverlay ? 'bottom-56' : 'bottom-24'
          } z-10 pointer-events-none max-w-[320px] space-y-1 transition-all`}
        >
          {recentPreviewMessages.map((msg) => (
            <div
              key={msg.id}
              className="px-2.5 py-1 rounded-md bg-[#0B0E14]/78 border border-white/10 text-xs truncate"
            >
              {msg.kind === 'system' ? (
                <span className="text-slate-400 italic">{msg.text}</span>
              ) : (
                <span>
                  <span className="font-semibold text-cyan-400 mr-1.5">{msg.senderName}:</span>
                  <span className="text-slate-100">{msg.text}</span>
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Drawers */}
      <GaragePanel
        openTab={garageTab}
        carId={carId}
        tuning={tuning}
        onSelectCar={handleSelectCar}
        onChangeTuning={handleChangeTuning}
        onResetStock={handleResetStock}
        onInputFocusChange={setIsTyping}
        onSwitchTab={(tab) => {
          if (tab === 'tuning') {
            prevCameraBeforeTuneRef.current = cameraMode;
            setCameraMode('orbit');
          } else if (garageTab === 'tuning' && cameraMode === 'orbit') {
            setCameraMode(prevCameraBeforeTuneRef.current === 'orbit' ? 'chase' : prevCameraBeforeTuneRef.current);
          }
          setGarageTab(tab);
        }}
        onClose={closeGarage}
      />

      <CommsPanel
        isOpen={chatOpen}
        connected={connected}
        roomCode={activeRoomCode}
        driverName={driverName}
        carName={`${activeCarSpec.make} ${activeCarSpec.name}`}
        localCoords={{ x: telemetry.x, z: telemetry.z, heading: telemetry.heading }}
        localZone={telemetry.zone}
        remotePlayers={remotePlayers}
        chatMessages={chatMessages}
        trackedPlayerId={trackedPlayerId}
        requestedTab={commsTabRequest}
        onChangeRoomCode={handleChangeRoomCode}
        onUpdateDriverName={handleUpdateDriverName}
        onSendChat={sendChat}
        onTrackPlayer={setTrackedPlayerId}
        onTeleportToPlayer={handleTeleportToPlayer}
        onInputFocusChange={setIsTyping}
        onClose={() => setChatOpen(false)}
        focusChatTrigger={focusChatTrigger}
      />

      {/* Digital Speedometer, Gear Shifter & Tachometer */}
      {!dockCollapsed && !anyDrawerOpenOnMobile && !garageTab && (
        <SpeedometerHud
          telemetry={telemetry}
          isTouchDevice={isTouchDevice}
          onShiftUp={() => gearActionsRef.current?.shiftUp()}
          onShiftDown={() => gearActionsRef.current?.shiftDown()}
          onToggleTransmission={() => gearActionsRef.current?.toggleTransmission()}
          onRepairCar={() => setResetSignal((n) => n + 1)}
        />
      )}

      {/* Driving Controls: Steering Wheel + Gas/Brake Pedals on Mobile/Tablet; Arrow Pad on Desktop/Laptop */}
      {!dockCollapsed && showDriveOverlay && (
        isTouchDevice ? (
          <MobileDriveControls
            touchInputRef={touchInputRef}
            shiftDownForChat={anyDrawerOpenOnMobile}
          />
        ) : (
          <div
            className={`fixed bottom-24 ${
              chatOpen ? 'hidden md:flex md:left-[390px]' : 'left-4 flex'
            } z-10 items-end gap-2 select-none touch-none pointer-events-auto`}
          >
            <div className="grid grid-cols-3 gap-1.5 p-2 rounded-xl bg-[#0B0E14]/88 border border-white/14 shadow-xl">
              <div />
              <button
                type="button"
                aria-label="Accelerate Forward"
                title="Accelerate (Up Arrow / W)"
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchInputRef.current.throttle = 1;
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  touchInputRef.current.throttle = 0;
                }}
                onLostPointerCapture={() => {
                  touchInputRef.current.throttle = 0;
                }}
                onPointerCancel={() => {
                  touchInputRef.current.throttle = 0;
                }}
                className="w-11 h-10 rounded-lg bg-amber-500/90 hover:bg-amber-400 active:scale-95 text-slate-950 flex items-center justify-center cursor-pointer"
              >
                <ArrowUp className="w-5 h-5" />
              </button>
              <div />

              <button
                type="button"
                aria-label="Steer Left"
                title="Steer Left (Left Arrow / A)"
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchInputRef.current.steer = 1;
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  touchInputRef.current.steer = 0;
                }}
                onLostPointerCapture={() => {
                  touchInputRef.current.steer = 0;
                }}
                onPointerCancel={() => {
                  touchInputRef.current.steer = 0;
                }}
                className="w-11 h-10 rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 border border-white/14 text-white flex items-center justify-center cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <button
                type="button"
                aria-label="Brake or Reverse"
                title="Brake / Reverse (Down Arrow / S)"
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchInputRef.current.brake = 1;
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  touchInputRef.current.brake = 0;
                }}
                onLostPointerCapture={() => {
                  touchInputRef.current.brake = 0;
                }}
                onPointerCancel={() => {
                  touchInputRef.current.brake = 0;
                }}
                className="w-11 h-10 rounded-lg bg-red-500/25 hover:bg-red-500/40 active:scale-95 border border-red-400/40 text-white flex items-center justify-center cursor-pointer"
              >
                <ArrowDown className="w-5 h-5" />
              </button>

              <button
                type="button"
                aria-label="Steer Right"
                title="Steer Right (Right Arrow / D)"
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchInputRef.current.steer = -1;
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  touchInputRef.current.steer = 0;
                }}
                onLostPointerCapture={() => {
                  touchInputRef.current.steer = 0;
                }}
                onPointerCancel={() => {
                  touchInputRef.current.steer = 0;
                }}
                className="w-11 h-10 rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 border border-white/14 text-white flex items-center justify-center cursor-pointer"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5 p-2 rounded-xl bg-[#0B0E14]/88 border border-white/14 shadow-xl">
              <button
                type="button"
                title="Nitrous Boost (Shift)"
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchInputRef.current.boost = true;
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  touchInputRef.current.boost = false;
                }}
                onLostPointerCapture={() => {
                  touchInputRef.current.boost = false;
                }}
                onPointerCancel={() => {
                  touchInputRef.current.boost = false;
                }}
                className="px-3 h-10 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/40 active:scale-95 border border-cyan-400/40 text-cyan-200 text-xs font-bold cursor-pointer"
              >
                NOS
              </button>
              <button
                type="button"
                title="Handbrake Drift (Space)"
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  touchInputRef.current.handbrake = true;
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  touchInputRef.current.handbrake = false;
                }}
                onLostPointerCapture={() => {
                  touchInputRef.current.handbrake = false;
                }}
                onPointerCancel={() => {
                  touchInputRef.current.handbrake = false;
                }}
                className="px-3 h-10 rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 border border-white/14 text-slate-200 text-xs font-bold cursor-pointer"
              >
                DRIFT
              </button>
            </div>
          </div>
        )
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className={`fixed bottom-2 sm:bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center transition-transform duration-200 ease-out ${
          dockCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setDockCollapsed((v) => !v)}
          className="flex items-center gap-1 px-3 py-1 rounded-t-lg bg-[#0B0E14]/92 border border-b-0 border-white/14 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide Controls
            </>
          )}
        </button>

        <nav
          aria-label="Vehicle and Multiplayer Controls"
          className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-xl bg-[#0B0E14]/94 border border-white/14 shadow-2xl max-w-[96vw] overflow-x-auto"
        >
          <DockButton
            icon={<CarFront className="w-4 h-4" />}
            label="Cars"
            active={garageTab === 'cars'}
            accent="amber"
            onClick={() => openGarageTab('cars')}
          />
          <DockButton
            icon={<Sliders className="w-4 h-4" />}
            label="Tune"
            active={garageTab === 'tuning'}
            accent="amber"
            onClick={() => openGarageTab('tuning')}
          />

          <div className="w-px h-6 bg-white/12 mx-0.5 shrink-0" />

          <DockButton
            icon={<Users className="w-4 h-4" />}
            label={`Players (${playersOnline})`}
            active={chatOpen && commsTabRequest?.tab === 'drivers'}
            accent="cyan"
            onClick={() => {
              if (chatOpen && commsTabRequest?.tab === 'drivers') {
                setChatOpen(false);
              } else {
                openCommsTab('drivers');
              }
            }}
          />
          <DockButton
            icon={<MessageSquare className="w-4 h-4" />}
            label={unreadChat > 0 ? `Chat (${unreadChat})` : 'Chat'}
            active={chatOpen && commsTabRequest?.tab !== 'drivers'}
            accent="cyan"
            onClick={() => {
              if (chatOpen && commsTabRequest?.tab !== 'drivers') {
                setChatOpen(false);
              } else {
                openCommsTab('chat');
              }
            }}
          />

          <div className="w-px h-6 bg-white/12 mx-0.5 shrink-0" />

          <DockButton
            icon={<Camera className="w-4 h-4" />}
            label={cameraMode.charAt(0).toUpperCase() + cameraMode.slice(1)}
            onClick={handleCycleCamera}
          />
          <DockButton
            icon={
              timeOfDay === 'sunset' ? (
                <Sunset className="w-4 h-4" />
              ) : timeOfDay === 'night' ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4" />
              )
            }
            label={timeOfDay.charAt(0).toUpperCase() + timeOfDay.slice(1)}
            onClick={handleCycleTime}
          />
          <DockButton
            icon={<Lightbulb className="w-4 h-4" />}
            label="Lights"
            active={headlights}
            accent="amber"
            onClick={() => setHeadlights((v) => !v)}
          />
          <DockButton
            icon={<Gamepad2 className="w-4 h-4" />}
            label={isTouchDevice ? 'Wheel' : 'Arrows'}
            active={showDriveOverlay}
            accent="amber"
            onClick={() => setShowDriveOverlay((v) => !v)}
          />
          <DockButton
            icon={<RotateCcw className="w-4 h-4" />}
            label="Reset"
            onClick={() => setResetSignal((n) => n + 1)}
          />
          <DockButton
            icon={audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            label={audioMuted ? 'Muted' : 'Sound'}
            onClick={() => setAudioMuted((v) => !v)}
          />
        </nav>
      </div>
    </div>
  );
}

interface DockButtonProps {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  accent?: 'amber' | 'cyan' | 'red';
  onClick: () => void;
}

const DockButton: React.FC<DockButtonProps> = ({
  icon,
  label,
  active = false,
  accent = 'amber',
  onClick,
}) => {
  let activeClass = 'bg-white/15 text-white border-white/25';
  if (active) {
    if (accent === 'amber') activeClass = 'bg-amber-500 text-slate-950 border-amber-400 font-semibold';
    else if (accent === 'cyan') activeClass = 'bg-cyan-500 text-slate-950 border-cyan-400 font-semibold';
    else if (accent === 'red') activeClass = 'bg-red-500/20 text-red-300 border-red-500/40';
  }

  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[40px] sm:min-h-[36px] rounded-lg text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
        active
          ? activeClass
          : 'bg-white/[0.04] hover:bg-white/10 text-slate-200 border-white/10'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
};
