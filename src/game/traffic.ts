import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import {
  AVENUE_WIDTH,
  MAIN_HIGHWAY_WIDTH,
  SIGNAL_COORDS,
  getIntersectionSignal,
  groundHeightAt,
} from './world';

export interface TrafficCollider {
  idx: number;
  x: number;
  z: number;
  radius: number;
  vx: number;
  vz: number;
}

export interface TrafficDot {
  x: number;
  z: number;
  heading: number;
}

export interface TrafficManager {
  update: (dt: number, worldTime: number, playerX: number, playerZ: number) => void;
  getColliders: () => TrafficCollider[];
  getRadarDots: () => TrafficDot[];
  applyImpact: (idx: number, impulseVx: number, impulseVz: number, yawSpin: number) => void;
  dispose: () => void;
}

type TrafficStyle = 'sedan' | 'suv' | 'coupe' | 'truck' | 'sports';

interface StraightLaneUnit {
  kind: 'straight';
  idx: number;
  axis: 'ns' | 'ew';
  roadCoord: number;
  laneOffset: number;
  dir: 1 | -1; // +1 = +Z (south) or +X (east); -1 = -Z (north) or -X (west)
  pos: number; // coordinate along travel axis
  boundMin: number;
  boundMax: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  cruiseSpeed: number;
  speed: number;
  vx: number;
  vz: number;
  impactVx: number;
  impactVz: number;
  impactOffsetX: number;
  impactOffsetZ: number;
  impactYaw: number;
  impactYawVel: number;
  stunTimer: number;
  braking: boolean;
  wheelSpin: number;
  radius: number;
  root: THREE.Group;
  wheels: THREE.Mesh[];
  tailMat: THREE.MeshStandardMaterial;
}

interface CircuitLaneUnit {
  kind: 'circuit';
  idx: number;
  laneRadius: number;
  dir: 1 | -1;
  angle: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  cruiseSpeed: number;
  speed: number;
  vx: number;
  vz: number;
  impactVx: number;
  impactVz: number;
  impactOffsetX: number;
  impactOffsetZ: number;
  impactYaw: number;
  impactYawVel: number;
  stunTimer: number;
  braking: boolean;
  wheelSpin: number;
  radius: number;
  root: THREE.Group;
  wheels: THREE.Mesh[];
  tailMat: THREE.MeshStandardMaterial;
}

type TrafficUnit = StraightLaneUnit | CircuitLaneUnit;

const TRAFFIC_COLORS = [
  0xe2e8f0, // Silver Frost
  0x1e293b, // Obsidian Slate
  0xdc2626, // Crimson Red
  0x2563eb, // Cobalt Blue
  0xf59e0b, // Taxi Amber
  0xf8fafc, // Pearl White
  0x0f766e, // Emerald Teal
  0x475569, // Gunmetal
  0x7c3aed, // Midnight Violet
  0xea580c, // Sunset Copper
];

export function buildTrafficManager(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): TrafficManager {
  const trafficGroup = new THREE.Group();
  scene.add(trafficGroup);

  const disposables: Array<{ dispose: () => void }> = [];

  // Shared Geometries & Materials
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const shadowGeo = new THREE.PlaneGeometry(2.6, 5.2);
  shadowGeo.rotateX(-Math.PI / 2);

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.14,
    metalness: 0.72,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.75,
    metalness: 0.2,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.65,
    metalness: 0.3,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.85,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfef3c7,
    emissiveIntensity: 1.5,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  disposables.push(bodyGeo, wheelGeo, shadowGeo, glassMat, trimMat, wheelMat, rimMat, headlightMat, shadowMat);

  const buildTrafficCarMesh = (style: TrafficStyle, colorHex: number) => {
    const root = new THREE.Group();
    const paintMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.26,
      metalness: 0.62,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.55,
    });
    disposables.push(paintMat, tailMat);

    const isSuv = style === 'suv';
    const isTruck = style === 'truck';
    const isSports = style === 'sports' || style === 'coupe';

    const width = isTruck ? 2.02 : isSuv ? 1.98 : 1.88;
    const length = isTruck ? 5.15 : isSuv ? 4.72 : 4.46;
    const chassisH = isTruck ? 0.78 : isSuv ? 0.72 : isSports ? 0.52 : 0.6;
    const clearance = isTruck ? 0.36 : isSuv ? 0.32 : 0.22;

    // Ground Contact Shadow
    const cShadow = new THREE.Mesh(shadowGeo, shadowMat);
    cShadow.position.y = 0.03;
    root.add(cShadow);

    // Lower Chassis
    const chassis = new THREE.Mesh(bodyGeo, paintMat);
    chassis.scale.set(width, chassisH, length);
    chassis.position.set(0, clearance + chassisH * 0.5, 0);
    chassis.castShadow = !isSoftwareGl;
    chassis.receiveShadow = true;
    root.add(chassis);

    // Front & Rear Bumpers
    const bumperF = new THREE.Mesh(bodyGeo, trimMat);
    bumperF.scale.set(width + 0.04, 0.24, 0.22);
    bumperF.position.set(0, clearance + 0.14, -length * 0.5 - 0.03);
    const bumperR = new THREE.Mesh(bodyGeo, trimMat);
    bumperR.scale.set(width + 0.04, 0.26, 0.22);
    bumperR.position.set(0, clearance + 0.16, length * 0.5 + 0.03);
    root.add(bumperF, bumperR);

    // Cabin / Greenhouse
    const cabW = width * 0.84;
    const cabH = isSuv ? 0.64 : isTruck ? 0.64 : isSports ? 0.44 : 0.54;
    const cabL = isTruck ? 1.85 : isSuv ? 2.65 : isSports ? 1.85 : 2.2;
    const cabZ = isTruck ? -0.45 : isSuv ? 0.18 : 0.14;
    const cabin = new THREE.Mesh(bodyGeo, glassMat);
    cabin.scale.set(cabW, cabH, cabL);
    cabin.position.set(0, clearance + chassisH + cabH * 0.46, cabZ);
    root.add(cabin);

    const roof = new THREE.Mesh(bodyGeo, paintMat);
    roof.scale.set(cabW * 0.96, 0.08, cabL * 0.86);
    roof.position.set(0, clearance + chassisH + cabH * 0.94, cabZ + 0.04);
    root.add(roof);

    if (isTruck) {
      const bed = new THREE.Mesh(bodyGeo, trimMat);
      bed.scale.set(width * 0.86, 0.12, 1.75);
      bed.position.set(0, clearance + chassisH - 0.02, 1.5);
      root.add(bed);
    } else if (style === 'sports') {
      const wing = new THREE.Mesh(bodyGeo, trimMat);
      wing.scale.set(width * 0.86, 0.06, 0.28);
      wing.position.set(0, clearance + chassisH + 0.2, length * 0.44);
      root.add(wing);
    }

    // Headlights & Taillights
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(bodyGeo, headlightMat);
      hl.scale.set(0.36, 0.14, 0.1);
      hl.position.set(side * (width * 0.34), clearance + chassisH * 0.6, -length * 0.5 - 0.02);
      const tl = new THREE.Mesh(bodyGeo, tailMat);
      tl.scale.set(0.42, 0.14, 0.1);
      tl.position.set(side * (width * 0.34), clearance + chassisH * 0.64, length * 0.5 + 0.02);
      root.add(hl, tl);
    }

    // 4 Wheels
    const wheels: THREE.Mesh[] = [];
    const wx = width * 0.48;
    const wz = length * 0.31;
    const wy = 0.36;
    for (const wzSign of [-1, 1]) {
      for (const wxSign of [-1, 1]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wxSign * wx, wy, wzSign * wz);
        const hub = new THREE.Mesh(bodyGeo, rimMat);
        hub.scale.set(0.26, 0.4, 0.4);
        w.add(hub);
        root.add(w);
        wheels.push(w);
      }
    }

    return { root, wheels, tailMat };
  };

  const units: TrafficUnit[] = [];
  const styles: TrafficStyle[] = ['sedan', 'suv', 'coupe', 'truck', 'sports'];

  const addStraightCar = (
    axis: 'ns' | 'ew',
    roadCoord: number,
    laneIndex: 0 | 1,
    dir: 1 | -1,
    startPos: number,
    boundMin: number,
    boundMax: number,
    cruiseSpeed: number
  ) => {
    const idx = units.length;
    const style = styles[idx % styles.length];
    const color = TRAFFIC_COLORS[(idx * 3 + 1) % TRAFFIC_COLORS.length];
    const { root, wheels, tailMat } = buildTrafficCarMesh(style, color);
    trafficGroup.add(root);

    const isMain = roadCoord === 0;
    const innerOff = isMain ? 4.4 : 3.8;
    const outerOff = isMain ? 9.2 : 7.6;
    const laneDist = laneIndex === 0 ? innerOff : outerOff;

    // Right-hand lane convention in Three.js (0 rad = -Z):
    // N-S: dir +1 (+Z South) -> right is -X; dir -1 (-Z North) -> right is +X
    // E-W: dir +1 (+X East) -> right is +Z; dir -1 (-X West) -> right is -Z
    const laneOffset = axis === 'ns' ? (dir === 1 ? -laneDist : laneDist) : dir === 1 ? laneDist : -laneDist;
    const heading =
      axis === 'ns' ? (dir === 1 ? Math.PI : 0) : dir === 1 ? -Math.PI / 2 : Math.PI / 2;

    const x = axis === 'ns' ? roadCoord + laneOffset : startPos;
    const z = axis === 'ns' ? startPos : roadCoord + laneOffset;
    const y = groundHeightAt(x, z);
    root.position.set(x, y, z);
    root.rotation.y = heading;

    units.push({
      kind: 'straight',
      idx,
      axis,
      roadCoord,
      laneOffset,
      dir,
      pos: startPos,
      boundMin,
      boundMax,
      x,
      y,
      z,
      heading,
      cruiseSpeed,
      speed: cruiseSpeed * 0.85,
      vx: 0,
      vz: 0,
      impactVx: 0,
      impactVz: 0,
      impactOffsetX: 0,
      impactOffsetZ: 0,
      impactYaw: 0,
      impactYawVel: 0,
      stunTimer: 0,
      braking: false,
      wheelSpin: 0,
      radius: style === 'truck' || style === 'suv' ? 2.15 : 1.95,
      root,
      wheels,
      tailMat,
    });
  };

  // Populate Urban & Highway Corridors (Main 0m & ±110m Boulevards)
  const nsRoutes: Array<{ coord: number; min: number; max: number; positions: number[] }> = [
    { coord: 0, min: -920, max: 920, positions: [-420, -210, -55, 85, 250, 480, 740] },
    { coord: -110, min: -580, max: 580, positions: [-340, -165, 65, 270] },
    { coord: 110, min: -580, max: 580, positions: [-270, -65, 165, 340] },
  ];

  for (const r of nsRoutes) {
    r.positions.forEach((pos, i) => {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const laneIdx: 0 | 1 = i % 3 === 0 ? 1 : 0;
      const spd = r.coord === 0 ? 18 + (i % 3) * 3 : 14 + (i % 3) * 2;
      addStraightCar('ns', r.coord, laneIdx, dir, pos, r.min, r.max, spd);
    });
  }

  const ewRoutes: Array<{ coord: number; min: number; max: number; positions: number[] }> = [
    { coord: 0, min: -920, max: 920, positions: [-460, -230, -70, 95, 290, 560] },
    { coord: -110, min: -580, max: 580, positions: [-310, -155, 75, 260] },
    { coord: 110, min: -580, max: 580, positions: [-250, -75, 155, 320] },
  ];

  for (const r of ewRoutes) {
    r.positions.forEach((pos, i) => {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const laneIdx: 0 | 1 = i % 2 === 0 ? 0 : 1;
      const spd = r.coord === 0 ? 17 + (i % 3) * 3 : 14 + (i % 3) * 2;
      addStraightCar('ew', r.coord, laneIdx, dir, pos, r.min, r.max, spd);
    });
  }

  // Populate Horizon GP Circuit (r = 620m, outer & inner traffic cruisers)
  for (let i = 0; i < 8; i++) {
    const idx = units.length;
    const style = styles[(idx + 2) % styles.length];
    const color = TRAFFIC_COLORS[(idx * 5) % TRAFFIC_COLORS.length];
    const { root, wheels, tailMat } = buildTrafficCarMesh(style, color);
    trafficGroup.add(root);

    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const laneRadius = dir === 1 ? 627 : 613;
    const angle = (i / 8) * Math.PI * 2;
    const x = Math.cos(angle) * laneRadius;
    const z = Math.sin(angle) * laneRadius;
    const y = groundHeightAt(x, z);
    const tangentX = -Math.sin(angle) * dir;
    const tangentZ = Math.cos(angle) * dir;
    const heading = Math.atan2(-tangentX, -tangentZ);
    root.position.set(x, y, z);
    root.rotation.y = heading;

    units.push({
      kind: 'circuit',
      idx,
      laneRadius,
      dir,
      angle,
      x,
      y,
      z,
      heading,
      cruiseSpeed: 23 + (i % 3) * 3,
      speed: 22,
      vx: 0,
      vz: 0,
      impactVx: 0,
      impactVz: 0,
      impactOffsetX: 0,
      impactOffsetZ: 0,
      impactYaw: 0,
      impactYawVel: 0,
      stunTimer: 0,
      braking: false,
      wheelSpin: 0,
      radius: 2.0,
      root,
      wheels,
      tailMat,
    });
  }

  const colliders: TrafficCollider[] = units.map((u) => ({
    idx: u.idx,
    x: u.x,
    z: u.z,
    radius: u.radius,
    vx: 0,
    vz: 0,
  }));

  const radarDots: TrafficDot[] = units.map((u) => ({
    x: u.x,
    z: u.z,
    heading: u.heading,
  }));

  const update = (dt: number, worldTime: number, playerX: number, playerZ: number) => {
    const safeDt = Math.min(dt, 0.05);

    for (let i = 0; i < units.length; i++) {
      const u = units[i];

      // Handle dynamic crash knockback recovery
      if (u.stunTimer > 0) {
        u.stunTimer = Math.max(0, u.stunTimer - safeDt);
        u.impactOffsetX += u.impactVx * safeDt;
        u.impactOffsetZ += u.impactVz * safeDt;
        u.impactVx *= Math.exp(-3.4 * safeDt);
        u.impactVz *= Math.exp(-3.4 * safeDt);
        u.impactYaw += u.impactYawVel * safeDt;
        u.impactYawVel *= Math.exp(-4.2 * safeDt);
        u.speed = THREE.MathUtils.damp(u.speed, 0, 5, safeDt);
        u.braking = true;
      } else {
        // Recover smoothly back toward nominal lane after impact settles
        u.impactOffsetX = THREE.MathUtils.damp(u.impactOffsetX, 0, 2.2, safeDt);
        u.impactOffsetZ = THREE.MathUtils.damp(u.impactOffsetZ, 0, 2.2, safeDt);
        u.impactYaw = THREE.MathUtils.damp(u.impactYaw, 0, 3.0, safeDt);
      }

      if (u.kind === 'straight') {
        let targetSpeed = u.stunTimer > 0 ? 0 : u.cruiseSpeed;
        let wantsBrake = u.stunTimer > 0;

        if (u.stunTimer <= 0) {
          // 1. Check Red/Yellow Traffic Lights at SIGNAL_COORDS ([-110, 0, 110])
          if (Math.abs(u.roadCoord) <= 110) {
            for (const sigCoord of SIGNAL_COORDS) {
              const distAlong = (sigCoord - u.pos) * u.dir;
              const crossHalf = (sigCoord === 0 ? MAIN_HIGHWAY_WIDTH : AVENUE_WIDTH) / 2;
              const stopLineDist = crossHalf + 8.5;
              const distToStop = distAlong - stopLineDist;
              if (distToStop > -1.5 && distToStop < 44) {
                const sig =
                  u.axis === 'ns'
                    ? getIntersectionSignal(u.roadCoord, sigCoord, worldTime).ns
                    : getIntersectionSignal(sigCoord, u.roadCoord, worldTime).ew;
                if (sig === 'red' || (sig === 'yellow' && distToStop > 4)) {
                  const stopCap = Math.max(0, (distToStop - 1.5) * 0.65);
                  if (stopCap < targetSpeed) {
                    targetSpeed = stopCap;
                    wantsBrake = true;
                  }
                }
              }
            }
          }

          // 2. Yield to Player if player is blocking lane ahead
          const pDistAlong =
            u.axis === 'ns' ? (playerZ - u.pos) * u.dir : (playerX - u.pos) * u.dir;
          const pLat =
            u.axis === 'ns'
              ? Math.abs(playerX - (u.roadCoord + u.laneOffset))
              : Math.abs(playerZ - (u.roadCoord + u.laneOffset));
          if (pDistAlong > 2.5 && pDistAlong < 24 && pLat < 3.6) {
            targetSpeed = Math.min(targetSpeed, Math.max(0, (pDistAlong - 6.5) * 1.1));
            wantsBrake = true;
          }

          // 3. Yield to Lead Traffic Car in the Same Lane
          for (let j = 0; j < units.length; j++) {
            if (i === j) continue;
            const other = units[j];
            if (other.kind !== 'straight') continue;
            if (
              other.axis !== u.axis ||
              other.roadCoord !== u.roadCoord ||
              other.dir !== u.dir ||
              Math.abs(other.laneOffset - u.laneOffset) > 1.5
            ) {
              continue;
            }
            const gap = (other.pos - u.pos) * u.dir;
            if (gap > 0 && gap < 22) {
              const followCap = Math.max(0, (gap - 7.5) * 1.15);
              if (followCap < targetSpeed) {
                targetSpeed = followCap;
                wantsBrake = true;
              }
            }
          }
        }

        const accelRate = targetSpeed < u.speed ? 6.5 : 2.8;
        u.speed = THREE.MathUtils.damp(u.speed, targetSpeed, accelRate, safeDt);
        u.braking = wantsBrake || targetSpeed < u.speed - 0.8;

        u.pos += u.speed * u.dir * safeDt;
        if (u.pos > u.boundMax) u.pos = u.boundMin;
        else if (u.pos < u.boundMin) u.pos = u.boundMax;

        const baseX = u.axis === 'ns' ? u.roadCoord + u.laneOffset : u.pos;
        const baseZ = u.axis === 'ns' ? u.pos : u.roadCoord + u.laneOffset;
        u.x = baseX + u.impactOffsetX;
        u.z = baseZ + u.impactOffsetZ;
        u.y =
          u.stunTimer > 0 || Math.abs(u.impactOffsetX) > 0.5 || Math.abs(u.impactOffsetZ) > 0.5
            ? groundHeightAt(u.x, u.z)
            : 0;
        u.vx = (u.axis === 'ew' ? u.speed * u.dir : 0) + u.impactVx;
        u.vz = (u.axis === 'ns' ? u.speed * u.dir : 0) + u.impactVz;
      } else {
        // Circuit AI Cruiser
        let targetSpeed = u.stunTimer > 0 ? 0 : u.cruiseSpeed;
        let wantsBrake = u.stunTimer > 0;
        if (u.stunTimer <= 0) {
          const pDist = Math.hypot(playerX - u.x, playerZ - u.z);
          if (pDist < 16) {
            const fwdX = -Math.sin(u.heading);
            const fwdZ = -Math.cos(u.heading);
            const dot = (playerX - u.x) * fwdX + (playerZ - u.z) * fwdZ;
            if (dot > 2.5) {
              targetSpeed = Math.min(targetSpeed, Math.max(0, (pDist - 6.5) * 1.4));
              wantsBrake = true;
            }
          }
        }
        u.speed = THREE.MathUtils.damp(u.speed, targetSpeed, wantsBrake ? 6.0 : 2.5, safeDt);
        u.braking = wantsBrake;
        u.angle += (u.speed / u.laneRadius) * u.dir * safeDt;

        const baseX = Math.cos(u.angle) * u.laneRadius;
        const baseZ = Math.sin(u.angle) * u.laneRadius;
        const tanX = -Math.sin(u.angle) * u.dir;
        const tanZ = Math.cos(u.angle) * u.dir;
        u.heading = Math.atan2(-tanX, -tanZ);

        u.x = baseX + u.impactOffsetX;
        u.z = baseZ + u.impactOffsetZ;
        u.y =
          u.stunTimer > 0 || Math.abs(u.impactOffsetX) > 0.5 || Math.abs(u.impactOffsetZ) > 0.5
            ? groundHeightAt(u.x, u.z)
            : 0;
        u.vx = tanX * u.speed + u.impactVx;
        u.vz = tanZ * u.speed + u.impactVz;
      }

      u.root.position.set(u.x, u.y, u.z);
      u.root.rotation.y = u.heading + u.impactYaw;
      if (Math.abs(u.x - playerX) < 280 && Math.abs(u.z - playerZ) < 280) {
        u.wheelSpin += (u.speed / 0.36) * safeDt;
        for (const w of u.wheels) {
          w.rotation.x = -u.wheelSpin;
        }
        u.tailMat.emissiveIntensity = u.braking ? 3.2 : 0.65;
      }

      const c = colliders[i];
      c.x = u.x;
      c.z = u.z;
      c.vx = u.vx;
      c.vz = u.vz;

      const dot = radarDots[i];
      dot.x = u.x;
      dot.z = u.z;
      dot.heading = u.heading;
    }
  };

  const applyImpact = (idx: number, impulseVx: number, impulseVz: number, yawSpin: number) => {
    const u = units[idx];
    if (!u) return;
    u.impactVx = THREE.MathUtils.clamp(u.impactVx + impulseVx, -32, 32);
    u.impactVz = THREE.MathUtils.clamp(u.impactVz + impulseVz, -32, 32);
    u.impactYawVel = THREE.MathUtils.clamp(u.impactYawVel + yawSpin, -7.5, 7.5);
    u.stunTimer = 2.8;
  };

  return {
    update,
    getColliders: () => colliders,
    getRadarDots: () => radarDots,
    applyImpact,
    dispose: () => {
      scene.remove(trafficGroup);
      for (const d of disposables) d.dispose();
    },
  };
}
