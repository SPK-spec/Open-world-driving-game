import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import {
  AIRPORT_CENTER,
  groundHeightAt,
  MOUNTAIN_ROAD_Z_END,
  MOUNTAIN_ROAD_Z_START,
  PROVING_GROUND_CENTER,
  SNOW_PARK_CENTER,
  type CrusherObstacle,
  type WorldBoxCollider,
  type WorldCircleCollider,
} from './worldZones';

export interface LandmarksHandle {
  group: THREE.Group;
  update: (dt: number, elapsedSec: number) => void;
  getCrushers: () => CrusherObstacle[];
  dispose: () => void;
}

interface CrusherAnimState {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  phaseOffset: number;
  speed: number;
  plateGroup: THREE.Group;
  pistonMesh: THREE.Mesh;
  plateBottomY: number;
  isDescending: boolean;
}

interface GondolaCabinState {
  mesh: THREE.Group;
  tOffset: number;
}

export function buildWorldLandmarks(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
  boxColliders: WorldBoxCollider[],
  circleColliders: WorldCircleCollider[]
): LandmarksHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const crushers: CrusherAnimState[] = [];
  let celestialWheelRotor: THREE.Group | null = null;

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  const unitCone = new THREE.ConeGeometry(0.5, 1, 8);
  const unitSphere = new THREE.SphereGeometry(0.5, 10, 8);
  disposables.push(unitBox, unitCyl, unitCone, unitSphere);

  // Shared Architectural Materials
  const glassSilverMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    map: textures.buildingFacade,
    emissiveMap: textures.buildingEmissive,
    emissive: new THREE.Color(0x93c5fd),
    emissiveIntensity: 0.42,
    metalness: 0.72,
    roughness: 0.22,
  });
  const warmStoneMat = new THREE.MeshStandardMaterial({
    color: 0xd6cfc2,
    map: textures.buildingFacade,
    emissiveMap: textures.buildingEmissive,
    emissive: new THREE.Color(0xfef08a),
    emissiveIntensity: 0.38,
    metalness: 0.28,
    roughness: 0.58,
  });
  const eiffelIronMat = new THREE.MeshStandardMaterial({
    color: 0x5c4b3b,
    metalness: 0.74,
    roughness: 0.42,
  });
  const eiffelGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.1,
    roughness: 0.35,
  });
  const jadeGlassMat = new THREE.MeshStandardMaterial({
    color: 0x2dd4bf,
    map: textures.buildingFacade,
    emissiveMap: textures.buildingEmissive,
    emissive: new THREE.Color(0x5eead4),
    emissiveIntensity: 0.48,
    metalness: 0.65,
    roughness: 0.2,
  });
  const chromeSteelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.88,
    roughness: 0.18,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.72,
    roughness: 0.38,
  });
  const aviationRedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.0,
  });
  const cyanAccentMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.2,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.38,
    metalness: 0.15,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: textures.crusherHazard,
    roughness: 0.48,
    metalness: 0.35,
  });
  const tarmacMat = new THREE.MeshStandardMaterial({
    color: 0x262b36,
    roughness: 0.65,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  disposables.push(
    glassSilverMat,
    warmStoneMat,
    eiffelIronMat,
    eiffelGlowMat,
    jadeGlassMat,
    chromeSteelMat,
    darkSteelMat,
    aviationRedMat,
    cyanAccentMat,
    whiteMat,
    hazardMat,
    tarmacMat
  );

  // ============================================================================
  // 1. ICONIC SKYLINE LANDMARKS (Downtown Metropolis)
  // ============================================================================

  // 1A. Zenith Sky Needle (x = 55, z = 55, ~265m soaring Y-wing setback spire)
  {
    const bx = 55;
    const bz = 55;
    const baseY = groundHeightAt(bx, bz);
    const burj = new THREE.Group();
    burj.position.set(bx, baseY, bz);

    const core = new THREE.Mesh(unitCyl, glassSilverMat);
    core.scale.set(13, 210, 13);
    core.position.y = 105;
    core.castShadow = !isSoftwareGl;
    burj.add(core);

    // 3 spiraling stepped Y-wing lobes
    const tierHeights = [46, 84, 122, 158, 192];
    const wingAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
    for (let t = 0; t < tierHeights.length; t++) {
      const th = tierHeights[t];
      const wRadius = 15 - t * 2.2;
      const wingAngle = wingAngles[t % 3];
      for (let w = 0; w < 3; w++) {
        const a = wingAngles[w] + (t % 2) * 0.04;
        const lobe = new THREE.Mesh(unitCyl, glassSilverMat);
        const lRad = Math.max(3.5, wRadius * 0.62);
        lobe.scale.set(lRad, th, lRad);
        const offsetDist = Math.max(2.8, 9.5 - t * 1.5);
        lobe.position.set(Math.cos(a) * offsetDist, th * 0.5, Math.sin(a) * offsetDist);
        lobe.castShadow = !isSoftwareGl;
        burj.add(lobe);
      }
      // Subtle spire ring
      const band = new THREE.Mesh(unitCyl, chromeSteelMat);
      band.scale.set(wRadius + 1.2, 1.4, wRadius + 1.2);
      band.position.set(Math.cos(wingAngle) * 0.5, th, Math.sin(wingAngle) * 0.5);
      burj.add(band);
    }

    // Soaring telescopic spire + beacon
    const spire = new THREE.Mesh(unitCyl, chromeSteelMat);
    spire.scale.set(2.4, 58, 2.4);
    spire.position.y = 236;
    const tipBeacon = new THREE.Mesh(unitSphere, aviationRedMat);
    tipBeacon.scale.setScalar(1.6);
    tipBeacon.position.y = 266;
    burj.add(spire, tipBeacon);

    group.add(burj);
    circleColliders.push({ x: bx, z: bz, radius: 15.5, height: baseY + 266 });
  }

  // 1B. Iron Lattice Spire (x = -195, z = -55, ~170m, 4 solid corner legs so center arch is drivable!)
  {
    const ex = -195;
    const ez = -55;
    const baseY = groundHeightAt(ex, ez);
    const eiffel = new THREE.Group();
    eiffel.position.set(ex, baseY, ez);

    // Plaza base apron
    const plaza = new THREE.Mesh(unitBox, tarmacMat);
    plaza.scale.set(42, 0.25, 42);
    plaza.position.y = 0.05;
    eiffel.add(plaza);

    // 4 Angled Corner Lattice Legs (drivable archway underneath!)
    const legOffsets: Array<[number, number]> = [
      [-13, -13],
      [13, -13],
      [-13, 13],
      [13, 13],
    ];
    for (const [lx, lz] of legOffsets) {
      // Lower massive pier (0m -> 34m leaning inward)
      const lowerLeg = new THREE.Mesh(unitBox, eiffelIronMat);
      lowerLeg.scale.set(4.8, 36, 4.8);
      lowerLeg.position.set(lx * 0.8, 17.5, lz * 0.8);
      lowerLeg.rotation.z = lx > 0 ? 0.2 : -0.2;
      lowerLeg.rotation.x = lz > 0 ? -0.2 : 0.2;
      lowerLeg.castShadow = !isSoftwareGl;
      eiffel.add(lowerLeg);

      // Concrete masonry pier pedestal (registered as collider)
      const pier = new THREE.Mesh(unitBox, warmStoneMat);
      pier.scale.set(6.4, 4.2, 6.4);
      pier.position.set(lx, 2.1, lz);
      eiffel.add(pier);

      boxColliders.push({
        minX: ex + lx - 3.3,
        maxX: ex + lx + 3.3,
        minZ: ez + lz - 3.3,
        maxZ: ez + lz + 3.3,
        height: baseY + 34,
      });

      // Upper tapered leg (34m -> 76m)
      const midLeg = new THREE.Mesh(unitBox, eiffelIronMat);
      midLeg.scale.set(3.2, 44, 3.2);
      midLeg.position.set(lx * 0.42, 54, lz * 0.42);
      midLeg.rotation.z = lx > 0 ? 0.14 : -0.14;
      midLeg.rotation.x = lz > 0 ? -0.14 : 0.14;
      eiffel.add(midLeg);
    }

    // 1st & 2nd Observation Decks + Golden Floodlight Trim
    const deck1 = new THREE.Mesh(unitBox, eiffelIronMat);
    deck1.scale.set(22, 3.4, 22);
    deck1.position.y = 34;
    const deck1Glow = new THREE.Mesh(unitBox, eiffelGlowMat);
    deck1Glow.scale.set(22.4, 0.7, 22.4);
    deck1Glow.position.y = 34.4;

    const deck2 = new THREE.Mesh(unitBox, eiffelIronMat);
    deck2.scale.set(13.5, 3.0, 13.5);
    deck2.position.y = 75;
    const deck2Glow = new THREE.Mesh(unitBox, eiffelGlowMat);
    deck2Glow.scale.set(13.9, 0.65, 13.9);
    deck2Glow.position.y = 75.3;

    // Upper Spire Shaft + Summit Deck + Antenna
    const upperShaft = new THREE.Mesh(unitCone, eiffelIronMat);
    upperShaft.scale.set(9.5, 76, 9.5);
    upperShaft.position.y = 113;

    const summit = new THREE.Mesh(unitCyl, eiffelGlowMat);
    summit.scale.set(4.5, 4.2, 4.5);
    summit.position.y = 148;

    const antenna = new THREE.Mesh(unitCyl, chromeSteelMat);
    antenna.scale.set(0.8, 22, 0.8);
    antenna.position.y = 160;

    const beacon = new THREE.Mesh(unitSphere, aviationRedMat);
    beacon.scale.setScalar(1.3);
    beacon.position.y = 171;

    eiffel.add(deck1, deck1Glow, deck2, deck2Glow, upperShaft, summit, antenna, beacon);
    group.add(eiffel);
  }

  // 1F. SPIRE OFF-ROAD & OBSTACLE PARK (x: -284..-126, z: 19..94 — directly across from Iron Lattice Spire!)
  {
    const eiffelPark = new THREE.Group();

    // High-Res Displaced Off-Road Dirt & Moguls Terrain Mesh (West + Center Wings: x=-283.5..-168.5, z=19.5..93.5)
    const epDirtTex = textures.offroadDirt.clone();
    epDirtTex.needsUpdate = true;
    epDirtTex.repeat.set(10, 7);
    const epDirtMat = new THREE.MeshStandardMaterial({
      map: epDirtTex,
      roughness: 0.94,
      metalness: 0.03,
    });
    const epGeo = new THREE.PlaneGeometry(115, 74, 58, 38);
    epGeo.rotateX(-Math.PI / 2);
    const epPos = epGeo.attributes.position;
    for (let i = 0; i < epPos.count; i++) {
      const vx = epPos.getX(i) - 226;
      const vz = epPos.getZ(i) + 56.5;
      const hy = groundHeightAt(vx, vz);
      epPos.setY(i, hy + 0.045);
    }
    epGeo.computeVertexNormals();
    const epGround = new THREE.Mesh(epGeo, epDirtMat);
    epGround.position.set(-226, 0, 56.5);
    epGround.receiveShadow = true;
    eiffelPark.add(epGround);
    disposables.push(epDirtTex, epDirtMat, epGeo);

    // Glossy Mud Splash Pit Water/Sludge Surface (West-South corner: -259, 79.5)
    const mudWaterGeo = new THREE.PlaneGeometry(29, 13.5);
    mudWaterGeo.rotateX(-Math.PI / 2);
    const mudWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0x3f2a1d,
      roughness: 0.14,
      metalness: 0.12,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const mudPitMesh = new THREE.Mesh(mudWaterGeo, mudWaterMat);
    mudPitMesh.position.set(-259, -0.05, 79.5);
    mudPitMesh.receiveShadow = true;
    eiffelPark.add(mudPitMesh);
    disposables.push(mudWaterGeo, mudWaterMat);

    // East Wing Asphalt Stunt & Hydraulic Crusher Apron (x: -168.5..-126.5, z: 19.5..93.5)
    const epApronGeo = new THREE.PlaneGeometry(42, 74);
    epApronGeo.rotateX(-Math.PI / 2);
    const epApron = new THREE.Mesh(epApronGeo, tarmacMat);
    epApron.position.set(-147.5, 0.048, 56.5);
    epApron.receiveShadow = true;
    eiffelPark.add(epApron);
    disposables.push(epApronGeo);

    // Illuminated Entrance Archway Facing North Straight at the Iron Lattice Spire (x = -195, z = 20.5)
    const archCanvas = document.createElement('canvas');
    archCanvas.width = 512;
    archCanvas.height = 128;
    const actx = archCanvas.getContext('2d');
    if (actx) {
      actx.fillStyle = '#0f172a';
      actx.fillRect(0, 0, 512, 128);
      actx.fillStyle = '#f59e0b';
      actx.fillRect(0, 0, 512, 12);
      actx.fillRect(0, 116, 512, 12);
      actx.fillStyle = '#fef3c7';
      actx.font = 'bold 42px sans-serif';
      actx.textAlign = 'center';
      actx.fillText('SPIRE OFF-ROAD', 256, 62);
      actx.fillStyle = '#38bdf8';
      actx.font = 'bold 22px sans-serif';
      actx.fillText('MUD • OBSTACLES • RAMPS • CRUSHER', 256, 98);
    }
    const archSignTex = new THREE.CanvasTexture(archCanvas);
    archSignTex.colorSpace = THREE.SRGBColorSpace;
    const archSignMat = new THREE.MeshStandardMaterial({
      map: archSignTex,
      emissiveMap: archSignTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.72,
      roughness: 0.35,
    });
    disposables.push(archSignTex, archSignMat);

    const archGroup = new THREE.Group();
    archGroup.position.set(-195, 0, 20.5);
    for (const axOff of [-12, 12]) {
      const col = new THREE.Mesh(unitBox, hazardMat);
      col.scale.set(1.6, 8.8, 1.6);
      col.position.set(axOff, 4.4, 0);
      col.castShadow = !isSoftwareGl;
      archGroup.add(col);
      boxColliders.push({
        minX: -195 + axOff - 0.85,
        maxX: -195 + axOff + 0.85,
        minZ: 20.5 - 0.85,
        maxZ: 20.5 + 0.85,
        height: 9,
      });
    }
    const archTop = new THREE.Mesh(unitBox, darkSteelMat);
    archTop.scale.set(26, 2.5, 1.8);
    archTop.position.set(0, 8.2, 0);
    const archSignFront = new THREE.Mesh(unitBox, archSignMat);
    archSignFront.scale.set(22, 2.2, 0.2);
    archSignFront.position.set(0, 8.2, -0.95);
    const archSignBack = new THREE.Mesh(unitBox, archSignMat);
    archSignBack.scale.set(22, 2.2, 0.2);
    archSignBack.position.set(0, 8.2, 0.95);
    archSignBack.rotation.y = Math.PI;
    archGroup.add(archTop, archSignFront, archSignBack);
    eiffelPark.add(archGroup);

    // Timber Log Articulation Rollers (Center Lane A: x=-213.5..-196.5, matching groundHeightAt ridges!)
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.88 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82, metalness: 0.08 });
    const barrierRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
    const tireRubberMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.78, metalness: 0.1 });
    const boulderMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92 });
    const boulderGeo = new THREE.DodecahedronGeometry(1, 1);
    const tireGeo = new THREE.TorusGeometry(0.68, 0.28, 8, 16);
    tireGeo.rotateX(Math.PI / 2);
    disposables.push(timberMat, concreteMat, barrierRedMat, tireRubberMat, boulderMat, boulderGeo, tireGeo);

    for (const lz of [40, 43.2, 46.4, 49.6, 52.8]) {
      const logMesh = new THREE.Mesh(unitCyl, timberMat);
      logMesh.rotation.z = Math.PI / 2;
      logMesh.scale.set(0.84, 16.4, 0.84);
      logMesh.position.set(-205, 0.04, lz);
      logMesh.castShadow = !isSoftwareGl;
      logMesh.receiveShadow = true;
      eiffelPark.add(logMesh);
    }
    // Side Guide Rails for Log Course (solid colliders)
    for (const railX of [-214.2, -195.8]) {
      const rail = new THREE.Mesh(unitBox, timberMat);
      rail.scale.set(0.65, 0.75, 16);
      rail.position.set(railX, 0.38, 46.4);
      eiffelPark.add(rail);
      boxColliders.push({
        minX: railX - 0.38,
        maxX: railX + 0.38,
        minZ: 38.4,
        maxZ: 54.4,
        height: 1.0,
      });
    }

    // Stepped Rock-Crawl Garden Visual Slabs (Center Lane B: x=-191.5..-174.5, z=38..56)
    for (let sIdx = 0; sIdx < 9; sIdx++) {
      const sz = 39.5 + sIdx * 1.9;
      const sx = -183 + (sIdx % 2 === 0 ? -2.2 : 2.2);
      const hy = groundHeightAt(sx, sz);
      const slab = new THREE.Mesh(unitBox, boulderMat);
      slab.scale.set(11.5, Math.max(0.35, hy * 0.9), 2.1);
      slab.position.set(sx, Math.max(0.18, hy * 0.48), sz);
      slab.receiveShadow = true;
      eiffelPark.add(slab);
    }

    // Trailside Rugged Boulders (West Wing Off-Road & Center Rock Garden Borders — solid circleColliders)
    const epBoulders: Array<[number, number, number]> = [
      [-278, 25, 2.0],
      [-264, 24, 1.8],
      [-232, 24, 1.9],
      [-222, 42, 1.7],
      [-278, 45, 2.1],
      [-278, 67, 2.0],
      [-240, 88, 2.2],
      [-222, 86, 1.8],
      [-192, 38.5, 1.15],
      [-174, 38.5, 1.15],
      [-192, 55.5, 1.15],
      [-174, 55.5, 1.15],
    ];
    for (const [bx, bz, br] of epBoulders) {
      const by = groundHeightAt(bx, bz);
      const b = new THREE.Mesh(boulderGeo, boulderMat);
      b.scale.set(br, br * 0.72, br);
      b.position.set(bx, by + br * 0.32, bz);
      b.castShadow = !isSoftwareGl;
      eiffelPark.add(b);
      circleColliders.push({ x: bx, z: bz, radius: br * 0.88, height: by + br * 1.3 });
    }

    // Slalom Chicane Jersey Barriers & Painted Tire Stacks (Center-South: z=63..86)
    const slalomBarriers: Array<[number, number, number]> = [
      [-206, 66, 7.5],
      [-184, 72, 7.5],
      [-205, 79, 7.5],
      [-183, 85, 7.0],
    ];
    for (let i = 0; i < slalomBarriers.length; i++) {
      const [bx, bz, bw] = slalomBarriers[i];
      const by = groundHeightAt(bx, bz);
      const bar = new THREE.Mesh(unitBox, i % 2 === 0 ? barrierRedMat : concreteMat);
      bar.scale.set(bw, 1.15, 0.95);
      bar.position.set(bx, by + 0.58, bz);
      bar.castShadow = !isSoftwareGl;
      eiffelPark.add(bar);
      boxColliders.push({
        minX: bx - bw * 0.5,
        maxX: bx + bw * 0.5,
        minZ: bz - 0.5,
        maxZ: bz + 0.5,
        height: by + 1.4,
      });

      // Decorative stacked racing tires at chicane ends
      const tx = bx + (i % 2 === 0 ? bw * 0.5 + 1.0 : -bw * 0.5 - 1.0);
      const ty = groundHeightAt(tx, bz);
      for (let tStack = 0; tStack < 3; tStack++) {
        const tire = new THREE.Mesh(tireGeo, tStack === 1 ? barrierRedMat : tireRubberMat);
        tire.position.set(tx, ty + 0.28 + tStack * 0.52, bz);
        eiffelPark.add(tire);
      }
      circleColliders.push({ x: tx, z: bz, radius: 1.0, height: ty + 2.0 });
    }

    // Park Perimeter Timber Rail Fence (leaving wide North/South/East/West driving gates open!)
    const fenceSegments: Array<[number, number, number, number]> = [
      // North perimeter (gap at x = -207..-183)
      [-245.5, 19.5, 75, 0.45],
      [-154.5, 19.5, 57, 0.45],
      // South perimeter (gap at x = -205..-185)
      [-244.5, 93.5, 77, 0.45],
      [-155.5, 93.5, 59, 0.45],
      // West perimeter (gap at z = 48..65)
      [-283.5, 33.5, 0.45, 28],
      [-283.5, 79.5, 0.45, 28],
      // East perimeter (gap at z = 48..65)
      [-126.5, 33.5, 0.45, 28],
      [-126.5, 79.5, 0.45, 28],
    ];
    for (const [fx, fz, fw, fd] of fenceSegments) {
      const rail = new THREE.Mesh(unitBox, timberMat);
      rail.scale.set(fw, 0.95, fd);
      rail.position.set(fx, 0.55, fz);
      eiffelPark.add(rail);
      boxColliders.push({
        minX: fx - fw * 0.5 - 0.15,
        maxX: fx + fw * 0.5 + 0.15,
        minZ: fz - fd * 0.5 - 0.15,
        maxZ: fz + fd * 0.5 + 0.15,
        height: 1.2,
      });
    }

    // Live Animated Hydraulic Car Crusher right beside the Iron Lattice Spire (x = -138, z = 42)!
    {
      const cx = -138;
      const cz = 42;
      const frame = new THREE.Group();
      frame.position.set(cx, 0, cz);

      const anvil = new THREE.Mesh(unitBox, darkSteelMat);
      anvil.scale.set(15, 0.25, 16);
      anvil.position.y = 0.08;
      const stripeFloor = new THREE.Mesh(unitBox, hazardMat);
      stripeFloor.scale.set(15.6, 0.12, 16.6);
      stripeFloor.position.y = 0.04;
      frame.add(anvil, stripeFloor);

      for (const [colX, colZ] of [
        [-6.3, -6.0],
        [6.3, -6.0],
        [-6.3, 6.0],
        [6.3, 6.0],
      ] as const) {
        const col = new THREE.Mesh(unitBox, hazardMat);
        col.scale.set(1.5, 9.2, 1.5);
        col.position.set(colX, 4.6, colZ);
        col.castShadow = !isSoftwareGl;
        frame.add(col);
        boxColliders.push({
          minX: cx + colX - 0.8,
          maxX: cx + colX + 0.8,
          minZ: cz + colZ - 0.8,
          maxZ: cz + colZ + 0.8,
          height: 9.4,
        });
      }

      const topBeam = new THREE.Mesh(unitBox, darkSteelMat);
      topBeam.scale.set(14.6, 1.7, 14.0);
      topBeam.position.set(0, 9.0, 0);
      const pistonMesh = new THREE.Mesh(unitCyl, chromeSteelMat);
      pistonMesh.scale.set(1.7, 5.2, 1.7);
      pistonMesh.position.set(0, 6.4, 0);
      frame.add(topBeam, pistonMesh);

      const plateGroup = new THREE.Group();
      const ramBlock = new THREE.Mesh(unitBox, hazardMat);
      ramBlock.scale.set(10.6, 1.5, 10.6);
      ramBlock.castShadow = !isSoftwareGl;
      plateGroup.add(ramBlock);
      for (const tx of [-3.3, 0, 3.3]) {
        for (const tz of [-3.3, 0, 3.3]) {
          const tooth = new THREE.Mesh(unitCone, darkSteelMat);
          tooth.rotation.x = Math.PI;
          tooth.scale.set(1.1, 0.72, 1.1);
          tooth.position.set(tx, -0.95, tz);
          plateGroup.add(tooth);
        }
      }
      plateGroup.position.set(0, 5.0, 0);
      frame.add(plateGroup);
      eiffelPark.add(frame);

      crushers.push({
        x: cx,
        z: cz,
        halfW: 5.3,
        halfD: 5.3,
        phaseOffset: 0.7,
        speed: 1.45,
        plateGroup,
        pistonMesh,
        plateBottomY: 4.0,
        isDescending: false,
      });
    }

    // Floodlight Towers at Park Corners (night/dusk ambiance)
    for (const [lx, lz] of [
      [-281, 21],
      [-129, 21],
      [-281, 91],
      [-129, 91],
    ] as const) {
      const mast = new THREE.Mesh(unitCyl, darkSteelMat);
      mast.scale.set(0.42, 11, 0.42);
      mast.position.set(lx, 5.5, lz);
      const lampBar = new THREE.Mesh(unitBox, eiffelGlowMat);
      lampBar.scale.set(2.4, 0.6, 0.8);
      lampBar.position.set(lx, 11.1, lz);
      eiffelPark.add(mast, lampBar);
      circleColliders.push({ x: lx, z: lz, radius: 0.45, height: 11.5 });
    }

    group.add(eiffelPark);
  }

  // 1C. Monolith Art-Deco Tower (x = -55, z = -55, ~185m stepped limestone spire)
  {
    const ex = -55;
    const ez = -55;
    const baseY = groundHeightAt(ex, ez);
    const esb = new THREE.Group();
    esb.position.set(ex, baseY, ez);

    const tiers: Array<[number, number, number, number]> = [
      [34, 18, 30, 9],
      [26, 62, 24, 49],
      [20, 48, 19, 102],
      [14, 24, 14, 136],
    ];
    for (const [w, h, d, cy] of tiers) {
      const m = new THREE.Mesh(unitBox, warmStoneMat);
      m.scale.set(w, h, d);
      m.position.y = cy;
      m.castShadow = !isSoftwareGl;
      esb.add(m);
    }

    const crownGlow = new THREE.Mesh(unitCyl, cyanAccentMat);
    crownGlow.scale.set(9.5, 8, 9.5);
    crownGlow.position.y = 152;
    const mast = new THREE.Mesh(unitCyl, chromeSteelMat);
    mast.scale.set(4.2, 28, 4.2);
    mast.position.y = 168;
    const needle = new THREE.Mesh(unitCyl, chromeSteelMat);
    needle.scale.set(0.9, 18, 0.9);
    needle.position.y = 188;
    const beacon = new THREE.Mesh(unitSphere, aviationRedMat);
    beacon.scale.setScalar(1.3);
    beacon.position.y = 197;

    esb.add(crownGlow, mast, needle, beacon);
    group.add(esb);
    boxColliders.push({
      minX: ex - 17,
      maxX: ex + 17,
      minZ: ez - 15,
      maxZ: ez + 15,
      height: baseY + 195,
    });
  }

  // 1D. Tri-Tower Skybridge (x = 195, z = 195, 3 towers bridged by SkyDeck!)
  {
    const mx = 195;
    const mz = 195;
    const baseY = groundHeightAt(mx, mz);
    const mbs = new THREE.Group();
    mbs.position.set(mx, baseY, mz);

    for (const tx of [-20, 0, 20]) {
      const tower = new THREE.Mesh(unitBox, glassSilverMat);
      tower.scale.set(11, 96, 18);
      tower.position.set(tx, 48, 0);
      tower.castShadow = !isSoftwareGl;
      mbs.add(tower);

      boxColliders.push({
        minX: mx + tx - 5.6,
        maxX: mx + tx + 5.6,
        minZ: mz - 9.2,
        maxZ: mz + 9.2,
        height: baseY + 96,
      });
    }

    const skyDeck = new THREE.Mesh(unitBox, chromeSteelMat);
    skyDeck.scale.set(68, 4.6, 22);
    skyDeck.position.set(0, 98.5, 0);
    const poolGlow = new THREE.Mesh(unitBox, cyanAccentMat);
    poolGlow.scale.set(56, 0.8, 12);
    poolGlow.position.set(0, 101.1, 0);
    mbs.add(skyDeck, poolGlow);
    group.add(mbs);
  }

  // 1E. Jade Pagoda Tower (x = 55, z = -55, 8 flared jade-glass pagoda tiers)
  {
    const tx = 55;
    const tz = -55;
    const baseY = groundHeightAt(tx, tz);
    const taipei = new THREE.Group();
    taipei.position.set(tx, baseY, tz);

    const plinth = new THREE.Mesh(unitBox, darkSteelMat);
    plinth.scale.set(30, 28, 30);
    plinth.position.y = 14;
    plinth.castShadow = !isSoftwareGl;
    taipei.add(plinth);

    for (let i = 0; i < 8; i++) {
      const tier = new THREE.Mesh(
        new THREE.CylinderGeometry(12.2 - i * 0.45, 9.8 - i * 0.45, 16, 4),
        jadeGlassMat
      );
      tier.rotation.y = Math.PI / 4;
      tier.position.y = 36 + i * 16;
      tier.castShadow = !isSoftwareGl;
      taipei.add(tier);
      disposables.push(tier.geometry);

      const band = new THREE.Mesh(unitBox, cyanAccentMat);
      band.scale.set(17 - i * 0.6, 0.5, 17 - i * 0.6);
      band.position.y = 43.8 + i * 16;
      taipei.add(band);
    }

    const spire = new THREE.Mesh(unitCyl, chromeSteelMat);
    spire.scale.set(2.2, 34, 2.2);
    spire.position.y = 175;
    const beacon = new THREE.Mesh(unitSphere, aviationRedMat);
    beacon.scale.setScalar(1.3);
    beacon.position.y = 193;
    taipei.add(spire, beacon);

    group.add(taipei);
    boxColliders.push({
      minX: tx - 15.2,
      maxX: tx + 15.2,
      minZ: tz - 15.2,
      maxZ: tz + 15.2,
      height: baseY + 190,
    });
  }

  // 1G. Twin Helix Spire (x = -55, z = 195, ~215m dual-tower sky-truss monument)
  {
    const hx = -55;
    const hz = 195;
    const baseY = groundHeightAt(hx, hz);
    const helix = new THREE.Group();
    helix.position.set(hx, baseY, hz);

    const podium = new THREE.Mesh(unitBox, darkSteelMat);
    podium.scale.set(42, 8, 30);
    podium.position.y = 4;
    podium.castShadow = !isSoftwareGl;
    helix.add(podium);

    for (const side of [-1, 1]) {
      const tiers = [
        { h: 58, w: 12, d: 12, y: 37, rot: side * 0.08 },
        { h: 56, w: 10.5, d: 10.5, y: 94, rot: side * 0.24 },
        { h: 54, w: 9, d: 9, y: 149, rot: side * 0.42 },
      ];
      for (const tier of tiers) {
        const seg = new THREE.Mesh(unitBox, jadeGlassMat);
        seg.scale.set(tier.w, tier.h, tier.d);
        seg.position.set(side * 10.5, tier.y, 0);
        seg.rotation.y = tier.rot;
        seg.castShadow = !isSoftwareGl;
        helix.add(seg);
      }
      const mast = new THREE.Mesh(unitCyl, chromeSteelMat);
      mast.scale.set(1.2, 34, 1.2);
      mast.position.set(side * 10.5, 193, 0);
      const tip = new THREE.Mesh(unitSphere, aviationRedMat);
      tip.scale.setScalar(1.25);
      tip.position.set(side * 10.5, 211, 0);
      helix.add(mast, tip);
    }

    // 3 Glowing Horizontal Skybridges connecting the Twin Spires
    for (const by of [66, 122, 174]) {
      const bridge = new THREE.Mesh(unitBox, chromeSteelMat);
      bridge.scale.set(22, 3.6, 7.5);
      bridge.position.y = by;
      const trim = new THREE.Mesh(unitBox, cyanAccentMat);
      trim.scale.set(22.4, 0.75, 7.9);
      trim.position.y = by;
      helix.add(bridge, trim);
    }

    group.add(helix);
    boxColliders.push({
      minX: hx - 21.5,
      maxX: hx + 21.5,
      minZ: hz - 15.5,
      maxZ: hz + 15.5,
      height: baseY + 210,
    });
  }

  // 1H. Apex Diamond Needle (x = 195, z = -55, ~220m faceted crystal supertall)
  {
    const dx = 195;
    const dz = -55;
    const baseY = groundHeightAt(dx, dz);
    const diamond = new THREE.Group();
    diamond.position.set(dx, baseY, dz);

    const base = new THREE.Mesh(unitCyl, darkSteelMat);
    base.scale.set(18, 12, 18);
    base.position.y = 6;
    base.castShadow = !isSoftwareGl;
    diamond.add(base);

    const octLower = new THREE.Mesh(new THREE.CylinderGeometry(14, 17, 72, 8), glassSilverMat);
    octLower.position.y = 48;
    octLower.castShadow = !isSoftwareGl;
    const octMid = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 14, 68, 8), glassSilverMat);
    octMid.position.y = 118;
    octMid.castShadow = !isSoftwareGl;
    const crownFacet = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 10.5, 42, 8), chromeSteelMat);
    crownFacet.position.y = 173;
    disposables.push(octLower.geometry, octMid.geometry, crownFacet.geometry);

    for (const ry of [84, 152]) {
      const halo = new THREE.Mesh(unitCyl, cyanAccentMat);
      const rScale = ry === 84 ? 14.4 : 10.9;
      halo.scale.set(rScale * 2, 1.1, rScale * 2);
      halo.position.y = ry;
      diamond.add(halo);
    }

    const needle = new THREE.Mesh(unitCyl, chromeSteelMat);
    needle.scale.set(1.5, 28, 1.5);
    needle.position.y = 206;
    const beacon = new THREE.Mesh(unitSphere, aviationRedMat);
    beacon.scale.setScalar(1.4);
    beacon.position.y = 221;

    diamond.add(octLower, octMid, crownFacet, needle, beacon);
    group.add(diamond);
    circleColliders.push({ x: dx, z: dz, radius: 17.5, height: baseY + 221 });
  }

  // 1I. Grand Triumph Archway (x = 0, z = -380, ~34m monumental drivable arch spanning North Interstate!)
  {
    const ax = 0;
    const az = -380;
    const baseY = groundHeightAt(ax, az);
    const triumph = new THREE.Group();
    triumph.position.set(ax, baseY, az);

    // Massive twin masonry piers cleanly outside the 30m highway (-15..+15)
    for (const side of [-1, 1]) {
      const px = side * 21.5;
      const plinth = new THREE.Mesh(unitBox, darkSteelMat);
      plinth.scale.set(10.5, 3.2, 15);
      plinth.position.set(px, 1.6, 0);
      const pier = new THREE.Mesh(unitBox, warmStoneMat);
      pier.scale.set(9.2, 22, 13.5);
      pier.position.set(px, 12.5, 0);
      pier.castShadow = !isSoftwareGl;
      const pilaster = new THREE.Mesh(unitBox, eiffelGlowMat);
      pilaster.scale.set(0.9, 17, 13.9);
      pilaster.position.set(px - side * 4.5, 11.5, 0);
      triumph.add(plinth, pier, pilaster);

      boxColliders.push({
        minX: ax + px - 5.2,
        maxX: ax + px + 5.2,
        minZ: az - 7.5,
        maxZ: az + 7.5,
        height: baseY + 34,
      });
    }

    // Soaring Overpass Entablature & Glowing Frieze Attic (leaving full 19m vertical drive-under clearance!)
    const archDeck = new THREE.Mesh(unitBox, warmStoneMat);
    archDeck.scale.set(54, 7.2, 14.5);
    archDeck.position.y = 24.5;
    archDeck.castShadow = !isSoftwareGl;
    const atticCrown = new THREE.Mesh(unitBox, darkSteelMat);
    atticCrown.scale.set(56, 3.6, 15.5);
    atticCrown.position.y = 29.8;
    const goldBand = new THREE.Mesh(unitBox, eiffelGlowMat);
    goldBand.scale.set(54.8, 1.1, 14.9);
    goldBand.position.y = 27.9;
    const crestMast = new THREE.Mesh(unitCyl, chromeSteelMat);
    crestMast.scale.set(1.0, 9, 1.0);
    crestMast.position.y = 35.5;
    triumph.add(archDeck, atticCrown, goldBand, crestMast);
    group.add(triumph);
  }

  // 1J. Horizon Celestial Wheel (x = 385, z = -195, ~112m illuminated observation wheel)
  {
    const fx = 385;
    const fz = -195;
    const baseY = groundHeightAt(fx, fz);
    const wheelMonument = new THREE.Group();
    wheelMonument.position.set(fx, baseY, fz);

    const plazaPad = new THREE.Mesh(unitCyl, tarmacMat);
    plazaPad.scale.set(48, 0.35, 48);
    plazaPad.position.y = 0.15;
    wheelMonument.add(plazaPad);

    // Dual A-frame Steel Support Legs
    for (const sideZ of [-7.5, 7.5]) {
      for (const legTilt of [-1, 1]) {
        const leg = new THREE.Mesh(unitCyl, chromeSteelMat);
        leg.scale.set(2.4, 64, 2.4);
        leg.position.set(legTilt * 14, 29, sideZ);
        leg.rotation.z = legTilt * 0.42;
        leg.castShadow = !isSoftwareGl;
        wheelMonument.add(leg);

        const footing = new THREE.Mesh(unitBox, darkSteelMat);
        footing.scale.set(5.5, 3.5, 5.5);
        footing.position.set(legTilt * 26.5, 1.75, sideZ);
        wheelMonument.add(footing);

        boxColliders.push({
          minX: fx + legTilt * 26.5 - 2.8,
          maxX: fx + legTilt * 26.5 + 2.8,
          minZ: fz + sideZ - 2.8,
          maxZ: fz + sideZ + 2.8,
          height: baseY + 12,
        });
      }
    }

    // Rotating Wheel Assembly centered at y = 58m (radius 44m -> peak 102m)
    const wheelHubY = 58;
    const wheelRadius = 44;
    const rotor = new THREE.Group();
    rotor.position.set(0, wheelHubY, 0);

    const rimGeo = new THREE.TorusGeometry(wheelRadius, 1.35, 10, 48);
    const innerRimGeo = new THREE.TorusGeometry(wheelRadius * 0.72, 0.85, 8, 40);
    disposables.push(rimGeo, innerRimGeo);

    for (const zOff of [-3.2, 3.2]) {
      const outerRim = new THREE.Mesh(rimGeo, whiteMat);
      outerRim.position.z = zOff;
      const glowRim = new THREE.Mesh(innerRimGeo, cyanAccentMat);
      glowRim.position.z = zOff;
      rotor.add(outerRim, glowRim);
    }

    // 16 Radial Tension Spokes + Illuminated Gondola Pods
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const spoke = new THREE.Mesh(unitCyl, chromeSteelMat);
      spoke.scale.set(0.55, wheelRadius * 2, 0.55);
      spoke.rotation.z = a;
      rotor.add(spoke);

      const pod = new THREE.Mesh(unitBox, i % 2 === 0 ? eiffelGlowMat : cyanAccentMat);
      pod.scale.set(4.2, 4.8, 5.4);
      pod.position.set(Math.cos(a) * wheelRadius, Math.sin(a) * wheelRadius, 0);
      rotor.add(pod);
    }

    const axle = new THREE.Mesh(unitCyl, darkSteelMat);
    axle.rotation.x = Math.PI / 2;
    axle.scale.set(5.5, 19, 5.5);
    rotor.add(axle);

    celestialWheelRotor = rotor;
    wheelMonument.add(rotor);
    group.add(wheelMonument);
  }

  // 1K. Solar Crown Pyramid (x = -385, z = -195, ~134m obsidian-glass & gold monument)
  {
    const px = -385;
    const pz = -195;
    const baseY = groundHeightAt(px, pz);
    const pyr = new THREE.Group();
    pyr.position.set(px, baseY, pz);

    const plaza = new THREE.Mesh(unitBox, tarmacMat);
    plaza.scale.set(78, 0.3, 78);
    plaza.position.y = 0.1;
    pyr.add(plaza);

    const basePlinth = new THREE.Mesh(unitBox, warmStoneMat);
    basePlinth.scale.set(66, 6, 66);
    basePlinth.position.y = 3;
    basePlinth.castShadow = !isSoftwareGl;
    pyr.add(basePlinth);

    const pyramidBody = new THREE.Mesh(new THREE.ConeGeometry(42, 108, 4), jadeGlassMat);
    pyramidBody.rotation.y = Math.PI / 4;
    pyramidBody.position.y = 60;
    pyramidBody.castShadow = !isSoftwareGl;
    const apexCap = new THREE.Mesh(new THREE.ConeGeometry(10.5, 27, 4), eiffelGlowMat);
    apexCap.rotation.y = Math.PI / 4;
    apexCap.position.y = 114.5;
    disposables.push(pyramidBody.geometry, apexCap.geometry);

    const ringGlow = new THREE.Mesh(unitBox, cyanAccentMat);
    ringGlow.scale.set(34, 1.2, 34);
    ringGlow.position.y = 64;

    pyr.add(pyramidBody, apexCap, ringGlow);
    group.add(pyr);
    boxColliders.push({
      minX: px - 33.5,
      maxX: px + 33.5,
      minZ: pz - 33.5,
      maxZ: pz + 33.5,
      height: baseY + 128,
    });
  }

  // 1L. Kinetic Orbit Arena (x = -385, z = 200, ~64m futuristic domed motorsport stadium)
  {
    const sx = -385;
    const sz = 200;
    const baseY = groundHeightAt(sx, sz);
    const arena = new THREE.Group();
    arena.position.set(sx, baseY, sz);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(46, 40, 26, 24), glassSilverMat);
    bowl.position.y = 13;
    bowl.castShadow = !isSoftwareGl;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(42, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
      chromeSteelMat
    );
    dome.scale.set(1, 0.72, 1);
    dome.position.y = 24;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(46.5, 1.2, 8, 36), cyanAccentMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 26;
    disposables.push(bowl.geometry, dome.geometry, halo.geometry);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const fin = new THREE.Mesh(unitBox, darkSteelMat);
      fin.scale.set(2.4, 30, 7.5);
      fin.position.set(Math.cos(a) * 45, 15, Math.sin(a) * 45);
      fin.rotation.y = -a + Math.PI / 2;
      arena.add(fin);
    }

    arena.add(bowl, dome, halo);
    group.add(arena);
    circleColliders.push({ x: sx, z: sz, radius: 46, height: baseY + 56 });
  }

  // 1M. Harbor Sail Tower (x = 3245, z = -2755, ~198m billowing spinnaker sail landmark in East Harbor)
  {
    const hx = 3245;
    const hz = -2755;
    const baseY = groundHeightAt(hx, hz);
    const sail = new THREE.Group();
    sail.position.set(hx, baseY, hz);

    const deck = new THREE.Mesh(unitCyl, darkSteelMat);
    deck.scale.set(24, 10, 24);
    deck.position.y = 5;
    deck.castShadow = !isSoftwareGl;

    const spine = new THREE.Mesh(unitCyl, chromeSteelMat);
    spine.scale.set(5.5, 178, 5.5);
    spine.position.set(-7, 94, 0);

    for (let i = 0; i < 5; i++) {
      const tierH = 30;
      const w = 24 - i * 3.4;
      const sailTier = new THREE.Mesh(unitBox, whiteMat);
      sailTier.scale.set(w, tierH, 14 - i * 1.4);
      sailTier.position.set(2 + i * 0.4, 24 + i * 29, 0);
      sailTier.castShadow = !isSoftwareGl;
      sail.add(sailTier);

      const stripe = new THREE.Mesh(unitBox, cyanAccentMat);
      stripe.scale.set(w + 0.6, 0.9, 14.5 - i * 1.4);
      stripe.position.set(2 + i * 0.4, 38.5 + i * 29, 0);
      sail.add(stripe);
    }

    const helipad = new THREE.Mesh(unitCyl, cyanAccentMat);
    helipad.scale.set(11, 1.4, 11);
    helipad.position.set(10, 142, 0);

    const spire = new THREE.Mesh(unitCyl, chromeSteelMat);
    spire.scale.set(1.4, 34, 1.4);
    spire.position.set(-7, 184, 0);

    sail.add(deck, spine, helipad, spire);
    group.add(sail);
    circleColliders.push({ x: hx, z: hz, radius: 19, height: baseY + 198 });
  }

  // 1N. Mesa Solar Citadel (x = -3355, z = 2945, ~188m cantilevered desert canyon monument in West Mesa)
  {
    const mx = -3355;
    const mz = 2945;
    const baseY = groundHeightAt(mx, mz);
    const citadel = new THREE.Group();
    citadel.position.set(mx, baseY, mz);

    const podium = new THREE.Mesh(unitBox, warmStoneMat);
    podium.scale.set(36, 12, 36);
    podium.position.y = 6;
    podium.castShadow = !isSoftwareGl;

    const core = new THREE.Mesh(unitBox, darkSteelMat);
    core.scale.set(18, 162, 18);
    core.position.y = 87;
    core.castShadow = !isSoftwareGl;

    const wingA = new THREE.Mesh(unitBox, eiffelGlowMat);
    wingA.scale.set(28, 38, 16);
    wingA.position.set(7, 96, 0);

    const wingB = new THREE.Mesh(unitBox, glassSilverMat);
    wingB.scale.set(26, 44, 18);
    wingB.position.set(-6, 140, 0);

    const crown = new THREE.Mesh(unitBox, eiffelGlowMat);
    crown.scale.set(28, 2.2, 20);
    crown.position.set(0, 170, 0);

    const spire = new THREE.Mesh(unitCyl, chromeSteelMat);
    spire.scale.set(1.5, 22, 1.5);
    spire.position.y = 180;

    citadel.add(podium, core, wingA, wingB, crown, spire);
    group.add(citadel);
    boxColliders.push({
      minX: mx - 18.5,
      maxX: mx + 18.5,
      minZ: mz - 18.5,
      maxZ: mz + 18.5,
      height: baseY + 188,
    });
  }

  // ============================================================================
  // 2. HORIZON INTERNATIONAL AIRPORT ((-1350, 1350))
  // ============================================================================
  let radarDish: THREE.Group | null = null;
  {
    const ax = AIRPORT_CENTER.x;
    const az = AIRPORT_CENTER.z;
    const airportGroup = new THREE.Group();

    // Tarmac Apron Pad
    const apronGeo = new THREE.PlaneGeometry(980, 700);
    apronGeo.rotateX(-Math.PI / 2);
    const apron = new THREE.Mesh(apronGeo, tarmacMat);
    apron.position.set(ax, 0.03, az);
    apron.receiveShadow = true;
    airportGroup.add(apron);
    disposables.push(apronGeo);

    // Connecting Expressway Roads to Airport (along z = 1450 and x = -1450)
    const connTex = textures.asphaltRoad.clone();
    connTex.needsUpdate = true;
    connTex.repeat.set(1, 56);
    const connMat = new THREE.MeshStandardMaterial({
      map: connTex,
      roughness: 0.45,
      metalness: 0.14,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ewConnGeo = new THREE.PlaneGeometry(24, 3400);
    ewConnGeo.rotateX(-Math.PI / 2);
    ewConnGeo.rotateY(Math.PI / 2);
    const ewConn = new THREE.Mesh(ewConnGeo, connMat);
    ewConn.position.set(0, 0.042, 1450);
    ewConn.receiveShadow = true;

    const nsAirportRoadGeo = new THREE.PlaneGeometry(24, 1550);
    nsAirportRoadGeo.rotateX(-Math.PI / 2);
    const nsAirportRoad = new THREE.Mesh(nsAirportRoadGeo, connMat);
    nsAirportRoad.position.set(-1450, 0.042, 750);
    nsAirportRoad.receiveShadow = true;

    airportGroup.add(ewConn, nsAirportRoad);
    disposables.push(connTex, connMat, ewConnGeo, nsAirportRoadGeo);

    // Parallel Runways 09L/27R & 09R/27L
    const rwTex = textures.runwayAsphalt.clone();
    rwTex.needsUpdate = true;
    rwTex.repeat.set(1, 16);
    const rwMat = new THREE.MeshStandardMaterial({
      map: rwTex,
      roughness: 0.42,
      metalness: 0.14,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mainRwGeo = new THREE.PlaneGeometry(48, 880);
    mainRwGeo.rotateX(-Math.PI / 2);
    mainRwGeo.rotateY(Math.PI / 2);
    const rwMain = new THREE.Mesh(mainRwGeo, rwMat);
    rwMain.position.set(ax, 0.055, az + 210);
    rwMain.receiveShadow = true;

    const rwSec = new THREE.Mesh(mainRwGeo, rwMat);
    rwSec.scale.set(0.86, 1, 0.88);
    rwSec.position.set(ax, 0.055, az + 75);
    rwSec.receiveShadow = true;
    airportGroup.add(rwMain, rwSec);
    disposables.push(rwTex, rwMat, mainRwGeo);

    // Runway Edge Lights (instanced amber/blue aviation markers)
    const rwLightGeo = new THREE.SphereGeometry(0.45, 6, 6);
    const rwLightMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const lightPositions: Array<[number, number]> = [];
    for (let lx = ax - 420; lx <= ax + 420; lx += 40) {
      lightPositions.push([lx, az + 210 - 25], [lx, az + 210 + 25]);
      lightPositions.push([lx, az + 75 - 22], [lx, az + 75 + 22]);
    }
    const rwLightInst = new THREE.InstancedMesh(rwLightGeo, rwLightMat, lightPositions.length);
    const lDummy = new THREE.Object3D();
    for (let i = 0; i < lightPositions.length; i++) {
      lDummy.position.set(lightPositions[i][0], 0.42, lightPositions[i][1]);
      lDummy.updateMatrix();
      rwLightInst.setMatrixAt(i, lDummy.matrix);
    }
    rwLightInst.instanceMatrix.needsUpdate = true;
    airportGroup.add(rwLightInst);
    disposables.push(rwLightGeo, rwLightMat);

    // Glass Airport Concourse Terminal
    const termX = ax;
    const termZ = az - 210;
    const termBody = new THREE.Mesh(unitBox, glassSilverMat);
    termBody.scale.set(220, 18, 48);
    termBody.position.set(termX, 9, termZ);
    termBody.castShadow = !isSoftwareGl;
    termBody.receiveShadow = true;

    const termRoof = new THREE.Mesh(unitBox, whiteMat);
    termRoof.scale.set(234, 2.2, 60);
    termRoof.position.set(termX, 18.8, termZ + 2);
    const termNeon = new THREE.Mesh(unitBox, cyanAccentMat);
    termNeon.scale.set(224, 0.7, 50);
    termNeon.position.set(termX, 17.5, termZ);
    airportGroup.add(termBody, termRoof, termNeon);

    boxColliders.push({
      minX: termX - 111,
      maxX: termX + 111,
      minZ: termZ - 25,
      maxZ: termZ + 25,
      height: 20,
    });

    // Air Traffic Control Tower (with rotating radar)
    const atcX = ax + 185;
    const atcZ = az - 195;
    const atcBase = new THREE.Mesh(unitCyl, warmStoneMat);
    atcBase.scale.set(14, 10, 14);
    atcBase.position.set(atcX, 5, atcZ);
    const atcShaft = new THREE.Mesh(unitCyl, whiteMat);
    atcShaft.scale.set(7.2, 46, 7.2);
    atcShaft.position.set(atcX, 28, atcZ);
    atcShaft.castShadow = !isSoftwareGl;
    const atcCab = new THREE.Mesh(new THREE.CylinderGeometry(12, 8.5, 8.5, 8), jadeGlassMat);
    atcCab.position.set(atcX, 54, atcZ);
    const atcRoof = new THREE.Mesh(unitCyl, darkSteelMat);
    atcRoof.scale.set(13, 1.8, 13);
    atcRoof.position.set(atcX, 59, atcZ);
    disposables.push(atcCab.geometry);

    radarDish = new THREE.Group();
    radarDish.position.set(atcX, 62.5, atcZ);
    const rArm = new THREE.Mesh(unitBox, whiteMat);
    rArm.scale.set(7.5, 1.4, 0.8);
    const rMast = new THREE.Mesh(unitCyl, chromeSteelMat);
    rMast.scale.set(0.8, 4, 0.8);
    rMast.position.y = -1.5;
    radarDish.add(rArm, rMast);

    airportGroup.add(atcBase, atcShaft, atcCab, atcRoof, radarDish);
    circleColliders.push({ x: atcX, z: atcZ, radius: 7.5, height: 64 });

    // Curved Steel Aviation Hangars
    const hangarGeo = new THREE.CylinderGeometry(24, 24, 58, 16, 1, false, 0, Math.PI);
    hangarGeo.rotateZ(Math.PI / 2);
    hangarGeo.rotateY(Math.PI / 2);
    disposables.push(hangarGeo);

    for (const hx of [ax - 245, ax - 315]) {
      const hz = az - 185;
      const hangar = new THREE.Mesh(hangarGeo, chromeSteelMat);
      hangar.position.set(hx, 0, hz);
      hangar.castShadow = !isSoftwareGl;
      airportGroup.add(hangar);
      boxColliders.push({
        minX: hx - 25,
        maxX: hx + 25,
        minZ: hz - 30,
        maxZ: hz + 30,
        height: 24,
      });
    }

    // 3 Parked Commercial Airliners on the Airport Apron
    const buildAirliner = (px: number, pz: number, rotY: number) => {
      const jet = new THREE.Group();
      jet.position.set(px, 0, pz);
      jet.rotation.y = rotY;

      const fuse = new THREE.Mesh(unitCyl, whiteMat);
      fuse.rotation.x = Math.PI / 2;
      fuse.scale.set(4.8, 42, 4.8);
      fuse.position.set(0, 3.6, 0);
      fuse.castShadow = !isSoftwareGl;

      const nose = new THREE.Mesh(unitSphere, whiteMat);
      nose.scale.set(4.8, 4.8, 8.5);
      nose.position.set(0, 3.6, -21);

      const cockpit = new THREE.Mesh(unitBox, darkSteelMat);
      cockpit.scale.set(2.6, 1.0, 2.2);
      cockpit.position.set(0, 4.6, -22.2);

      // Swept Wings
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(unitBox, whiteMat);
        wing.scale.set(20, 0.7, 6.2);
        wing.position.set(side * 10.5, 3.0, 1.5);
        wing.rotation.y = side * -0.35;
        wing.castShadow = !isSoftwareGl;

        const eng = new THREE.Mesh(unitCyl, chromeSteelMat);
        eng.rotation.x = Math.PI / 2;
        eng.scale.set(2.1, 5.2, 2.1);
        eng.position.set(side * 7.8, 1.9, -1.2);
        jet.add(wing, eng);
      }

      const tailFin = new THREE.Mesh(unitBox, cyanAccentMat);
      tailFin.scale.set(0.6, 9.2, 5.6);
      tailFin.position.set(0, 8.4, 17.8);
      tailFin.rotation.x = -0.35;

      const hStab = new THREE.Mesh(unitBox, whiteMat);
      hStab.scale.set(14, 0.5, 3.5);
      hStab.position.set(0, 4.1, 18.5);

      // Landing gear struts
      const gear = new THREE.Mesh(unitBox, darkSteelMat);
      gear.scale.set(5.5, 1.8, 18);
      gear.position.set(0, 0.9, -2);

      jet.add(fuse, nose, cockpit, tailFin, hStab, gear);
      airportGroup.add(jet);

      // Solid fuselage collider
      boxColliders.push({
        minX: px - 12,
        maxX: px + 12,
        minZ: pz - 20,
        maxZ: pz + 20,
        height: 12,
      });
    };

    buildAirliner(ax - 130, az - 105, Math.PI * 0.92);
    buildAirliner(ax - 10, az - 105, Math.PI);
    buildAirliner(ax + 110, az - 105, -Math.PI * 0.94);

    group.add(airportGroup);
  }

  // ============================================================================
  // 3. APEX PROVING GROUND PARK ((1350, 1250)): Oval Track, Off-Road, Ramps, Crushers
  // ============================================================================
  {
    const px = PROVING_GROUND_CENTER.x;
    const pz = PROVING_GROUND_CENTER.z;
    const pgGroup = new THREE.Group();

    // High-Speed Oval / Circuit Test Track around Proving Ground perimeter
    const pgTex = textures.circuitRoad.clone();
    pgTex.needsUpdate = true;
    pgTex.repeat.set(1, 56);
    const pgTrackMat = new THREE.MeshStandardMaterial({
      map: pgTex,
      roughness: 0.44,
      metalness: 0.14,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    disposables.push(pgTex, pgTrackMat);

    const trackSegs = 96;
    const tPos: number[] = [];
    const tUv: number[] = [];
    const tIdx: number[] = [];
    const rxOuter = 310;
    const rzOuter = 290;
    const trackHalfW = 15;
    for (let i = 0; i <= trackSegs; i++) {
      const a = (i / trackSegs) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      tPos.push(px + cos * (rxOuter - trackHalfW), 0.04, pz + sin * (rzOuter - trackHalfW));
      tPos.push(px + cos * (rxOuter + trackHalfW), 0.04, pz + sin * (rzOuter + trackHalfW));
      const v = (i / trackSegs) * 48;
      tUv.push(0, v, 1, v);
      if (i < trackSegs) {
        const b = i * 2;
        tIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const ovalGeo = new THREE.BufferGeometry();
    ovalGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
    ovalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
    ovalGeo.setIndex(tIdx);
    ovalGeo.computeVertexNormals();
    const ovalMesh = new THREE.Mesh(ovalGeo, pgTrackMat);
    ovalMesh.receiveShadow = true;
    pgGroup.add(ovalMesh);
    disposables.push(ovalGeo);

    // Asphalt Skidpad & Slalom Pad inside Proving Ground
    const skidGeo = new THREE.CircleGeometry(95, 42);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMesh = new THREE.Mesh(skidGeo, tarmacMat);
    skidMesh.position.set(px + 110, 0.045, pz);
    skidMesh.receiveShadow = true;
    pgGroup.add(skidMesh);
    disposables.push(skidGeo);

    // Painted Skidpad Calibration Rings
    const skidRingGeo = new THREE.RingGeometry(42, 43.8, 42);
    skidRingGeo.rotateX(-Math.PI / 2);
    const skidRing = new THREE.Mesh(skidRingGeo, hazardMat);
    skidRing.position.set(px + 110, 0.065, pz);
    pgGroup.add(skidRing);
    disposables.push(skidRingGeo);

    // Off-Road Proving Course (x: 1045..1285, z: 965..1195) — displaced terrain matching groundHeightAt!
    const offW = 240;
    const offD = 230;
    const offGeo = new THREE.PlaneGeometry(offW, offD, 48, 46);
    offGeo.rotateX(-Math.PI / 2);
    const offPos = offGeo.attributes.position;
    for (let i = 0; i < offPos.count; i++) {
      const vx = offPos.getX(i) + 1165;
      const vz = offPos.getZ(i) + 1080;
      const hy = groundHeightAt(vx, vz);
      offPos.setY(i, hy + 0.06);
    }
    offGeo.computeVertexNormals();
    const offMat = new THREE.MeshStandardMaterial({
      map: textures.offroadDirt,
      roughness: 0.94,
      metalness: 0.03,
    });
    const offMesh = new THREE.Mesh(offGeo, offMat);
    offMesh.position.set(1165, 0, 1080);
    offMesh.receiveShadow = true;
    pgGroup.add(offMesh);
    disposables.push(offGeo, offMat);

    // Off-Road Trail Perimeter Boulders (solid colliders!)
    const boulderGeo = new THREE.DodecahedronGeometry(1, 1);
    const boulderMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.9 });
    disposables.push(boulderGeo, boulderMat);
    const boulderCoords: Array<[number, number, number]> = [
      [1055, 980, 2.2],
      [1120, 975, 2.6],
      [1210, 975, 2.4],
      [1275, 1015, 2.8],
      [1275, 1140, 2.5],
      [1055, 1170, 2.3],
      [1155, 1188, 2.1],
    ];
    for (const [bx, bz, br] of boulderCoords) {
      const by = groundHeightAt(bx, bz);
      const b = new THREE.Mesh(boulderGeo, boulderMat);
      b.scale.set(br, br * 0.72, br);
      b.position.set(bx, by + br * 0.35, bz);
      b.castShadow = !isSoftwareGl;
      pgGroup.add(b);
      circleColliders.push({ x: bx, z: bz, radius: br * 0.88, height: by + br * 1.4 });
    }

    // 4 Industrial Hydraulic Car Crushers (southwest quadrant: x=1100..1240, z=1340..1460)
    const crusherPadGeo = new THREE.PlaneGeometry(180, 150);
    crusherPadGeo.rotateX(-Math.PI / 2);
    const crusherPad = new THREE.Mesh(crusherPadGeo, tarmacMat);
    crusherPad.position.set(1170, 0.045, 1405);
    crusherPad.receiveShadow = true;
    pgGroup.add(crusherPad);
    disposables.push(crusherPadGeo);

    const crusherCenters: Array<[number, number, number]> = [
      [1135, 1365, 0.0],
      [1210, 1365, 1.4],
      [1135, 1445, 2.6],
      [1210, 1445, 3.8],
    ];

    for (const [cx, cz, phaseOffset] of crusherCenters) {
      const frame = new THREE.Group();
      frame.position.set(cx, 0, cz);

      // Steel Anvil Base Pad
      const anvil = new THREE.Mesh(unitBox, darkSteelMat);
      anvil.scale.set(16, 0.25, 18);
      anvil.position.y = 0.08;
      frame.add(anvil);

      const stripeFloor = new THREE.Mesh(unitBox, hazardMat);
      stripeFloor.scale.set(16.6, 0.12, 18.6);
      stripeFloor.position.y = 0.04;
      frame.add(stripeFloor);

      // 4 Heavy Corner Steel Gantry Columns (registered as solid colliders so cars enter along Z!)
      for (const [colX, colZ] of [
        [-6.8, -6.5],
        [6.8, -6.5],
        [-6.8, 6.5],
        [6.8, 6.5],
      ] as const) {
        const col = new THREE.Mesh(unitBox, hazardMat);
        col.scale.set(1.6, 9.4, 1.6);
        col.position.set(colX, 4.7, colZ);
        col.castShadow = !isSoftwareGl;
        frame.add(col);

        boxColliders.push({
          minX: cx + colX - 0.85,
          maxX: cx + colX + 0.85,
          minZ: cz + colZ - 0.85,
          maxZ: cz + colZ + 0.85,
          height: 9.5,
        });
      }

      // Top Gantry Bridge Crown
      const topBeam = new THREE.Mesh(unitBox, darkSteelMat);
      topBeam.scale.set(15.6, 1.8, 15.0);
      topBeam.position.set(0, 9.2, 0);
      frame.add(topBeam);

      // Hydraulic Ram Cylinder + Moving Crusher Plate
      const pistonMesh = new THREE.Mesh(unitCyl, chromeSteelMat);
      pistonMesh.scale.set(1.8, 5.5, 1.8);
      pistonMesh.position.set(0, 6.5, 0);
      frame.add(pistonMesh);

      const plateGroup = new THREE.Group();
      const ramBlock = new THREE.Mesh(unitBox, hazardMat);
      ramBlock.scale.set(11.4, 1.5, 11.4);
      ramBlock.castShadow = !isSoftwareGl;
      plateGroup.add(ramBlock);

      // Industrial Crusher Teeth beneath plate
      for (const tx of [-3.6, 0, 3.6]) {
        for (const tz of [-3.6, 0, 3.6]) {
          const tooth = new THREE.Mesh(unitCone, darkSteelMat);
          tooth.rotation.x = Math.PI;
          tooth.scale.set(1.2, 0.75, 1.2);
          tooth.position.set(tx, -0.95, tz);
          plateGroup.add(tooth);
        }
      }
      plateGroup.position.set(0, 5.0, 0);
      frame.add(plateGroup);

      pgGroup.add(frame);
      crushers.push({
        x: cx,
        z: cz,
        halfW: 5.7,
        halfD: 5.7,
        phaseOffset,
        speed: 1.45,
        plateGroup,
        pistonMesh,
        plateBottomY: 4.0,
        isDescending: false,
      });
    }

    // Proving Ground Entrance Archway Banner (at x = 1020, z = 1450)
    const arch = new THREE.Group();
    arch.position.set(1010, 0, 1450);
    arch.rotation.y = Math.PI / 2;
    const pL = new THREE.Mesh(unitBox, hazardMat);
    pL.scale.set(1.8, 10, 1.8);
    pL.position.set(-14, 5, 0);
    const pR = new THREE.Mesh(unitBox, hazardMat);
    pR.scale.set(1.8, 10, 1.8);
    pR.position.set(14, 5, 0);
    const archBeam = new THREE.Mesh(unitBox, darkSteelMat);
    archBeam.scale.set(30, 2.2, 2.2);
    archBeam.position.set(0, 9.8, 0);
    const archGlow = new THREE.Mesh(unitBox, cyanAccentMat);
    archGlow.scale.set(26, 0.75, 2.4);
    archGlow.position.set(0, 9.8, 0);
    arch.add(pL, pR, archBeam, archGlow);
    pgGroup.add(arch);

    boxColliders.push(
      { minX: 1009, maxX: 1011, minZ: 1435, maxZ: 1437, height: 10 },
      { minX: 1009, maxX: 1011, minZ: 1463, maxZ: 1465, height: 10 }
    );

    group.add(pgGroup);
  }

  // ============================================================================
  // 4. MOUNTAIN ASCENT HIGHWAY (z = -6400..-8660) & FROSTPEAK SNOW PARK (0, -8660, y=92m)
  // ============================================================================
  const gondolas: GondolaCabinState[] = [];
  const gondolaStart = new THREE.Vector3(92, SNOW_PARK_CENTER.y + 12, -8560);
  const gondolaEnd = new THREE.Vector3(175, SNOW_PARK_CENTER.y + 42, -8920);
  {
    const mtnGroup = new THREE.Group();

    // 4A. Conforming Sloped Mountain Highway Ribbon (samples groundHeightAt every step!)
    const segs = 120;
    const halfW = 14.5;
    const mPos: number[] = [];
    const mUv: number[] = [];
    const mIdx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const z = THREE.MathUtils.lerp(MOUNTAIN_ROAD_Z_START, MOUNTAIN_ROAD_Z_END + 140, t);
      const y = groundHeightAt(0, z) + 0.14;
      mPos.push(-halfW, y, z, halfW, y, z);
      const v = t * 84;
      mUv.push(0, v, 1, v);
      if (i < segs) {
        const b = i * 2;
        mIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const mRoadGeo = new THREE.BufferGeometry();
    mRoadGeo.setAttribute('position', new THREE.Float32BufferAttribute(mPos, 3));
    mRoadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(mUv, 2));
    mRoadGeo.setIndex(mIdx);
    mRoadGeo.computeVertexNormals();

    const mRoadTex = textures.asphaltRoad.clone();
    mRoadTex.needsUpdate = true;
    const mRoadMat = new THREE.MeshStandardMaterial({
      map: mRoadTex,
      roughness: 0.48,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mRoadMesh = new THREE.Mesh(mRoadGeo, mRoadMat);
    mRoadMesh.receiveShadow = true;
    mtnGroup.add(mRoadMesh);
    disposables.push(mRoadGeo, mRoadTex, mRoadMat);

    // Mountain Highway Safety Guardrail Posts (solid circle colliders!)
    const guardPostGeo = new THREE.BoxGeometry(0.32, 1.05, 0.32);
    const guardPostMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.6 });
    const gPosts: Array<[number, number, number]> = [];
    for (let gz = MOUNTAIN_ROAD_Z_START - 60; gz >= MOUNTAIN_ROAD_Z_END + 180; gz -= 55) {
      const gy = groundHeightAt(0, gz);
      gPosts.push([-16.2, gy + 0.5, gz], [16.2, gy + 0.5, gz]);
      circleColliders.push({ x: -16.2, z: gz, radius: 0.55, height: gy + 1.5 });
      circleColliders.push({ x: 16.2, z: gz, radius: 0.55, height: gy + 1.5 });
    }
    const gpInst = new THREE.InstancedMesh(guardPostGeo, guardPostMat, gPosts.length);
    const gDummy = new THREE.Object3D();
    for (let i = 0; i < gPosts.length; i++) {
      gDummy.position.set(gPosts[i][0], gPosts[i][1], gPosts[i][2]);
      gDummy.updateMatrix();
      gpInst.setMatrixAt(i, gDummy.matrix);
    }
    gpInst.instanceMatrix.needsUpdate = true;
    mtnGroup.add(gpInst);
    disposables.push(guardPostGeo, guardPostMat);

    // 4B. Frostpeak Snow Park Plateau Surface (x: -210..210, z: -8880..-8440, y = 92m)
    const sx = SNOW_PARK_CENTER.x;
    const sz = SNOW_PARK_CENTER.z;
    const sy = SNOW_PARK_CENTER.y;

    const snowPadGeo = new THREE.PlaneGeometry(410, 420);
    snowPadGeo.rotateX(-Math.PI / 2);
    const snowMat = new THREE.MeshStandardMaterial({
      map: textures.snowSurface,
      roughness: 0.62,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const snowPad = new THREE.Mesh(snowPadGeo, snowMat);
    snowPad.position.set(sx, sy + 0.08, sz);
    snowPad.receiveShadow = true;
    mtnGroup.add(snowPad);
    disposables.push(snowPadGeo, snowMat);

    // Frozen Frostpeak Ice Drift Basin Circle
    const iceGeo = new THREE.CircleGeometry(72, 36);
    iceGeo.rotateX(-Math.PI / 2);
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.12,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const iceRink = new THREE.Mesh(iceGeo, iceMat);
    iceRink.position.set(sx + 65, sy + 0.12, sz - 60);
    iceRink.receiveShadow = true;
    mtnGroup.add(iceRink);
    disposables.push(iceGeo, iceMat);

    // Timber Frostpeak Ski Lodge (-125, -8680, y = 92m)
    const lodgeX = -125;
    const lodgeZ = -8680;
    const lodgeMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.85 });
    const lodgeGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.1,
    });
    disposables.push(lodgeMat, lodgeGlowMat);

    const lodge = new THREE.Group();
    lodge.position.set(lodgeX, sy, lodgeZ);
    const lBody = new THREE.Mesh(unitBox, lodgeMat);
    lBody.scale.set(44, 11, 28);
    lBody.position.y = 5.5;
    lBody.castShadow = !isSoftwareGl;
    const lRoof = new THREE.Mesh(new THREE.ConeGeometry(34, 13, 4), snowMat);
    lRoof.rotation.y = Math.PI / 4;
    lRoof.position.y = 17;
    const lWin = new THREE.Mesh(unitBox, lodgeGlowMat);
    lWin.scale.set(32, 4.2, 0.3);
    lWin.position.set(0, 5.2, 14.1);
    const chimney = new THREE.Mesh(unitBox, darkSteelMat);
    chimney.scale.set(3.2, 19, 3.2);
    chimney.position.set(-14, 12, -4);
    lodge.add(lBody, lRoof, lWin, chimney);
    mtnGroup.add(lodge);
    disposables.push(lRoof.geometry);

    boxColliders.push({
      minX: lodgeX - 22.5,
      maxX: lodgeX + 22.5,
      minZ: lodgeZ - 14.5,
      maxZ: lodgeZ + 14.5,
      height: sy + 18,
    });

    // Ski Lift Towers + Overhead Cable + Moving Gondola Cabins
    for (const [px, py, pz] of [
      [gondolaStart.x, sy, gondolaStart.z],
      [(gondolaStart.x + gondolaEnd.x) * 0.5, sy + 15, (gondolaStart.z + gondolaEnd.z) * 0.5],
      [gondolaEnd.x, sy + 30, gondolaEnd.z],
    ] as const) {
      const pylon = new THREE.Mesh(unitCyl, darkSteelMat);
      pylon.scale.set(1.8, 16, 1.8);
      pylon.position.set(px, py + 7, pz);
      const bar = new THREE.Mesh(unitBox, hazardMat);
      bar.scale.set(9, 0.8, 0.8);
      bar.position.set(px, py + 13.5, pz);
      mtnGroup.add(pylon, bar);
      circleColliders.push({ x: px, z: pz, radius: 1.3, height: py + 15 });
    }

    // Overhead Cable Line
    const cableLen = gondolaStart.distanceTo(gondolaEnd);
    const cableGeo = new THREE.CylinderGeometry(0.14, 0.14, cableLen, 6);
    cableGeo.rotateX(Math.PI / 2);
    const cable = new THREE.Mesh(cableGeo, darkSteelMat);
    cable.position.lerpVectors(gondolaStart, gondolaEnd, 0.5);
    cable.lookAt(gondolaEnd);
    mtnGroup.add(cable);
    disposables.push(cableGeo);

    for (let gIdx = 0; gIdx < 3; gIdx++) {
      const cab = new THREE.Group();
      const box = new THREE.Mesh(unitBox, aviationRedMat);
      box.scale.set(3.2, 2.8, 3.8);
      box.position.y = -2.6;
      const hangarPole = new THREE.Mesh(unitCyl, chromeSteelMat);
      hangarPole.scale.set(0.18, 2.2, 0.18);
      hangarPole.position.y = -0.8;
      cab.add(box, hangarPole);
      mtnGroup.add(cab);
      gondolas.push({ mesh: cab, tOffset: gIdx / 3 });
    }

    // Snow-Dusted Frostpeak Spruce Trees around Snow Park (solid trunks!)
    const snowTreeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.9 });
    const snowTreeConeMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.78 });
    const snowTreePositions: Array<[number, number]> = [
      [-165, -8520],
      [-175, -8600],
      [-160, -8760],
      [-95, -8820],
      [145, -8500],
      [155, -8700],
      [130, -8820],
      [-45, -8840],
      [40, -8845],
    ];
    for (const [stx, stz] of snowTreePositions) {
      const sty = groundHeightAt(stx, stz);
      const tGroup = new THREE.Group();
      tGroup.position.set(stx, sty, stz);
      const tr = new THREE.Mesh(unitCyl, snowTreeTrunkMat);
      tr.scale.set(1.0, 5.2, 1.0);
      tr.position.y = 2.6;
      const c1 = new THREE.Mesh(unitCone, snowTreeConeMat);
      c1.scale.set(6.4, 7.5, 6.4);
      c1.position.y = 6.5;
      const c2 = new THREE.Mesh(unitCone, snowTreeConeMat);
      c2.scale.set(4.8, 6.5, 4.8);
      c2.position.y = 10.2;
      tGroup.add(tr, c1, c2);
      mtnGroup.add(tGroup);
      circleColliders.push({ x: stx, z: stz, radius: 0.9, height: sty + 14 });
    }
    disposables.push(snowTreeTrunkMat, snowTreeConeMat);

    group.add(mtnGroup);
  }

  return {
    group,
    update: (dt: number, elapsedSec: number) => {
      // Rotate Airport ATC Radar Dish
      if (radarDish) {
        radarDish.rotation.y = elapsedSec * 1.15;
      }

      // Gently spin Horizon Celestial Observation Wheel
      if (celestialWheelRotor) {
        celestialWheelRotor.rotation.z += dt * 0.14;
      }

      // Animate Hydraulic Car Crushers smoothly up & slam down
      for (const c of crushers) {
        const cycle = Math.sin(elapsedSec * c.speed + c.phaseOffset);
        // Asymmetric hydraulic motion: quick heavy slam down, steady lift back up
        const norm = (cycle + 1) * 0.5; // 0..1
        const eased = Math.pow(norm, 1.6);
        const plateCenterY = 0.95 + eased * 4.4; // plate halfH = 0.75 -> bottom 0.20m .. 4.6m
        const prevY = c.plateBottomY;
        c.plateBottomY = plateCenterY - 0.75;
        c.isDescending = c.plateBottomY < prevY - 0.002;
        c.plateGroup.position.y = plateCenterY;

        const pistonTop = 9.0;
        const pistonBottom = plateCenterY + 0.6;
        const pistonLen = Math.max(0.5, pistonTop - pistonBottom);
        c.pistonMesh.scale.set(1.8, pistonLen, 1.8);
        c.pistonMesh.position.y = pistonBottom + pistonLen * 0.5;
      }

      // Move Ski Lift Gondolas back & forth along mountain cable
      for (const g of gondolas) {
        const pingPong = 0.5 + 0.5 * Math.sin(elapsedSec * 0.16 + g.tOffset * Math.PI * 2);
        g.mesh.position.lerpVectors(gondolaStart, gondolaEnd, pingPong);
      }
    },
    getCrushers: () =>
      crushers.map((c) => ({
        x: c.x,
        z: c.z,
        halfW: c.halfW,
        halfD: c.halfD,
        plateBottomY: c.plateBottomY,
        plateTopY: c.plateBottomY + 1.5,
        isDescending: c.isDescending,
      })),
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
