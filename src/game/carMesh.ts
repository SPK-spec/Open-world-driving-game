import * as THREE from 'three';
import type { CarId, CarSpec, CarTuning, SpoilerStyle, WheelStyle } from '../types/game';
import { CAR_SPECS } from './cars';
import type { ProceduralTextureSet } from './textures';

export interface WheelAssembly {
  steerPivot: THREE.Group;
  camberPivot: THREE.Group;
  spinGroup: THREE.Group;
  isFront: boolean;
  isLeft: boolean;
  baseX: number;
  baseY: number;
  baseZ: number;
  rimMat: THREE.MeshStandardMaterial;
  spokeGroup: THREE.Group;
}

export interface CarMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  lowerMesh: THREE.Mesh;
  greenhouseMesh: THREE.Mesh;
  roofMesh: THREE.Mesh | null;
  baseRoofY: number;
  wheels: WheelAssembly[];
  paintMat: THREE.MeshPhysicalMaterial;
  glassMat: THREE.MeshPhysicalMaterial;
  rimMat: THREE.MeshStandardMaterial;
  darkAlloyMat: THREE.MeshStandardMaterial;
  lugMat: THREE.MeshStandardMaterial;
  carbonMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  spoilerGroup: THREE.Group;
  underglowMesh: THREE.Mesh;
  underglowMat: THREE.MeshBasicMaterial;
  exhaustFlames: THREE.Mesh[];
  headlightBeam: THREE.SpotLight | null;
  headlightTarget: THREE.Object3D | null;
  nameSprite: THREE.Sprite | null;
  carId: CarId;
  dispose: () => void;
}

/**
 * Generates the sculpted lower chassis silhouette (side profile in XY where +X is front, +Y is up)
 * complete with front & rear wheel arch cutouts and body-style specific beltlines.
 */
function createLowerChassisGeometry(spec: CarSpec): THREE.ExtrudeGeometry {
  const halfL = spec.dimensions.length / 2;
  const halfWB = spec.dimensions.wheelbase / 2;
  const h = spec.dimensions.height;
  const wheelR = spec.dimensions.wheelRadius;
  const isTruckOrSuv = spec.bodyStyle === 'truck' || spec.bodyStyle === 'suv';
  const archR = wheelR + (isTruckOrSuv ? 0.16 : spec.bodyStyle === 'rally' ? 0.11 : 0.082);
  const sillY = spec.bodyStyle === 'truck' ? 0.25 : spec.bodyStyle === 'suv' ? 0.2 : 0.12;

  const shape = new THREE.Shape();
  const rearArchBack = -halfWB - archR;
  const frontArchBack = halfWB - archR;

  shape.moveTo(-halfL + 0.06, sillY + 0.06);
  shape.lineTo(rearArchBack, sillY);
  shape.absarc(-halfWB, wheelR * 0.86, archR, Math.PI, 0, true);
  shape.lineTo(frontArchBack, sillY);
  shape.absarc(halfWB, wheelR * 0.86, archR, Math.PI, 0, true);
  shape.lineTo(halfL - 0.14, sillY);

  switch (spec.bodyStyle) {
    case 'hypercar': {
      shape.quadraticCurveTo(halfL, sillY + 0.04, halfL, h * 0.34);
      shape.bezierCurveTo(halfL * 0.78, h * 0.56, halfL * 0.44, h * 0.62, halfL * 0.24, h * 0.67);
      shape.lineTo(-halfL * 0.32, h * 0.72);
      shape.quadraticCurveTo(-halfL * 0.78, h * 0.76, -halfL * 0.96, h * 0.68);
      shape.lineTo(-halfL, h * 0.34);
      break;
    }
    case 'supercar':
    case 'roadster': {
      shape.quadraticCurveTo(halfL, sillY + 0.05, halfL, h * 0.38);
      shape.bezierCurveTo(halfL * 0.76, h * 0.57, halfL * 0.42, h * 0.61, halfL * 0.24, h * 0.65);
      shape.lineTo(-halfL * 0.42, h * 0.7);
      shape.quadraticCurveTo(-halfL * 0.84, h * 0.72, -halfL * 0.98, h * 0.62);
      shape.lineTo(-halfL, h * 0.32);
      break;
    }
    case 'truck': {
      shape.quadraticCurveTo(halfL, sillY + 0.12, halfL, h * 0.52);
      shape.bezierCurveTo(halfL * 0.78, h * 0.62, halfL * 0.48, h * 0.64, halfL * 0.26, h * 0.66);
      shape.lineTo(-halfL * 0.22, h * 0.63);
      shape.lineTo(-halfL * 0.96, h * 0.63);
      shape.lineTo(-halfL, h * 0.35);
      break;
    }
    case 'suv':
    case 'wagon': {
      shape.quadraticCurveTo(halfL, sillY + 0.1, halfL, h * 0.48);
      shape.bezierCurveTo(halfL * 0.76, h * 0.6, halfL * 0.46, h * 0.62, halfL * 0.28, h * 0.64);
      shape.lineTo(-halfL * 0.86, h * 0.66);
      shape.quadraticCurveTo(-halfL * 0.98, h * 0.64, -halfL, h * 0.48);
      shape.lineTo(-halfL, h * 0.3);
      break;
    }
    case 'muscle': {
      shape.quadraticCurveTo(halfL, sillY + 0.1, halfL, h * 0.52);
      shape.bezierCurveTo(halfL * 0.72, h * 0.62, halfL * 0.38, h * 0.64, halfL * 0.18, h * 0.66);
      shape.bezierCurveTo(-halfL * 0.15, h * 0.66, -halfL * 0.35, h * 0.75, -halfL * 0.72, h * 0.71);
      shape.lineTo(-halfL, h * 0.56);
      shape.lineTo(-halfL, h * 0.25);
      break;
    }
    case 'hatchback':
    case 'rally': {
      shape.quadraticCurveTo(halfL, sillY + 0.08, halfL - 0.02, h * 0.48);
      shape.bezierCurveTo(halfL * 0.76, h * 0.58, halfL * 0.44, h * 0.61, halfL * 0.26, h * 0.64);
      shape.lineTo(-halfL * 0.76, h * 0.66);
      shape.quadraticCurveTo(-halfL * 0.96, h * 0.65, -halfL, h * 0.48);
      shape.lineTo(-halfL, h * 0.28);
      break;
    }
    default: {
      // jdm_coupe, gt_coupe, sedan
      shape.quadraticCurveTo(halfL, sillY + 0.08, halfL - 0.02, h * 0.47);
      shape.bezierCurveTo(halfL * 0.76, h * 0.58, halfL * 0.44, h * 0.61, halfL * 0.26, h * 0.64);
      shape.lineTo(-halfL * 0.58, h * 0.68);
      shape.quadraticCurveTo(-halfL * 0.9, h * 0.68, -halfL, h * 0.56);
      shape.lineTo(-halfL + 0.02, h * 0.26);
      break;
    }
  }
  shape.closePath();

  const bodyW = spec.dimensions.width * (spec.heroFeature === 'widebody' ? 0.92 : 0.88);
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 2,
    depth: bodyW,
    bevelEnabled: true,
    bevelThickness: 0.085,
    bevelSize: 0.068,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geo.translate(0, 0, -bodyW / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates the narrower, aerodynamic upper greenhouse (roof + sloped windshield + rear window).
 */
function createGreenhouseGeometry(spec: CarSpec): THREE.ExtrudeGeometry {
  const halfL = spec.dimensions.length / 2;
  const h = spec.dimensions.height;
  const beltY = spec.bodyStyle === 'hypercar' ? h * 0.62 : h * 0.6;
  const roofY = h;

  const shape = new THREE.Shape();
  if (spec.bodyStyle === 'hypercar') {
    shape.moveTo(-halfL * 0.7, beltY);
    shape.lineTo(halfL * 0.36, beltY);
    shape.quadraticCurveTo(halfL * 0.22, roofY * 0.96, halfL * 0.05, roofY);
    shape.lineTo(-halfL * 0.34, roofY * 0.97);
    shape.quadraticCurveTo(-halfL * 0.58, h * 0.84, -halfL * 0.7, beltY);
  } else if (spec.bodyStyle === 'roadster') {
    // Low speedster wraparound windshield only (open cockpit behind)
    shape.moveTo(halfL * 0.02, beltY);
    shape.lineTo(halfL * 0.36, beltY);
    shape.lineTo(halfL * 0.14, roofY * 0.94);
    shape.lineTo(halfL * 0.04, roofY * 0.93);
    shape.closePath();
  } else if (spec.bodyStyle === 'truck') {
    shape.moveTo(-halfL * 0.22, beltY);
    shape.lineTo(halfL * 0.4, beltY);
    shape.lineTo(halfL * 0.16, roofY);
    shape.lineTo(-halfL * 0.18, roofY);
    shape.lineTo(-halfL * 0.22, beltY);
  } else if (spec.bodyStyle === 'suv' || spec.bodyStyle === 'wagon') {
    shape.moveTo(-halfL * 0.86, beltY);
    shape.lineTo(halfL * 0.34, beltY);
    shape.lineTo(halfL * 0.14, roofY);
    shape.lineTo(-halfL * 0.74, roofY * 0.98);
    shape.lineTo(-halfL * 0.86, beltY);
  } else if (spec.bodyStyle === 'hatchback' || spec.bodyStyle === 'rally') {
    shape.moveTo(-halfL * 0.82, beltY);
    shape.lineTo(halfL * 0.32, beltY);
    shape.lineTo(halfL * 0.12, roofY);
    shape.lineTo(-halfL * 0.58, roofY * 0.98);
    shape.quadraticCurveTo(-halfL * 0.74, h * 0.84, -halfL * 0.82, beltY);
  } else if (spec.bodyStyle === 'muscle') {
    shape.moveTo(-halfL * 0.72, beltY);
    shape.lineTo(halfL * 0.24, beltY);
    shape.lineTo(-halfL * 0.04, roofY);
    shape.lineTo(-halfL * 0.42, roofY * 0.99);
    shape.quadraticCurveTo(-halfL * 0.62, h * 0.84, -halfL * 0.72, beltY);
  } else if (spec.bodyStyle === 'sedan') {
    shape.moveTo(-halfL * 0.68, beltY);
    shape.lineTo(halfL * 0.34, beltY);
    shape.lineTo(halfL * 0.12, roofY);
    shape.lineTo(-halfL * 0.42, roofY * 0.99);
    shape.quadraticCurveTo(-halfL * 0.58, h * 0.84, -halfL * 0.68, beltY);
  } else {
    // supercar, jdm_coupe, gt_coupe
    shape.moveTo(-halfL * 0.66, beltY);
    shape.lineTo(halfL * 0.32, beltY);
    shape.quadraticCurveTo(halfL * 0.18, roofY * 0.96, halfL * 0.04, roofY);
    shape.lineTo(-halfL * 0.42, roofY * 0.98);
    shape.quadraticCurveTo(-halfL * 0.58, h * 0.82, -halfL * 0.66, beltY);
  }
  shape.closePath();

  const cabinW = spec.dimensions.width * (spec.bodyStyle === 'suv' || spec.bodyStyle === 'truck' ? 0.76 : 0.7);
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: cabinW,
    bevelEnabled: true,
    bevelThickness: 0.072,
    bevelSize: 0.052,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.translate(0, 0, -cabinW / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates curved sidewall automotive tire geometry using LatheGeometry around Y, rotated to X axle.
 */
function createRealisticTireGeometry(radius: number, width: number): THREE.LatheGeometry {
  const halfW = width * 0.5;
  const rimR = radius * 0.64;
  const shoulderR = radius * 0.93;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rimR, -halfW * 0.86),
    new THREE.Vector2(radius * 0.79, -halfW * 1.02),
    new THREE.Vector2(shoulderR, -halfW * 0.98),
    new THREE.Vector2(radius, -halfW * 0.84),
    new THREE.Vector2(radius, halfW * 0.84),
    new THREE.Vector2(shoulderR, halfW * 0.98),
    new THREE.Vector2(radius * 0.79, halfW * 1.02),
    new THREE.Vector2(rimR, halfW * 0.86),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createLicensePlateTexture(make: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 72);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 26, 72);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 68);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tag = make.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 7) || 'APEX';
  ctx.fillText(tag, 140, 38);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRimAssembly(
  style: WheelStyle,
  radius: number,
  width: number,
  isLeft: boolean,
  rimMat: THREE.MeshStandardMaterial,
  darkAlloyMat: THREE.MeshStandardMaterial,
  lugMat: THREE.MeshStandardMaterial
): THREE.Group {
  const group = new THREE.Group();
  const r = radius * 0.64;
  const faceSign = isLeft ? -1 : 1;
  const outerOffset = faceSign * width * 0.42;

  const barrelGeo = new THREE.CylinderGeometry(r, r, width * 0.84, 28, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  group.add(new THREE.Mesh(barrelGeo, darkAlloyMat));

  const lipGeo = new THREE.TorusGeometry(r * 0.97, 0.022, 8, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, rimMat);
  lip.position.x = outerOffset;
  group.add(lip);

  const spokeWrap = new THREE.Group();
  spokeWrap.position.x = outerOffset * 0.92;

  if (style === 'sport5') {
    const spokeGeo = new THREE.BoxGeometry(0.032, r * 0.92, 0.032);
    for (let i = 0; i < 5; i++) {
      const baseAngle = (i / 5) * Math.PI * 2;
      for (const sOffset of [-0.14, 0.14]) {
        const a = baseAngle + sOffset;
        const m = new THREE.Mesh(spokeGeo, rimMat);
        m.position.set(0, Math.cos(a) * r * 0.48, Math.sin(a) * r * 0.48);
        m.rotation.x = a;
        spokeWrap.add(m);
      }
    }
  } else if (style === 'mesh') {
    const spokeGeo = new THREE.BoxGeometry(0.025, r * 0.94, 0.024);
    for (let i = 0; i < 10; i++) {
      const baseAngle = (i / 10) * Math.PI * 2;
      for (const sOffset of [-0.11, 0.11]) {
        const a = baseAngle + sOffset;
        const m = new THREE.Mesh(spokeGeo, rimMat);
        m.position.set(0, Math.cos(a) * r * 0.48, Math.sin(a) * r * 0.48);
        m.rotation.x = a + sOffset * 1.4;
        spokeWrap.add(m);
      }
    }
  } else if (style === 'turbofan') {
    const discGeo = new THREE.CylinderGeometry(r * 0.94, r * 0.94, 0.026, 28);
    discGeo.rotateZ(Math.PI / 2);
    spokeWrap.add(new THREE.Mesh(discGeo, rimMat));
    const finGeo = new THREE.BoxGeometry(0.035, r * 0.88, 0.028);
    for (let i = 0; i < 8; i++) {
      const fin = new THREE.Mesh(finGeo, darkAlloyMat);
      fin.rotation.x = (i / 8) * Math.PI;
      spokeWrap.add(fin);
    }
  } else {
    const ringGeo = new THREE.TorusGeometry(r * 0.84, 0.028, 8, 22);
    ringGeo.rotateY(Math.PI / 2);
    spokeWrap.add(new THREE.Mesh(ringGeo, rimMat));
    const spokeGeo = new THREE.BoxGeometry(0.04, r * 1.72, 0.068);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(spokeGeo, rimMat);
      m.rotation.x = (i / 6) * Math.PI;
      spokeWrap.add(m);
    }
  }

  const hubGeo = new THREE.CylinderGeometry(r * 0.25, r * 0.28, 0.055, 16);
  hubGeo.rotateZ(Math.PI / 2);
  spokeWrap.add(new THREE.Mesh(hubGeo, rimMat));

  const lugGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.065, 8);
  lugGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const lug = new THREE.Mesh(lugGeo, lugMat);
    lug.position.set(faceSign * 0.012, Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16);
    spokeWrap.add(lug);
  }

  group.add(spokeWrap);
  return group;
}

function rebuildSpoiler(
  group: THREE.Group,
  style: SpoilerStyle,
  spec: CarSpec,
  paintMat: THREE.MeshPhysicalMaterial,
  carbonMat: THREE.MeshStandardMaterial
): void {
  while (group.children.length > 0) {
    const c = group.children[0];
    c.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry.dispose();
      }
    });
    group.remove(c);
  }
  if (style === 'none') return;

  const halfL = spec.dimensions.length / 2;
  const w = spec.dimensions.width;
  const isHatchOrSuv =
    spec.bodyStyle === 'hatchback' ||
    spec.bodyStyle === 'wagon' ||
    spec.bodyStyle === 'suv' ||
    spec.bodyStyle === 'rally';
  const deckY = isHatchOrSuv ? spec.dimensions.height * 0.96 : spec.dimensions.height * 0.67;
  const rearZ = isHatchOrSuv ? halfL - 0.28 : halfL - 0.1;

  if (style === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.075, 0.19), carbonMat);
    lip.position.set(0, deckY + 0.03, rearZ);
    lip.rotation.x = -0.32;
    group.add(lip);
  } else if (style === 'street') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.055, 0.26), paintMat);
    blade.position.set(0, deckY + 0.22, rearZ);
    blade.rotation.x = -0.14;
    const strutGeo = new THREE.BoxGeometry(0.055, 0.22, 0.15);
    const leftS = new THREE.Mesh(strutGeo, carbonMat);
    leftS.position.set(-w * 0.28, deckY + 0.11, rearZ);
    const rightS = new THREE.Mesh(strutGeo, carbonMat);
    rightS.position.set(w * 0.28, deckY + 0.11, rearZ);
    group.add(blade, leftS, rightS);
  } else {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(w * 1.06, 0.042, 0.34), carbonMat);
    blade.position.set(0, deckY + 0.38, rearZ + 0.08);
    blade.rotation.x = -0.16;

    const endPlateGeo = new THREE.BoxGeometry(0.032, 0.24, 0.4);
    const leftEnd = new THREE.Mesh(endPlateGeo, paintMat);
    leftEnd.position.set(-w * 0.53, deckY + 0.35, rearZ + 0.08);
    const rightEnd = new THREE.Mesh(endPlateGeo, paintMat);
    rightEnd.position.set(w * 0.53, deckY + 0.35, rearZ + 0.08);

    const strutGeo = new THREE.BoxGeometry(0.048, 0.4, 0.13);
    const leftS = new THREE.Mesh(strutGeo, carbonMat);
    leftS.position.set(-w * 0.24, deckY + 0.19, rearZ);
    const rightS = new THREE.Mesh(strutGeo, carbonMat);
    rightS.position.set(w * 0.24, deckY + 0.19, rearZ);

    group.add(blade, leftEnd, rightEnd, leftS, rightS);
  }
}

export function createNameplateSprite(
  name: string,
  options?: { tracked?: boolean }
): THREE.Sprite {
  const tracked = Boolean(options?.tracked);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 96);

  ctx.fillStyle = tracked ? 'rgba(8, 47, 73, 0.92)' : 'rgba(11, 14, 20, 0.82)';
  ctx.beginPath();
  ctx.roundRect(48, 16, 416, 64, 14);
  ctx.fill();

  ctx.strokeStyle = tracked ? '#22d3ee' : 'rgba(255,255,255,0.22)';
  ctx.lineWidth = tracked ? 4.5 : 3;
  ctx.stroke();

  ctx.fillStyle = tracked ? '#ecfeff' : '#f8fafc';
  ctx.font = 'bold 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = tracked ? `TARGET · ${name.slice(0, 16)}` : name.slice(0, 20);
  ctx.fillText(label, 256, 49);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(tracked ? 4.0 : 3.4, tracked ? 0.75 : 0.64, 1);
  sprite.position.set(0, tracked ? 2.65 : 2.35, 0);
  return sprite;
}

export function buildCarMesh(
  carId: CarId,
  tuning: CarTuning,
  textures: ProceduralTextureSet,
  options: { isLocal: boolean; isSoftwareGl: boolean; playerName?: string }
): CarMeshRig {
  const spec = CAR_SPECS[carId] ?? CAR_SPECS.valkyrie;
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const halfL = spec.dimensions.length / 2;
  const halfWB = spec.dimensions.wheelbase / 2;
  const w = spec.dimensions.width;
  const h = spec.dimensions.height;
  const wheelR = spec.dimensions.wheelRadius;
  const isTruckOrSuv = spec.bodyStyle === 'truck' || spec.bodyStyle === 'suv';

  // PBR Automotive Materials
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(tuning.paintColor),
    metalness: 0.78,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.35,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x070d18,
    metalness: 0.08,
    roughness: 0.04,
    transparent: true,
    opacity: Math.max(0.52, tuning.windowTint),
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.45,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    map: textures.carbonFiber,
    color: 0x1e2430,
    roughness: 0.32,
    metalness: 0.42,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x0e1117,
    roughness: 0.68,
    metalness: 0.18,
  });

  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    metalness: 0.85,
    roughness: 0.26,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tuning.rimColor),
    metalness: 0.92,
    roughness: 0.16,
  });

  const lugMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.95,
    roughness: 0.12,
  });

  const discMat = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    metalness: 0.92,
    roughness: 0.24,
    anisotropy: 0.8,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    map: textures.tireTread,
    color: 0x20232a,
    roughness: 0.88,
    metalness: 0.03,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.caliperColor),
    roughness: 0.28,
    metalness: 0.55,
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x151821,
    roughness: 0.82,
    metalness: 0.05,
  });

  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x1f2430,
    roughness: 0.72,
    metalness: 0.08,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.4,
    roughness: 0.1,
  });

  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xbae6fd,
    emissiveIntensity: 2.0,
  });

  const amberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0xef4444,
    emissiveIntensity: 1.35,
    roughness: 0.15,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.96,
    roughness: 0.1,
  });

  const plateTex = createLicensePlateTexture(spec.make);
  const plateMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.4,
    metalness: 0.1,
  });

  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // 1. Sculpted Lower Body Shell with Wheel Well Cutouts
  const lowerGeo = createLowerChassisGeometry(spec);
  const lowerMesh = new THREE.Mesh(lowerGeo, paintMat);
  lowerMesh.castShadow = !options.isSoftwareGl;
  lowerMesh.receiveShadow = true;
  bodyGroup.add(lowerMesh);

  // Dark inner wheel well liners & underbody floor pan
  const floorPan = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.72, 0.08, spec.dimensions.length * 0.9),
    trimMat
  );
  floorPan.position.set(0, 0.14, 0);
  bodyGroup.add(floorPan);

  // Sculpted fender flare arches & wheel arch liners
  const archR = wheelR + (isTruckOrSuv ? 0.16 : spec.bodyStyle === 'rally' ? 0.11 : 0.082);
  const archGeo = new THREE.TorusGeometry(
    archR + 0.025,
    spec.heroFeature === 'widebody' || isTruckOrSuv ? 0.072 : 0.052,
    8,
    18,
    Math.PI
  );
  archGeo.rotateY(Math.PI / 2);
  const flareMat = isTruckOrSuv || spec.bodyStyle === 'rally' ? trimMat : paintMat;
  for (const ax of [-w * 0.455, w * 0.455]) {
    for (const az of [-halfWB, halfWB]) {
      const flare = new THREE.Mesh(archGeo, flareMat);
      flare.position.set(ax, wheelR * 0.86, az);
      bodyGroup.add(flare);

      const linerGeo = new THREE.CylinderGeometry(archR - 0.01, archR - 0.01, 0.36, 16, 1, true, 0, Math.PI);
      linerGeo.rotateZ(Math.PI / 2);
      const liner = new THREE.Mesh(linerGeo, trimMat);
      liner.position.set(ax * 0.82, wheelR * 0.86, az);
      bodyGroup.add(liner);
    }
  }

  // 2. Sculpted Tapered Greenhouse + Interior Cockpit (Seats, Dash, Steering Wheel)
  const greenhouseGeo = createGreenhouseGeometry(spec);
  const greenhouseMesh = new THREE.Mesh(greenhouseGeo, glassMat);
  greenhouseMesh.castShadow = !options.isSoftwareGl;
  bodyGroup.add(greenhouseMesh);

  let roofMesh: THREE.Mesh | null = null;
  const baseRoofY = h - 0.01;
  if (spec.bodyStyle === 'roadster') {
    // Twin roll hoops behind seats for open-top roadsters
    const hoopGeo = new THREE.TorusGeometry(0.16, 0.032, 8, 16, Math.PI);
    for (const sx of [-w * 0.2, w * 0.2]) {
      const hoop = new THREE.Mesh(hoopGeo, chromeMat);
      hoop.position.set(sx, h * 0.72, 0.35);
      bodyGroup.add(hoop);
    }
  } else {
    const roofLen =
      spec.bodyStyle === 'suv' || spec.bodyStyle === 'wagon'
        ? spec.dimensions.length * 0.42
        : spec.bodyStyle === 'hatchback' || spec.bodyStyle === 'rally'
          ? spec.dimensions.length * 0.34
          : spec.bodyStyle === 'truck'
            ? spec.dimensions.length * 0.18
            : spec.dimensions.length * 0.25;
    const roofZ =
      spec.bodyStyle === 'suv' || spec.bodyStyle === 'wagon'
        ? halfL * 0.18
        : spec.bodyStyle === 'muscle'
          ? halfL * 0.18
          : spec.bodyStyle === 'truck'
            ? -halfL * 0.02
            : 0.06;
    const roofCap = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.66, 0.06, roofLen),
      spec.bodyStyle === 'hypercar' ? carbonMat : paintMat
    );
    roofCap.position.set(0, baseRoofY, roofZ);
    bodyGroup.add(roofCap);
    roofMesh = roofCap;
  }

  // Cockpit interior tub + twin sport bucket seats + dash + steering wheel
  const seatGeo = new THREE.BoxGeometry(0.42, 0.46, 0.38);
  const leftSeat = new THREE.Mesh(seatGeo, seatMat);
  leftSeat.position.set(-w * 0.2, h * 0.46, 0.12);
  leftSeat.rotation.x = 0.16;
  const rightSeat = new THREE.Mesh(seatGeo, seatMat);
  rightSeat.position.set(w * 0.2, h * 0.46, 0.12);
  rightSeat.rotation.x = 0.16;
  const dash = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.18, 0.32), interiorMat);
  dash.position.set(0, h * 0.56, -halfL * 0.22);
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 18), interiorMat);
  wheelRim.position.set(-w * 0.2, h * 0.6, -halfL * 0.14);
  wheelRim.rotation.x = -0.35;
  bodyGroup.add(leftSeat, rightSeat, dash, wheelRim);

  // 3. Grille Style & Aerodynamic Front Splitter / Side Skirts
  const frontZ = -halfL + 0.01;
  if (spec.grilleStyle === 'kidney') {
    for (const gx of [-0.19, 0.19]) {
      const ring = new THREE.Mesh(new THREE.BoxGeometry(0.32, h * 0.2, 0.12), chromeMat);
      ring.position.set(gx, h * 0.32, frontZ - 0.01);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, h * 0.16, 0.13), trimMat);
      mesh.position.set(gx, h * 0.32, frontZ - 0.015);
      bodyGroup.add(ring, mesh);
    }
  } else if (spec.grilleStyle === 'panamericana') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w * 0.54, h * 0.2, 0.12), trimMat);
    frame.position.set(0, h * 0.31, frontZ);
    bodyGroup.add(frame);
    for (let sx = -0.38; sx <= 0.38; sx += 0.085) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.022, h * 0.18, 0.14), chromeMat);
      slat.position.set(sx, h * 0.31, frontZ - 0.01);
      bodyGroup.add(slat);
    }
  } else if (spec.grilleStyle === 'closed_ev') {
    const nosePanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, h * 0.15, 0.1), paintMat);
    nosePanel.position.set(0, h * 0.33, frontZ);
    const lowerIntake = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, h * 0.1, 0.12), carbonMat);
    lowerIntake.position.set(0, 0.2, frontZ);
    bodyGroup.add(nosePanel, lowerIntake);
  } else {
    const frontIntake = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, h * 0.19, 0.12), carbonMat);
    frontIntake.position.set(0, 0.25, frontZ);
    bodyGroup.add(frontIntake);
  }

  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.96, 0.055, 0.34),
    isTruckOrSuv ? trimMat : carbonMat
  );
  splitter.position.set(0, isTruckOrSuv ? 0.22 : 0.12, -halfL + 0.1);

  const frontBadge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.04), chromeMat);
  frontBadge.position.set(0, h * 0.42, -halfL - 0.01);

  const sideSkirtGeo = new THREE.BoxGeometry(0.11, 0.07, spec.dimensions.wheelbase * 0.64);
  const leftSkirt = new THREE.Mesh(sideSkirtGeo, isTruckOrSuv ? trimMat : carbonMat);
  leftSkirt.position.set(-w * 0.46, isTruckOrSuv ? 0.24 : 0.13, 0);
  const rightSkirt = new THREE.Mesh(sideSkirtGeo, isTruckOrSuv ? trimMat : carbonMat);
  rightSkirt.position.set(w * 0.46, isTruckOrSuv ? 0.24 : 0.13, 0);

  bodyGroup.add(splitter, frontBadge, leftSkirt, rightSkirt);

  // 4. Side Mirrors + Chrome Door Handles
  const mirrorStalkGeo = new THREE.BoxGeometry(0.16, 0.04, 0.06);
  const mirrorCapGeo = new THREE.BoxGeometry(0.16, 0.09, 0.11);
  const handleGeo = new THREE.BoxGeometry(0.03, 0.035, 0.18);
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(mirrorStalkGeo, trimMat);
    stalk.position.set(side * (w * 0.45), h * 0.65, -halfL * 0.2);
    const cap = new THREE.Mesh(mirrorCapGeo, spec.bodyStyle === 'hypercar' ? carbonMat : paintMat);
    cap.position.set(side * (w * 0.52), h * 0.68, -halfL * 0.18);
    const handle = new THREE.Mesh(handleGeo, chromeMat);
    handle.position.set(side * (w * 0.465), h * 0.56, 0.16);
    bodyGroup.add(stalk, cap, handle);
  }

  // 5. Recessed Multi-Projector LED Headlight Assemblies, DRLs & Amber Corners
  const hlHousingGeo = new THREE.BoxGeometry(0.42, 0.13, 0.1);
  const drlGeo = new THREE.BoxGeometry(0.4, 0.025, 0.05);
  const amberGeo = new THREE.BoxGeometry(0.06, 0.08, 0.06);
  const projGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.06, 12);
  projGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const hx = side * w * 0.32;
    const hy = h * 0.4;
    const hz = -halfL + 0.02;
    const housing = new THREE.Mesh(hlHousingGeo, trimMat);
    housing.position.set(hx, hy, hz);
    const drl = new THREE.Mesh(drlGeo, drlMat);
    drl.position.set(hx, hy + 0.045, hz - 0.035);
    const amber = new THREE.Mesh(amberGeo, amberMat);
    amber.position.set(hx + side * 0.18, hy, hz - 0.03);
    const proj1 = new THREE.Mesh(projGeo, headlightMat);
    proj1.position.set(hx - side * 0.09, hy - 0.01, hz - 0.03);
    const proj2 = new THREE.Mesh(projGeo, headlightMat);
    proj2.position.set(hx + side * 0.07, hy - 0.01, hz - 0.03);
    bodyGroup.add(housing, drl, amber, proj1, proj2);
  }

  // 6. Sculpted Rear Diffuser, License Plate & Signature Taillight Styles
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.18, 0.28), carbonMat);
  diffuser.position.set(0, isTruckOrSuv ? 0.22 : 0.16, halfL - 0.08);
  bodyGroup.add(diffuser);
  for (const fx of [-0.42, -0.14, 0.14, 0.42]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.15, 0.28), trimMat);
    fin.position.set(fx, isTruckOrSuv ? 0.2 : 0.14, halfL - 0.05);
    bodyGroup.add(fin);
  }

  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.03), plateMat);
  rearPlate.position.set(0, h * 0.32, halfL + 0.015);
  bodyGroup.add(rearPlate);

  const tlY = h * 0.49;
  const tlHousing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.15, 0.08), trimMat);
  tlHousing.position.set(0, tlY, halfL - 0.01);
  bodyGroup.add(tlHousing);

  if (spec.taillightStyle === 'quad_rings') {
    const ringGeo = new THREE.TorusGeometry(0.062, 0.018, 8, 20);
    for (const tx of [-w * 0.35, -w * 0.2, w * 0.2, w * 0.35]) {
      const ring = new THREE.Mesh(ringGeo, taillightMat);
      ring.position.set(tx, tlY, halfL + 0.03);
      bodyGroup.add(ring);
    }
  } else if (spec.taillightStyle === 'lightbar') {
    const tlBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.052, 0.055), taillightMat);
    tlBar.position.set(0, tlY, halfL + 0.03);
    bodyGroup.add(tlBar);
  } else if (spec.taillightStyle === 'retro_tri') {
    const barGeo = new THREE.BoxGeometry(0.055, 0.11, 0.05);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const bar = new THREE.Mesh(barGeo, taillightMat);
        bar.position.set(side * (w * 0.22 + i * 0.09), tlY, halfL + 0.03);
        bodyGroup.add(bar);
      }
    }
  } else if (spec.taillightStyle === 'claw') {
    const segGeo = new THREE.BoxGeometry(0.24, 0.035, 0.05);
    for (const side of [-1, 1]) {
      const top = new THREE.Mesh(segGeo, taillightMat);
      top.position.set(side * w * 0.3, tlY + 0.025, halfL + 0.03);
      top.rotation.z = side * 0.25;
      const bot = new THREE.Mesh(segGeo, taillightMat);
      bot.position.set(side * w * 0.3, tlY - 0.025, halfL + 0.03);
      bot.rotation.z = -side * 0.25;
      bodyGroup.add(top, bot);
    }
  } else {
    // split_blade
    const bladeGeo = new THREE.BoxGeometry(w * 0.28, 0.052, 0.05);
    for (const side of [-1, 1]) {
      const blade = new THREE.Mesh(bladeGeo, taillightMat);
      blade.position.set(side * w * 0.28, tlY, halfL + 0.03);
      bodyGroup.add(blade);
    }
  }

  // 7. Hero Features & Body Style Accents
  if (spec.heroFeature === 'blower') {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.72), chromeMat);
    scoop.position.set(0, h * 0.69, -halfL * 0.44);
    const intakeHole = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.05), trimMat);
    intakeHole.position.set(0, h * 0.71, -halfL * 0.44 - 0.35);
    bodyGroup.add(scoop, intakeHole);
  } else if (spec.heroFeature === 'offroad_rack' || spec.heroFeature === 'bull_bar') {
    const bullBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.22, 0.14), trimMat);
    bullBar.position.set(0, h * 0.32, -halfL - 0.08);
    bodyGroup.add(bullBar);
    if (spec.heroFeature === 'offroad_rack') {
      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, 0.09, 0.14), headlightMat);
      lightBar.position.set(0, h + 0.06, -0.05);
      bodyGroup.add(lightBar);
    }
  } else if (spec.heroFeature === 'roof_scoop') {
    const roofScoop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.55), carbonMat);
    roofScoop.position.set(0, h + 0.04, 0.08);
    bodyGroup.add(roofScoop);
  }

  if (spec.bodyStyle === 'truck') {
    const spareTire = new THREE.Mesh(
      new THREE.CylinderGeometry(wheelR * 0.82, wheelR * 0.82, 0.28, 18),
      tireMat
    );
    spareTire.rotation.x = Math.PI / 2 - 0.35;
    spareTire.position.set(0, h * 0.58, halfL * 0.64);
    bodyGroup.add(spareTire);
  } else if (
    spec.heroFeature === 'mid_engine_louvres' ||
    spec.bodyStyle === 'hypercar' ||
    spec.bodyStyle === 'supercar'
  ) {
    for (const side of [-1, 1]) {
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.62), carbonMat);
      scoop.position.set(side * (w * 0.45), h * 0.46, 0.26);
      bodyGroup.add(scoop);
    }
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.44, 0.025, 0.11), carbonMat);
      slat.position.set(0, h * 0.71, 0.65 + i * 0.22);
      slat.rotation.x = -0.18;
      bodyGroup.add(slat);
    }
  }

  // 8. Chamfered Dual/Quad Exhaust Tips & Boost Flame Cones
  const exhaustTipGeo = new THREE.CylinderGeometry(0.062, 0.068, 0.22, 16);
  exhaustTipGeo.rotateX(Math.PI / 2);
  const exhaustBoreGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.06, 12);
  exhaustBoreGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.085, 0.75, 10);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.38);

  const exhaustOffsets =
    spec.heroFeature === 'quad_exhaust' ||
    spec.bodyStyle === 'hypercar' ||
    spec.bodyStyle === 'muscle'
      ? [-w * 0.32, -w * 0.22, w * 0.22, w * 0.32]
      : [-w * 0.28, w * 0.28];

  const exhaustFlames: THREE.Mesh[] = [];
  for (const ex of exhaustOffsets) {
    const ey = isTruckOrSuv ? 0.24 : 0.18;
    const tip = new THREE.Mesh(exhaustTipGeo, chromeMat);
    tip.position.set(ex, ey, halfL + 0.04);
    const bore = new THREE.Mesh(exhaustBoreGeo, trimMat);
    bore.position.set(ex, ey, halfL + 0.13);
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, ey, halfL + 0.11);
    flame.visible = false;
    bodyGroup.add(tip, bore, flame);
    exhaustFlames.push(flame);
  }

  // 9. Spoiler Group
  const spoilerGroup = new THREE.Group();
  bodyGroup.add(spoilerGroup);

  // 10. Underglow Neon Mesh + Contact Shadow Plane
  const underglowGeo = new THREE.PlaneGeometry(w * 1.45, spec.dimensions.length * 1.25);
  underglowGeo.rotateX(-Math.PI / 2);
  const underglowMat = new THREE.MeshBasicMaterial({
    map: textures.underglow,
    color: 0x06b6d4,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const underglowMesh = new THREE.Mesh(underglowGeo, underglowMat);
  underglowMesh.position.y = 0.05;
  root.add(underglowMesh);

  const shadowGeo = new THREE.PlaneGeometry(w * 1.42, spec.dimensions.length * 1.26);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.03;
  root.add(shadowMesh);

  // 11. 4 Articulated Realistic Wheel Assemblies (Tire + Alloy Rim + Ventilated Disc + Caliper)
  const wheels: WheelAssembly[] = [];
  const wheelY = wheelR;
  const wheelX = w / 2 - spec.dimensions.wheelWidth * 0.36;

  const tireGeo = createRealisticTireGeometry(wheelR, spec.dimensions.wheelWidth);
  const rotorGeo = new THREE.CylinderGeometry(wheelR * 0.54, wheelR * 0.54, 0.036, 24);
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.085, wheelR * 0.44, wheelR * 0.34);

  const wheelDefs = [
    { isFront: true, isLeft: true, x: -wheelX, z: -halfWB },
    { isFront: true, isLeft: false, x: wheelX, z: -halfWB },
    { isFront: false, isLeft: true, x: -wheelX, z: halfWB },
    { isFront: false, isLeft: false, x: wheelX, z: halfWB },
  ];

  for (const def of wheelDefs) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(def.x, wheelY, def.z);

    const camberPivot = new THREE.Group();
    const spinGroup = new THREE.Group();

    const tireMesh = new THREE.Mesh(tireGeo, tireMat);
    tireMesh.castShadow = !options.isSoftwareGl;
    spinGroup.add(tireMesh);

    const rotorMesh = new THREE.Mesh(rotorGeo, discMat);
    rotorMesh.position.x = def.isLeft ? -0.02 : 0.02;
    spinGroup.add(rotorMesh);

    const spokeGroup = buildRimAssembly(
      tuning.wheelStyle,
      wheelR,
      spec.dimensions.wheelWidth,
      def.isLeft,
      rimMat,
      darkAlloyMat,
      lugMat
    );
    spinGroup.add(spokeGroup);

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(def.isLeft ? -0.03 : 0.03, 0.04, def.isFront ? 0.14 : -0.14);
    camberPivot.add(caliper);

    camberPivot.add(spinGroup);
    steerPivot.add(camberPivot);
    root.add(steerPivot);

    wheels.push({
      steerPivot,
      camberPivot,
      spinGroup,
      isFront: def.isFront,
      isLeft: def.isLeft,
      baseX: def.x,
      baseY: wheelY,
      baseZ: def.z,
      rimMat,
      spokeGroup,
    });
  }

  // 12. Local Player Headlight SpotLight
  let headlightBeam: THREE.SpotLight | null = null;
  let headlightTarget: THREE.Object3D | null = null;
  if (options.isLocal && !options.isSoftwareGl) {
    headlightBeam = new THREE.SpotLight(0xfef9c3, 42, 110, Math.PI / 5, 0.45, 1.4);
    headlightBeam.position.set(0, h * 0.45, -halfL);
    headlightTarget = new THREE.Object3D();
    headlightTarget.position.set(0, 0, -36);
    bodyGroup.add(headlightBeam, headlightTarget);
    headlightBeam.target = headlightTarget;
  }

  // 13. Remote Player Nameplate
  let nameSprite: THREE.Sprite | null = null;
  if (!options.isLocal && options.playerName) {
    nameSprite = createNameplateSprite(options.playerName);
    root.add(nameSprite);
  }

  const rig: CarMeshRig = {
    root,
    bodyGroup,
    lowerMesh,
    greenhouseMesh,
    roofMesh,
    baseRoofY,
    wheels,
    paintMat,
    glassMat,
    rimMat,
    darkAlloyMat,
    lugMat,
    carbonMat,
    taillightMat,
    headlightMat,
    spoilerGroup,
    underglowMesh,
    underglowMat,
    exhaustFlames,
    headlightBeam,
    headlightTarget,
    nameSprite,
    carId,
    dispose: () => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
      paintMat.dispose();
      glassMat.dispose();
      carbonMat.dispose();
      trimMat.dispose();
      darkAlloyMat.dispose();
      rimMat.dispose();
      lugMat.dispose();
      discMat.dispose();
      tireMat.dispose();
      caliperMat.dispose();
      interiorMat.dispose();
      seatMat.dispose();
      headlightMat.dispose();
      drlMat.dispose();
      amberMat.dispose();
      taillightMat.dispose();
      chromeMat.dispose();
      plateTex.dispose();
      plateMat.dispose();
      flameMat.dispose();
      underglowMat.dispose();
      shadowMat.dispose();
      if (nameSprite) {
        nameSprite.material.map?.dispose();
        nameSprite.material.dispose();
      }
    },
  };

  applyTuningToCarMesh(rig, spec, tuning);
  return rig;
}

export function applyTuningToCarMesh(rig: CarMeshRig, spec: CarSpec, tuning: CarTuning): void {
  rig.paintMat.color.set(tuning.paintColor);
  if (tuning.paintFinish === 'matte') {
    rig.paintMat.metalness = 0.22;
    rig.paintMat.roughness = 0.62;
    rig.paintMat.clearcoat = 0.08;
    rig.paintMat.iridescence = 0;
  } else if (tuning.paintFinish === 'chrome') {
    rig.paintMat.metalness = 0.98;
    rig.paintMat.roughness = 0.06;
    rig.paintMat.clearcoat = 1.0;
    rig.paintMat.iridescence = 0;
  } else if (tuning.paintFinish === 'pearl') {
    rig.paintMat.metalness = 0.64;
    rig.paintMat.roughness = 0.18;
    rig.paintMat.clearcoat = 1.0;
    rig.paintMat.iridescence = 0.7;
  } else {
    rig.paintMat.metalness = 0.8;
    rig.paintMat.roughness = 0.2;
    rig.paintMat.clearcoat = 1.0;
    rig.paintMat.iridescence = 0;
  }
  rig.paintMat.needsUpdate = true;

  rig.rimMat.color.set(tuning.rimColor);
  rig.glassMat.opacity = Math.max(0.45, tuning.windowTint);
  rig.bodyGroup.position.y = spec.dimensions.baseGroundClearance + tuning.rideHeight;

  const camberRad = THREE.MathUtils.degToRad(tuning.camber);
  for (const w of rig.wheels) {
    const sign = w.isLeft ? -1 : 1;
    w.steerPivot.position.x = w.baseX + sign * tuning.trackWidth;
    w.camberPivot.rotation.z = w.isLeft ? -camberRad : camberRad;

    w.spinGroup.remove(w.spokeGroup);
    w.spokeGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        (child as THREE.Mesh).geometry.dispose();
      }
    });
    const nextSpokes = buildRimAssembly(
      tuning.wheelStyle,
      spec.dimensions.wheelRadius,
      spec.dimensions.wheelWidth,
      w.isLeft,
      rig.rimMat,
      rig.darkAlloyMat,
      rig.lugMat
    );
    w.spinGroup.add(nextSpokes);
    w.spokeGroup = nextSpokes;
  }

  rebuildSpoiler(rig.spoilerGroup, tuning.spoilerStyle, spec, rig.paintMat, rig.carbonMat);

  if (tuning.underglowColor) {
    rig.underglowMesh.visible = true;
    rig.underglowMat.color.set(tuning.underglowColor);
  } else {
    rig.underglowMesh.visible = false;
  }
}

function hashCarSignature(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * Applies physical car crushing deformation tailored to each car's bodyStyle, mass, and unique carId signature.
 * Restores neutral uncrushed transforms when crushLevel <= 0.001.
 */
export function applyCrushToCarMesh(
  rig: CarMeshRig,
  spec: CarSpec,
  tuning: CarTuning,
  crushLevel: number,
  biasX = 0,
  biasZ = 0,
  suspensionOffset = 0
): void {
  const baseBodyY = spec.dimensions.baseGroundClearance + tuning.rideHeight + suspensionOffset;
  const baseCamberRad = THREE.MathUtils.degToRad(tuning.camber);

  if (crushLevel <= 0.001) {
    rig.bodyGroup.position.set(0, baseBodyY, 0);
    rig.lowerMesh.scale.set(1, 1, 1);
    rig.lowerMesh.rotation.set(0, 0, 0);
    rig.lowerMesh.position.set(0, 0, 0);
    rig.greenhouseMesh.scale.set(1, 1, 1);
    rig.greenhouseMesh.rotation.set(0, 0, 0);
    rig.greenhouseMesh.position.set(0, 0, 0);
    if (rig.roofMesh) {
      rig.roofMesh.scale.set(1, 1, 1);
      rig.roofMesh.rotation.set(0, 0, 0);
      rig.roofMesh.position.y = rig.baseRoofY;
      rig.roofMesh.position.x = 0;
    }
    rig.spoilerGroup.scale.set(1, 1, 1);
    rig.spoilerGroup.rotation.set(0, 0, 0);
    rig.spoilerGroup.position.set(0, 0, 0);
    for (const w of rig.wheels) {
      const sign = w.isLeft ? -1 : 1;
      w.steerPivot.position.set(w.baseX + sign * tuning.trackWidth, w.baseY, w.baseZ);
      w.camberPivot.rotation.set(0, 0, w.isLeft ? -baseCamberRad : baseCamberRad);
      w.camberPivot.scale.set(1, 1, 1);
    }
    return;
  }

  const c = THREE.MathUtils.clamp(crushLevel, 0, 1);
  const sigA = hashCarSignature(spec.id);
  const sigB = (sigA * 13.37) % 1;
  const sigC = (sigA * 29.71) % 1;
  const dirX = biasX !== 0 ? Math.sign(biasX) : sigA > 0.5 ? 1 : -1;
  const dirZ = biasZ !== 0 ? Math.sign(biasZ) : sigB > 0.5 ? 1 : -1;

  const isExotic =
    spec.bodyStyle === 'hypercar' ||
    spec.bodyStyle === 'supercar' ||
    spec.bodyStyle === 'roadster';
  const isTruckOrSuv =
    spec.bodyStyle === 'truck' ||
    spec.bodyStyle === 'suv' ||
    spec.bodyStyle === 'rally';

  if (isExotic) {
    // Exotic carbon monocoques pancake ultra-flat, flare wide, and splay wishbone wheels out
    const lowerY = 1 - c * (0.42 + sigA * 0.08);
    const flareX = 1 + c * (0.18 + sigB * 0.07);
    const stretchZ = 1 + c * 0.06;
    const cabinY = 1 - c * (0.72 + sigC * 0.08);

    rig.lowerMesh.scale.set(flareX, lowerY, stretchZ);
    rig.lowerMesh.rotation.set(biasZ * c * 0.06, 0, dirX * c * (0.04 + sigA * 0.05));
    rig.lowerMesh.position.y = -c * 0.04;

    rig.greenhouseMesh.scale.set(1 + c * 0.1, cabinY, 1 + c * 0.04);
    rig.greenhouseMesh.position.y = -c * spec.dimensions.height * 0.18;
    rig.greenhouseMesh.rotation.set(biasZ * c * 0.08, dirX * c * 0.03, dirX * c * 0.09);

    if (rig.roofMesh) {
      rig.roofMesh.position.y = rig.baseRoofY * (1 - c * 0.48);
      rig.roofMesh.position.x = dirX * c * 0.08;
      rig.roofMesh.rotation.set(dirZ * c * 0.14, 0, dirX * c * (0.12 + sigB * 0.09));
      rig.roofMesh.scale.set(1 + c * 0.08, 1, 0.92);
    }

    rig.spoilerGroup.position.set(dirX * c * 0.11, -c * 0.24, 0);
    rig.spoilerGroup.rotation.set(-c * 0.26, dirX * c * 0.09, dirX * c * (0.18 + sigC * 0.14));

    rig.bodyGroup.position.y = Math.max(0.03, baseBodyY - c * 0.09);
  } else if (isTruckOrSuv) {
    // Ladder-frame rigs buckle diagonally, retain heavy frame height, and twist body/bed axles
    const lowerY = 1 - c * (0.26 + sigA * 0.08);
    const flareX = 1 + c * (0.11 + sigB * 0.05);
    const cabinY = 1 - c * (0.52 + sigC * 0.1);

    rig.lowerMesh.scale.set(flareX, lowerY, 1 + c * 0.04);
    rig.lowerMesh.rotation.set(dirZ * c * 0.08, 0, dirX * c * (0.09 + sigA * 0.07));
    rig.lowerMesh.position.y = -c * 0.06;

    rig.greenhouseMesh.scale.set(1 - c * 0.05, cabinY, 1 - c * 0.04);
    rig.greenhouseMesh.position.y = -c * spec.dimensions.height * 0.22;
    rig.greenhouseMesh.rotation.set(dirZ * c * 0.1, 0, dirX * c * (0.14 + sigB * 0.08));

    if (rig.roofMesh) {
      rig.roofMesh.position.y = rig.baseRoofY * (1 - c * 0.36);
      rig.roofMesh.position.x = dirX * c * 0.11;
      rig.roofMesh.rotation.set(dirZ * c * 0.18, 0, dirX * c * 0.16);
      rig.roofMesh.scale.set(1 - c * 0.06, 1, 0.94);
    }

    rig.spoilerGroup.position.set(0, -c * 0.18, 0);
    rig.spoilerGroup.rotation.set(c * 0.16, 0, dirX * c * 0.2);

    rig.bodyGroup.position.y = Math.max(0.05, baseBodyY - c * 0.16);
  } else {
    // Muscle / JDM / Sedan / Hatch: creased front/rear wedge crush + pinched greenhouse + buckled roof
    const lowerY = 1 - c * (0.35 + sigB * 0.09);
    const flareX = 1 + c * (0.14 + sigA * 0.06);
    const cabinY = 1 - c * (0.64 + sigC * 0.09);

    rig.lowerMesh.scale.set(flareX, lowerY, 1 + c * 0.05);
    rig.lowerMesh.rotation.set((biasZ || dirZ * 0.5) * c * 0.09, 0, dirX * c * (0.06 + sigB * 0.06));
    rig.lowerMesh.position.y = -c * 0.04;

    rig.greenhouseMesh.scale.set(1 - c * 0.07, cabinY, 1);
    rig.greenhouseMesh.position.y = -c * spec.dimensions.height * 0.2;
    rig.greenhouseMesh.rotation.set(biasZ * c * 0.09, dirX * c * 0.04, dirX * c * (0.1 + sigA * 0.08));

    if (rig.roofMesh) {
      rig.roofMesh.position.y = rig.baseRoofY * (1 - c * 0.43);
      rig.roofMesh.position.x = dirX * c * 0.09;
      rig.roofMesh.rotation.set(-dirZ * c * 0.15, 0, dirX * c * (0.14 + sigC * 0.1));
      rig.roofMesh.scale.set(1 - c * 0.04, 1, 0.9);
    }

    rig.spoilerGroup.position.set(dirX * c * 0.08, -c * 0.22, 0);
    rig.spoilerGroup.rotation.set(dirZ * c * 0.22, 0, -dirX * c * (0.19 + sigB * 0.12));

    rig.bodyGroup.position.y = Math.max(0.03, baseBodyY - c * 0.11);
  }

  // Unique per-wheel splay, toe skew & flattened tire profile
  for (let i = 0; i < rig.wheels.length; i++) {
    const w = rig.wheels[i];
    const sign = w.isLeft ? -1 : 1;
    const cornerHash = ((sigA * (i + 2.1) * 7.7) % 1) - 0.5;
    const splayExtra = c * (isExotic ? 0.17 : 0.12) * sign;
    const dropY = c * (0.055 + Math.max(0, cornerHash) * 0.05);

    w.steerPivot.position.set(
      w.baseX + sign * tuning.trackWidth + splayExtra,
      Math.max(0.18, w.baseY - dropY),
      w.baseZ
    );

    const extraCamber = c * (isExotic ? 0.44 : 0.3 + cornerHash * 0.14);
    const toeSkew = c * (0.18 * cornerHash + (w.isFront ? 0.08 : -0.06) * sign);
    w.camberPivot.rotation.set(
      0,
      toeSkew,
      w.isLeft ? -(baseCamberRad + extraCamber) : baseCamberRad + extraCamber
    );
    w.camberPivot.scale.set(1 + c * 0.07, 1 - c * (0.18 + sigC * 0.08), 1 + c * 0.09);
  }
}
