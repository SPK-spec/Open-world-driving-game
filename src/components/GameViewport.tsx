import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  CameraMode,
  CarId,
  CarTuning,
  HudTelemetry,
  PlayerTransform,
  RemotePlayer,
  TimeOfDay,
} from '../types/game';
import { CAR_SPECS } from '../game/cars';
import { createProceduralTextures, type ProceduralTextureSet } from '../game/textures';
import { buildOpenWorld, getSurfaceTypeAt, surfaceHeightAt } from '../game/world';
import {
  applyCrushToCarMesh,
  applyTuningToCarMesh,
  buildCarMesh,
  createNameplateSprite,
  type CarMeshRig,
} from '../game/carMesh';
import { VehiclePhysics, type DriveControls } from '../game/physics';
import { ProceduralCarAudio, SPEAKER_SHOUT_PHRASES } from '../game/audio';
import { buildTrafficManager } from '../game/traffic';
import { buildPedestrianManager } from '../game/pedestrians';
import { buildSpeakerTowers } from '../game/speakers';

export interface TouchInputState {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  boost: boolean;
}

export interface GearControlActions {
  shiftUp: () => void;
  shiftDown: () => void;
  toggleTransmission: () => void;
}

interface GameViewportProps {
  carId: CarId;
  tuning: CarTuning;
  timeOfDay: TimeOfDay;
  cameraMode: CameraMode;
  headlights: boolean;
  audioMuted: boolean;
  isTyping: boolean;
  remotePlayersMapRef: React.MutableRefObject<Map<string, RemotePlayer>>;
  remotePlayers: RemotePlayer[];
  touchInputRef: React.MutableRefObject<TouchInputState>;
  resetSignal: number;
  trackedPlayerId?: string | null;
  teleportTarget?: { x: number; z: number; heading: number; seq: number } | null;
  onTelemetry: (t: HudTelemetry) => void;
  onStateBroadcast: (t: PlayerTransform) => void;
  onHornChange: (active: boolean) => void;
  onCycleCamera: () => void;
  onToggleHeadlights: () => void;
  onQuickSwitchCar: (index: number) => void;
  onRemoteHornBind: (fn: () => void) => void;
  onGearActionsBind?: (actions: GearControlActions) => void;
  onResetCarBind?: (fn: () => void) => void;
  onSpeakerShout?: (phrase: string) => void;
  onWebglError?: (msg: string) => void;
}

interface SmokeParticle {
  mesh: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
  baseOpacity: number;
}

interface SparkParticle {
  mesh: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface RemoteRigEntry {
  rig: CarMeshRig;
  carId: CarId;
  tuningHash: string;
  tracked: boolean;
  name: string;
  smoothX: number;
  smoothY: number;
  smoothZ: number;
  smoothHeading: number;
  wheelSpin: number;
}

function hashTuning(t: CarTuning): string {
  return JSON.stringify(t);
}

// Preallocated scratch vectors to avoid GC in render loop
const _camTarget = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();

export const GameViewport: React.FC<GameViewportProps> = ({
  carId,
  tuning,
  timeOfDay,
  cameraMode,
  headlights,
  audioMuted,
  isTyping,
  remotePlayersMapRef,
  remotePlayers,
  touchInputRef,
  resetSignal,
  trackedPlayerId = null,
  teleportTarget = null,
  onTelemetry,
  onStateBroadcast,
  onHornChange,
  onCycleCamera,
  onToggleHeadlights,
  onQuickSwitchCar,
  onRemoteHornBind,
  onGearActionsBind,
  onResetCarBind,
  onSpeakerShout,
  onWebglError,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Latest prop refs for stable WebGL loop
  const carIdRef = useRef(carId);
  carIdRef.current = carId;
  const tuningRef = useRef(tuning);
  tuningRef.current = tuning;
  const timeOfDayRef = useRef(timeOfDay);
  timeOfDayRef.current = timeOfDay;
  const cameraModeRef = useRef(cameraMode);
  cameraModeRef.current = cameraMode;
  const headlightsRef = useRef(headlights);
  headlightsRef.current = headlights;
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const isTypingRef = useRef(isTyping);
  isTypingRef.current = isTyping;
  const trackedPlayerIdRef = useRef<string | null>(trackedPlayerId);
  trackedPlayerIdRef.current = trackedPlayerId;
  const teleportTargetRef = useRef(teleportTarget);
  teleportTargetRef.current = teleportTarget;

  const callbacksRef = useRef({
    onTelemetry,
    onStateBroadcast,
    onHornChange,
    onCycleCamera,
    onToggleHeadlights,
    onQuickSwitchCar,
    onRemoteHornBind,
    onGearActionsBind,
    onResetCarBind,
    onSpeakerShout,
    onWebglError,
  });
  callbacksRef.current = {
    onTelemetry,
    onStateBroadcast,
    onHornChange,
    onCycleCamera,
    onToggleHeadlights,
    onQuickSwitchCar,
    onRemoteHornBind,
    onGearActionsBind,
    onResetCarBind,
    onSpeakerShout,
    onWebglError,
  };

  // Trigger hooks for reactive prop changes into Three.js world
  const syncCarHookRef = useRef<(() => void) | null>(null);
  const syncTimeHookRef = useRef<(() => void) | null>(null);
  const resetCarHookRef = useRef<(() => void) | null>(null);
  const teleportCoordHookRef = useRef<(() => void) | null>(null);
  const audioRef = useRef<ProceduralCarAudio | null>(null);

  useEffect(() => {
    syncCarHookRef.current?.();
  }, [carId, tuning]);

  useEffect(() => {
    syncTimeHookRef.current?.();
  }, [timeOfDay]);

  useEffect(() => {
    if (resetSignal > 0) {
      resetCarHookRef.current?.();
    }
  }, [resetSignal]);

  useEffect(() => {
    if (teleportTarget && teleportTarget.seq > 0) {
      teleportCoordHookRef.current?.();
    }
  }, [teleportTarget]);

  useEffect(() => {
    audioRef.current?.setMuted(audioMuted);
  }, [audioMuted]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Software WebGL Guard
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      callbacksRef.current.onWebglError?.('WebGL is unavailable in this browser context.');
      return;
    }

    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isCoarsePointer ? 1.25 : 1.5));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);
    container.focus({ preventScroll: true });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    // 2. Scene, Camera, Environment Map
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      66,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.55,
      16500
    );

    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      roomEnv.dispose();
      pmremGenerator.dispose();
    } catch {
      envRT = null;
    }

    const textures: ProceduralTextureSet = createProceduralTextures(
      renderer.capabilities.getMaxAnisotropy()
    );

    // 3. Build Open World, Live AI Traffic, Pedestrians & PA Speaker Towers
    const world = buildOpenWorld(scene, textures, isSoftwareGl);
    world.setTimeOfDay(timeOfDayRef.current, scene);
    const traffic = buildTrafficManager(scene, textures, isSoftwareGl);
    const pedestrians = buildPedestrianManager(scene, isSoftwareGl);
    const speakers = buildSpeakerTowers(scene, world.circleColliders, isSoftwareGl);

    // 4. Local Player Physics + Audio + Car Rig
    const physics = new VehiclePhysics();
    physics.y = surfaceHeightAt(physics.x, physics.z).height;

    const audio = new ProceduralCarAudio();
    audioRef.current = audio;
    audio.setMuted(audioMutedRef.current);
    callbacksRef.current.onRemoteHornBind(() => audio.playRemoteHorn());
    callbacksRef.current.onGearActionsBind?.({
      shiftUp: () => {
        physics.shiftUp();
        callbacksRef.current.onTelemetry(physics.getTelemetry());
      },
      shiftDown: () => {
        physics.shiftDown();
        callbacksRef.current.onTelemetry(physics.getTelemetry());
      },
      toggleTransmission: () => {
        physics.toggleTransmission();
        callbacksRef.current.onTelemetry(physics.getTelemetry());
      },
    });

    let localRig: CarMeshRig = buildCarMesh(carIdRef.current, tuningRef.current, textures, {
      isLocal: true,
      isSoftwareGl,
    });
    scene.add(localRig.root);

    syncCarHookRef.current = () => {
      const nextId = carIdRef.current;
      const nextTuning = tuningRef.current;
      if (localRig.carId !== nextId) {
        physics.damage = 0;
        physics.crushLevel = 0;
        physics.crushBiasX = 0;
        physics.crushBiasZ = 0;
        scene.remove(localRig.root);
        localRig.dispose();
        localRig = buildCarMesh(nextId, nextTuning, textures, {
          isLocal: true,
          isSoftwareGl,
        });
        localRig.root.position.set(physics.x, physics.y, physics.z);
        localRig.root.rotation.set(0, physics.heading, 0);
        scene.add(localRig.root);
        if (!audioMutedRef.current) {
          audio.unlock();
        }
      } else {
        applyTuningToCarMesh(localRig, CAR_SPECS[nextId] ?? CAR_SPECS.valkyrie, nextTuning);
      }
    };

    syncTimeHookRef.current = () => {
      world.setTimeOfDay(timeOfDayRef.current, scene);
    };

    resetCarHookRef.current = () => {
      physics.resetToRoad();
      crashShake = 0;
      localRig.root.position.set(physics.x, physics.y, physics.z);
      localRig.root.rotation.set(0, physics.heading, 0);
      const camMode = cameraModeRef.current;
      const dist = camMode === 'far' ? 10.2 : 6.8;
      const height = camMode === 'far' ? 3.9 : 2.55;
      camera.position.set(
        physics.x + Math.sin(physics.heading) * dist,
        physics.y + height,
        physics.z + Math.cos(physics.heading) * dist
      );
      _camTarget.set(
        physics.x - Math.sin(physics.heading) * 5.5,
        physics.y + 1.05,
        physics.z - Math.cos(physics.heading) * 5.5
      );
      camera.lookAt(_camTarget);
      callbacksRef.current.onTelemetry(physics.getTelemetry());
      callbacksRef.current.onStateBroadcast(physics.toTransform(headlightsRef.current));
    };

    teleportCoordHookRef.current = () => {
      const target = teleportTargetRef.current;
      if (!target) return;
      // Place local car safely 12m behind target vehicle along its heading (fallback if blocked)
      const candidates: Array<[number, number]> = [
        [target.x + Math.sin(target.heading) * 12, target.z + Math.cos(target.heading) * 12],
        [target.x + Math.cos(target.heading) * 7, target.z - Math.sin(target.heading) * 7],
        [target.x - Math.cos(target.heading) * 7, target.z + Math.sin(target.heading) * 7],
        [target.x, target.z],
      ];
      let chosenX = target.x;
      let chosenZ = target.z;
      for (const [cx, cz] of candidates) {
        const blocked = world.colliders.some(
          (b) => cx >= b.minX - 2 && cx <= b.maxX + 2 && cz >= b.minZ - 2 && cz <= b.maxZ + 2
        );
        if (!blocked) {
          chosenX = cx;
          chosenZ = cz;
          break;
        }
      }
      physics.teleportTo(chosenX, chosenZ, target.heading);
    };

    // 5. Pooled Drift Smoke, Radiator Steam, Crash Sparks & 3D Tracked Vehicle Locator Beacon
    const beaconGroup = new THREE.Group();
    beaconGroup.visible = false;
    const beaconBeamGeo = new THREE.CylinderGeometry(0.42, 1.5, 160, 14, 1, true);
    const beaconBeamMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beaconBeam = new THREE.Mesh(beaconBeamGeo, beaconBeamMat);
    beaconBeam.position.y = 80;

    const beaconRingGeo = new THREE.RingGeometry(2.5, 3.3, 32);
    beaconRingGeo.rotateX(-Math.PI / 2);
    const beaconRingMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beaconRing = new THREE.Mesh(beaconRingGeo, beaconRingMat);
    beaconRing.position.y = 0.22;

    const beaconDiamondGeo = new THREE.OctahedronGeometry(0.85, 0);
    const beaconDiamondMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.92,
    });
    const beaconDiamond = new THREE.Mesh(beaconDiamondGeo, beaconDiamondMat);
    beaconDiamond.position.y = 4.6;

    beaconGroup.add(beaconBeam, beaconRing, beaconDiamond);
    scene.add(beaconGroup);

    const smokePool: SmokeParticle[] = [];
    const smokeMat = new THREE.SpriteMaterial({
      map: textures.smokePuff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    for (let i = 0; i < 40; i++) {
      const sprite = new THREE.Sprite(smokeMat.clone());
      sprite.visible = false;
      scene.add(sprite);
      smokePool.push({
        mesh: sprite,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.9,
        baseScale: 0.65,
        baseOpacity: 0.45,
      });
    }
    let smokeCursor = 0;
    let smokeTimer = 0;
    let engineSmokeTimer = 0;

    const sparkPool: SparkParticle[] = [];
    const sparkMat = new THREE.SpriteMaterial({
      map: textures.sparkGlow,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < 36; i++) {
      const sprite = new THREE.Sprite(sparkMat.clone());
      sprite.visible = false;
      scene.add(sprite);
      sparkPool.push({ mesh: sprite, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.45 });
    }
    let sparkCursor = 0;
    let crashShake = 0;

    // Pooled Tire Skid & Gravel Track Quads (zero runtime allocations)
    const skidGeo = new THREE.PlaneGeometry(0.42, 1.5);
    skidGeo.rotateX(-Math.PI / 2);
    const skidPool: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; life: number; maxLife: number }> = [];
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      });
      const mesh = new THREE.Mesh(skidGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      skidPool.push({ mesh, mat, life: 0, maxLife: 4.5 });
    }
    let skidCursor = 0;
    let skidTimer = 0;

    // Pooled Water/Mud Splash Droplets & Surface Ripple Rings (zero per-frame allocations)
    interface SplashDroplet {
      mesh: THREE.Sprite;
      vx: number;
      vy: number;
      vz: number;
      life: number;
      maxLife: number;
      baseScale: number;
      baseOpacity: number;
      floorY: number;
    }
    const splashPool: SplashDroplet[] = [];
    const splashMatBase = new THREE.SpriteMaterial({
      map: textures.waterDroplet,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    for (let i = 0; i < 56; i++) {
      const sprite = new THREE.Sprite(splashMatBase.clone());
      sprite.visible = false;
      scene.add(sprite);
      splashPool.push({
        mesh: sprite,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        baseScale: 0.4,
        baseOpacity: 0.85,
        floorY: -0.5,
      });
    }
    let splashCursor = 0;
    let splashStreamTimer = 0;

    interface WaterRipple {
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      life: number;
      maxLife: number;
      startScale: number;
      endScale: number;
    }
    const rippleGeo = new THREE.PlaneGeometry(1, 1);
    rippleGeo.rotateX(-Math.PI / 2);
    const ripplePool: WaterRipple[] = [];
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: textures.waterRipple,
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      ripplePool.push({ mesh, mat, life: 0, maxLife: 0.9, startScale: 1.8, endScale: 7.5 });
    }
    let rippleCursor = 0;
    let rippleStreamTimer = 0;

    const spawnSplashDroplet = (
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      scale: number,
      maxLife: number,
      colorHex: number,
      floorY: number
    ) => {
      const d = splashPool[splashCursor % splashPool.length];
      splashCursor += 1;
      d.life = 0;
      d.maxLife = maxLife;
      d.vx = vx;
      d.vy = vy;
      d.vz = vz;
      d.baseScale = scale;
      d.baseOpacity = 0.88;
      d.floorY = floorY;
      d.mesh.position.set(x, y, z);
      d.mesh.scale.setScalar(scale);
      d.mesh.visible = true;
      const m = d.mesh.material as THREE.SpriteMaterial;
      m.color.setHex(colorHex);
      m.opacity = d.baseOpacity;
    };

    const spawnRipple = (
      x: number,
      y: number,
      z: number,
      startScale: number,
      endScale: number,
      maxLife: number,
      colorHex: number
    ) => {
      const r = ripplePool[rippleCursor % ripplePool.length];
      rippleCursor += 1;
      r.life = 0;
      r.maxLife = maxLife;
      r.startScale = startScale;
      r.endScale = endScale;
      r.mesh.position.set(x, y, z);
      r.mesh.scale.setScalar(startScale);
      r.mesh.visible = true;
      r.mat.color.setHex(colorHex);
      r.mat.opacity = 0.72;
    };

    let shoutCooldownTimer = 3.5;
    let wasAirborne = false;
    let airPeakY = 0;
    let driftShoutTimer = 0;
    let crushShoutFired = false;

    const emitSparksAt = (ix: number, iy: number, iz: number, nx: number, nz: number, severity: number) => {
      const sparkCount = Math.round(8 + severity * 12);
      for (let s = 0; s < sparkCount; s++) {
        const sp = sparkPool[sparkCursor % sparkPool.length];
        sparkCursor += 1;
        sp.life = 0;
        sp.maxLife = 0.25 + Math.random() * 0.35;
        sp.mesh.position.set(
          ix + (Math.random() - 0.5) * 0.8,
          iy + (Math.random() - 0.3) * 0.6,
          iz + (Math.random() - 0.5) * 0.8
        );
        const speedMult = 5 + severity * 13;
        sp.vx = nx * speedMult * (0.4 + Math.random()) + (Math.random() - 0.5) * 10;
        sp.vy = 2.5 + Math.random() * (4.5 + severity * 6);
        sp.vz = nz * speedMult * (0.4 + Math.random()) + (Math.random() - 0.5) * 10;
        sp.mesh.scale.setScalar(0.32 + Math.random() * 0.42);
        sp.mesh.visible = true;
        const sm = sp.mesh.material as THREE.SpriteMaterial;
        sm.opacity = 1;
        sm.color.setHex(Math.random() > 0.3 ? 0xfbbf24 : 0xffffff);
      }
    };

    const fireSpeakerShout = (phrase: string) => {
      if (shoutCooldownTimer > 0) return;
      const didPlay = audio.playSpeakerShout(phrase);
      if (didPlay) {
        shoutCooldownTimer = 5.5;
        speakers.triggerNearestPulse(physics.x, physics.z);
        callbacksRef.current.onSpeakerShout?.(phrase);
      }
    };

    // 6. Remote Player Rigs Registry
    const remoteRigs = new Map<string, RemoteRigEntry>();

    // 7. Orbit Camera Mouse Dragging when in 'orbit' mode
    let orbitYaw = 0.65;
    let orbitPitch = 0.28;
    let orbitDist = 6.2;
    let isDragging = false;
    let prevPointerX = 0;
    let prevPointerY = 0;

    const onPointerDown = (e: PointerEvent) => {
      audio.unlock();
      container.focus({ preventScroll: true });
      if (cameraModeRef.current === 'orbit') {
        isDragging = true;
        prevPointerX = e.clientX;
        prevPointerY = e.clientY;
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging || cameraModeRef.current !== 'orbit') return;
      const dx = e.clientX - prevPointerX;
      const dy = e.clientY - prevPointerY;
      prevPointerX = e.clientX;
      prevPointerY = e.clientY;
      orbitYaw -= dx * 0.008;
      orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.006, 0.08, 1.15);
    };
    const onPointerUp = () => {
      isDragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      if (cameraModeRef.current === 'orbit') {
        orbitDist = THREE.MathUtils.clamp(orbitDist + e.deltaY * 0.005, 3.6, 13);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    // 8. Keyboard Driving Controls (normalized across code + key so WASD & Arrows always work)
    const activeDriveKeys = new Set<string>();
    let hornActive = false;

    const isTextElementFocused = (): boolean => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return false;
      if (el.isContentEditable) return true;
      if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
      if (el.tagName === 'INPUT') {
        const inputType = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['range', 'button', 'checkbox', 'radio', 'color', 'submit', 'reset'].includes(inputType);
      }
      return false;
    };

    const resolveControlToken = (e: KeyboardEvent): string | null => {
      const c = e.code;
      const k = e.key ? e.key.toLowerCase() : '';
      const kc = e.keyCode || e.which;
      if (c === 'KeyW' || c === 'ArrowUp' || k === 'w' || k === 'arrowup' || kc === 87 || kc === 38) return 'throttle';
      if (c === 'KeyS' || c === 'ArrowDown' || k === 's' || k === 'arrowdown' || kc === 83 || kc === 40) return 'brake';
      if (c === 'KeyA' || c === 'ArrowLeft' || k === 'a' || k === 'arrowleft' || kc === 65 || kc === 37) return 'left';
      if (c === 'KeyD' || c === 'ArrowRight' || k === 'd' || k === 'arrowright' || kc === 68 || kc === 39) return 'right';
      if (c === 'Space' || k === ' ' || k === 'spacebar' || kc === 32) return 'handbrake';
      if (c === 'ShiftLeft' || c === 'ShiftRight' || k === 'shift' || kc === 16) return 'boost';
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextElementFocused()) return;
      audio.unlock();
      const code = e.code;
      const token = resolveControlToken(e);

      if (
        token ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }

      if (token) {
        activeDriveKeys.add(token);
      }

      if (code === 'KeyE' && !e.repeat) {
        physics.shiftUp();
        callbacksRef.current.onTelemetry(physics.getTelemetry());
      } else if (code === 'KeyQ' && !e.repeat) {
        physics.shiftDown();
        callbacksRef.current.onTelemetry(physics.getTelemetry());
      } else if (code === 'KeyG' && !e.repeat) {
        physics.toggleTransmission();
        callbacksRef.current.onTelemetry(physics.getTelemetry());
      } else if (code === 'KeyC' && !e.repeat) {
        callbacksRef.current.onCycleCamera();
      } else if (code === 'KeyL' && !e.repeat) {
        callbacksRef.current.onToggleHeadlights();
      } else if (code === 'KeyR' && !e.repeat) {
        resetCarHookRef.current?.();
      } else if (code === 'KeyH' && !hornActive) {
        hornActive = true;
        audio.setHorn(true);
        callbacksRef.current.onHornChange(true);
      } else if (code >= 'Digit1' && code <= 'Digit5' && !e.repeat) {
        callbacksRef.current.onQuickSwitchCar(Number(code.replace('Digit', '')) - 1);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      const token = resolveControlToken(e);
      if (token) {
        activeDriveKeys.delete(token);
      }
      if (code === 'KeyH' && hornActive) {
        hornActive = false;
        audio.setHorn(false);
        callbacksRef.current.onHornChange(false);
      }
    };

    const clearAllKeys = () => {
      activeDriveKeys.clear();
      if (hornActive) {
        hornActive = false;
        audio.setHorn(false);
        callbacksRef.current.onHornChange(false);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) clearAllKeys();
    };

    // Clicking or touching anywhere (including mobile wheel/pedals or arrow buttons) unlocks Web Audio & restores keyboard focus
    const onGlobalPointerDown = (e: PointerEvent) => {
      audio.unlock();
      const target = e.target as HTMLElement | null;
      const isTextTarget = Boolean(
        target &&
          (target.isContentEditable ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            (target.tagName === 'INPUT' &&
              !['range', 'button', 'checkbox', 'radio', 'color', 'submit', 'reset'].includes(
                ((target as HTMLInputElement).type || 'text').toLowerCase()
              )))
      );
      if (!isTextTarget && isTextElementFocused()) {
        (document.activeElement as HTMLElement | null)?.blur();
        container.focus({ preventScroll: true });
      }
    };

    const onGlobalTouchStart = () => {
      audio.unlock();
    };

    const onGlobalClick = (e: MouseEvent) => {
      audio.unlock();
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button') && document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
        container.focus({ preventScroll: true });
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('keyup', onKeyUp, { capture: true });
    window.addEventListener('blur', clearAllKeys);
    window.addEventListener('pointerdown', onGlobalPointerDown, { capture: true });
    window.addEventListener('touchstart', onGlobalTouchStart, { capture: true, passive: true });
    window.addEventListener('click', onGlobalClick, { capture: true });
    document.addEventListener('visibilitychange', onVisibilityChange);

    // 9. Resize Observer
    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    // Pre-compile shaders on GPU
    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Ignore pre-compile errors on constrained drivers
      }
    }

    // 10. Main Render & Physics Loop
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let hudTimer = 0;
    let netTimer = 0;

    // Initialize camera behind car facing along initial heading
    camera.position.set(
      physics.x + Math.sin(physics.heading) * 6.8,
      physics.y + 3.2,
      physics.z + Math.cos(physics.heading) * 6.8
    );
    _camTarget.set(physics.x, physics.y + 1.0, physics.z);
    camera.lookAt(_camTarget);
    callbacksRef.current.onResetCarBind?.(() => resetCarHookRef.current?.());

    function afterDraw(cb: () => void) {
      frameId = window.setTimeout(cb, 33);
    }

    const tick = () => {
      if (disposed) return;

      try {
        const dt = Math.max(0.001, Math.min(clock.getDelta(), 0.05));
        const activeSpec = CAR_SPECS[carIdRef.current] ?? CAR_SPECS.valkyrie;
        const activeTuning = tuningRef.current;

        // Gather Driving Input (Keyboard + On-Screen Touch/Arrows)
        const touch = touchInputRef.current;
        let throttle = touch.throttle;
        let brake = touch.brake;
        let steer = touch.steer;
        let handbrake = touch.handbrake;
        let boost = touch.boost;

        if (!isTextElementFocused()) {
          if (activeDriveKeys.has('throttle')) throttle = 1;
          if (activeDriveKeys.has('brake')) brake = 1;
          if (activeDriveKeys.has('left')) steer += 1;
          if (activeDriveKeys.has('right')) steer -= 1;
          if (activeDriveKeys.has('handbrake')) handbrake = true;
          if (activeDriveKeys.has('boost')) boost = true;
        }
        steer = THREE.MathUtils.clamp(steer, -1, 1);

        const controls: DriveControls = {
          throttle,
          brake,
          steer,
          handbrake,
          boost,
          headlights: headlightsRef.current,
        };

      // Step World Signals, AI Traffic, Pedestrians, Speakers & Local Vehicle Physics
      world.update(dt);
      traffic.update(dt, world.getWorldTime(), physics.x, physics.z);
      pedestrians.update(
        dt,
        world.getWorldTime(),
        physics.x,
        physics.y,
        physics.z,
        physics.vx,
        physics.vz,
        (bump) => {
          audio.playCrash(0.28);
          crashShake = Math.min(0.45, crashShake + 0.16);
          emitSparksAt(bump.x, bump.y, bump.z, 0, 0, 0.35);
          fireSpeakerShout('OHHH LOOK AT THAT!');
        }
      );
      speakers.update(dt);

      physics.step(
        dt,
        controls,
        activeSpec,
        activeTuning,
        world.colliders,
        traffic.getColliders(),
        world.circleColliders,
        world.getCrushers()
      );

      // Handle Realistic Crash & Crusher Impacts (Sparks, Camera Shake, Audio & Traffic Knockback)
      if (physics.lastImpact) {
        const imp = physics.lastImpact;
        audio.playCrash(imp.severity);
        crashShake = Math.min(0.75, crashShake + imp.severity * 0.58);
        if (imp.trafficIdx !== undefined) {
          traffic.applyImpact(imp.trafficIdx, imp.impulseVx, imp.impulseVz, imp.yawSpin);
        }
        emitSparksAt(imp.x, imp.y, imp.z, imp.nx, imp.nz, imp.severity);
      }

      // PA Speaker Shout Events (Crusher Crush, Big Air, Long Drift & Proximity Hype)
      shoutCooldownTimer = Math.max(0, shoutCooldownTimer - dt);
      if (physics.crushLevel < 0.05) {
        crushShoutFired = false;
      } else if (physics.crushLevel >= 0.25 && !crushShoutFired) {
        crushShoutFired = true;
        fireSpeakerShout('CRUSH THAT RIDE!');
      }

      const groundNowY = physics.groundY;
      if (physics.airborne) {
        wasAirborne = true;
        airPeakY = Math.max(airPeakY, physics.y - groundNowY);
      } else if (wasAirborne) {
        if (airPeakY > 2.1) {
          fireSpeakerShout(Math.random() > 0.5 ? 'YEA BOYYY!' : 'MASSIVE AIR!');
        }
        wasAirborne = false;
        airPeakY = 0;
      }

      if (physics.drifting && physics.speedKmh > 68) {
        driftShoutTimer += dt;
        if (driftShoutTimer > 1.15) {
          driftShoutTimer = 0;
          fireSpeakerShout(Math.random() > 0.5 ? 'CLEAN DRIFT!' : 'YEA BOYYY!');
        }
      } else {
        driftShoutTimer = 0;
      }

      if (shoutCooldownTimer <= 0) {
        const nearestTower = speakers.getNearestDistance(physics.x, physics.z);
        if (nearestTower && nearestTower.dist < 130 && (physics.speedKmh > 25 || Math.random() < dt * 0.16)) {
          const phrase =
            SPEAKER_SHOUT_PHRASES[Math.floor(Math.random() * SPEAKER_SHOUT_PHRASES.length)];
          fireSpeakerShout(phrase);
          shoutCooldownTimer = 11 + Math.random() * 6;
        }
      }

      // Apply transform + per-car crush deformation to local car rig
      localRig.root.position.set(physics.x, physics.y, physics.z);
      localRig.root.rotation.set(0, physics.heading, 0);
      applyCrushToCarMesh(
        localRig,
        activeSpec,
        activeTuning,
        physics.crushLevel,
        physics.crushBiasX,
        physics.crushBiasZ,
        physics.getSuspensionOffset()
      );
      localRig.bodyGroup.rotation.set(physics.pitch, 0, physics.roll);

      // Wheel steering & spinning
      for (const w of localRig.wheels) {
        if (w.isFront) {
          w.steerPivot.rotation.y = physics.steerAngle;
        }
        w.spinGroup.rotation.x = -physics.wheelSpin;
      }

      // Lights & Boost Flames
      const hlOn = headlightsRef.current;
      localRig.headlightMat.emissiveIntensity = hlOn ? 2.4 : 0.15;
      if (localRig.headlightBeam) {
        localRig.headlightBeam.intensity = hlOn ? (timeOfDayRef.current === 'night' ? 58 : 26) : 0;
      }
      localRig.taillightMat.emissiveIntensity = physics.braking ? 3.2 : hlOn ? 1.1 : 0.4;
      for (const flame of localRig.exhaustFlames) {
        flame.visible = physics.boosting;
        if (physics.boosting) {
          const s = 0.85 + Math.random() * 0.45;
          flame.scale.set(1, 1, s);
        }
      }

      // Update Directional Shadow Sun snapped to 2m grid so shadow edges don't shimmer
      const snapX = Math.round(physics.x * 0.5) * 2;
      const snapY = Math.round(physics.y * 0.5) * 2;
      const snapZ = Math.round(physics.z * 0.5) * 2;
      world.sunLight.target.position.set(snapX, snapY, snapZ);
      if (timeOfDayRef.current === 'sunset') {
        world.sunLight.position.set(snapX + 150, snapY + 95, snapZ - 120);
      } else if (timeOfDayRef.current === 'night') {
        world.sunLight.position.set(snapX - 120, snapY + 160, snapZ + 100);
      } else {
        world.sunLight.position.set(snapX + 120, snapY + 180, snapZ + 80);
      }

      // Water & Mud Splash System (Entry Impact Crown + Continuous 4-Wheel Rooster Tails + Surface Ripples)
      const isMud = physics.waterKind === 'mud';
      const waterSurface = physics.waterSurfaceY;
      const sinHWater = Math.sin(physics.heading);
      const cosHWater = Math.cos(physics.heading);

      if (physics.justEnteredWater && physics.speedKmh > 4) {
        audio.playWaterEntrySplash(physics.speedKmh, isMud);
        const speedMult = THREE.MathUtils.clamp(physics.speedKmh / 45, 0.5, 2.1);
        const burstCount = 22;
        for (let b = 0; b < burstCount; b++) {
          const ang = (b / burstCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
          const outSpd = (3.4 + Math.random() * 4.8) * speedMult;
          const colorHex = isMud
            ? b % 2 === 0
              ? 0x8b5a2b
              : 0xa87544
            : b % 3 === 0
              ? 0xffffff
              : b % 3 === 1
                ? 0xbae6fd
                : 0xe0f2fe;
          spawnSplashDroplet(
            physics.x + Math.cos(ang) * 1.15,
            waterSurface + 0.18,
            physics.z + Math.sin(ang) * 1.15,
            Math.cos(ang) * outSpd + physics.vx * 0.25,
            (3.2 + Math.random() * 3.8) * Math.min(1.5, speedMult),
            Math.sin(ang) * outSpd + physics.vz * 0.25,
            0.42 + Math.random() * 0.35,
            0.45 + Math.random() * 0.28,
            colorHex,
            waterSurface
          );
        }
        const rippleColor = isMud ? 0xa87544 : 0xe0f2fe;
        spawnRipple(physics.x, waterSurface + 0.05, physics.z, 2.0, 9.5, 0.95, rippleColor);
        spawnRipple(
          physics.x - sinHWater * 1.1,
          waterSurface + 0.05,
          physics.z - cosHWater * 1.1,
          1.4,
          6.8,
          0.75,
          rippleColor
        );
      }

      const isSplashing = physics.inWater && physics.speedKmh > 3;
      if (isSplashing) {
        splashStreamTimer += dt;
        rippleStreamTimer += dt;
        const speedNormW = THREE.MathUtils.clamp(physics.speedKmh / 65, 0.2, 1.8);
        const halfW = activeSpec.dimensions.width * 0.44;
        const halfL = activeSpec.dimensions.wheelbase * 0.5;

        if (splashStreamTimer > 0.028) {
          splashStreamTimer = 0;
          // 4-wheel water/mud spray jets (outward front V-wake + tall rear rooster tails)
          for (const axleSign of [-1, 1]) {
            for (const sideSign of [-1, 1]) {
              const wx = physics.x + sinHWater * (axleSign * halfL) + cosHWater * (sideSign * halfW);
              const wz = physics.z + cosHWater * (axleSign * halfL) - sinHWater * (sideSign * halfW);
              const latPush = sideSign * (2.6 + Math.random() * 2.4) * speedNormW;
              const backPush = axleSign * (1.8 + Math.random() * 1.8) * speedNormW;
              const colorHex = isMud
                ? Math.random() > 0.45
                  ? 0x8b5a2b
                  : 0xa87544
                : Math.random() > 0.4
                  ? 0xffffff
                  : 0xbae6fd;

              spawnSplashDroplet(
                wx,
                waterSurface + 0.14,
                wz,
                cosHWater * latPush + sinHWater * backPush + physics.vx * 0.2,
                (axleSign > 0 ? 3.4 : 2.3) * speedNormW + Math.random() * 2.2,
                -sinHWater * latPush + cosHWater * backPush + physics.vz * 0.2,
                0.28 + Math.random() * 0.26,
                0.36 + Math.random() * 0.22,
                colorHex,
                waterSurface
              );
            }
          }
        }

        if (rippleStreamTimer > 0.14) {
          rippleStreamTimer = 0;
          spawnRipple(
            physics.x,
            waterSurface + 0.05,
            physics.z,
            1.7,
            4.8 + speedNormW * 2.5,
            0.85,
            isMud ? 0xa87544 : 0xe0f2fe
          );
        }
      }

      // Spawn Drift Tire Smoke, Foam Splash Mist, or Hood Engine Steam
      if (physics.drifting || isSplashing) {
        smokeTimer += dt;
        if (smokeTimer > (isSplashing ? 0.032 : 0.045)) {
          smokeTimer = 0;
          const rearBack = activeSpec.dimensions.wheelbase * 0.5;
          for (const side of [-0.75, 0.75]) {
            const p = smokePool[smokeCursor % smokePool.length];
            smokeCursor += 1;
            p.life = 0;
            p.maxLife = isSplashing ? 0.55 + Math.random() * 0.25 : 0.75 + Math.random() * 0.35;
            p.mesh.position.set(
              physics.x + sinHWater * rearBack + cosHWater * side,
              isSplashing ? waterSurface + 0.35 : physics.y + 0.25,
              physics.z + cosHWater * rearBack - sinHWater * side
            );
            p.vx = (Math.random() - 0.5) * (isSplashing ? 3.8 : 1.4);
            p.vy = (isSplashing ? 2.2 : 0.8) + Math.random() * (isSplashing ? 1.8 : 0.8);
            p.vz = (Math.random() - 0.5) * (isSplashing ? 3.8 : 1.4);
            p.baseScale = isSplashing ? 0.7 : 0.65;
            p.baseOpacity = isSplashing ? 0.65 : 0.45;
            p.mesh.scale.setScalar(p.baseScale);
            p.mesh.visible = true;
            const mat = p.mesh.material as THREE.SpriteMaterial;
            mat.color.setHex(isSplashing ? (isMud ? 0xa87544 : 0xe0f2fe) : 0xffffff);
            mat.opacity = p.baseOpacity;
          }
        }
      }

      // Hood Engine Steam when Heavy Crash Damage Accumulated (resets on pressing R)
      if (physics.damage > 0.5) {
        engineSmokeTimer += dt;
        if (engineSmokeTimer > 0.11) {
          engineSmokeTimer = 0;
          const hoodDist = activeSpec.dimensions.wheelbase * 0.55;
          const p = smokePool[smokeCursor % smokePool.length];
          smokeCursor += 1;
          p.life = 0;
          p.maxLife = 0.8 + Math.random() * 0.3;
          p.mesh.position.set(
            physics.x - sinHWater * hoodDist + (Math.random() - 0.5) * 0.45,
            physics.y + activeSpec.dimensions.height * 0.65,
            physics.z - cosHWater * hoodDist + (Math.random() - 0.5) * 0.45
          );
          p.vx = (Math.random() - 0.5) * 1.1;
          p.vy = 1.6 + Math.random() * 1.1;
          p.vz = (Math.random() - 0.5) * 1.1;
          p.baseScale = 0.5;
          p.baseOpacity = physics.damage > 0.8 ? 0.55 : 0.35;
          p.mesh.scale.setScalar(p.baseScale);
          p.mesh.visible = true;
          const mat = p.mesh.material as THREE.SpriteMaterial;
          mat.color.setHex(physics.damage > 0.8 ? 0x64748b : 0xcbd5e1);
          mat.opacity = p.baseOpacity;
        }
      }

      // Step Smoke, Water Droplets, Surface Ripples & Spark Particles
      for (const p of smokePool) {
        if (!p.mesh.visible) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.mesh.visible = false;
          continue;
        }
        const t = p.life / p.maxLife;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.scale.setScalar(p.baseScale + t * 2.4);
        (p.mesh.material as THREE.SpriteMaterial).opacity = (1 - t) * p.baseOpacity;
      }

      for (const d of splashPool) {
        if (!d.mesh.visible) continue;
        d.life += dt;
        if (d.life >= d.maxLife) {
          d.mesh.visible = false;
          continue;
        }
        const t = d.life / d.maxLife;
        d.vy -= 19 * dt;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y += d.vy * dt;
        d.mesh.position.z += d.vz * dt;
        if (d.mesh.position.y < d.floorY - 0.25) {
          d.mesh.visible = false;
          continue;
        }
        d.mesh.scale.setScalar(d.baseScale * (1 + t * 0.55));
        (d.mesh.material as THREE.SpriteMaterial).opacity = (1 - t) * d.baseOpacity;
      }

      for (const r of ripplePool) {
        if (!r.mesh.visible) continue;
        r.life += dt;
        if (r.life >= r.maxLife) {
          r.mesh.visible = false;
          continue;
        }
        const t = r.life / r.maxLife;
        r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, t));
        r.mat.opacity = (1 - t) * 0.7;
      }

      for (const sp of sparkPool) {
        if (!sp.mesh.visible) continue;
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sp.mesh.visible = false;
          continue;
        }
        const t = sp.life / sp.maxLife;
        sp.vy -= 18 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y = Math.max(0.08, sp.mesh.position.y + sp.vy * dt);
        sp.mesh.position.z += sp.vz * dt;
        sp.mesh.scale.setScalar((1 - t * 0.6) * 0.65);
        (sp.mesh.material as THREE.SpriteMaterial).opacity = 1 - t;
      }

      // Pooled Rear Tire Skid / Dirt Track Marks
      const surfaceNow = getSurfaceTypeAt(physics.x, physics.z);
      const layTracks =
        !physics.airborne &&
        !physics.inWater &&
        (physics.drifting || (surfaceNow === 'offroad' && physics.speedKmh > 18));
      if (layTracks) {
        skidTimer += dt;
        if (skidTimer > 0.045) {
          skidTimer = 0;
          const sinHTrack = Math.sin(physics.heading);
          const cosHTrack = Math.cos(physics.heading);
          const rearBack = activeSpec.dimensions.wheelbase * 0.5;
          const trackHalfW = activeSpec.dimensions.width * 0.41;
          const trackColor = surfaceNow === 'offroad' ? 0x3b2615 : surfaceNow === 'snow' ? 0xcbd5e1 : 0x0f172a;
          for (const side of [-trackHalfW, trackHalfW]) {
            const sk = skidPool[skidCursor % skidPool.length];
            skidCursor += 1;
            const tx = physics.x + sinHTrack * rearBack + cosHTrack * side;
            const tz = physics.z + cosHTrack * rearBack - sinHTrack * side;
            const ty = surfaceHeightAt(tx, tz).height + 0.05;
            sk.mesh.position.set(tx, ty, tz);
            sk.mesh.rotation.y = physics.heading;
            sk.mat.color.setHex(trackColor);
            sk.mat.opacity = surfaceNow === 'offroad' ? 0.36 : 0.44;
            sk.life = 0;
            sk.mesh.visible = true;
          }
        }
      }
      for (const sk of skidPool) {
        if (!sk.mesh.visible) continue;
        sk.life += dt;
        if (sk.life >= sk.maxLife) {
          sk.mesh.visible = false;
        } else {
          sk.mat.opacity = (1 - sk.life / sk.maxLife) * 0.42;
        }
      }

      // Find nearest moving traffic or remote car within 55m for proximity pass-by audio
      let nearestCarDist = Infinity;
      let nearestCarSpeedKmh = 0;
      const trafficCols = traffic.getColliders();
      for (let i = 0; i < trafficCols.length; i++) {
        const tc = trafficCols[i];
        const d = Math.hypot(tc.x - physics.x, tc.z - physics.z);
        if (d < nearestCarDist) {
          nearestCarDist = d;
          nearestCarSpeedKmh = Math.hypot(tc.vx, tc.vz) * 3.6;
        }
      }
      const activeRemoteMapForAudio = remotePlayersMapRef.current;
      for (const rp of activeRemoteMapForAudio.values()) {
        const d = Math.hypot(rp.state.x - physics.x, rp.state.z - physics.z);
        if (d < nearestCarDist) {
          nearestCarDist = d;
          nearestCarSpeedKmh = Math.abs(rp.state.speed) * 3.6;
        }
      }

      // Update Procedural Engine + Nearby Vehicle Audio
      audio.update({
        rpm: physics.rpm,
        baseHz: activeSpec.engineBaseHz,
        exhaustPitch: activeTuning.exhaustPitch,
        speedKmh: physics.speedKmh,
        gear: physics.gear,
        drifting: physics.drifting,
        boosting: physics.boosting,
        inWater: physics.inWater,
        waterKind: physics.waterKind,
        throttle,
        isElectric:
          activeSpec.grilleStyle === 'closed_ev' || /Electric/i.test(activeSpec.category),
        nearbyCarDist: nearestCarDist,
        nearbyCarSpeedKmh: nearestCarSpeedKmh,
      });

      // Camera Choreography (Smooth Exponential Damping + Speed FOV)
      const camMode = cameraModeRef.current;
      const sinH = Math.sin(physics.heading);
      const cosH = Math.cos(physics.heading);

      if (camMode === 'orbit') {
        if (!isDragging && physics.speedKmh < 3) {
          orbitYaw += dt * 0.28;
        }
        _camGoal.set(
          physics.x + Math.sin(orbitYaw) * Math.cos(orbitPitch) * orbitDist,
          physics.y + 0.9 + Math.sin(orbitPitch) * orbitDist,
          physics.z + Math.cos(orbitYaw) * Math.cos(orbitPitch) * orbitDist
        );
        _lookGoal.set(physics.x, physics.y + 0.75, physics.z);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 8, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 8, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 8, dt);
        _camTarget.lerp(_lookGoal, 1 - Math.exp(-10 * dt));
        camera.lookAt(_camTarget);
      } else if (camMode === 'hood') {
        _camGoal.set(
          physics.x - sinH * 0.4,
          physics.y + activeSpec.dimensions.height + 0.32,
          physics.z - cosH * 0.4
        );
        _lookGoal.set(physics.x - sinH * 28, physics.y + 0.75, physics.z - cosH * 28);
        camera.position.copy(_camGoal);
        camera.lookAt(_lookGoal);
      } else {
        const dist = camMode === 'far' ? 10.2 : 6.8;
        const height = camMode === 'far' ? 3.9 : 2.55;
        const camBackX = physics.x + sinH * dist;
        const camBackZ = physics.z + cosH * dist;
        const terrainAtCam = surfaceHeightAt(camBackX, camBackZ).height;

        _camGoal.set(camBackX, Math.max(physics.y + height, terrainAtCam + 1.4), camBackZ);
        _lookGoal.set(physics.x - sinH * 5.5, physics.y + 1.05, physics.z - cosH * 5.5);

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoal.x, 7.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoal.y, 6.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoal.z, 7.5, dt);
        _camTarget.lerp(_lookGoal, 1 - Math.exp(-10 * dt));
        camera.lookAt(_camTarget);
      }

      const targetFov =
        camMode === 'orbit'
          ? 50
          : 64 + THREE.MathUtils.clamp(physics.speedKmh / 280, 0, 1) * 14 + (physics.boosting ? 5 : 0);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 6, dt);
        camera.updateProjectionMatrix();
      }

      // Apply Realistic Camera Impact Shake (decays rapidly after collisions)
      if (crashShake > 0.004) {
        camera.position.x += (Math.random() - 0.5) * crashShake;
        camera.position.y += (Math.random() - 0.5) * crashShake * 0.7;
        camera.position.z += (Math.random() - 0.5) * crashShake;
        crashShake *= Math.exp(-10.5 * dt);
      } else {
        crashShake = 0;
      }

      // Sync Remote Player Cars (add, update tuning/nameplate, smooth interpolate, remove)
      const activeRemoteMap = remotePlayersMapRef.current;
      const activeTrackedId = trackedPlayerIdRef.current;
      for (const [pid, entry] of remoteRigs.entries()) {
        if (!activeRemoteMap.has(pid)) {
          scene.remove(entry.rig.root);
          entry.rig.dispose();
          remoteRigs.delete(pid);
        }
      }

      let foundTrackedEntry: RemoteRigEntry | null = null;

      for (const [pid, rp] of activeRemoteMap.entries()) {
        let entry = remoteRigs.get(pid);
        const tHash = hashTuning(rp.tuning);
        const isTracked = pid === activeTrackedId;
        if (!entry) {
          const rig = buildCarMesh(rp.carId, rp.tuning, textures, {
            isLocal: false,
            isSoftwareGl,
            playerName: rp.name,
          });
          if (isTracked && rig.nameSprite) {
            rig.root.remove(rig.nameSprite);
            rig.nameSprite.material.map?.dispose();
            rig.nameSprite.material.dispose();
            rig.nameSprite = createNameplateSprite(rp.name, { tracked: true });
            rig.root.add(rig.nameSprite);
          }
          scene.add(rig.root);
          entry = {
            rig,
            carId: rp.carId,
            tuningHash: tHash,
            tracked: isTracked,
            name: rp.name,
            smoothX: rp.state.x,
            smoothY: rp.state.y,
            smoothZ: rp.state.z,
            smoothHeading: rp.state.heading,
            wheelSpin: 0,
          };
          remoteRigs.set(pid, entry);
        } else if (entry.carId !== rp.carId) {
          scene.remove(entry.rig.root);
          entry.rig.dispose();
          const rig = buildCarMesh(rp.carId, rp.tuning, textures, {
            isLocal: false,
            isSoftwareGl,
            playerName: rp.name,
          });
          if (isTracked && rig.nameSprite) {
            rig.root.remove(rig.nameSprite);
            rig.nameSprite.material.map?.dispose();
            rig.nameSprite.material.dispose();
            rig.nameSprite = createNameplateSprite(rp.name, { tracked: true });
            rig.root.add(rig.nameSprite);
          }
          scene.add(rig.root);
          entry.rig = rig;
          entry.carId = rp.carId;
          entry.tuningHash = tHash;
          entry.tracked = isTracked;
          entry.name = rp.name;
        } else {
          if (entry.tuningHash !== tHash) {
            applyTuningToCarMesh(entry.rig, CAR_SPECS[rp.carId] ?? CAR_SPECS.valkyrie, rp.tuning);
            entry.tuningHash = tHash;
          }
          if (entry.name !== rp.name || entry.tracked !== isTracked) {
            entry.name = rp.name;
            entry.tracked = isTracked;
            if (entry.rig.nameSprite) {
              entry.rig.root.remove(entry.rig.nameSprite);
              entry.rig.nameSprite.material.map?.dispose();
              entry.rig.nameSprite.material.dispose();
            }
            entry.rig.nameSprite = createNameplateSprite(rp.name, { tracked: isTracked });
            entry.rig.root.add(entry.rig.nameSprite);
          }
        }

        // Snap immediately on large teleports/respawns; smoothly damp normal frame updates
        if (
          Math.hypot(rp.state.x - entry.smoothX, rp.state.z - entry.smoothZ) > 35 ||
          Math.abs(rp.state.y - entry.smoothY) > 15
        ) {
          entry.smoothX = rp.state.x;
          entry.smoothY = rp.state.y;
          entry.smoothZ = rp.state.z;
          entry.smoothHeading = rp.state.heading;
        } else {
          entry.smoothX = THREE.MathUtils.damp(entry.smoothX, rp.state.x, 12, dt);
          entry.smoothY = THREE.MathUtils.damp(entry.smoothY, rp.state.y, 12, dt);
          entry.smoothZ = THREE.MathUtils.damp(entry.smoothZ, rp.state.z, 12, dt);

          // Shortest-angle heading interpolation
          let angleDiff = rp.state.heading - entry.smoothHeading;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          entry.smoothHeading += angleDiff * (1 - Math.exp(-12 * dt));
        }

        const rSpec = CAR_SPECS[rp.carId] ?? CAR_SPECS.valkyrie;
        entry.rig.root.position.set(entry.smoothX, entry.smoothY, entry.smoothZ);
        entry.rig.root.rotation.set(0, entry.smoothHeading, 0);
        applyCrushToCarMesh(
          entry.rig,
          rSpec,
          rp.tuning,
          rp.state.crushLevel ?? 0,
          rp.state.crushBiasX ?? 0,
          rp.state.crushBiasZ ?? 0,
          0
        );
        entry.rig.bodyGroup.rotation.set(rp.state.pitch, 0, rp.state.roll);

        entry.wheelSpin += (rp.state.speed / rSpec.dimensions.wheelRadius) * dt;
        for (const w of entry.rig.wheels) {
          if (w.isFront) w.steerPivot.rotation.y = rp.state.steerAngle;
          w.spinGroup.rotation.x = -entry.wheelSpin;
        }
        entry.rig.taillightMat.emissiveIntensity = rp.state.braking ? 3.2 : rp.state.headlights ? 1.1 : 0.4;
        entry.rig.headlightMat.emissiveIntensity = rp.state.headlights ? 2.4 : 0.15;
        for (const flame of entry.rig.exhaustFlames) {
          flame.visible = rp.state.boosting;
        }

        if (isTracked) {
          foundTrackedEntry = entry;
        }
      }

      if (foundTrackedEntry) {
        beaconGroup.visible = true;
        beaconGroup.position.set(
          foundTrackedEntry.smoothX,
          foundTrackedEntry.smoothY,
          foundTrackedEntry.smoothZ
        );
        const pulse = 1 + Math.sin(world.getWorldTime() * 4.5) * 0.16;
        beaconRing.scale.set(pulse, 1, pulse);
        beaconDiamond.rotation.y = world.getWorldTime() * 2.4;
        beaconDiamond.position.y = 4.6 + Math.sin(world.getWorldTime() * 3.2) * 0.45;
      } else {
        beaconGroup.visible = false;
      }

      // Guard against non-finite camera matrix before drawing
      if (
        !Number.isFinite(camera.position.x) ||
        !Number.isFinite(camera.position.y) ||
        !Number.isFinite(camera.position.z)
      ) {
        camera.position.set(physics.x, physics.y + 3.2, physics.z + 7.5);
        camera.lookAt(physics.x, physics.y + 1.0, physics.z);
      }

      // Render Scene
      renderer.render(scene, camera);

      // Throttled HUD & Multiplayer State Broadcasts
      hudTimer += dt;
      if (hudTimer >= 0.066) {
        hudTimer = 0;
        callbacksRef.current.onTelemetry(physics.getTelemetry());
      }

      netTimer += dt;
      if (netTimer >= 0.05) {
        netTimer = 0;
        callbacksRef.current.onStateBroadcast(physics.toTransform(headlightsRef.current));
      }
      } finally {
        if (!disposed) {
          if (isSoftwareGl) afterDraw(tick);
          else frameId = requestAnimationFrame(tick);
        }
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('keyup', onKeyUp, { capture: true });
      window.removeEventListener('blur', clearAllKeys);
      window.removeEventListener('pointerdown', onGlobalPointerDown, { capture: true });
      window.removeEventListener('touchstart', onGlobalTouchStart, { capture: true });
      window.removeEventListener('click', onGlobalClick, { capture: true });
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

      for (const entry of remoteRigs.values()) {
        entry.rig.dispose();
      }
      remoteRigs.clear();
      for (const sp of sparkPool) {
        scene.remove(sp.mesh);
        (sp.mesh.material as THREE.Material).dispose();
      }
      sparkMat.dispose();
      for (const p of smokePool) {
        scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
      }
      smokeMat.dispose();
      for (const d of splashPool) {
        scene.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
      }
      splashMatBase.dispose();
      for (const r of ripplePool) {
        scene.remove(r.mesh);
        r.mat.dispose();
      }
      rippleGeo.dispose();
      for (const sk of skidPool) {
        scene.remove(sk.mesh);
        sk.mat.dispose();
      }
      skidGeo.dispose();
      scene.remove(beaconGroup);
      beaconBeamGeo.dispose();
      beaconBeamMat.dispose();
      beaconRingGeo.dispose();
      beaconRingMat.dispose();
      beaconDiamondGeo.dispose();
      beaconDiamondMat.dispose();
      localRig.dispose();
      speakers.dispose();
      pedestrians.dispose();
      traffic.dispose();
      world.dispose();
      textures.dispose();
      envRT?.dispose();
      audio.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [remotePlayersMapRef, touchInputRef]);

  // Also keep dependency on remotePlayers silent warning clear
  void remotePlayers;

  return <div ref={mountRef} tabIndex={0} className="w-full h-full relative outline-none" />;
};
