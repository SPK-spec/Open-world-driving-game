import * as THREE from 'three';
import { surfaceHeightAt, type WorldCircleCollider } from './world';

export interface SpeakerTowerMeta {
  id: string;
  label: string;
  x: number;
  z: number;
  facing: number;
}

export interface SpeakerTowerManager {
  group: THREE.Group;
  towers: SpeakerTowerMeta[];
  update: (dt: number) => void;
  triggerNearestPulse: (x: number, z: number) => SpeakerTowerMeta | null;
  getNearestDistance: (x: number, z: number) => { tower: SpeakerTowerMeta; dist: number } | null;
  dispose: () => void;
}

interface TowerState extends SpeakerTowerMeta {
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  ledMat: THREE.MeshStandardMaterial;
  pulse: number; // 0 = idle, >0..1 = expanding ring animation
}

const SPEAKER_TOWER_SPECS: SpeakerTowerMeta[] = [
  { id: 'spire_arch', label: 'Spire Park Arch PA', x: -181.5, z: 20.5, facing: -0.45 },
  { id: 'spire_crusher', label: 'Spire Crusher PA', x: -128.5, z: 42, facing: -Math.PI * 0.5 },
  { id: 'spire_west', label: 'Spire West Trail PA', x: -281, z: 56.5, facing: Math.PI * 0.5 },
  { id: 'drift_yard', label: 'Drift Yard PA', x: 520, z: 128, facing: Math.PI },
  { id: 'gp_grid', label: 'Horizon GP PA', x: 22, z: -620, facing: -Math.PI * 0.5 },
  { id: 'proving_crusher', label: 'Proving Ground PA', x: 1173, z: 1330, facing: Math.PI },
  { id: 'frostpeak', label: 'Frostpeak Lodge PA', x: -84, z: -8640, facing: Math.PI * 0.5 },
];

export function buildSpeakerTowers(
  scene: THREE.Scene,
  circleColliders: WorldCircleCollider[],
  isSoftwareGl: boolean
): SpeakerTowerManager {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const plinthGeo = new THREE.CylinderGeometry(0.65, 0.85, 0.6, 12);
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.19, 6.2, 10);
  const cabGeo = new THREE.BoxGeometry(1.15, 0.95, 0.72);
  const grilleGeo = new THREE.BoxGeometry(0.95, 0.72, 0.08);
  const ledGeo = new THREE.BoxGeometry(1.02, 0.1, 0.09);
  const hornGeo = new THREE.ConeGeometry(0.32, 0.55, 12, 1, true);
  hornGeo.rotateX(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(0.9, 0.08, 8, 28);

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.78 });
  const cabinetMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.68, metalness: 0.25 });
  const grilleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 });
  const hornMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.35,
    metalness: 0.65,
    side: THREE.DoubleSide,
  });

  disposables.push(
    plinthGeo,
    poleGeo,
    cabGeo,
    grilleGeo,
    ledGeo,
    hornGeo,
    ringGeo,
    concreteMat,
    steelMat,
    cabinetMat,
    grilleMat,
    hornMat
  );

  const towers: TowerState[] = [];

  for (let i = 0; i < SPEAKER_TOWER_SPECS.length; i++) {
    const spec = SPEAKER_TOWER_SPECS[i];
    const baseY = surfaceHeightAt(spec.x, spec.z).height;

    const towerGroup = new THREE.Group();
    towerGroup.position.set(spec.x, baseY, spec.z);
    towerGroup.rotation.y = spec.facing;

    const plinth = new THREE.Mesh(plinthGeo, concreteMat);
    plinth.position.y = 0.3;
    const pole = new THREE.Mesh(poleGeo, steelMat);
    pole.position.y = 3.4;
    pole.castShadow = !isSoftwareGl;

    const cab = new THREE.Mesh(cabGeo, cabinetMat);
    cab.position.set(0, 6.2, 0);
    cab.castShadow = !isSoftwareGl;

    const grille = new THREE.Mesh(grilleGeo, grilleMat);
    grille.position.set(0, 6.2, 0.35);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    disposables.push(ledMat);

    const ledBar = new THREE.Mesh(ledGeo, ledMat);
    ledBar.position.set(0, 6.6, 0.36);

    const hornL = new THREE.Mesh(hornGeo, hornMat);
    hornL.position.set(-0.32, 6.95, 0.25);
    hornL.rotation.y = -0.25;
    hornL.rotation.x = 0.14;

    const hornR = new THREE.Mesh(hornGeo, hornMat);
    hornR.position.set(0.32, 6.95, 0.25);
    hornR.rotation.y = 0.25;
    hornR.rotation.x = 0.14;

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposables.push(ringMat);

    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(0, 6.6, 0.45);
    ringMesh.visible = false;

    towerGroup.add(plinth, pole, cab, grille, ledBar, hornL, hornR, ringMesh);
    group.add(towerGroup);

    circleColliders.push({ x: spec.x, z: spec.z, radius: 0.9, height: baseY + 7.4 });

    towers.push({
      ...spec,
      ringMesh,
      ringMat,
      ledMat,
      pulse: 0,
    });
  }

  scene.add(group);

  return {
    group,
    towers: SPEAKER_TOWER_SPECS,
    update: (dt) => {
      const safeDt = Math.min(dt, 0.05);
      for (const t of towers) {
        if (t.pulse > 0) {
          t.pulse = Math.max(0, t.pulse - safeDt * 0.95);
          const progress = 1 - t.pulse;
          const scale = 0.9 + progress * 5.2;
          t.ringMesh.visible = true;
          t.ringMesh.scale.setScalar(scale);
          t.ringMesh.position.z = 0.45 + progress * 3.2;
          t.ringMat.opacity = t.pulse * 0.78;
          t.ledMat.emissive.setHex(0xf59e0b);
          t.ledMat.emissiveIntensity = 1.6 + t.pulse * 2.2;
        } else {
          t.ringMesh.visible = false;
          t.ledMat.emissive.setHex(0x06b6d4);
          t.ledMat.emissiveIntensity = 1.1;
        }
      }
    },
    triggerNearestPulse: (x, z) => {
      let best: TowerState | null = null;
      let bestDistSq = Infinity;
      for (const t of towers) {
        const dSq = (t.x - x) * (t.x - x) + (t.z - z) * (t.z - z);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = t;
        }
      }
      if (!best) return null;
      best.pulse = 1;
      return best;
    },
    getNearestDistance: (x, z) => {
      let best: TowerState | null = null;
      let bestDistSq = Infinity;
      for (const t of towers) {
        const dSq = (t.x - x) * (t.x - x) + (t.z - z) * (t.z - z);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = t;
        }
      }
      if (!best) return null;
      return { tower: best, dist: Math.sqrt(bestDistSq) };
    },
    dispose: () => {
      scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
