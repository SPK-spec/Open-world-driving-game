import * as THREE from 'three';
import {
  isNearExpandedRoad,
  OUTER_METRO_STEP,
  SATELLITE_CITIES,
  VALLEY_ROAD_STEP,
  type JumpRamp,
  type WorldBoxCollider,
  type WorldCircleCollider,
  type WorldPond,
} from './worldZones';

export interface SceneryConfig {
  avenueOffsets: readonly number[];
  suburbanOffsets: readonly number[];
  spurCoords: readonly number[];
  ponds: WorldPond[];
  jumpRamps: JumpRamp[];
  skyscrapers: Array<{ x: number; z: number; w: number; d: number; h: number }>;
  towerMaterials: {
    buildingMat: THREE.MeshStandardMaterial;
    glassTowerMat: THREE.MeshStandardMaterial;
    warmStoneTowerMat: THREE.MeshStandardMaterial;
    roofCapMat: THREE.MeshStandardMaterial;
    beaconMat: THREE.MeshStandardMaterial;
    goldBeaconMat: THREE.MeshStandardMaterial;
  };
  groundHeightAt: (x: number, z: number) => number;
  isSoftwareGl: boolean;
}

export interface SceneryHandle {
  group: THREE.Group;
  hasBuildingAt: (x: number, z: number, pad?: number) => boolean;
  update: (dt: number) => void;
  dispose: () => void;
}

function makeSignTexture(title: string, subtitle: string, bgHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 88);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 38);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 16px Inter, system-ui, sans-serif';
  ctx.fillText(subtitle, 128, 70);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBillboardTexture(headline: string, sub: string, topColor: string, botColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, botColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(headline, 256, 106);

  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 26px Inter, system-ui, sans-serif';
  ctx.fillText(sub, 256, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildWorldScenery(
  cfg: SceneryConfig,
  colliders: WorldBoxCollider[],
  circleColliders: WorldCircleCollider[]
): SceneryHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  const treeCanopyGeo = new THREE.IcosahedronGeometry(1, 1);
  const palmFrondGeo = new THREE.ConeGeometry(1.8, 1.3, 6);
  const hydrantCapGeo = new THREE.SphereGeometry(0.18, 8, 6);

  disposables.push(unitBox, unitCyl, treeCanopyGeo, palmFrondGeo, hydrantCapGeo);

  // Shared Materials
  const trimDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.25 });
  const trimLightMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.78, metalness: 0.05 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.86, metalness: 0.05 });
  const darkAsphaltPadMat = new THREE.MeshStandardMaterial({ color: 0x222733, roughness: 0.62, metalness: 0.1 });
  const shopWindowMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0xfde68a,
    emissiveIntensity: 0.68,
    roughness: 0.14,
    metalness: 0.45,
  });
  const apartmentWindowMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0xfef08a,
    emissiveIntensity: 0.62,
    roughness: 0.16,
    metalness: 0.48,
  });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const hydrantMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4, metalness: 0.35 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.38, metalness: 0.75 });
  const turbineMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.25 });

  disposables.push(
    trimDarkMat,
    trimLightMat,
    concreteMat,
    darkAsphaltPadMat,
    shopWindowMat,
    apartmentWindowMat,
    trunkMat,
    leafMat,
    hydrantMat,
    benchMat,
    steelMat,
    turbineMat
  );

  // Palette Materials for Shops & Apartment Complexes
  const shopWallMats = [0xe2e8f0, 0xd6d3d1, 0xfef3c7, 0xcbd5e1, 0x334155].map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.72, metalness: 0.08 });
    disposables.push(m);
    return m;
  });
  const awningMats = [0xdc2626, 0x059669, 0x2563eb, 0xd97706, 0x0f766e, 0x7c3aed].map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 });
    disposables.push(m);
    return m;
  });
  const apartmentWallMats = [0xc26d53, 0xd6cfc2, 0x64748b, 0x334155, 0xe7dcc8, 0x8b6f5c, 0x475569].map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.76, metalness: 0.08 });
    disposables.push(m);
    return m;
  });

  // Shop Signs & Highway Billboards
  const shopSignData = [
    ['APEX COFFEE', 'ESPRESSO & BAKERY', '#1c1917', '#f59e0b'],
    ['24H MART', 'FRESH & GROCERIES', '#0f172a', '#22c55e'],
    ['TURBO TUNING', 'GARAGE & DYNO', '#18181b', '#ef4444'],
    ['STAR DINER', 'BURGERS & SHAKES', '#1e1b4b', '#38bdf8'],
    ['NAPOLI PIZZA', 'WOOD FIRED', '#450a0a', '#fbbf24'],
    ['APEX MOTORS', 'IMPORT SHOWROOM', '#090d14', '#06b6d4'],
    ['ARCADE ZONE', 'GAMES & BOWLING', '#2e1065', '#e879f9'],
    ['HARDWARE CO.', 'TOOLS & GARDEN', '#1e293b', '#fb923c'],
  ] as const;

  const shopSignMats = shopSignData.map(([t, s, bg, acc]) => {
    const tex = makeSignTexture(t, s, bg, acc);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.75,
      roughness: 0.35,
    });
    disposables.push(tex, mat);
    return mat;
  });

  const billboardConfigs = [
    ['APEX HORIZON', '100+ CUSTOM RIDES • OPEN WORLD', '#0f172a', '#0369a1'],
    ['HORIZON GP', 'TRACK OPEN 24/7 — NEXT EXIT', '#450a0a', '#b91c1c'],
    ['TURBO FUEL & EV', 'SUPERCHARGERS AT ALL EXITS', '#064e3b', '#047857'],
    ['DRIFT YARD', 'SHOW YOUR LINE • EAST PLAZA', '#3b0764', '#7e22ce'],
  ] as const;

  const billboardMats = billboardConfigs.map(([h, s, c1, c2]) => {
    const tex = makeBillboardTexture(h, s, c1, c2);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.55,
      roughness: 0.4,
    });
    disposables.push(tex, mat);
    return mat;
  });

  const fuelCanopyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.2 });
  const fuelStripeMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 1.15,
  });
  disposables.push(fuelCanopyMat, fuelStripeMat);

  // Strict Spatial Clearance Guard so nothing ever touches a road, pond, ramp, or skyscraper
  const placedBoxes: Array<{ x: number; z: number; hw: number; hd: number }> = [];
  const BOX_CELL = 128;
  const boxCells = new Map<number, number[]>();
  const boxCellKey = (gx: number, gz: number): number => ((gx + 256) << 10) + (gz + 256);

  const recordPlacedBox = (x: number, z: number, hw: number, hd: number): void => {
    const idx = placedBoxes.length;
    placedBoxes.push({ x, z, hw, hd });
    const gx0 = Math.floor((x - hw - 12) / BOX_CELL);
    const gx1 = Math.floor((x + hw + 12) / BOX_CELL);
    const gz0 = Math.floor((z - hd - 12) / BOX_CELL);
    const gz1 = Math.floor((z + hd + 12) / BOX_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = boxCellKey(gx, gz);
        let arr = boxCells.get(k);
        if (!arr) {
          arr = [];
          boxCells.set(k, arr);
        }
        arr.push(idx);
      }
    }
  };

  const TURBINE_CLEAR_COORDS: ReadonlyArray<readonly [number, number]> = [
    [-920, -680],
    [-1120, -820],
    [-1320, -640],
    [1950, 920],
    [2080, 1280],
    [1860, 680],
    [-2150, 2050],
    [1950, -1850],
  ];

  const SPEAKER_CLEAR_COORDS: ReadonlyArray<readonly [number, number]> = [
    [-181.5, 20.5],
    [-128.5, 42],
    [-281, 56.5],
    [520, 128],
    [22, -620],
    [1173, 1330],
    [-84, -8640],
  ];

  const hasBuildingOverlap = (x: number, z: number, halfW: number, halfD: number, extraPad: number): boolean => {
    const gx0 = Math.floor((x - halfW - extraPad) / BOX_CELL);
    const gx1 = Math.floor((x + halfW + extraPad) / BOX_CELL);
    const gz0 = Math.floor((z - halfD - extraPad) / BOX_CELL);
    const gz1 = Math.floor((z + halfD + extraPad) / BOX_CELL);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = boxCells.get(boxCellKey(gx, gz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const p = placedBoxes[list[i]];
          if (
            Math.abs(x - p.x) < p.hw + halfW + extraPad &&
            Math.abs(z - p.z) < p.hd + halfD + extraPad
          ) {
            return true;
          }
        }
      }
    }
    return false;
  };

  const isSpotClear = (x: number, z: number, halfW: number, halfD: number): boolean => {
    const pad = Math.max(halfW, halfD) + 3.5;

    // Main 30m Interstates
    if (Math.abs(x) < 16.5 + pad || Math.abs(z) < 16.5 + pad) return false;

    // 24m Metro Boulevards (up to ±680m)
    if (Math.abs(z) < 690) {
      for (const off of cfg.avenueOffsets) {
        if (off !== 0 && Math.abs(x - off) < 13.5 + pad) return false;
      }
    }
    if (Math.abs(x) < 690) {
      for (const off of cfg.avenueOffsets) {
        if (off !== 0 && Math.abs(z - off) < 13.5 + pad) return false;
      }
    }

    // 16m Suburban Loop Streets (±460m)
    if (Math.abs(z) < 510) {
      for (const off of cfg.suburbanOffsets) {
        if (Math.abs(x - off) < 9.5 + pad) return false;
      }
    }
    if (Math.abs(x) < 510) {
      for (const off of cfg.suburbanOffsets) {
        if (Math.abs(z - off) < 9.5 + pad) return false;
      }
    }

    // Highway Side-Going Township Spur Streets
    for (const s of cfg.spurCoords) {
      if (Math.abs(x) < 370 && Math.abs(z - s) < 9.5 + pad) return false;
      if (Math.abs(z) < 370 && Math.abs(x - s) < 9.5 + pad) return false;
      // Frontage side roads at ±110m off highway inside each township
      if (Math.abs(z - s) < 195 && (Math.abs(x - 110) < 9.5 + pad || Math.abs(x + 110) < 9.5 + pad)) return false;
      if (Math.abs(x - s) < 195 && (Math.abs(z - 110) < 9.5 + pad || Math.abs(z + 110) < 9.5 + pad)) return false;
    }

    // Satellite Cities (East Harbor & West Mesa)
    for (const city of [
      { cx: 3200, cz: -2800 },
      { cx: -3400, cz: 2900 },
    ]) {
      if (Math.abs(x - city.cx) < 280 + pad && Math.abs(z - city.cz) < 280 + pad) {
        for (const d of [-85, 0, 85]) {
          if (Math.abs(x - (city.cx + d)) < 13 + pad || Math.abs(z - (city.cz + d)) < 13 + pad) {
            return false;
          }
        }
      }
    }

    // Ring Highways & GP Circuit
    const r = Math.hypot(x, z);
    if (Math.abs(r - 620) < 24 + pad) return false;
    if (Math.abs(r - 2600) < 19 + pad) return false;
    if (Math.abs(r - 6400) < 20 + pad) return false;

    // Expanded Road Network (Midtown loop, Outer Metro grid, Satellite grids, Connectors, Frontage loops, Diagonals & Valley grid)
    if (isNearExpandedRoad(x, z, pad)) return false;

    // Apex Drift Yard
    if (Math.hypot(x - 520, z) < 135 + pad) return false;

    // Horizon International Airport & Airport Connector Roads
    if (x > -1920 - pad && x < -760 + pad && z > 880 - pad && z < 1780 + pad) return false;
    if (Math.abs(z - 1450) < 16 + pad && x > -1920 && x < 1780) return false;
    if (Math.abs(x + 1450) < 16 + pad && z > -20 && z < 1780) return false;

    // Apex Proving Ground Park
    if (x > 920 - pad && x < 1780 + pad && z > 820 - pad && z < 1680 + pad) return false;

    // Spire Off-Road & Obstacle Park (directly south across the street from Iron Lattice Spire)
    if (x > -294 - pad && x < -116 + pad && z > 10 - pad && z < 104 + pad) return false;

    // Frostpeak Mountain Highway & Snow Park
    if (z < -6350 && Math.abs(x) < 275 + pad) return false;

    // Wind Turbines & PA Speaker Towers
    for (const [wx, wz] of TURBINE_CLEAR_COORDS) {
      if (Math.hypot(x - wx, z - wz) < 42 + pad) return false;
    }
    for (const [sx, sz] of SPEAKER_CLEAR_COORDS) {
      if (Math.hypot(x - sx, z - sz) < 12 + pad) return false;
    }

    // Ponds
    for (const pond of cfg.ponds) {
      const nx = (x - pond.x) / (pond.rx + pad + 10);
      const nz = (z - pond.z) / (pond.rz + pad + 10);
      if (nx * nx + nz * nz < 1) return false;
    }

    // Jump Ramps
    for (const ramp of cfg.jumpRamps) {
      if (Math.hypot(x - ramp.x, z - ramp.z) < 26 + pad) return false;
    }

    // Existing Downtown Skyscrapers & Landmark Plazas
    for (const b of cfg.skyscrapers) {
      if (Math.abs(x - b.x) < b.w * 0.5 + halfW + 4.5 && Math.abs(z - b.z) < b.d * 0.5 + halfD + 4.5) {
        return false;
      }
    }

    // Other Placed Buildings (O(1) spatial hash lookup)
    if (hasBuildingOverlap(x, z, halfW, halfD, 2.4)) {
      return false;
    }

    return true;
  };

  let seed = 88421;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Instanced Mesh Batch Collector: turns ~16,000+ building/prop meshes into ~45 draw calls
  interface BatchBucket {
    geo: THREE.BufferGeometry;
    mat: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    matrices: THREE.Matrix4[];
  }
  const geoIds = new WeakMap<THREE.BufferGeometry, number>();
  const matIds = new WeakMap<THREE.Material, number>();
  let nextId = 1;
  const getId = (map: WeakMap<object, number>, obj: object) => {
    let id = map.get(obj);
    if (!id) {
      id = nextId++;
      map.set(obj, id);
    }
    return id;
  };
  const buckets = new Map<string, BatchBucket>();
  const parentDummy = new THREE.Object3D();
  const partDummy = new THREE.Object3D();

  const setParentTransform = (x: number, y: number, z: number, rotY: number) => {
    parentDummy.position.set(x, y, z);
    parentDummy.rotation.set(0, rotY, 0);
    parentDummy.scale.set(1, 1, 1);
    parentDummy.updateMatrix();
  };

  const pushPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = false,
    receiveShadow = false
  ) => {
    const key = `${getId(geoIds, geo)}|${getId(matIds, mat)}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { geo, mat, castShadow, receiveShadow, matrices: [] };
      buckets.set(key, bucket);
    }
    partDummy.position.set(px, py, pz);
    partDummy.rotation.set(rx, ry, rz);
    partDummy.scale.set(sx, sy, sz);
    partDummy.updateMatrix();
    const m = new THREE.Matrix4();
    m.multiplyMatrices(parentDummy.matrix, partDummy.matrix);
    bucket.matrices.push(m);
  };

  const treeCoords: Array<{ x: number; y: number; z: number; scale: number; isPalm: boolean }> = [];
  const hydrantCoords: Array<{ x: number; y: number; z: number }> = [];
  const benchCoords: Array<{ x: number; y: number; z: number; rotY: number }> = [];

  // Helper: Build a detailed Roadside Shop / Storefront facing `rotY` (+Z local = front sidewalk)
  const addShop = (x: number, z: number, rotY: number, w: number, d: number, floors: number, signIdx: number) => {
    const hw = Math.abs(Math.cos(rotY)) * (w * 0.5) + Math.abs(Math.sin(rotY)) * (d * 0.5);
    const hd = Math.abs(Math.sin(rotY)) * (w * 0.5) + Math.abs(Math.cos(rotY)) * (d * 0.5);
    if (!isSpotClear(x, z, hw, hd)) return false;

    const baseY = cfg.groundHeightAt(x, z);
    const h = floors * 4.1 + 0.6;
    setParentTransform(x, baseY, z, rotY);

    // Ground Apron
    pushPart(unitBox, concreteMat, 0, 0.02, 1.0, w + 2.4, 0.24, d + 4.4, 0, 0, 0, false, true);

    // Main Store Structure
    const wallMat = shopWallMats[signIdx % shopWallMats.length];
    pushPart(unitBox, wallMat, 0, h * 0.5, 0, w, h, d, 0, 0, 0, !cfg.isSoftwareGl, true);

    // Parapet Roof Cap + HVAC Unit
    pushPart(unitBox, trimDarkMat, 0, h + 0.22, 0, w + 0.45, 0.45, d + 0.45);
    pushPart(unitBox, steelMat, -w * 0.2, h + 0.85, -d * 0.15, 2.2, 0.9, 1.8);

    // Illuminated Glass Storefront Display Windows + Door
    pushPart(unitBox, shopWindowMat, 0, 1.6, d * 0.5 + 0.02, w * 0.78, 2.5, 0.18);
    pushPart(unitBox, trimDarkMat, 0, 1.35, d * 0.5 + 0.04, 1.6, 2.4, 0.24);

    // Upper floor windows if multi-story
    if (floors > 1) {
      for (let f = 1; f < floors; f++) {
        pushPart(unitBox, apartmentWindowMat, 0, 1.8 + f * 3.8, d * 0.5 + 0.02, w * 0.74, 1.5, 0.16);
      }
    }

    // Sloped Storefront Canopy Awning
    pushPart(unitBox, awningMats[signIdx % awningMats.length], 0, 3.35, d * 0.5 + 0.95, w * 0.92, 0.18, 2.1, 0.22, 0, 0);

    // Glowing Procedural Store Signboard
    pushPart(
      unitBox,
      shopSignMats[signIdx % shopSignMats.length],
      0,
      4.75,
      d * 0.5 + 0.24,
      Math.min(w * 0.85, 9.5),
      2.1,
      0.26
    );

    recordPlacedBox(x, z, hw, hd);
    colliders.push({
      minX: x - hw,
      maxX: x + hw,
      minZ: z - hd,
      maxZ: z + hd,
      height: baseY + h,
    });
    return true;
  };

  // Helper: Build a Grounded Multi-Tier Skyscraper or High-Rise Tower (batched into InstancedMeshes!)
  const addSkyscraper = (
    x: number,
    z: number,
    rotY: number,
    w: number,
    d: number,
    h: number,
    styleIdx: number
  ) => {
    const hw = Math.abs(Math.cos(rotY)) * (w * 0.5 + 1.6) + Math.abs(Math.sin(rotY)) * (d * 0.5 + 1.6);
    const hd = Math.abs(Math.sin(rotY)) * (w * 0.5 + 1.6) + Math.abs(Math.cos(rotY)) * (d * 0.5 + 1.6);
    if (!isSpotClear(x, z, hw + 1.5, hd + 1.5)) return false;

    const hC = cfg.groundHeightAt(x, z);
    const h1 = cfg.groundHeightAt(x - hw, z - hd);
    const h2 = cfg.groundHeightAt(x + hw, z - hd);
    const h3 = cfg.groundHeightAt(x - hw, z + hd);
    const h4 = cfg.groundHeightAt(x + hw, z + hd);
    const minY = Math.min(hC, h1, h2, h3, h4);
    const maxY = Math.max(hC, h1, h2, h3, h4);
    if (minY < -0.15 || maxY > 52 || maxY - minY > 9.5) return false;

    const baseY = maxY;
    const style = styleIdx % 4;
    const { buildingMat, glassTowerMat, warmStoneTowerMat, roofCapMat, beaconMat, goldBeaconMat } =
      cfg.towerMaterials;
    const towerMat = style === 1 ? glassTowerMat : style === 3 ? warmStoneTowerMat : buildingMat;
    const trimMat = style % 2 === 0 ? beaconMat : goldBeaconMat;

    setParentTransform(x, baseY, z, rotY);

    // Deep Podium Foundation (extends down below minY so hillside towers never float)
    const podiumBot = minY - 4.5 - baseY;
    const podiumTop = 7.0;
    const podiumH = podiumTop - podiumBot;
    pushPart(
      unitBox,
      roofCapMat,
      0,
      podiumBot + podiumH * 0.5,
      0,
      w + 3.0,
      podiumH,
      d + 3.0,
      0,
      0,
      0,
      !cfg.isSoftwareGl,
      true
    );

    const lowerH = h * 0.62;
    const upperH = h * 0.38;
    const upperRatio = style === 0 ? 0.76 : style === 1 ? 0.82 : 0.7;

    pushPart(unitBox, towerMat, 0, lowerH * 0.5, 0, w, lowerH, d, 0, 0, 0, !cfg.isSoftwareGl, true);
    pushPart(unitBox, trimMat, 0, lowerH, 0, w + 0.6, 0.7, d + 0.6);
    pushPart(
      unitBox,
      towerMat,
      0,
      lowerH + upperH * 0.5,
      0,
      w * upperRatio,
      upperH,
      d * upperRatio,
      0,
      style === 2 ? Math.PI / 4 : 0,
      0,
      !cfg.isSoftwareGl,
      true
    );
    pushPart(unitBox, roofCapMat, 0, h + 2.4, 0, w * upperRatio * 0.74, 4.8, d * upperRatio * 0.74);
    pushPart(unitBox, trimMat, 0, h + 0.4, 0, w * upperRatio * 0.78, 0.7, d * upperRatio * 0.78);

    if (h >= 85) {
      pushPart(unitBox, roofCapMat, 0, h + 12.5, 0, 1.15, 18 + (style % 3) * 6, 1.15);
    }

    recordPlacedBox(x, z, hw, hd);
    colliders.push({
      minX: x - hw,
      maxX: x + hw,
      minZ: z - hd,
      maxZ: z + hd,
      height: baseY + h,
    });
    return true;
  };

  // Helper: Build a Multi-Story Residential Apartment Complex with Lobby, Balconies & Penthouse
  const addApartment = (x: number, z: number, rotY: number, styleIdx: number) => {
    const floors = 3 + (styleIdx % 5); // 3 to 7 stories (12.5m - 27m)
    const floorH = 3.6;
    const h = floors * floorH + 1.4;
    const w = 14.5 + (styleIdx % 3) * 1.6;
    const d = 10.5 + (styleIdx % 2) * 1.4;
    const hw = Math.abs(Math.cos(rotY)) * (w * 0.5) + Math.abs(Math.sin(rotY)) * (d * 0.5);
    const hd = Math.abs(Math.sin(rotY)) * (w * 0.5) + Math.abs(Math.cos(rotY)) * (d * 0.5);
    if (!isSpotClear(x, z, hw + 1.6, hd + 2.2)) return false;

    const hC = cfg.groundHeightAt(x, z);
    const h1 = cfg.groundHeightAt(x - hw, z - hd);
    const h2 = cfg.groundHeightAt(x + hw, z - hd);
    const h3 = cfg.groundHeightAt(x - hw, z + hd);
    const h4 = cfg.groundHeightAt(x + hw, z + hd);
    const minY = Math.min(hC, h1, h2, h3, h4);
    const maxY = Math.max(hC, h1, h2, h3, h4);
    if (minY < -0.15 || maxY > 50 || maxY - minY > 4.2) return false;

    const baseY = maxY;
    setParentTransform(x, baseY, z, rotY);

    const wallMat = apartmentWallMats[styleIdx % apartmentWallMats.length];
    const awningMat = awningMats[styleIdx % awningMats.length];

    // Concrete Sidewalk Courtyard & Entry Pad (with foundation skirt for gentle slopes)
    const skirtBot = minY - 2.0 - baseY;
    const skirtH = 0.22 - skirtBot;
    pushPart(unitBox, concreteMat, 0, skirtBot + skirtH * 0.5, 0.9, w + 2.6, skirtH, d + 4.0, 0, 0, 0, false, true);
    pushPart(unitBox, darkAsphaltPadMat, 0, 0.05, d * 0.5 + 1.6, 3.8, 0.12, 3.2, 0, 0, 0, false, true);

    // Ground-Floor Masonry Lobby Plinth & Illuminated Glass Entrance + Canopy
    pushPart(unitBox, trimDarkMat, 0, 1.85, 0, w + 0.35, 3.7, d + 0.35, 0, 0, 0, !cfg.isSoftwareGl, true);
    pushPart(unitBox, shopWindowMat, 0, 1.75, d * 0.5 + 0.2, 4.4, 2.7, 0.2);
    pushPart(unitBox, awningMat, 0, 3.55, d * 0.5 + 1.1, 5.2, 0.22, 2.0);

    // Main Multi-Story Apartment Building Body
    pushPart(unitBox, wallMat, 0, h * 0.5, 0, w, h, d, 0, 0, 0, !cfg.isSoftwareGl, true);

    // Upper-Floor Lit Window Grids (front/back/sides) + Projecting Balconies
    for (let f = 1; f < floors; f++) {
      const fy = 2.0 + f * floorH;
      // Front & Back horizontal apartment window bands
      pushPart(unitBox, apartmentWindowMat, 0, fy + 0.5, d * 0.5 + 0.02, w * 0.8, 1.55, 0.16);
      pushPart(unitBox, apartmentWindowMat, 0, fy + 0.5, -d * 0.5 - 0.02, w * 0.76, 1.45, 0.16);
      // Side windows
      pushPart(unitBox, apartmentWindowMat, -w * 0.5 - 0.02, fy + 0.5, 0, 0.16, 1.45, d * 0.66);
      pushPart(unitBox, apartmentWindowMat, w * 0.5 + 0.02, fy + 0.5, 0, 0.16, 1.45, d * 0.66);

      // Projecting concrete balconies + dark steel guardrails on front facade
      for (const bx of [-w * 0.28, w * 0.28]) {
        pushPart(unitBox, trimLightMat, bx, fy - 0.5, d * 0.5 + 0.75, w * 0.3, 0.22, 1.55);
        pushPart(unitBox, steelMat, bx, fy + 0.05, d * 0.5 + 1.45, w * 0.29, 0.9, 0.12);
      }
    }

    // Rooftop Parapet Cap, Elevator Penthouse Bulkhead & HVAC Chiller
    pushPart(unitBox, trimDarkMat, 0, h + 0.3, 0, w + 0.6, 0.6, d + 0.6);
    pushPart(unitBox, wallMat, -w * 0.14, h + 1.9, -d * 0.1, w * 0.32, 2.8, d * 0.36);
    pushPart(unitBox, steelMat, w * 0.22, h + 1.1, d * 0.1, 2.6, 1.2, 2.2);

    recordPlacedBox(x, z, hw, hd);
    colliders.push({
      minX: x - hw,
      maxX: x + hw,
      minZ: z - hd,
      maxZ: z + hd,
      height: baseY + h + 1.5,
    });

    // Courtyard Shade Tree
    const sinR = Math.sin(rotY);
    const cosR = Math.cos(rotY);
    const tx = x + (-w * 0.46) * cosR + (d * 0.5 + 3.1) * sinR;
    const tz = z - (-w * 0.46) * sinR + (d * 0.5 + 3.1) * cosR;
    if (!isNearExpandedRoad(tx, tz, 2.2)) {
      treeCoords.push({ x: tx, y: cfg.groundHeightAt(tx, tz), z: tz, scale: 0.9 + rand() * 0.4, isPalm: false });
    }
    return true;
  };

  // Helper: Build Illuminated Fuel & EV Supercharger Station
  const addGasStation = (x: number, z: number, rotY: number) => {
    if (!isSpotClear(x, z, 14, 12)) return false;
    const baseY = cfg.groundHeightAt(x, z);
    setParentTransform(x, baseY, z, rotY);

    // Forecourt Asphalt Pad
    pushPart(unitBox, darkAsphaltPadMat, 0, 0.04, 0, 24, 0.18, 20, 0, 0, 0, false, true);

    // Kiosk Mini-Mart
    pushPart(unitBox, trimLightMat, 0, 2.1, -5.8, 14, 4.2, 6.5, 0, 0, 0, !cfg.isSoftwareGl, false);
    pushPart(unitBox, shopWindowMat, 0, 1.5, -2.5, 10.5, 2.4, 0.18);
    pushPart(unitBox, shopSignMats[1], 0, 4.3, -2.45, 7.5, 1.6, 0.24);

    // Fuel Canopy Roof + Emerald Neon Trim + 4 Columns
    pushPart(unitBox, fuelCanopyMat, 0, 5.4, 3.2, 18, 0.85, 9.5, 0, 0, 0, !cfg.isSoftwareGl, false);
    pushPart(unitBox, fuelStripeMat, 0, 5.45, 3.2, 18.2, 0.32, 9.7);

    for (const cx of [-6.5, 6.5]) {
      for (const cz of [0.4, 6.0]) {
        pushPart(unitBox, steelMat, cx, 2.6, cz, 0.45, 5.2, 0.45);
      }
    }

    // 3 Pump Islands
    for (const px of [-4.5, 0, 4.5]) {
      pushPart(unitBox, trimDarkMat, px, 0.95, 3.2, 1.1, 1.9, 0.7);
      pushPart(unitBox, fuelStripeMat, px, 1.65, 3.2, 0.95, 0.3, 0.74);
    }

    recordPlacedBox(x, z, 14, 12);
    const hw = Math.abs(Math.cos(rotY)) * 7 + Math.abs(Math.sin(rotY)) * 3.5;
    const hd = Math.abs(Math.sin(rotY)) * 7 + Math.abs(Math.cos(rotY)) * 3.5;
    const kx = x + Math.sin(rotY) * -5.8;
    const kz = z + Math.cos(rotY) * -5.8;
    colliders.push({
      minX: kx - hw,
      maxX: kx + hw,
      minZ: kz - hd,
      maxZ: kz + hd,
      height: baseY + 4.6,
    });
    return true;
  };

  // --------------------------------------------------------------------------
  // 1. Downtown & Midtown Roadside Shops along Avenues (0, ±110, ±300)
  // --------------------------------------------------------------------------
  let signCounter = 0;
  const shopRowSlots = [-240, -168, -68, -32, 32, 68, 168, 240];
  for (const sPos of shopRowSlots) {
    // Along Main N-S Highway (x = ±27m setback, facing road)
    if (Math.abs(sPos) > 25) {
      addShop(-27, sPos, Math.PI / 2, 16, 12, 1 + (signCounter % 3), signCounter++);
      addShop(27, sPos, -Math.PI / 2, 16, 12, 1 + (signCounter % 2), signCounter++);
    }
    // Along Main E-W Highway (z = ±27m setback)
    if (Math.abs(sPos) > 25) {
      addShop(sPos, -27, 0, 16, 12, 1 + (signCounter % 2), signCounter++);
      addShop(sPos, 27, Math.PI, 16, 12, 1 + (signCounter % 3), signCounter++);
    }
    // Along ±110m Avenues
    for (const ave of [-110, 110]) {
      const side = ave < 0 ? -1 : 1;
      addShop(ave + side * 23, sPos, side < 0 ? Math.PI / 2 : -Math.PI / 2, 14, 11, 1 + (signCounter % 2), signCounter++);
      addShop(sPos, ave + side * 23, side < 0 ? 0 : Math.PI, 14, 11, 1 + (signCounter % 2), signCounter++);
    }
  }

  // Sidewalk Boulevard Trees, Benches & Fire Hydrants along Central Avenues
  for (let d = -360; d <= 360; d += 32) {
    for (const ave of [-110, 0, 110]) {
      const roadHalf = ave === 0 ? 15 : 12;
      const sidewalkX = ave - roadHalf - 2.2;
      const sidewalkX2 = ave + roadHalf + 2.2;
      if (isSpotClear(sidewalkX, d, 1.5, 1.5)) {
        treeCoords.push({ x: sidewalkX, y: cfg.groundHeightAt(sidewalkX, d), z: d, scale: 0.9 + rand() * 0.3, isPalm: false });
        if (Math.abs(d) % 64 === 0) {
          benchCoords.push({ x: sidewalkX, y: cfg.groundHeightAt(sidewalkX, d), z: d + 6, rotY: Math.PI / 2 });
        }
      }
      if (isSpotClear(sidewalkX2, d, 1.5, 1.5)) {
        treeCoords.push({ x: sidewalkX2, y: cfg.groundHeightAt(sidewalkX2, d), z: d, scale: 0.9 + rand() * 0.3, isPalm: false });
        if (Math.abs(d) % 96 === 0) {
          hydrantCoords.push({ x: sidewalkX2 - 0.6, y: cfg.groundHeightAt(sidewalkX2, d), z: d + 5 });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2. Multi-Story Residential Apartments along ±300 & ±460 Urban Side Streets
  // --------------------------------------------------------------------------
  let aptStyle = 0;
  for (const off of [-300, 300, -460, 460]) {
    for (let d = -480; d <= 480; d += 38) {
      const setback = Math.abs(off) === 460 ? 22 : 25;
      addApartment(off - setback, d, Math.PI / 2, aptStyle++);
      addApartment(off + setback, d, -Math.PI / 2, aptStyle++);
      addApartment(d, off - setback, 0, aptStyle++);
      addApartment(d, off + setback, Math.PI, aptStyle++);
    }
  }

  // --------------------------------------------------------------------------
  // 3. Highway Side-Going Township Districts (Gas Stations, Shops & Apartments!)
  // --------------------------------------------------------------------------
  for (let idx = 0; idx < cfg.spurCoords.length; idx++) {
    const s = cfg.spurCoords[idx];

    // Along N-S Interstate Exit (z = s): Gas station at corner + shops near highway + apartments along side roads
    addGasStation(34, s - 28, -Math.PI / 2);
    addGasStation(-34, s + 28, Math.PI / 2);

    for (const sx of [-78, -54, 54, 78]) {
      addShop(sx, s - 22, 0, 15, 11, 1 + (signCounter % 2), signCounter++);
      addShop(sx, s + 22, Math.PI, 15, 11, 1, signCounter++);
    }
    for (const hx of [-290, -250, -210, -172, 172, 210, 250, 290]) {
      addApartment(hx, s - 23, 0, aptStyle++);
      addApartment(hx, s + 23, Math.PI, aptStyle++);
    }
    // Apartments on parallel frontage streets (x = ±110 around z = s)
    for (const fz of [s - 138, s - 96, s - 56, s + 56, s + 96, s + 138]) {
      addApartment(-134, fz, Math.PI / 2, aptStyle++);
      addApartment(-86, fz, -Math.PI / 2, aptStyle++);
      addApartment(86, fz, Math.PI / 2, aptStyle++);
      addApartment(134, fz, -Math.PI / 2, aptStyle++);
    }

    // Along E-W Interstate Exit (x = s): Gas station + shops + apartments
    addGasStation(s - 28, 34, Math.PI);
    addGasStation(s + 28, -34, 0);

    for (const sz of [-78, -54, 54, 78]) {
      addShop(s - 22, sz, Math.PI / 2, 15, 11, 1 + (signCounter % 2), signCounter++);
      addShop(s + 22, sz, -Math.PI / 2, 15, 11, 1, signCounter++);
    }
    for (const hz of [-290, -250, -210, -172, 172, 210, 250, 290]) {
      addApartment(s - 23, hz, Math.PI / 2, aptStyle++);
      addApartment(s + 23, hz, -Math.PI / 2, aptStyle++);
    }
    for (const fx of [s - 138, s - 96, s - 56, s + 56, s + 96, s + 138]) {
      addApartment(fx, -134, 0, aptStyle++);
      addApartment(fx, -86, Math.PI, aptStyle++);
      addApartment(fx, 86, 0, aptStyle++);
      addApartment(fx, 134, Math.PI, aptStyle++);
    }
  }

  // East Harbor & West Mesa Satellite Apartments & Shops
  for (const city of [
    { cx: 3200, cz: -2800 },
    { cx: -3400, cz: 2900 },
  ]) {
    addGasStation(city.cx + 125, city.cz - 30, -Math.PI / 2);
    for (const d of [-160, -125, -45, 45, 125, 160]) {
      addShop(city.cx + d, city.cz - 24, 0, 15, 11, 2, signCounter++);
      addApartment(city.cx + d, city.cz + 114, Math.PI, aptStyle++);
      addApartment(city.cx + d, city.cz - 114, 0, aptStyle++);
      addApartment(city.cx - 114, city.cz + d, Math.PI / 2, aptStyle++);
      addApartment(city.cx + 114, city.cz + d, -Math.PI / 2, aptStyle++);
    }
  }

  // Extra Roadside Gas Stations along Outer Ring Highways (r=2600 & r=6400)
  for (const [gx, gz, rot] of [
    [2565, 65, -Math.PI / 2],
    [-2565, -65, Math.PI / 2],
    [65, -2565, 0],
    [-65, 6365, Math.PI],
  ] as const) {
    addGasStation(gx, gz, rot);
  }

  // --------------------------------------------------------------------------
  // 3b. Infill Buildings & Skyscrapers Across Every Empty Zone in the World
  // --------------------------------------------------------------------------
  let towerStyle = 0;

  // A. Fill remaining open Midtown corners & outer ring inside Horizon GP Circuit (r <= 582m)
  const midtownMissingBlocks: Array<[number, number, number]> = [
    [-385, -385, 134],
    [385, -385, 142],
    [-385, 385, 128],
    [385, 385, 148],
    [-385, -55, 118],
    [-385, 55, 124],
    [-385, -270, 96],
    [-385, 270, 108],
    [385, -270, 112],
    [385, 270, 116],
  ];
  for (const [bx, bz, bh] of midtownMissingBlocks) {
    addSkyscraper(bx, bz, 0, 28, 28, bh, towerStyle++);
  }

  for (let gx = -560; gx <= 560; gx += 54) {
    for (let gz = -560; gz <= 560; gz += 54) {
      if (Math.hypot(gx, gz) > 582) continue;
      const ox = gx + (rand() - 0.5) * 10;
      const oz = gz + (rand() - 0.5) * 10;
      const roll = rand();
      if (roll < 0.58) {
        addSkyscraper(
          ox,
          oz,
          Math.floor(rand() * 4) * (Math.PI / 2),
          20 + rand() * 10,
          20 + rand() * 10,
          56 + rand() * 88,
          towerStyle++
        );
      } else {
        addApartment(ox, oz, Math.floor(rand() * 4) * (Math.PI / 2), aptStyle++);
      }
    }
  }

  // B. Horizon GP Circuit Outer Skyline Belt (aligned cleanly to 168m Outer Metro Street Grid, 655m <= r <= 1,350m)
  const metroBlockLots: ReadonlyArray<readonly [number, number, number]> = [
    [40, 40, Math.PI],
    [128, 40, Math.PI],
    [40, 128, 0],
    [128, 128, 0],
  ];
  for (let gx = -1344; gx < 1344; gx += OUTER_METRO_STEP) {
    for (let gz = -1344; gz < 1344; gz += OUTER_METRO_STEP) {
      for (let k = 0; k < metroBlockLots.length; k++) {
        const [lx, lz, rot] = metroBlockLots[k];
        const ox = gx + lx + (rand() - 0.5) * 8;
        const oz = gz + lz + (rand() - 0.5) * 8;
        const dist = Math.hypot(ox, oz);
        if (dist < 655 || dist > 1355) continue;
        const roll = rand();
        if (roll < 0.62) {
          addSkyscraper(
            ox,
            oz,
            rot,
            21 + rand() * 9,
            21 + rand() * 9,
            52 + rand() * 96,
            towerStyle++
          );
        } else if (roll < 0.9) {
          addApartment(ox, oz, rot, aptStyle++);
        } else {
          addShop(ox, oz, rot, 16, 12, 2, signCounter++);
        }
      }
    }
  }

  // C. Expanded Satellite City Skylines (aligned to East Harbor & West Mesa 170m blocks up to 780m)
  const satLotCenters = [-636, -554, -466, -384, -296, -214, -128, 128, 214, 296, 384, 466, 554, 636] as const;
  for (let cIdx = 0; cIdx < SATELLITE_CITIES.length; cIdx++) {
    const city = SATELLITE_CITIES[cIdx];
    for (let i = 0; i < satLotCenters.length; i++) {
      for (let j = 0; j < satLotCenters.length; j++) {
        const dx = satLotCenters[i];
        const dz = satLotCenters[j];
        const dist = Math.hypot(dx, dz);
        if (dist < 220 || dist > 780) continue;
        const px = city.cx + dx + (rand() - 0.5) * 6;
        const pz = city.cz + dz + (rand() - 0.5) * 6;
        const rot = Math.floor(rand() * 4) * (Math.PI / 2);
        if (rand() < 0.64) {
          addSkyscraper(
            px,
            pz,
            rot,
            20 + rand() * 9,
            20 + rand() * 9,
            48 + rand() * 92,
            towerStyle++
          );
        } else {
          addApartment(px, pz, rot, aptStyle++);
        }
      }
    }
  }

  // D. Coastal Loop (r=2475/2600/2725) & Continental Expressway (r=6260/6400/6540) Ring Frontage Skylines
  for (let deg = 0; deg < 360; deg += 4.2) {
    const a = (deg * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    for (const rad of [2432, 2536, 2664, 2770]) {
      const px = cos * rad + (rand() - 0.5) * 8;
      const pz = sin * rad + (rand() - 0.5) * 8;
      const rot = Math.atan2(-px, -pz);
      if (rand() < 0.66) {
        addSkyscraper(
          px,
          pz,
          rot,
          19 + rand() * 9,
          19 + rand() * 9,
          48 + rand() * 88,
          towerStyle++
        );
      } else {
        addApartment(px, pz, rot, aptStyle++);
      }
    }
  }

  for (let deg = 0; deg < 360; deg += 3.0) {
    const a = (deg * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    for (const rad of [6214, 6330, 6470, 6586]) {
      const px = cos * rad + (rand() - 0.5) * 10;
      const pz = sin * rad + (rand() - 0.5) * 10;
      const rot = Math.atan2(-px, -pz);
      if (rand() < 0.72) {
        addSkyscraper(
          px,
          pz,
          rot,
          21 + rand() * 9,
          21 + rand() * 9,
          46 + rand() * 82,
          towerStyle++
        );
      } else {
        addApartment(px, pz, rot, aptStyle++);
      }
    }
  }

  // E. Trans-Continental Interstate Corridors + Airport Connector Skyline Districts
  for (let d = 540; d <= 6240; d += 120) {
    for (const sign of [-1, 1]) {
      const coord = d * sign;
      for (const side of [-52, 52, -108, 108]) {
        if (rand() < 0.64) {
          addSkyscraper(
            side + (rand() - 0.5) * 10,
            coord + (rand() - 0.5) * 16,
            side < 0 ? Math.PI / 2 : -Math.PI / 2,
            22 + rand() * 9,
            22 + rand() * 9,
            46 + rand() * 84,
            towerStyle++
          );
        } else {
          addApartment(side, coord, side < 0 ? Math.PI / 2 : -Math.PI / 2, aptStyle++);
        }

        if (rand() < 0.64) {
          addSkyscraper(
            coord + (rand() - 0.5) * 16,
            side + (rand() - 0.5) * 10,
            side < 0 ? 0 : Math.PI,
            22 + rand() * 9,
            22 + rand() * 9,
            46 + rand() * 84,
            towerStyle++
          );
        } else {
          addApartment(coord, side, side < 0 ? 0 : Math.PI, aptStyle++);
        }
      }
    }
  }

  // Airport Connector & Proving Ground Corridor Buildings
  for (let x = -2100; x <= 1900; x += 105) {
    for (const off of [-52, 52]) {
      if (rand() < 0.68) {
        addSkyscraper(
          x + (rand() - 0.5) * 14,
          1450 + off,
          off < 0 ? 0 : Math.PI,
          20 + rand() * 9,
          20 + rand() * 9,
          42 + rand() * 72,
          towerStyle++
        );
      } else {
        addApartment(x, 1450 + off, off < 0 ? 0 : Math.PI, aptStyle++);
      }
    }
  }
  for (let z = 90; z <= 1850; z += 105) {
    for (const off of [-52, 52]) {
      if (rand() < 0.68) {
        addSkyscraper(
          -1450 + off,
          z + (rand() - 0.5) * 14,
          off < 0 ? Math.PI / 2 : -Math.PI / 2,
          20 + rand() * 9,
          20 + rand() * 9,
          42 + rand() * 72,
          towerStyle++
        );
      } else {
        addApartment(-1450 + off, z, off < 0 ? Math.PI / 2 : -Math.PI / 2, aptStyle++);
      }
    }
  }

  // F. Open Valley & Countryside Districts: Roadside Corner Lots on 240m Street Grid (1,365m .. 7,450m)
  for (let gx = -7200; gx < 7200; gx += VALLEY_ROAD_STEP) {
    for (let gz = -7200; gz < 7200; gz += VALLEY_ROAD_STEP) {
      const parity = (Math.abs(Math.round(gx / VALLEY_ROAD_STEP)) + Math.abs(Math.round(gz / VALLEY_ROAD_STEP))) & 1;
      const blockCorners: ReadonlyArray<readonly [number, number, number]> =
        parity === 0
          ? [
              [46, 46, Math.PI],
              [194, 194, 0],
            ]
          : [
              [194, 46, -Math.PI / 2],
              [46, 194, Math.PI / 2],
            ];
      for (let c = 0; c < blockCorners.length; c++) {
        const [ox, oz, rot] = blockCorners[c];
        const cx = gx + ox + (rand() - 0.5) * 10;
        const cz = gz + oz + (rand() - 0.5) * 10;
        const r = Math.hypot(cx, cz);
        if (r < 1370 || r > 7460) continue;
        const roll = rand();
        if (roll < 0.68) {
          addSkyscraper(
            cx,
            cz,
            rot,
            21 + rand() * 9,
            21 + rand() * 9,
            50 + rand() * 94,
            towerStyle++
          );
        } else {
          addApartment(cx, cz, rot, aptStyle++);
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 4. Highway Billboards, Pond Gazebos/Benches & Roadside Palm/Shade Trees
  // --------------------------------------------------------------------------
  const billboardSpots: Array<{ x: number; z: number; rotY: number; matIdx: number }> = [
    { x: -24, z: -480, rotY: Math.PI / 4, matIdx: 0 },
    { x: 24, z: 480, rotY: -Math.PI * 0.75, matIdx: 1 },
    { x: -24, z: -1200, rotY: Math.PI / 5, matIdx: 2 },
    { x: 24, z: 1200, rotY: -Math.PI * 0.8, matIdx: 0 },
    { x: 480, z: -24, rotY: -Math.PI / 4, matIdx: 3 },
    { x: -480, z: 24, rotY: Math.PI * 0.75, matIdx: 1 },
    { x: 1850, z: -24, rotY: -Math.PI / 5, matIdx: 2 },
    { x: -1850, z: 24, rotY: Math.PI * 0.8, matIdx: 0 },
    { x: 0, z: -2550, rotY: 0, matIdx: 2 },
  ];

  for (const bb of billboardSpots) {
    if (!isSpotClear(bb.x, bb.z, 3, 3)) continue;
    const baseY = cfg.groundHeightAt(bb.x, bb.z);
    setParentTransform(bb.x, baseY, bb.z, bb.rotY);
    pushPart(unitCyl, steelMat, 0, 4.75, 0, 0.75, 9.5, 0.75);
    pushPart(unitBox, trimDarkMat, 0, 10.6, 0, 13.6, 6.8, 0.5, 0, 0, 0, !cfg.isSoftwareGl, false);
    pushPart(unitBox, billboardMats[bb.matIdx % billboardMats.length], 0, 10.6, 0, 12.8, 6.2, 0.62);
    circleColliders.push({ x: bb.x, z: bb.z, radius: 0.65, height: baseY + 11 });
  }

  // Emit all batched architectural InstancedMeshes (~45 draw calls instead of ~16,000)
  for (const b of buckets.values()) {
    const inst = new THREE.InstancedMesh(b.geo, b.mat, b.matrices.length);
    inst.castShadow = b.castShadow;
    inst.receiveShadow = b.receiveShadow;
    for (let i = 0; i < b.matrices.length; i++) {
      inst.setMatrixAt(i, b.matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // Park Benches & Palm Trees around the Urban Ponds
  for (let pIdx = 0; pIdx < 3; pIdx++) {
    const pond = cfg.ponds[pIdx];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.35;
      const px = pond.x + Math.cos(a) * (pond.rx + 12);
      const pz = pond.z + Math.sin(a) * (pond.rz + 12);
      if (isSpotClear(px, pz, 1.5, 1.5)) {
        treeCoords.push({ x: px, y: cfg.groundHeightAt(px, pz), z: pz, scale: 1.05 + rand() * 0.3, isPalm: true });
      }
      if (i % 2 === 0) {
        const bx = pond.x + Math.cos(a + 0.15) * (pond.rx + 7);
        const bz = pond.z + Math.sin(a + 0.15) * (pond.rz + 7);
        benchCoords.push({ x: bx, y: cfg.groundHeightAt(bx, bz), z: bz, rotY: Math.atan2(pond.x - bx, pond.z - bz) });
      }
    }
  }

  // Highway Roadside Shade Trees along the Interstates (from z = ±450 to ±5200)
  for (let d = 520; d <= 5200; d += 120) {
    for (const sign of [-1, 1]) {
      const zPos = d * sign;
      for (const side of [-25, 25]) {
        if (isSpotClear(side, zPos, 2.5, 2.5)) {
          treeCoords.push({ x: side, y: cfg.groundHeightAt(side, zPos), z: zPos, scale: 1.1 + rand() * 0.5, isPalm: d > 2200 });
        }
        if (isSpotClear(zPos, side, 2.5, 2.5)) {
          treeCoords.push({ x: zPos, y: cfg.groundHeightAt(zPos, side), z: side, scale: 1.1 + rand() * 0.5, isPalm: d > 2200 });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 5. Instanced Shade Trees, Palms, Park Benches & Fire Hydrants
  // --------------------------------------------------------------------------
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  const roundTrees = treeCoords.filter((t) => !t.isPalm);
  if (roundTrees.length > 0) {
    const tInst = new THREE.InstancedMesh(unitCyl, trunkMat, roundTrees.length);
    const cInst = new THREE.InstancedMesh(treeCanopyGeo, leafMat, roundTrees.length * 3);
    cInst.castShadow = !cfg.isSoftwareGl;
    cInst.receiveShadow = true;
    for (let i = 0; i < roundTrees.length; i++) {
      const t = roundTrees[i];
      dummy.position.set(t.x, t.y + 1.25 * t.scale, t.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(0.46 * t.scale, 3.4 * t.scale, 0.46 * t.scale);
      dummy.updateMatrix();
      tInst.setMatrixAt(i, dummy.matrix);

      // Primary lush crown + 2 organic offset clusters
      dummy.position.set(t.x, t.y + 4.1 * t.scale, t.z);
      dummy.scale.set(2.15 * t.scale, 2.25 * t.scale, 2.15 * t.scale);
      dummy.updateMatrix();
      cInst.setMatrixAt(i * 3, dummy.matrix);
      tint.setHSL(0.28 + (rand() - 0.5) * 0.05, 0.48 + rand() * 0.14, 0.27 + rand() * 0.1);
      cInst.setColorAt(i * 3, tint);

      dummy.position.set(t.x + 1.05 * t.scale, t.y + 3.45 * t.scale, t.z + 0.65 * t.scale);
      dummy.scale.set(1.45 * t.scale, 1.55 * t.scale, 1.45 * t.scale);
      dummy.updateMatrix();
      cInst.setMatrixAt(i * 3 + 1, dummy.matrix);
      tint.offsetHSL(0.01, 0, 0.03);
      cInst.setColorAt(i * 3 + 1, tint);

      dummy.position.set(t.x - 0.95 * t.scale, t.y + 3.55 * t.scale, t.z - 0.75 * t.scale);
      dummy.scale.set(1.5 * t.scale, 1.55 * t.scale, 1.5 * t.scale);
      dummy.updateMatrix();
      cInst.setMatrixAt(i * 3 + 2, dummy.matrix);
      tint.offsetHSL(-0.01, 0, -0.02);
      cInst.setColorAt(i * 3 + 2, tint);

      circleColliders.push({ x: t.x, z: t.z, radius: 0.46 * t.scale, height: t.y + 5.5 * t.scale });
    }
    tInst.instanceMatrix.needsUpdate = true;
    cInst.instanceMatrix.needsUpdate = true;
    if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
    tInst.computeBoundingSphere();
    cInst.computeBoundingSphere();
    group.add(tInst, cInst);
  }

  const palmTrees = treeCoords.filter((t) => t.isPalm);
  if (palmTrees.length > 0) {
    const ptInst = new THREE.InstancedMesh(unitCyl, trunkMat, palmTrees.length);
    const pcInst = new THREE.InstancedMesh(palmFrondGeo, leafMat, palmTrees.length);
    for (let i = 0; i < palmTrees.length; i++) {
      const t = palmTrees[i];
      dummy.position.set(t.x, t.y + 3.2 * t.scale, t.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0.06);
      dummy.scale.set(0.36 * t.scale, 6.6 * t.scale, 0.36 * t.scale);
      dummy.updateMatrix();
      ptInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x + 0.2, t.y + 6.4 * t.scale, t.z);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      pcInst.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.27, 0.54, 0.32 + rand() * 0.08);
      pcInst.setColorAt(i, tint);

      circleColliders.push({ x: t.x, z: t.z, radius: 0.42 * t.scale, height: t.y + 7.2 * t.scale });
    }
    ptInst.instanceMatrix.needsUpdate = true;
    pcInst.instanceMatrix.needsUpdate = true;
    if (pcInst.instanceColor) pcInst.instanceColor.needsUpdate = true;
    ptInst.computeBoundingSphere();
    pcInst.computeBoundingSphere();
    group.add(ptInst, pcInst);
  }

  if (benchCoords.length > 0) {
    const bInst = new THREE.InstancedMesh(unitBox, benchMat, benchCoords.length);
    for (let i = 0; i < benchCoords.length; i++) {
      const b = benchCoords[i];
      dummy.position.set(b.x, b.y + 0.45, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(2.1, 0.5, 0.72);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
      circleColliders.push({ x: b.x, z: b.z, radius: 0.9, height: b.y + 1.0 });
    }
    bInst.instanceMatrix.needsUpdate = true;
    bInst.computeBoundingSphere();
    group.add(bInst);
  }

  if (hydrantCoords.length > 0) {
    const hInst = new THREE.InstancedMesh(unitCyl, hydrantMat, hydrantCoords.length);
    const hcInst = new THREE.InstancedMesh(hydrantCapGeo, hydrantMat, hydrantCoords.length);
    for (let i = 0; i < hydrantCoords.length; i++) {
      const h = hydrantCoords[i];
      dummy.position.set(h.x, h.y + 0.42, h.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.32, 0.85, 0.32);
      dummy.updateMatrix();
      hInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(h.x, h.y + 0.86, h.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hcInst.setMatrixAt(i, dummy.matrix);
      circleColliders.push({ x: h.x, z: h.z, radius: 0.36, height: h.y + 1.1 });
    }
    hInst.instanceMatrix.needsUpdate = true;
    hcInst.instanceMatrix.needsUpdate = true;
    hInst.computeBoundingSphere();
    hcInst.computeBoundingSphere();
    group.add(hInst, hcInst);
  }

  // --------------------------------------------------------------------------
  // 6. Animated Open-World Wind Turbines on Rolling Valley Hills
  // --------------------------------------------------------------------------
  const turbineRotors: THREE.Group[] = [];
  const turbineCoords: Array<[number, number]> = [
    [-920, -680],
    [-1120, -820],
    [-1320, -640],
    [1950, 920],
    [2080, 1280],
    [1860, 680],
    [-2150, 2050],
    [1950, -1850],
  ];

  for (const [wx, wz] of turbineCoords) {
    const baseY = cfg.groundHeightAt(wx, wz);
    const tGroup = new THREE.Group();
    tGroup.position.set(wx, baseY, wz);
    tGroup.rotation.y = Math.atan2(-wx, -wz);

    const tower = new THREE.Mesh(unitCyl, turbineMat);
    tower.scale.set(1.6, 46, 1.6);
    tower.position.y = 23;
    const nacelle = new THREE.Mesh(unitBox, turbineMat);
    nacelle.scale.set(2.4, 2.4, 5.2);
    nacelle.position.set(0, 46, 0);
    tGroup.add(tower, nacelle);

    const rotor = new THREE.Group();
    rotor.position.set(0, 46, 2.8);
    for (let b = 0; b < 3; b++) {
      const bladeWrap = new THREE.Group();
      bladeWrap.rotation.z = (b * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(unitBox, turbineMat);
      blade.scale.set(0.95, 19, 0.25);
      blade.position.y = 9.5;
      bladeWrap.add(blade);
      rotor.add(bladeWrap);
    }
    tGroup.add(rotor);
    turbineRotors.push(rotor);
    group.add(tGroup);
    circleColliders.push({ x: wx, z: wz, radius: 1.25, height: baseY + 48 });
  }

  return {
    group,
    hasBuildingAt: (x: number, z: number, pad = 4) => hasBuildingOverlap(x, z, pad, pad, 0),
    update: (dt: number) => {
      for (let i = 0; i < turbineRotors.length; i++) {
        turbineRotors[i].rotation.z += dt * (1.1 + (i % 3) * 0.18);
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
