import * as THREE from 'three';
import { surfaceHeightAt } from './world';

export interface PedestrianBumpInfo {
  x: number;
  y: number;
  z: number;
  speed: number;
}

export interface PedestrianManager {
  group: THREE.Group;
  update: (
    dt: number,
    elapsedSec: number,
    carX: number,
    carY: number,
    carZ: number,
    carVx: number,
    carVz: number,
    onBump?: (info: PedestrianBumpInfo) => void
  ) => void;
  dispose: () => void;
}

interface PedestrianSeed {
  x: number;
  z: number;
  patrolX: number;
  patrolZ: number;
  mode: 'walk' | 'cheer';
  facing: number;
  winter?: boolean;
}

interface PedestrianAgent {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  headGroup: THREE.Group;
  homeX: number;
  homeZ: number;
  baseY: number;
  patrolX: number;
  patrolZ: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  mode: 'walk' | 'cheer';
  phase: number;
  walkSpeed: number;
  knockedTimer: number;
  spinVel: number;
  tumbleAngle: number;
  cheerBoost: number;
}

const PEDESTRIAN_SEEDS: PedestrianSeed[] = [
  // Spire Off-Road Park North Sidewalk & Entrance Spectators (clear of x=-195±8 lane)
  { x: -214, z: 17.6, patrolX: 8, patrolZ: 0, mode: 'walk', facing: Math.PI },
  { x: -206.5, z: 17.8, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: Math.PI * 0.9 },
  { x: -183.5, z: 17.8, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: -Math.PI * 0.9 },
  { x: -174, z: 17.6, patrolX: 9, patrolZ: 0, mode: 'walk', facing: Math.PI },
  { x: -156, z: 17.8, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: Math.PI },
  { x: -134, z: 17.8, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: Math.PI },
  // Spire Off-Road Park Inner Viewing Sidelines
  { x: -149, z: 42, patrolX: 0, patrolZ: 4, mode: 'cheer', facing: Math.PI * 0.5 },
  { x: -127, z: 38, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: -Math.PI * 0.5 },
  { x: -127, z: 48, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: -Math.PI * 0.5 },
  { x: -217, z: 48, patrolX: 0, patrolZ: 7, mode: 'walk', facing: 0 },
  { x: -216, z: 72, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: -Math.PI * 0.5 },
  { x: -279, z: 36, patrolX: 0, patrolZ: 8, mode: 'walk', facing: Math.PI * 0.5 },
  { x: -173, z: 62, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: Math.PI * 0.5 },

  // Iron Spire Plaza Strollers (around x=-195, z=-55)
  { x: -214, z: -42, patrolX: 12, patrolZ: 0, mode: 'walk', facing: Math.PI * 0.5 },
  { x: -176, z: -42, patrolX: 0, patrolZ: 12, mode: 'walk', facing: 0 },
  { x: -212, z: -69, patrolX: 14, patrolZ: 0, mode: 'walk', facing: -Math.PI * 0.5 },
  { x: -178, z: -68, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: -Math.PI * 0.7 },

  // Downtown Metropolis Sidewalks (safe outside +/-14m roadway)
  { x: -64, z: 16.4, patrolX: 18, patrolZ: 0, mode: 'walk', facing: Math.PI * 0.5 },
  { x: -26, z: 16.4, patrolX: 15, patrolZ: 0, mode: 'walk', facing: -Math.PI * 0.5 },
  { x: 28, z: 16.4, patrolX: 20, patrolZ: 0, mode: 'walk', facing: Math.PI * 0.5 },
  { x: 74, z: 16.4, patrolX: 14, patrolZ: 0, mode: 'walk', facing: -Math.PI * 0.5 },
  { x: -72, z: -16.4, patrolX: 18, patrolZ: 0, mode: 'walk', facing: Math.PI * 0.5 },
  { x: 35, z: -16.4, patrolX: 18, patrolZ: 0, mode: 'walk', facing: -Math.PI * 0.5 },
  { x: 16.4, z: -68, patrolX: 0, patrolZ: 18, mode: 'walk', facing: 0 },
  { x: -16.4, z: 42, patrolX: 0, patrolZ: 18, mode: 'walk', facing: Math.PI },
  { x: -16.4, z: -46, patrolX: 0, patrolZ: 16, mode: 'walk', facing: 0 },
  { x: 93.6, z: -45, patrolX: 0, patrolZ: 18, mode: 'walk', facing: Math.PI },
  { x: -93.6, z: 54, patrolX: 0, patrolZ: 18, mode: 'walk', facing: 0 },

  // Zenith Tower Plaza & West Commercial Strip
  { x: 48, z: 42, patrolX: 10, patrolZ: 0, mode: 'walk', facing: Math.PI * 0.5 },
  { x: -56, z: 44, patrolX: 10, patrolZ: 0, mode: 'walk', facing: -Math.PI * 0.5 },
  { x: -140, z: -16.4, patrolX: 16, patrolZ: 0, mode: 'walk', facing: Math.PI * 0.5 },
  { x: -252, z: 17.4, patrolX: 12, patrolZ: 0, mode: 'walk', facing: -Math.PI * 0.5 },

  // Drift Yard Spectators (x=520, z=122..135)
  { x: 504, z: 125, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: 0 },
  { x: 516, z: 125, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: 0 },
  { x: 528, z: 125, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: 0 },
  { x: 542, z: 126, patrolX: 10, patrolZ: 0, mode: 'walk', facing: -Math.PI * 0.5 },

  // Horizon Airport Terminal Walkway
  { x: -1385, z: 1485, patrolX: 16, patrolZ: 0, mode: 'walk', facing: Math.PI * 0.5 },
  { x: -1345, z: 1488, patrolX: 14, patrolZ: 0, mode: 'walk', facing: -Math.PI * 0.5 },
  { x: -1312, z: 1486, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: Math.PI },

  // Proving Ground Crusher Sidelines
  { x: 1165, z: 1332, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: Math.PI },
  { x: 1185, z: 1332, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: Math.PI },
  { x: 1230, z: 1405, patrolX: 0, patrolZ: 12, mode: 'walk', facing: 0 },

  // Frostpeak Snow Park Lodge Crowd (winter jackets, seated/standing on y~92m plateau)
  { x: -64, z: -8612, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: Math.PI * 0.3, winter: true },
  { x: -50, z: -8614, patrolX: 10, patrolZ: 0, mode: 'walk', facing: Math.PI * 0.5, winter: true },
  { x: 38, z: -8608, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: -Math.PI * 0.4, winter: true },
  { x: 54, z: -8622, patrolX: 0, patrolZ: 10, mode: 'walk', facing: 0, winter: true },
  { x: -24, z: -8648, patrolX: 0, patrolZ: 0, mode: 'cheer', facing: Math.PI, winter: true },
];

const JACKET_COLORS = [0xe11d48, 0x0284c7, 0xf59e0b, 0x10b981, 0x8b5cf6, 0xf97316, 0xe2e8f0, 0x14b8a6];
const WINTER_COLORS = [0xdc2626, 0x0369a1, 0xd97706, 0x059669, 0xf1f5f9];
const SKIN_COLORS = [0xf5d0b5, 0xe2b18c, 0xc68b59, 0x8d5524, 0xf1c27d];
const PANTS_COLORS = [0x1e293b, 0x334155, 0x0f172a, 0x3f3f46, 0x1e3a8a];
const HAIR_COLORS = [0x18181b, 0x451a03, 0x92400e, 0xf59e0b, 0x64748b];

export function buildPedestrianManager(scene: THREE.Scene, isSoftwareGl: boolean): PedestrianManager {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const headGeo = new THREE.SphereGeometry(0.16, 10, 10);
  const hairGeo = new THREE.SphereGeometry(0.168, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const torsoGeo = new THREE.BoxGeometry(0.42, 0.58, 0.24);
  const armGeo = new THREE.BoxGeometry(0.13, 0.5, 0.13);
  armGeo.translate(0, -0.22, 0);
  const legGeo = new THREE.BoxGeometry(0.16, 0.62, 0.17);
  legGeo.translate(0, -0.31, 0);
  const shadowGeo = new THREE.CircleGeometry(0.36, 14);
  shadowGeo.rotateX(-Math.PI / 2);

  disposables.push(headGeo, hairGeo, torsoGeo, armGeo, legGeo, shadowGeo);

  const jacketMats = JACKET_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72, metalness: 0.08 })
  );
  const winterMats = WINTER_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65, metalness: 0.08 })
  );
  const skinMats = SKIN_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0.02 })
  );
  const pantsMats = PANTS_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0.04 })
  );
  const hairMats = HAIR_COLORS.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, metalness: 0.05 })
  );
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x05070b,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  disposables.push(...jacketMats, ...winterMats, ...skinMats, ...pantsMats, ...hairMats, shadowMat);

  const agents: PedestrianAgent[] = [];

  for (let i = 0; i < PEDESTRIAN_SEEDS.length; i++) {
    const seed = PEDESTRIAN_SEEDS[i];
    const root = new THREE.Group();
    const baseY = surfaceHeightAt(seed.x, seed.z).height;
    root.position.set(seed.x, baseY, seed.z);

    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.03;
    root.add(shadow);

    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const jacketPool = seed.winter ? winterMats : jacketMats;
    const jacketMat = jacketPool[(i * 3 + 1) % jacketPool.length];
    const skinMat = skinMats[(i * 5 + 2) % skinMats.length];
    const pantsMat = pantsMats[(i * 7 + 3) % pantsMats.length];
    const hairMat = hairMats[(i * 11 + 4) % hairMats.length];

    const torso = new THREE.Mesh(torsoGeo, jacketMat);
    torso.position.y = 0.96;
    torso.castShadow = !isSoftwareGl;
    bodyPivot.add(torso);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.41, 0);
    const head = new THREE.Mesh(headGeo, skinMat);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.y = 0.02;
    headGroup.add(head, hair);
    bodyPivot.add(headGroup);

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.29, 1.21, 0);
    const leftArmMesh = new THREE.Mesh(armGeo, jacketMat);
    leftArm.add(leftArmMesh);
    bodyPivot.add(leftArm);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.29, 1.21, 0);
    const rightArmMesh = new THREE.Mesh(armGeo, jacketMat);
    rightArm.add(rightArmMesh);
    bodyPivot.add(rightArm);

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.11, 0.66, 0);
    const leftLegMesh = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.add(leftLegMesh);
    bodyPivot.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.11, 0.66, 0);
    const rightLegMesh = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.add(rightLegMesh);
    bodyPivot.add(rightLeg);

    // Slight natural height variation
    const heightScale = 0.94 + ((i * 37) % 13) * 0.011;
    bodyPivot.scale.setScalar(heightScale);

    group.add(root);

    agents.push({
      root,
      bodyPivot,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      headGroup,
      homeX: seed.x,
      homeZ: seed.z,
      baseY,
      patrolX: seed.patrolX,
      patrolZ: seed.patrolZ,
      x: seed.x,
      y: baseY,
      z: seed.z,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: seed.facing,
      mode: seed.mode,
      phase: i * 1.37,
      walkSpeed: 0.72 + (i % 5) * 0.1,
      knockedTimer: 0,
      spinVel: 0,
      tumbleAngle: 0,
      cheerBoost: 0,
    });
  }

  scene.add(group);

  return {
    group,
    update: (dt, elapsedSec, carX, carY, carZ, carVx, carVz, onBump) => {
      const safeDt = Math.min(dt, 0.05);
      const carSpeed = Math.hypot(carVx, carVz);

      for (const p of agents) {
        const dx = p.x - carX;
        const dz = p.z - carZ;
        const distSq = dx * dx + dz * dz;

        // Skip distant animation math beyond 320m for smooth framerate
        if (distSq > 320 * 320 && p.knockedTimer <= 0) {
          continue;
        }

        // Harmless arcade bump check with car
        if (distSq < 2.1 * 2.1 && Math.abs(p.y - carY) < 2.2 && p.knockedTimer <= 0.2 && carSpeed > 2.2) {
          const dist = Math.sqrt(distSq) || 0.01;
          const nx = dx / dist;
          const nz = dz / dist;
          p.vx = nx * Math.max(5.5, carSpeed * 0.55) + carVx * 0.35;
          p.vz = nz * Math.max(5.5, carSpeed * 0.55) + carVz * 0.35;
          p.vy = 5.2 + Math.min(4.5, carSpeed * 0.18);
          p.knockedTimer = 2.6;
          p.spinVel = (Math.random() > 0.5 ? 1 : -1) * (5 + Math.random() * 4);
          onBump?.({ x: p.x, y: p.y + 1.0, z: p.z, speed: carSpeed });
        }

        if (p.knockedTimer > 0) {
          p.knockedTimer -= safeDt;
          p.vy -= 18 * safeDt;
          p.x += p.vx * safeDt;
          p.z += p.vz * safeDt;
          p.y += p.vy * safeDt;
          p.vx *= Math.exp(-2.8 * safeDt);
          p.vz *= Math.exp(-2.8 * safeDt);

          const groundY = surfaceHeightAt(p.x, p.z).height;
          if (p.y <= groundY) {
            p.y = groundY;
            p.vy = Math.abs(p.vy) > 2.4 ? -p.vy * 0.32 : 0;
          }
          p.tumbleAngle = Math.min(Math.PI * 0.48, p.tumbleAngle + safeDt * 7.5);
          p.bodyPivot.rotation.set(p.tumbleAngle, p.spinVel * (2.6 - p.knockedTimer), 0);
          p.bodyPivot.position.y = 0.25;
          p.leftArm.rotation.x = -2.1;
          p.rightArm.rotation.x = -2.1;
          p.leftLeg.rotation.x = 0.4;
          p.rightLeg.rotation.x = -0.3;
          p.root.position.set(p.x, p.y, p.z);

          if (p.knockedTimer <= 0) {
            // Stand back up cleanly near home patrol spot
            p.x = THREE.MathUtils.lerp(p.x, p.homeX, 0.35);
            p.z = THREE.MathUtils.lerp(p.z, p.homeZ, 0.35);
            p.y = surfaceHeightAt(p.x, p.z).height;
            p.tumbleAngle = 0;
            p.bodyPivot.rotation.set(0, p.facing, 0);
            p.bodyPivot.position.y = 0;
          }
          continue;
        }

        // Excited cheer reaction when player car drives close by (< 28m)
        const nearCar = distSq < 28 * 28;
        p.cheerBoost = THREE.MathUtils.damp(p.cheerBoost, nearCar ? 1 : 0, 6, safeDt);

        if (p.mode === 'walk' && (p.patrolX > 0 || p.patrolZ > 0)) {
          const t = elapsedSec * p.walkSpeed + p.phase;
          const ping = Math.sin(t * 0.55);
          const dir = Math.cos(t * 0.55);
          const nextX = p.homeX + ping * p.patrolX;
          const nextZ = p.homeZ + ping * p.patrolZ;
          const moveDx = dir * p.patrolX;
          const moveDz = dir * p.patrolZ;
          if (Math.abs(moveDx) > 0.01 || Math.abs(moveDz) > 0.01) {
            p.facing = Math.atan2(moveDx, moveDz);
          }
          p.x = nextX;
          p.z = nextZ;
          p.y = surfaceHeightAt(p.x, p.z).height;

          const stride = Math.sin(elapsedSec * 6.2 + p.phase) * 0.58;
          p.leftLeg.rotation.x = stride;
          p.rightLeg.rotation.x = -stride;
          p.leftArm.rotation.x = -stride * 0.72;
          p.rightArm.rotation.x = p.cheerBoost > 0.25 ? -2.4 + Math.sin(elapsedSec * 11 + p.phase) * 0.45 : stride * 0.72;
          p.rightArm.rotation.z = p.cheerBoost > 0.25 ? -0.35 : 0;
          p.bodyPivot.position.y = Math.abs(Math.cos(elapsedSec * 6.2 + p.phase)) * 0.05;
        } else {
          // Spectator / Cheering pose — turns toward player car when nearby and pumps both arms
          if (nearCar) {
            const lookAngle = Math.atan2(carX - p.x, carZ - p.z);
            p.facing = lookAngle;
          }
          const hypeSpeed = 5.5 + p.cheerBoost * 5.0;
          const wave = Math.sin(elapsedSec * hypeSpeed + p.phase);
          const hop = Math.max(0, Math.sin(elapsedSec * (3.6 + p.cheerBoost * 4.4) + p.phase)) * (0.04 + p.cheerBoost * 0.16);
          p.y = p.baseY;
          p.bodyPivot.position.y = hop;
          p.leftLeg.rotation.x = 0;
          p.rightLeg.rotation.x = 0;
          p.leftArm.rotation.x = -2.2 - wave * (0.28 + p.cheerBoost * 0.32);
          p.rightArm.rotation.x = -2.2 + wave * (0.28 + p.cheerBoost * 0.32);
          p.leftArm.rotation.z = 0.24;
          p.rightArm.rotation.z = -0.24;
        }

        p.headGroup.rotation.y = Math.sin(elapsedSec * 1.9 + p.phase) * 0.22;
        p.bodyPivot.rotation.set(0, p.facing, 0);
        p.root.position.set(p.x, p.y, p.z);
      }
    },
    dispose: () => {
      scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
