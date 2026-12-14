import * as THREE from 'three';

export interface WorldBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export interface WorldCircleCollider {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface CrusherObstacle {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  plateBottomY: number;
  plateTopY: number;
  isDescending: boolean;
}

export interface JumpRamp {
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  heading: number;
  theme?: 'urban' | 'proving' | 'snow';
}

export interface WorldPond {
  name: string;
  x: number;
  z: number;
  rx: number;
  rz: number;
  depth: number;
}

export type SignalColor = 'green' | 'yellow' | 'red';
export type SurfaceKind = 'road' | 'offroad' | 'snow' | 'water' | 'grass';

export const WORLD_RADIUS = 12000;
export const WATER_LEVEL = -0.35;
export const MAIN_HIGHWAY_WIDTH = 30;
export const AVENUE_WIDTH = 24;
export const SIDE_STREET_WIDTH = 16;
export const AVENUE_OFFSETS = [-300, -110, 0, 110, 300] as const;
export const SUBURBAN_OFFSETS = [-460, 460] as const;
export const HIGHWAY_SPUR_COORDS = [-3400, -2100, -1450, -960, 960, 1450, 2100, 3400] as const;
export const SIGNAL_COORDS = [-110, 0, 110] as const;
export const MIDTOWN_PERIMETER_OFFSET = 540;
export const OUTER_METRO_STEP = 168;
export const OUTER_METRO_RING_R = 980;
export const VALLEY_ROAD_STEP = 240;
export const SATELLITE_CITIES = [
  { name: 'East Harbor City', cx: 3200, cz: -2800 },
  { name: 'West Mesa City', cx: -3400, cz: 2900 },
] as const;
export const SATELLITE_GRID_OFFSETS = [-680, -510, -340, -170, -85, 0, 85, 170, 340, 510, 680] as const;

export function isActiveValleyRoadLine(coord: number): boolean {
  if (coord === 0 || Math.abs(coord) > 7200) return false;
  if (Math.abs(Math.abs(coord) - 1450) < 95) return false;
  for (let i = 0; i < HIGHWAY_SPUR_COORDS.length; i++) {
    if (Math.abs(coord - HIGHWAY_SPUR_COORDS[i]) < 95) return false;
  }
  return true;
}

export function isNearExpandedRoad(x: number, z: number, pad: number): boolean {
  const r = Math.hypot(x, z);
  if (r > 7600) return false;
  if (z < -6360 && Math.abs(x) < 280) return false;
  if (x > -1918 && x < -762 && z > 882 && z < 1778) return false;
  if (x > 922 && x < 1778 && z > 822 && z < 1678) return false;
  if (x > -290 && x < -120 && z > 14 && z < 100) return false;
  if (Math.hypot(x - 520, z) < 134) return false;

  // 1. Midtown Perimeter Loop (±540m clipped inside Horizon GP Circuit)
  if (Math.abs(z) <= 325 && Math.abs(Math.abs(x) - MIDTOWN_PERIMETER_OFFSET) < 8 + pad) return true;
  if (Math.abs(x) <= 325 && Math.abs(Math.abs(z) - MIDTOWN_PERIMETER_OFFSET) < 8 + pad) return true;

  // 2. Outer Metropolis Grid (640m..1375m, 168m spacing + 980m Ring Boulevard)
  if (r >= 635 && r <= 1375) {
    const mx = Math.round(x / OUTER_METRO_STEP) * OUTER_METRO_STEP;
    if (mx !== 0 && Math.abs(mx) <= 1344 && Math.abs(x - mx) < 8 + pad) return true;
    const mz = Math.round(z / OUTER_METRO_STEP) * OUTER_METRO_STEP;
    if (mz !== 0 && Math.abs(mz) <= 1344 && Math.abs(z - mz) < 8 + pad) return true;
    if (Math.abs(r - OUTER_METRO_RING_R) < 9.5 + pad) return true;
  }

  // 3. Expanded Satellite City Grids & Connector Highways
  for (let i = 0; i < SATELLITE_CITIES.length; i++) {
    const city = SATELLITE_CITIES[i];
    if (Math.hypot(x - city.cx, z - city.cz) <= 795 + pad) {
      for (let j = 0; j < SATELLITE_GRID_OFFSETS.length; j++) {
        const d = SATELLITE_GRID_OFFSETS[j];
        if (Math.abs(x - (city.cx + d)) < 9 + pad || Math.abs(z - (city.cz + d)) < 9 + pad) {
          return true;
        }
      }
    }
  }
  // East Harbor & West Mesa Interstate Connector Highways
  if (z >= -2810 - pad && z <= 10 + pad && Math.abs(x - 3200) < 11 + pad) return true;
  if (x >= -10 - pad && x <= 3210 + pad && Math.abs(z + 2800) < 11 + pad) return true;
  if (z >= -10 - pad && z <= 2910 + pad && Math.abs(x + 3400) < 11 + pad) return true;
  if (x >= -3410 - pad && x <= 10 + pad && Math.abs(z - 2900) < 11 + pad) return true;

  // 4. Coastal Loop (2600m) & Continental Expressway (6400m) Parallel Frontage Ring Roads + Cross Spurs
  if (Math.abs(r - 2475) < 8 + pad || Math.abs(r - 2725) < 8 + pad) return true;
  if (Math.abs(r - 6260) < 8 + pad || Math.abs(r - 6540) < 8 + pad) return true;
  if ((r >= 2465 && r <= 2735) || (r >= 6250 && r <= 6550)) {
    const ang = Math.atan2(z, x);
    const step = Math.PI / 12; // every 15 deg
    const nearestAng = Math.round(ang / step) * step;
    const arcDist = Math.abs(ang - nearestAng) * r;
    if (arcDist < 7.5 + pad) return true;
  }

  // 5. Four 45-degree Diagonal Radial Expressways (635m .. 6550m)
  if (r >= 635 && r <= 6555) {
    const d1 = Math.abs(x - z) * Math.SQRT1_2;
    const d2 = Math.abs(x + z) * Math.SQRT1_2;
    if (d1 < 10.5 + pad || d2 < 10.5 + pad) return true;
  }

  // 6. Open Valley Street Grid (240m blocks across 1365m .. 7450m, outside Satellite Cities)
  if (r >= 1365 && r <= 7480) {
    let inSatellite = false;
    for (let i = 0; i < SATELLITE_CITIES.length; i++) {
      if (Math.hypot(x - SATELLITE_CITIES[i].cx, z - SATELLITE_CITIES[i].cz) < 775) {
        inSatellite = true;
        break;
      }
    }
    if (!inSatellite) {
      const vx = Math.round(x / VALLEY_ROAD_STEP) * VALLEY_ROAD_STEP;
      if (isActiveValleyRoadLine(vx) && Math.abs(x - vx) < 8 + pad) return true;
      const vz = Math.round(z / VALLEY_ROAD_STEP) * VALLEY_ROAD_STEP;
      if (isActiveValleyRoadLine(vz) && Math.abs(z - vz) < 8 + pad) return true;
    }
  }

  return false;
}

export const AIRPORT_CENTER = { x: -1350, z: 1350 } as const;
export const PROVING_GROUND_CENTER = { x: 1350, z: 1250 } as const;
export const SPIRE_PARK_CENTER = { x: -205, z: 56.5 } as const;
export const SPIRE_PARK_BOUNDS = {
  minX: -284,
  maxX: -126,
  minZ: 19,
  maxZ: 94,
} as const;
export const SNOW_PARK_CENTER = { x: 0, z: -8660, y: 92 } as const;
export const MOUNTAIN_ROAD_Z_START = -6400;
export const MOUNTAIN_ROAD_Z_END = -8660;

export function mountainRoadHeightAtZ(z: number): number {
  if (z >= -6450) return 0;
  if (z <= -8400) return SNOW_PARK_CENTER.y;
  const t = THREE.MathUtils.smoothstep(-z, 6450, 8400);
  return t * SNOW_PARK_CENTER.y;
}

export function getIntersectionSignal(
  ix: number,
  iz: number,
  timeSec: number
): { ns: SignalColor; ew: SignalColor } {
  const cycle = 24;
  const phaseOffset = ((Math.abs(ix) + Math.abs(iz)) / 110) * 4.5;
  const t = (timeSec + phaseOffset) % cycle;
  if (t < 9.5) return { ns: 'green', ew: 'red' };
  if (t < 11.5) return { ns: 'yellow', ew: 'red' };
  if (t < 12.2) return { ns: 'red', ew: 'red' };
  if (t < 21.5) return { ns: 'red', ew: 'green' };
  if (t < 23.5) return { ns: 'red', ew: 'yellow' };
  return { ns: 'red', ew: 'red' };
}

export const PONDS: WorldPond[] = [
  { name: 'Reflection Pond', x: -205, z: 205, rx: 58, rz: 44, depth: 2.3 },
  { name: 'Emerald Lily Pond', x: 205, z: -205, rx: 62, rz: 46, depth: 2.4 },
  { name: 'Motorsport Basin Pond', x: 760, z: -260, rx: 95, rz: 70, depth: 2.8 },
  { name: 'Canyon Oasis Lake', x: -1450, z: -1150, rx: 280, rz: 210, depth: 4.5 },
  { name: 'Pinewood Mirror Lake', x: 2800, z: 2100, rx: 360, rz: 250, depth: 5.2 },
  { name: 'Frostpeak Glacier Tarn', x: -3600, z: 2400, rx: 430, rz: 310, depth: 6.0 },
  { name: 'Sunset Bay Lagoon', x: 4600, z: -3200, rx: 490, rz: 360, depth: 6.4 },
  { name: 'Highlands Reservoir', x: -5800, z: -4200, rx: 520, rz: 390, depth: 6.8 },
];

export const JUMP_RAMPS: JumpRamp[] = [
  // Downtown & Circuit Stunt Ramps
  { x: 0, z: -165, width: 14, length: 24, height: 4.5, heading: 0, theme: 'urban' },
  { x: 0, z: 165, width: 14, length: 24, height: 4.5, heading: Math.PI, theme: 'urban' },
  { x: 520, z: 45, width: 14, length: 28, height: 5.5, heading: Math.PI / 2, theme: 'urban' },
  { x: -420, z: -40, width: 14, length: 28, height: 5.5, heading: -Math.PI / 2, theme: 'urban' },
  { x: 380, z: -410, width: 12, length: 24, height: 5.2, heading: 0.45, theme: 'urban' },
  { x: -380, z: 410, width: 12, length: 24, height: 5.2, heading: -2.4, theme: 'urban' },
  { x: 0, z: -1650, width: 18, length: 32, height: 6.5, heading: 0, theme: 'urban' },
  { x: 1650, z: 0, width: 18, length: 32, height: 6.5, heading: -Math.PI / 2, theme: 'urban' },
  // Apex Proving Ground Park Mega & Testing Ramps
  { x: 1525, z: 1170, width: 18, length: 34, height: 8.8, heading: 0, theme: 'proving' },
  { x: 1525, z: 1320, width: 16, length: 28, height: 6.2, heading: Math.PI, theme: 'proving' },
  { x: 1435, z: 1245, width: 15, length: 26, height: 5.8, heading: -Math.PI / 2, theme: 'proving' },
  { x: 1350, z: 1425, width: 16, length: 28, height: 6.8, heading: Math.PI / 2, theme: 'proving' },
  // Spire Off-Road & Obstacle Park Stunt Ramps (East Wing facing Iron Lattice Spire)
  { x: -159, z: 36, width: 12, length: 20, height: 4.4, heading: Math.PI, theme: 'proving' },
  { x: -159, z: 76, width: 12, length: 20, height: 4.4, heading: 0, theme: 'proving' },
  { x: -138, z: 74, width: 10, length: 18, height: 3.6, heading: 0.45, theme: 'proving' },
  // Frostpeak Snow Park Big-Air Snow Ramps (sitting on y=92m plateau)
  { x: 0, z: -8740, width: 18, length: 30, height: 6.5, heading: 0, theme: 'snow' },
  { x: 68, z: -8610, width: 16, length: 26, height: 5.6, heading: Math.PI, theme: 'snow' },
  { x: -55, z: -8570, width: 15, length: 24, height: 5.0, heading: -0.35, theme: 'snow' },
];

export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // 1. Pond Basins
  let pondCarve = 0;
  for (const pond of PONDS) {
    const nx = (x - pond.x) / pond.rx;
    const nz = (z - pond.z) / pond.rz;
    const d2 = nx * nx + nz * nz;
    if (d2 < 1.85) {
      const t = 1 - THREE.MathUtils.smoothstep(Math.sqrt(d2), 0.15, 1.32);
      pondCarve = Math.max(pondCarve, t * (pond.depth + 0.65));
    }
  }

  // 2. Proving Ground Off-Road Moguls & Mud Bumps (northwest quadrant of Proving Ground)
  let offroadBump = 0;
  if (x > 1045 && x < 1285 && z > 965 && z < 1195) {
    const bx = Math.min((x - 1045) / 18, (1285 - x) / 18, 1);
    const bz = Math.min((z - 965) / 18, (1195 - z) / 18, 1);
    const fade = Math.max(0, Math.min(bx, bz));
    offroadBump =
      fade *
      (0.85 * Math.sin((x - 1045) * 0.13) * Math.cos((z - 965) * 0.13) +
        0.65 +
        0.38 * Math.sin((x + z) * 0.25));
  }

  // 2b. Spire Off-Road & Obstacle Park (x: -284..-126, z: 19..94 — directly across from Iron Lattice Spire!)
  if (x > -283 && x < -169 && z > 20 && z < 93) {
    // West Wing: Off-Road Dirt Moguls, Articulation Whoops & Summit Mud Hillock
    if (x < -218 && z > 22 && z < 91) {
      const bx = Math.min((x - -282) / 9, (-218 - x) / 8, 1);
      const bz = Math.min((z - 22) / 9, (91 - z) / 9, 1);
      const westGateClear =
        x < -268 && z > 49 && z < 64
          ? THREE.MathUtils.smoothstep(Math.abs(z - 56.5), 3.5, 9)
          : 1;
      const fade = Math.max(0, Math.min(bx, bz)) * westGateClear;

      // Mud Splash Pit basin (x: -275..-243, z: 72..87)
      const pitDist = Math.max(
        Math.abs(x - -259) / 15,
        Math.abs(z - 79.5) / 7
      );
      if (pitDist < 1) {
        const pitDepth = (1 - THREE.MathUtils.smoothstep(pitDist, 0.55, 1)) * 0.34;
        offroadBump = Math.max(offroadBump, 0) - pitDepth;
      } else {
        const moguls =
          0.62 * Math.sin((x + 282) * 0.24) * Math.cos((z - 22) * 0.22) +
          0.52 +
          0.32 * Math.sin((x - z) * 0.36);
        const hillD2 = ((x - -250) / 15) ** 2 + ((z - 37) / 11) ** 2;
        const mudSummit = hillD2 < 1.3 ? (1 - THREE.MathUtils.smoothstep(Math.sqrt(hillD2), 0.1, 1.12)) * 2.15 : 0;
        offroadBump = Math.max(offroadBump, fade * moguls + mudSummit);
      }
    }

    // Center Wing Lane A: Timber Log Articulation Rollers (x: -214..-196, z: 38..55)
    if (x > -214 && x < -196 && z > 37.5 && z < 55.5) {
      const edgeX = Math.min((x - -214) / 1.5, (-196 - x) / 1.5, 1);
      let logH = 0;
      for (const lz of [40, 43.2, 46.4, 49.6, 52.8]) {
        const d = Math.abs(z - lz);
        if (d < 1.15) {
          logH = Math.max(logH, Math.cos((d / 1.15) * (Math.PI * 0.5)) * 0.44);
        }
      }
      offroadBump = Math.max(offroadBump, edgeX * logH);
    }

    // Center Wing Lane B: Stepped Rock-Crawl Garden (x: -192..-174, z: 37.5..56.5)
    if (x > -192 && x < -174 && z > 37.5 && z < 56.5) {
      const edgeX = Math.min((x - -192) / 1.8, (-174 - x) / 1.8, 1);
      const relZ = z - 38;
      let rockH = 0;
      if (relZ > 0 && relZ < 18) {
        const rampUp = THREE.MathUtils.smoothstep(relZ, 0, 3.2);
        const rampDown = 1 - THREE.MathUtils.smoothstep(relZ, 14.8, 18);
        const tierWave =
          0.55 +
          0.32 * Math.sin(relZ * 0.72) +
          0.18 * Math.cos((x + 183) * 0.65);
        rockH = rampUp * rampDown * tierWave;
      }
      offroadBump = Math.max(offroadBump, edgeX * rockH);
    }
  }

  // 3. Level Road Corridors, Airport Tarmac, Proving Ground, Cities
  const inCentralMetro = Math.abs(x) < 540 && Math.abs(z) < 540;
  const inMainInterstate = (Math.abs(x) < 120 && z > -6450) || Math.abs(z) < 120;
  const inMetroAvenue =
    (Math.abs(x) < 420 && Math.abs(z) < 700) || (Math.abs(z) < 420 && Math.abs(x) < 700);
  const inCircuitBand = Math.abs(r - 620) < 115;
  const inInnerRing = Math.abs(r - 2600) < 115;
  const inOuterRing = Math.abs(r - 6400) < 115;
  const inDriftYard = Math.hypot(x - 520, z) < 175;
  const inEastCity = Math.hypot(x - 3200, z + 2800) < 350;
  const inWestCity = Math.hypot(x + 3400, z - 2900) < 350;
  const inAirport = x > -1920 && x < -760 && z > 880 && z < 1780;
  const inProvingGround = x > 920 && x < 1780 && z > 820 && z < 1680;
  const inAirportConnector = Math.abs(z - 1450) < 85 && x > -1920 && x < 1780;
  const inAirportNSLink = Math.abs(x + 1450) < 85 && z > -20 && z < 1780;

  let inSpurTownship = false;
  for (const s of HIGHWAY_SPUR_COORDS) {
    if ((Math.abs(x) < 430 && Math.abs(z - s) < 235) || (Math.abs(z) < 430 && Math.abs(x - s) < 235)) {
      inSpurTownship = true;
      break;
    }
  }

  const onFlatZone =
    inCentralMetro ||
    inMainInterstate ||
    inMetroAvenue ||
    inSpurTownship ||
    inCircuitBand ||
    inInnerRing ||
    inOuterRing ||
    inDriftYard ||
    inEastCity ||
    inWestCity ||
    inAirport ||
    inProvingGround ||
    inAirportConnector ||
    inAirportNSLink;

  let flatFactor = 1;
  if (onFlatZone) {
    flatFactor = 0;
  } else if (pondCarve > 0.05) {
    flatFactor = 0.08;
  } else {
    const distFromAxes = Math.min(z > -6450 ? Math.abs(x) - 120 : Infinity, Math.abs(z) - 120);
    const distFromMetro = Math.min(
      Math.max(Math.abs(x) - 420, Math.abs(z) - 700),
      Math.max(Math.abs(z) - 420, Math.abs(x) - 700),
      Math.max(Math.abs(x) - 540, Math.abs(z) - 540)
    );
    const distFromCirc = Math.abs(r - 620) - 115;
    const distFromInner = Math.abs(r - 2600) - 115;
    const distFromOuter = Math.abs(r - 6400) - 115;
    const distFromDrift = Math.hypot(x - 520, z) - 175;
    const distFromEast = Math.hypot(x - 3200, z + 2800) - 350;
    const distFromWest = Math.hypot(x + 3400, z - 2900) - 350;
    const distFromAirport = Math.max(-1920 - x, x - (-760), 880 - z, z - 1780);
    const distFromProving = Math.max(920 - x, x - 1780, 820 - z, z - 1680);
    const distFromConnector = Math.max(Math.abs(z - 1450) - 85, -1920 - x, x - 1780);
    const distFromAirportNS = Math.max(Math.abs(x + 1450) - 85, -20 - z, z - 1780);

    let minSpurDist = Infinity;
    for (const s of HIGHWAY_SPUR_COORDS) {
      const dNS = Math.max(Math.abs(x) - 430, Math.abs(z - s) - 235);
      const dEW = Math.max(Math.abs(z) - 430, Math.abs(x - s) - 235);
      minSpurDist = Math.min(minSpurDist, dNS, dEW);
    }
    const minDist = Math.max(
      0,
      Math.min(
        distFromAxes,
        distFromMetro,
        distFromCirc,
        distFromInner,
        distFromOuter,
        distFromDrift,
        distFromEast,
        distFromWest,
        distFromAirport,
        distFromProving,
        distFromConnector,
        distFromAirportNS,
        minSpurDist
      )
    );
    flatFactor = THREE.MathUtils.smoothstep(minDist, 0, 220);
  }

  // 4. Continental Hills & Frostpeak Mountain Belt
  const valleyWaves =
    Math.sin(x * 0.0022) * Math.cos(z * 0.0022) * 24 +
    Math.sin(x * 0.0065 + 1.3) * Math.sin(z * 0.0058) * 11 +
    Math.cos(x * 0.015 - z * 0.013) * 4.2;

  const angle = Math.atan2(z, x);
  const mountainBelt =
    THREE.MathUtils.smoothstep(r, 6700, 8200) *
    (1 - THREE.MathUtils.smoothstep(r, 9800, 11100));
  const peaks =
    mountainBelt *
    (118 +
      Math.sin(angle * 7 + r * 0.001) * 55 +
      Math.cos(angle * 13 - 0.8) * 32 +
      Math.abs(Math.sin(x * 0.004 + z * 0.003)) * 45);

  const coastDrop = THREE.MathUtils.smoothstep(r, 11050, 12100) * 6.5;

  let terrainH = Math.max(0, (valleyWaves + 10) * flatFactor + peaks * flatFactor) - pondCarve - coastDrop;

  // 5. Mountain Ascent Highway (x=0, z=-6400..-8400) & Frostpeak Snow Park Plateau (z=-8400..-8920)
  if (z < -6380 && z > -9120) {
    const inPlateauZ = z <= -8380 && z >= -8920;
    const corridorDist = inPlateauZ
      ? Math.max(0, Math.abs(x) - 225, z < -8900 ? -8900 - z : 0)
      : Math.max(0, Math.abs(x) - 34);
    if (corridorDist < 190) {
      const targetRoadY = mountainRoadHeightAtZ(z);
      const passBlend = 1 - THREE.MathUtils.smoothstep(corridorDist, 0, 190);
      terrainH = THREE.MathUtils.lerp(terrainH, targetRoadY, passBlend);
    }
  }

  return terrainH + offroadBump;
}

export function surfaceHeightAt(
  x: number,
  z: number
): {
  height: number;
  onRamp: boolean;
  rampSlopePitch: number;
  inWater: boolean;
  waterKind: 'none' | 'water' | 'mud';
  waterSurfaceY: number;
} {
  const baseH = groundHeightAt(x, z);

  for (const ramp of JUMP_RAMPS) {
    const dx = x - ramp.x;
    const dz = z - ramp.z;
    const cos = Math.cos(-ramp.heading);
    const sin = Math.sin(-ramp.heading);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;

    const halfW = ramp.width * 0.5;
    const halfL = ramp.length * 0.5;
    if (Math.abs(localX) <= halfW && Math.abs(localZ) <= halfL) {
      const t = (halfL - localZ) / ramp.length;
      const rampY = Math.max(0, baseH) + Math.pow(t, 1.15) * ramp.height;
      const slope = Math.atan2(ramp.height, ramp.length);
      return {
        height: rampY,
        onRamp: true,
        rampSlopePitch: slope,
        inWater: false,
        waterKind: 'none',
        waterSurfaceY: WATER_LEVEL,
      };
    }
  }

  const inMudPit =
    x >= -274 &&
    x <= -244 &&
    z >= 72.5 &&
    z <= 86.5 &&
    baseH < -0.06;
  const inPondOrOcean = baseH < WATER_LEVEL - 0.04;

  return {
    height: baseH,
    onRamp: false,
    rampSlopePitch: 0,
    inWater: inPondOrOcean || inMudPit,
    waterKind: inPondOrOcean ? 'water' : inMudPit ? 'mud' : 'none',
    waterSurfaceY: inMudPit ? -0.05 : WATER_LEVEL,
  };
}

export function getSurfaceTypeAt(x: number, z: number): SurfaceKind {
  const h = groundHeightAt(x, z);
  if (h < WATER_LEVEL - 0.08) return 'water';
  if (z < -8360 && z > -8940 && Math.abs(x) < 250) return 'snow';
  if (x > 1030 && x < 1295 && z > 955 && z < 1205) return 'offroad';
  if (x >= SPIRE_PARK_BOUNDS.minX && x <= -169 && z >= SPIRE_PARK_BOUNDS.minZ && z <= SPIRE_PARK_BOUNDS.maxZ) {
    return 'offroad';
  }
  if (h > 85) return 'snow';
  return 'road';
}

export function getZoneAt(x: number, z: number): string {
  for (const pond of PONDS) {
    const nx = (x - pond.x) / (pond.rx * 1.25);
    const nz = (z - pond.z) / (pond.rz * 1.25);
    if (nx * nx + nz * nz <= 1) return pond.name;
  }
  if (
    x >= SPIRE_PARK_BOUNDS.minX - 2 &&
    x <= SPIRE_PARK_BOUNDS.maxX + 2 &&
    z >= SPIRE_PARK_BOUNDS.minZ - 2 &&
    z <= SPIRE_PARK_BOUNDS.maxZ + 2
  ) {
    if (x > -168) return 'Spire Park · Ramps & Crusher';
    if (x > -220) return 'Spire Park · Obstacles';
    return 'Spire Park · Off-Road';
  }
  if (Math.hypot(x - -195, z - -55) < 36) return 'Iron Spire Plaza';
  if (x > -1900 && x < -780 && z > 900 && z < 1760) return "Horizon Int'l Airport";
  if (x > 940 && x < 1760 && z > 840 && z < 1660) {
    if (x < 1295 && z < 1205) return 'Proving Ground · Off-Road';
    if (x < 1300 && z > 1280) return 'Proving Ground · Crushers';
    return 'Apex Proving Ground';
  }
  if (z < -8360 && z > -8960 && Math.abs(x) < 280) return 'Frostpeak Snow Park';
  if (Math.abs(x) < 60 && z < -6450 && z >= -8360) return 'Frostpeak Mountain Highway';

  const r = Math.hypot(x, z);
  if (Math.hypot(x - 520, z) < 165) return 'Apex Drift Yard';
  if (Math.abs(r - 620) < 46) return 'Horizon GP Circuit';
  if (Math.abs(r - 2600) < 45) return 'Coastal Loop Highway';
  if (Math.abs(r - 6400) < 55) return 'Continental Expressway';
  if (Math.hypot(x - 3200, z + 2800) < 800) return 'East Harbor City';
  if (Math.hypot(x + 3400, z - 2900) < 800) return 'West Mesa City';
  if (Math.abs(x) < 340 && Math.abs(z) < 340) return 'Downtown Metropolis';
  if (r < 1380) return 'Outer Metropolis';
  if (r > 10900) return 'Azure Coastline';
  if (r > 7000) return 'Frostpeak Highlands';
  if (x < -1200 && z < -600) return 'Red Rock Canyon';
  if (x > 1200 && z > 600) return 'Emerald Woodlands';
  return 'Continental Valley';
}
