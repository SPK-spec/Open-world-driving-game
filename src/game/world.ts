import * as THREE from 'three';
import type { TimeOfDay } from '../types/game';
import type { ProceduralTextureSet } from './textures';
import { buildWorldScenery } from './scenery';

import {
  AVENUE_OFFSETS,
  AVENUE_WIDTH,
  getIntersectionSignal,
  getZoneAt,
  groundHeightAt,
  HIGHWAY_SPUR_COORDS,
  isActiveValleyRoadLine,
  isNearExpandedRoad,
  JUMP_RAMPS,
  MAIN_HIGHWAY_WIDTH,
  MIDTOWN_PERIMETER_OFFSET,
  OUTER_METRO_RING_R,
  OUTER_METRO_STEP,
  PONDS,
  SATELLITE_CITIES,
  SATELLITE_GRID_OFFSETS,
  SIDE_STREET_WIDTH,
  SIGNAL_COORDS,
  SUBURBAN_OFFSETS,
  surfaceHeightAt,
  VALLEY_ROAD_STEP,
  WATER_LEVEL,
  WORLD_RADIUS,
  type CrusherObstacle,
  type WorldBoxCollider,
  type WorldCircleCollider,
} from './worldZones';
export * from './worldZones';
import { buildWorldLandmarks } from './landmarks';

interface SignalLightGroup {
  ix: number;
  iz: number;
  nsRed: THREE.Mesh[];
  nsYellow: THREE.Mesh[];
  nsGreen: THREE.Mesh[];
  ewRed: THREE.Mesh[];
  ewYellow: THREE.Mesh[];
  ewGreen: THREE.Mesh[];
}

export interface OpenWorldHandle {
  group: THREE.Group;
  colliders: WorldBoxCollider[];
  circleColliders: WorldCircleCollider[];
  getCrushers: () => CrusherObstacle[];
  skyLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  buildingMat: THREE.MeshStandardMaterial;
  waterMat: THREE.MeshPhysicalMaterial;
  getWorldTime: () => number;
  update: (dt: number) => void;
  setTimeOfDay: (mode: TimeOfDay, scene: THREE.Scene) => void;
  dispose: () => void;
}

export function buildOpenWorld(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean
): OpenWorldHandle {
  const worldGroup = new THREE.Group();
  const colliders: WorldBoxCollider[] = [];
  const circleColliders: WorldCircleCollider[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  // Lighting Rig (3-point outdoor warm/cool contrast)
  const skyLight = new THREE.HemisphereLight(0x93c5fd, 0x334155, 0.9);
  scene.add(skyLight);

  const sunLight = new THREE.DirectionalLight(0xffedd5, 2.35);
  sunLight.position.set(180, 210, 120);
  sunLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 360;
    const d = 105;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0006;
    sunLight.shadow.normalBias = 0.025;
  }
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
  rimLight.position.set(-140, 90, 180);
  scene.add(rimLight);

  // 1. Earth-Scale Continental Terrain Mesh (26,000m x 26,000m) with Biome Color Grading
  const terrainSize = 26000;
  const segs = 360;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const terrainColors = new Float32Array(posAttr.count * 3);

  const cShore = new THREE.Color(0xc2b280);
  const cValley = new THREE.Color(0x6c8f58);
  const cCanyon = new THREE.Color(0xb67b56);
  const cHill = new THREE.Color(0x8e8669);
  const cRock = new THREE.Color(0x6b7280);
  const cSnow = new THREE.Color(0xeef4f8);
  const cOffroad = new THREE.Color(0x6f523b);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const h = groundHeightAt(vx, vz);
    const rr = Math.hypot(vx, vz);
    const inOffroadMogul = vx > 1045 && vx < 1285 && vz > 965 && vz < 1195;
    const inSpireOffroad = vx > -286 && vx < -124 && vz > 16 && vz < 97;
    const nearFlatRoad =
      vz > -6380 &&
      !inOffroadMogul &&
      !inSpireOffroad &&
      h >= -0.05 &&
      h <= 0.05 &&
      (Math.abs(vx) < 95 ||
        Math.abs(vz) < 95 ||
        Math.abs(rr - 620) < 95 ||
        Math.abs(rr - 2600) < 95 ||
        Math.abs(rr - 6400) < 95 ||
        (Math.abs(vx) < 510 && Math.abs(vz) < 510) ||
        (Math.abs(vx) < 380 && Math.abs(vz) < 660) ||
        (Math.abs(vz) < 380 && Math.abs(vx) < 660) ||
        (vx > -1920 && vx < -760 && vz > 880 && vz < 1780) ||
        (vx > 920 && vx < 1780 && vz > 820 && vz < 1680) ||
        (Math.abs(vz - 1450) < 75 && vx > -1920 && vx < 1780) ||
        (Math.abs(vx + 1450) < 75 && vz > -20 && vz < 1780) ||
        HIGHWAY_SPUR_COORDS.some(
          (s) =>
            (Math.abs(vx) < 400 && Math.abs(vz - s) < 210) ||
            (Math.abs(vz) < 400 && Math.abs(vx - s) < 210)
        ) ||
        isNearExpandedRoad(vx, vz, 18));
    const nearExpandedHillRoad =
      !nearFlatRoad &&
      !inOffroadMogul &&
      !inSpireOffroad &&
      vz > -6380 &&
      h > 0.35 &&
      isNearExpandedRoad(vx, vz, 24);
    posAttr.setY(
      i,
      nearFlatRoad
        ? -0.16
        : inSpireOffroad
          ? -0.45
          : nearExpandedHillRoad
            ? h - 0.36
            : h
    );

    const westT = THREE.MathUtils.smoothstep(-vx, 800, 4500);
    const grassOrCanyon = cTmp.lerpColors(cValley, cCanyon, westT * 0.72);

    if (inOffroadMogul || inSpireOffroad) {
      cTmp.copy(cOffroad);
    } else if (vz < -8360 && vz > -8940 && Math.abs(vx) < 260) {
      cTmp.copy(cSnow);
    } else if (h < WATER_LEVEL + 0.55) {
      cTmp.copy(cShore);
    } else if (h < 18) {
      const t = THREE.MathUtils.clamp(h / 18, 0, 1);
      cTmp.lerpColors(grassOrCanyon, cHill, t * 0.55);
    } else if (h < 84) {
      const t = THREE.MathUtils.clamp((h - 18) / 66, 0, 1);
      cTmp.lerpColors(cHill, cRock, t);
    } else {
      const t = THREE.MathUtils.clamp((h - 84) / 36, 0, 1);
      cTmp.lerpColors(cRock, cSnow, t);
    }

    terrainColors[i * 3] = cTmp.r;
    terrainColors[i * 3 + 1] = cTmp.g;
    terrainColors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrainGrass,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  worldGroup.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // 1b. Reflective Water Surfaces: Ponds, Lakes & Earth Ocean Horizon
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e7490,
    roughness: 0.08,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    transparent: true,
    opacity: 0.88,
    envMapIntensity: 1.5,
  });
  disposables.push(waterMat);

  const oceanGeo = new THREE.RingGeometry(11000, 26000, 64);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMesh = new THREE.Mesh(oceanGeo, waterMat);
  oceanMesh.position.y = WATER_LEVEL - 0.15;
  worldGroup.add(oceanMesh);
  disposables.push(oceanGeo);

  const pondGeo = new THREE.CircleGeometry(1, 48);
  pondGeo.rotateX(-Math.PI / 2);
  disposables.push(pondGeo);

  const pierWoodMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.85 });
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9, metalness: 0.05 });
  const reedGeo = new THREE.CylinderGeometry(0.04, 0.07, 1.5, 5);
  reedGeo.translate(0, 0.75, 0);
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.85 });
  disposables.push(pierWoodMat, rockGeo, rockMat, reedGeo, reedMat);

  const rockCoords: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }> = [];
  const reedCoords: Array<{ x: number; y: number; z: number; s: number }> = [];

  let wSeed = 9187;
  const wRand = () => {
    wSeed = (wSeed * 16807) % 2147483647;
    return (wSeed - 1) / 2147483646;
  };

  for (let pIdx = 0; pIdx < PONDS.length; pIdx++) {
    const pond = PONDS[pIdx];
    const pMesh = new THREE.Mesh(pondGeo, waterMat);
    pMesh.scale.set(pond.rx * 1.15, 1, pond.rz * 1.15);
    pMesh.position.set(pond.x, WATER_LEVEL, pond.z);
    pMesh.receiveShadow = !isSoftwareGl;
    worldGroup.add(pMesh);

    if (pIdx < 3) {
      const pier = new THREE.Group();
      const deckGeo = new THREE.BoxGeometry(3.2, 0.22, 16);
      const deck = new THREE.Mesh(deckGeo, pierWoodMat);
      deck.position.set(0, 0.55, 0);
      pier.add(deck);
      disposables.push(deckGeo);

      const postGeo = new THREE.CylinderGeometry(0.12, 0.14, 1.8, 6);
      disposables.push(postGeo);
      for (const pz of [-6, -2, 2, 6]) {
        for (const px of [-1.35, 1.35]) {
          const post = new THREE.Mesh(postGeo, pierWoodMat);
          post.position.set(px, -0.1, pz);
          pier.add(post);
        }
      }
      pier.position.set(pond.x, WATER_LEVEL + 0.15, pond.z - pond.rz * 0.86);
      worldGroup.add(pier);
    }

    const rockCount = pond.rx > 200 ? 28 : 16;
    for (let i = 0; i < rockCount; i++) {
      const a = (i / rockCount) * Math.PI * 2 + wRand() * 0.25;
      const radMult = 0.94 + wRand() * 0.16;
      const rx = pond.x + Math.cos(a) * pond.rx * radMult;
      const rz = pond.z + Math.sin(a) * pond.rz * radMult;
      const ry = groundHeightAt(rx, rz);
      rockCoords.push({
        x: rx,
        y: ry - 0.15,
        z: rz,
        sx: 0.7 + wRand() * 1.6,
        sy: 0.45 + wRand() * 0.9,
        sz: 0.7 + wRand() * 1.5,
        rot: wRand() * Math.PI * 2,
      });
    }

    const reedCount = pond.rx > 200 ? 48 : 26;
    for (let i = 0; i < reedCount; i++) {
      const a = (i / reedCount) * Math.PI * 2 + wRand() * 0.2;
      const radMult = 0.88 + wRand() * 0.14;
      const rx = pond.x + Math.cos(a) * pond.rx * radMult;
      const rz = pond.z + Math.sin(a) * pond.rz * radMult;
      const ry = groundHeightAt(rx, rz);
      if (ry > WATER_LEVEL - 0.55 && ry < WATER_LEVEL + 0.65) {
        reedCoords.push({ x: rx, y: ry - 0.05, z: rz, s: 0.8 + wRand() * 0.65 });
      }
    }
  }

  if (rockCoords.length > 0) {
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCoords.length);
    const rd = new THREE.Object3D();
    for (let i = 0; i < rockCoords.length; i++) {
      const r = rockCoords[i];
      rd.position.set(r.x, r.y, r.z);
      rd.rotation.set(r.rot * 0.3, r.rot, 0);
      rd.scale.set(r.sx, r.sy, r.sz);
      rd.updateMatrix();
      rockInst.setMatrixAt(i, rd.matrix);
    }
    rockInst.instanceMatrix.needsUpdate = true;
    rockInst.computeBoundingSphere();
    worldGroup.add(rockInst);
  }

  if (reedCoords.length > 0) {
    const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reedCoords.length);
    const rd = new THREE.Object3D();
    for (let i = 0; i < reedCoords.length; i++) {
      const r = reedCoords[i];
      rd.position.set(r.x, r.y, r.z);
      rd.rotation.set((wRand() - 0.5) * 0.18, wRand() * Math.PI, (wRand() - 0.5) * 0.18);
      rd.scale.setScalar(r.s);
      rd.updateMatrix();
      reedInst.setMatrixAt(i, rd.matrix);
    }
    reedInst.instanceMatrix.needsUpdate = true;
    reedInst.computeBoundingSphere();
    worldGroup.add(reedInst);
  }

  // 2. Polished 30m-Wide Trans-Continental 4-Lane Highways & Multi-Avenue Metro Grid
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltRoad,
    roughness: 0.44,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.push(roadMat);

  const nsRoadTex = textures.asphaltRoad.clone();
  nsRoadTex.needsUpdate = true;
  nsRoadTex.repeat.set(1, 540);
  const nsRoadMat = roadMat.clone();
  nsRoadMat.map = nsRoadTex;
  disposables.push(nsRoadTex, nsRoadMat);

  // N-S Interstate spans z = -6420 .. +10800 (where Mountain Ascent Highway seamlessly takes over!)
  const nsFlatLen = 17220;
  const nsRoadGeo = new THREE.PlaneGeometry(MAIN_HIGHWAY_WIDTH, nsFlatLen, 1, 180);
  nsRoadGeo.rotateX(-Math.PI / 2);
  const nsRoad = new THREE.Mesh(nsRoadGeo, nsRoadMat);
  nsRoad.position.set(0, 0.04, 2190);
  nsRoad.receiveShadow = true;
  worldGroup.add(nsRoad);
  disposables.push(nsRoadGeo);

  const ewRoadTex = textures.asphaltRoad.clone();
  ewRoadTex.needsUpdate = true;
  ewRoadTex.repeat.set(1, 680);
  const ewRoadMat = roadMat.clone();
  ewRoadMat.map = ewRoadTex;
  disposables.push(ewRoadTex, ewRoadMat);

  const highwayLen = 21600;
  const ewRoadGeo = new THREE.PlaneGeometry(MAIN_HIGHWAY_WIDTH, highwayLen, 1, 200);
  ewRoadGeo.rotateX(-Math.PI / 2);
  ewRoadGeo.rotateY(Math.PI / 2);
  const ewRoad = new THREE.Mesh(ewRoadGeo, ewRoadMat);
  ewRoad.position.y = 0.046;
  ewRoad.receiveShadow = true;
  worldGroup.add(ewRoad);
  disposables.push(ewRoadGeo);

  // Expanded 5x5 Metro Boulevard Grid (±110m & ±300m, 24m wide, 1,240m long)
  const aveRoadTex = textures.asphaltRoad.clone();
  aveRoadTex.needsUpdate = true;
  aveRoadTex.repeat.set(1, 44);
  const aveRoadMat = roadMat.clone();
  aveRoadMat.map = aveRoadTex;
  disposables.push(aveRoadTex, aveRoadMat);

  const aveGeo = new THREE.PlaneGeometry(AVENUE_WIDTH, 1240, 1, 24);
  aveGeo.rotateX(-Math.PI / 2);
  disposables.push(aveGeo);

  for (const offset of [-300, -110, 110, 300]) {
    const rNS = new THREE.Mesh(aveGeo, aveRoadMat);
    rNS.position.set(offset, 0.04, 0);
    rNS.receiveShadow = true;
    worldGroup.add(rNS);

    const rEW = new THREE.Mesh(aveGeo, aveRoadMat);
    rEW.rotation.y = Math.PI / 2;
    rEW.position.set(0, 0.043, offset);
    rEW.receiveShadow = true;
    worldGroup.add(rEW);
  }

  // Outer Suburban Loop Side Streets (±460m, 16m wide) + 8 Highway Side-Going Township Grids
  const sideRoadTex = textures.asphaltRoad.clone();
  sideRoadTex.needsUpdate = true;
  sideRoadTex.repeat.set(1, 32);
  const sideRoadMat = roadMat.clone();
  sideRoadMat.map = sideRoadTex;
  const subLoopGeo = new THREE.PlaneGeometry(SIDE_STREET_WIDTH, 980, 1, 16);
  subLoopGeo.rotateX(-Math.PI / 2);
  const spurMainGeo = new THREE.PlaneGeometry(SIDE_STREET_WIDTH, 720, 1, 12);
  spurMainGeo.rotateX(-Math.PI / 2);
  const spurFrontGeo = new THREE.PlaneGeometry(SIDE_STREET_WIDTH, 360, 1, 8);
  spurFrontGeo.rotateX(-Math.PI / 2);
  disposables.push(sideRoadTex, sideRoadMat, subLoopGeo, spurMainGeo, spurFrontGeo);

  for (const off of SUBURBAN_OFFSETS) {
    const subNS = new THREE.Mesh(subLoopGeo, sideRoadMat);
    subNS.position.set(off, 0.038, 0);
    subNS.receiveShadow = true;
    worldGroup.add(subNS);

    const subEW = new THREE.Mesh(subLoopGeo, sideRoadMat);
    subEW.rotation.y = Math.PI / 2;
    subEW.position.set(0, 0.041, off);
    subEW.receiveShadow = true;
    worldGroup.add(subEW);
  }

  for (const s of HIGHWAY_SPUR_COORDS) {
    // Cross-street branching East & West off the N-S Interstate
    const spNS = new THREE.Mesh(spurMainGeo, sideRoadMat);
    spNS.rotation.y = Math.PI / 2;
    spNS.position.set(0, 0.039, s);
    spNS.receiveShadow = true;
    worldGroup.add(spNS);

    for (const fx of [-110, 110]) {
      const fStreet = new THREE.Mesh(spurFrontGeo, sideRoadMat);
      fStreet.position.set(fx, 0.041, s);
      fStreet.receiveShadow = true;
      worldGroup.add(fStreet);
    }

    // Cross-street branching North & South off the E-W Interstate
    const spEW = new THREE.Mesh(spurMainGeo, sideRoadMat);
    spEW.position.set(s, 0.039, 0);
    spEW.receiveShadow = true;
    worldGroup.add(spEW);

    for (const fz of [-110, 110]) {
      const fStreet = new THREE.Mesh(spurFrontGeo, sideRoadMat);
      fStreet.rotation.y = Math.PI / 2;
      fStreet.position.set(s, 0.041, fz);
      fStreet.receiveShadow = true;
      worldGroup.add(fStreet);
    }
  }

  // Satellite City Road Networks (East Harbor & West Mesa)
  const satRoadTex = textures.asphaltRoad.clone();
  satRoadTex.needsUpdate = true;
  satRoadTex.repeat.set(1, 18);
  const satRoadMat = roadMat.clone();
  satRoadMat.map = satRoadTex;
  const satGeo = new THREE.PlaneGeometry(24, 520);
  satGeo.rotateX(-Math.PI / 2);
  disposables.push(satRoadTex, satRoadMat, satGeo);

  for (const city of [
    { cx: 3200, cz: -2800 },
    { cx: -3400, cz: 2900 },
  ]) {
    const baseY = groundHeightAt(city.cx, city.cz);
    for (const d of [-85, 0, 85]) {
      const srNS = new THREE.Mesh(satGeo, satRoadMat);
      srNS.position.set(city.cx + d, baseY + 0.05, city.cz);
      srNS.receiveShadow = true;
      worldGroup.add(srNS);

      const srEW = new THREE.Mesh(satGeo, satRoadMat);
      srEW.rotation.y = Math.PI / 2;
      srEW.position.set(city.cx, baseY + 0.055, city.cz + d);
      srEW.receiveShadow = true;
      worldGroup.add(srEW);
    }
  }

  // 2b. Clean Polished Intersection Pads, Stop Bars, Pedestrian Crosswalks & Sidewalk Curbs
  const intMat = new THREE.MeshStandardMaterial({
    map: textures.intersectionRoad,
    roughness: 0.42,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const stripeGeo = new THREE.PlaneGeometry(1.15, 4.4);
  stripeGeo.rotateX(-Math.PI / 2);
  const stopBarGeo = new THREE.PlaneGeometry(11.5, 0.85);
  stopBarGeo.rotateX(-Math.PI / 2);
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  disposables.push(intMat, stripeGeo, stopBarGeo, stripeMat);

  const intPadMainGeo = new THREE.PlaneGeometry(MAIN_HIGHWAY_WIDTH + 1, MAIN_HIGHWAY_WIDTH + 1);
  intPadMainGeo.rotateX(-Math.PI / 2);
  const intPadAveGeo = new THREE.PlaneGeometry(AVENUE_WIDTH + 1, AVENUE_WIDTH + 1);
  intPadAveGeo.rotateX(-Math.PI / 2);
  disposables.push(intPadMainGeo, intPadAveGeo);

  const stripeMatrices: THREE.Matrix4[] = [];
  const stopBarMatrices: THREE.Matrix4[] = [];
  const cwDummy = new THREE.Object3D();

  for (const ix of AVENUE_OFFSETS) {
    for (const iz of AVENUE_OFFSETS) {
      const halfW = (ix === 0 ? MAIN_HIGHWAY_WIDTH : AVENUE_WIDTH) / 2;
      const halfH = (iz === 0 ? MAIN_HIGHWAY_WIDTH : AVENUE_WIDTH) / 2;
      const padGeoUse = ix === 0 && iz === 0 ? intPadMainGeo : intPadAveGeo;
      const pad = new THREE.Mesh(padGeoUse, intMat);
      pad.scale.set(
        (halfW * 2) / (ix === 0 && iz === 0 ? MAIN_HIGHWAY_WIDTH + 1 : AVENUE_WIDTH + 1),
        1,
        (halfH * 2) / (ix === 0 && iz === 0 ? MAIN_HIGHWAY_WIDTH + 1 : AVENUE_WIDTH + 1)
      );
      pad.position.set(ix, 0.058, iz);
      pad.receiveShadow = true;
      worldGroup.add(pad);

      const cwOffsetX = halfW + 2.8;
      const cwOffsetZ = halfH + 2.8;
      for (let s = -9; s <= 9; s += 3.0) {
        cwDummy.rotation.set(0, 0, 0);
        cwDummy.position.set(ix + s, 0.068, iz - cwOffsetZ);
        cwDummy.updateMatrix();
        stripeMatrices.push(cwDummy.matrix.clone());

        cwDummy.position.set(ix + s, 0.068, iz + cwOffsetZ);
        cwDummy.updateMatrix();
        stripeMatrices.push(cwDummy.matrix.clone());

        cwDummy.rotation.set(0, Math.PI / 2, 0);
        cwDummy.position.set(ix - cwOffsetX, 0.068, iz + s);
        cwDummy.updateMatrix();
        stripeMatrices.push(cwDummy.matrix.clone());

        cwDummy.position.set(ix + cwOffsetX, 0.068, iz + s);
        cwDummy.updateMatrix();
        stripeMatrices.push(cwDummy.matrix.clone());
      }

      // Crisp white stop bars before each crosswalk (right-hand driving lanes)
      cwDummy.rotation.set(0, 0, 0);
      cwDummy.position.set(ix - halfW * 0.45, 0.068, iz - cwOffsetZ - 3.2);
      cwDummy.updateMatrix();
      stopBarMatrices.push(cwDummy.matrix.clone());

      cwDummy.position.set(ix + halfW * 0.45, 0.068, iz + cwOffsetZ + 3.2);
      cwDummy.updateMatrix();
      stopBarMatrices.push(cwDummy.matrix.clone());

      cwDummy.rotation.set(0, Math.PI / 2, 0);
      cwDummy.position.set(ix - cwOffsetX - 3.2, 0.068, iz + halfH * 0.45);
      cwDummy.updateMatrix();
      stopBarMatrices.push(cwDummy.matrix.clone());

      cwDummy.position.set(ix + cwOffsetX + 3.2, 0.068, iz - halfH * 0.45);
      cwDummy.updateMatrix();
      stopBarMatrices.push(cwDummy.matrix.clone());
    }
  }

  if (stripeMatrices.length > 0) {
    const stripeInst = new THREE.InstancedMesh(stripeGeo, stripeMat, stripeMatrices.length);
    for (let i = 0; i < stripeMatrices.length; i++) stripeInst.setMatrixAt(i, stripeMatrices[i]);
    stripeInst.instanceMatrix.needsUpdate = true;
    stripeInst.computeBoundingSphere();
    worldGroup.add(stripeInst);
  }
  if (stopBarMatrices.length > 0) {
    const stopInst = new THREE.InstancedMesh(stopBarGeo, stripeMat, stopBarMatrices.length);
    for (let i = 0; i < stopBarMatrices.length; i++) stopInst.setMatrixAt(i, stopBarMatrices[i]);
    stopInst.instanceMatrix.needsUpdate = true;
    stopInst.computeBoundingSphere();
    worldGroup.add(stopInst);
  }

  // Raised Sidewalk Curbs & Urban Block Plazas
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.82,
    metalness: 0.08,
  });
  const padGeo = new THREE.BoxGeometry(1, 0.44, 1);
  disposables.push(sidewalkMat, padGeo);

  for (const bx of [-55, 55, -195, 195]) {
    for (const bz of [-55, 55, -195, 195]) {
      if ((bx === -195 && bz === 195) || (bx === 195 && bz === -195) || (bx === -195 && bz === 55)) continue; // keep ponds & Spire park open!
      const plaza = new THREE.Mesh(padGeo, sidewalkMat);
      const sizeSpan = Math.abs(bx) > 100 || Math.abs(bz) > 100 ? 68 : 66;
      plaza.scale.set(sizeSpan, 1, sizeSpan);
      plaza.position.set(bx, 0.02, bz);
      plaza.receiveShadow = true;
      worldGroup.add(plaza);
    }
  }

  // 2c. Live Animated Traffic Light Gantries across the 9 Core Intersections
  const signalPoleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.32 });
  const greenSignMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.45, metalness: 0.2 });
  const sigHousingMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.5, metalness: 0.4 });
  const sigRedOnMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 });
  const sigYellowOnMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 2.2 });
  const sigGreenOnMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 2.2 });
  const sigOffMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, emissive: 0x000000, emissiveIntensity: 0 });
  disposables.push(
    signalPoleMat,
    greenSignMat,
    sigHousingMat,
    sigRedOnMat,
    sigYellowOnMat,
    sigGreenOnMat,
    sigOffMat
  );

  const sigPoleGeo = new THREE.CylinderGeometry(0.15, 0.2, 7.1, 8);
  sigPoleGeo.translate(0, -0.15, 0);
  const sigArmGeo = new THREE.BoxGeometry(5.8, 0.2, 0.2);
  const sigBoxGeo = new THREE.BoxGeometry(0.46, 1.35, 0.46);
  const sigLensGeo = new THREE.SphereGeometry(0.16, 10, 8);
  disposables.push(sigPoleGeo, sigArmGeo, sigBoxGeo, sigLensGeo);

  const signalGroups: SignalLightGroup[] = [];

  for (const ix of SIGNAL_COORDS) {
    for (const iz of SIGNAL_COORDS) {
      const sg: SignalLightGroup = {
        ix,
        iz,
        nsRed: [],
        nsYellow: [],
        nsGreen: [],
        ewRed: [],
        ewYellow: [],
        ewGreen: [],
      };
      const halfSpan = (ix === 0 ? MAIN_HIGHWAY_WIDTH : AVENUE_WIDTH) / 2 + 2.5;

      // 4 Signal Heads facing N, S, E, W traffic approaches
      const cornerSpecs = [
        { px: ix + halfSpan, pz: iz + halfSpan, rotY: 0, isNS: true },
        { px: ix - halfSpan, pz: iz - halfSpan, rotY: Math.PI, isNS: true },
        { px: ix - halfSpan, pz: iz + halfSpan, rotY: Math.PI / 2, isNS: false },
        { px: ix + halfSpan, pz: iz - halfSpan, rotY: -Math.PI / 2, isNS: false },
      ];

      for (const cs of cornerSpecs) {
        const g = new THREE.Group();
        g.position.set(cs.px, 0, cs.pz);
        g.rotation.y = cs.rotY;

        const pole = new THREE.Mesh(sigPoleGeo, signalPoleMat);
        pole.position.set(0, 3.4, 0);
        const arm = new THREE.Mesh(sigArmGeo, signalPoleMat);
        arm.position.set(-2.9, 6.4, 0);
        const box = new THREE.Mesh(sigBoxGeo, sigHousingMat);
        box.position.set(-4.6, 5.75, 0);

        const rLens = new THREE.Mesh(sigLensGeo, sigOffMat);
        rLens.position.set(-4.6, 6.15, 0.2);
        const yLens = new THREE.Mesh(sigLensGeo, sigOffMat);
        yLens.position.set(-4.6, 5.75, 0.2);
        const gLens = new THREE.Mesh(sigLensGeo, sigOffMat);
        gLens.position.set(-4.6, 5.35, 0.2);

        // Opposite-side lens so drivers approaching from either side see the gantry cleanly
        const rLensB = new THREE.Mesh(sigLensGeo, sigOffMat);
        rLensB.position.set(-4.6, 6.15, -0.2);
        const yLensB = new THREE.Mesh(sigLensGeo, sigOffMat);
        yLensB.position.set(-4.6, 5.75, -0.2);
        const gLensB = new THREE.Mesh(sigLensGeo, sigOffMat);
        gLensB.position.set(-4.6, 5.35, -0.2);

        g.add(pole, arm, box, rLens, yLens, gLens, rLensB, yLensB, gLensB);
        worldGroup.add(g);
        circleColliders.push({ x: cs.px, z: cs.pz, radius: 0.42, height: 7.4 });

        if (cs.isNS) {
          sg.nsRed.push(rLens, rLensB);
          sg.nsYellow.push(yLens, yLensB);
          sg.nsGreen.push(gLens, gLensB);
        } else {
          sg.ewRed.push(rLens, rLensB);
          sg.ewYellow.push(yLens, yLensB);
          sg.ewGreen.push(gLens, gLensB);
        }
      }
      signalGroups.push(sg);
    }
  }

  // Trans-Continental Highway Overhead Sign Gantries (widened to span 30m highway + solid pillar colliders)
  for (const gz of [-420, 420, -1400, 1400, -4000, 4000]) {
    const hGantry = new THREE.Group();
    const pGeo = new THREE.BoxGeometry(0.75, 8.8, 0.75);
    const leftP = new THREE.Mesh(pGeo, signalPoleMat);
    leftP.position.set(-16.5, 4.4, 0);
    const rightP = new THREE.Mesh(pGeo, signalPoleMat);
    rightP.position.set(16.5, 4.4, 0);
    const truss = new THREE.Mesh(new THREE.BoxGeometry(34, 0.9, 0.75), signalPoleMat);
    truss.position.set(0, 8.4, 0);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(14, 2.6, 0.25), greenSignMat);
    signBoard.position.set(0, 8.3, 0.35);
    hGantry.add(leftP, rightP, truss, signBoard);
    hGantry.position.set(0, 0, gz);
    worldGroup.add(hGantry);
    disposables.push(pGeo, truss.geometry, signBoard.geometry);

    colliders.push(
      { minX: -17.0, maxX: -16.0, minZ: gz - 0.55, maxZ: gz + 0.55, height: 9.0 },
      { minX: 16.0, maxX: 17.0, minZ: gz - 0.55, maxZ: gz + 0.55, height: 9.0 }
    );
  }

  // 3. Ring Highways: Horizon GP Circuit (36m wide, r=620m), Coastal Loop (28m, r=2600m), Continental Expressway (30m, r=6400m)
  const buildRingHighway = (
    radius: number,
    halfW: number,
    segsCount: number,
    uvRepeat: number,
    tex: THREE.CanvasTexture,
    mat: THREE.MeshStandardMaterial
  ) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segsCount; i++) {
      const a = (i / segsCount) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      pos.push(cos * (radius - halfW), 0.036, sin * (radius - halfW));
      pos.push(cos * (radius + halfW), 0.036, sin * (radius + halfW));
      const v = (i / segsCount) * uvRepeat;
      uv.push(0, v, 1, v);
      if (i < segsCount) {
        const b = i * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    worldGroup.add(mesh);
    disposables.push(geo, tex);
  };

  const circuitTex = textures.circuitRoad.clone();
  circuitTex.needsUpdate = true;
  circuitTex.repeat.set(1, 110);
  const circuitMat = new THREE.MeshStandardMaterial({
    map: circuitTex,
    roughness: 0.45,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.push(circuitMat);
  buildRingHighway(620, 18, 160, 96, circuitTex, circuitMat);

  const ringRoadTex = textures.asphaltRoad.clone();
  ringRoadTex.needsUpdate = true;
  const ringRoadMat = roadMat.clone();
  ringRoadMat.map = ringRoadTex;
  disposables.push(ringRoadTex, ringRoadMat);
  buildRingHighway(2600, 14, 180, 260, ringRoadTex, ringRoadMat);
  buildRingHighway(6400, 15, 220, 520, ringRoadTex, ringRoadMat);

  // 3b. Merged Terrain-Conforming Expanded Road Network (connects all Metro, Satellite, Ring & Valley buildings)
  {
    const expRoadPos: number[] = [];
    const expRoadUv: number[] = [];
    const expRoadIdx: number[] = [];
    const embPos: number[] = [];
    const embIdx: number[] = [];

    const TURBINE_ZONES: ReadonlyArray<readonly [number, number]> = [
      [-920, -680],
      [-1120, -820],
      [-1320, -640],
      [1950, 920],
      [2080, 1280],
      [1860, 680],
      [-2150, 2050],
      [1950, -1850],
    ];

    const isRoadPointExcluded = (px: number, pz: number): boolean => {
      const r = Math.hypot(px, pz);
      if (r > 7600) return true;
      if (pz < -6360 && Math.abs(px) < 280) return true;
      if (px > -1918 && px < -762 && pz > 882 && pz < 1778) return true;
      if (px > 922 && px < 1778 && pz > 822 && pz < 1678) return true;
      if (px > -290 && px < -120 && pz > 14 && pz < 100) return true;
      if (Math.hypot(px - 520, pz) < 134) return true;
      if (Math.abs(px + 195) < 26 && Math.abs(pz + 55) < 26) return true;
      if (Math.abs(px - 385) < 48 && Math.abs(pz + 195) < 48) return true;
      if (Math.abs(px + 385) < 42 && Math.abs(pz + 195) < 42) return true;
      if (Math.abs(px + 385) < 48 && Math.abs(pz - 200) < 48) return true;
      for (let i = 0; i < PONDS.length; i++) {
        const p = PONDS[i];
        const nx = (px - p.x) / (p.rx * 1.15 + 10);
        const nz = (pz - p.z) / (p.rz * 1.15 + 10);
        if (nx * nx + nz * nz <= 1) return true;
      }
      for (let i = 0; i < JUMP_RAMPS.length; i++) {
        if (Math.hypot(px - JUMP_RAMPS[i].x, pz - JUMP_RAMPS[i].z) < 24) return true;
      }
      for (let i = 0; i < TURBINE_ZONES.length; i++) {
        if (Math.hypot(px - TURBINE_ZONES[i][0], pz - TURBINE_ZONES[i][1]) < 22) return true;
      }
      const h = groundHeightAt(px, pz);
      if (h < WATER_LEVEL + 0.25 || h > 54) return true;
      return false;
    };

    const roadElevAt = (px: number, pz: number, passBias: number): number => {
      const h = groundHeightAt(px, pz);
      const hillBlend = THREE.MathUtils.smoothstep(h, 0.04, 0.25);
      return h + THREE.MathUtils.lerp(0.032, 0.065, hillBlend) + passBias;
    };

    const pushEmbankmentQuad = (
      lx1: number,
      ly1: number,
      lz1: number,
      rx1: number,
      ry1: number,
      rz1: number,
      lx2: number,
      ly2: number,
      lz2: number,
      rx2: number,
      ry2: number,
      rz2: number,
      nx: number,
      nz: number
    ) => {
      const hMax = Math.max(ly1, ry1, ly2, ry2);
      if (hMax <= 0.14) return;
      const shoulderW = 2.2;
      const dropY = 1.4;
      // Left sloped shoulder
      const bL = embPos.length / 3;
      embPos.push(
        lx1, ly1 - 0.02, lz1,
        lx1 - nx * shoulderW, ly1 - dropY, lz1 - nz * shoulderW,
        lx2, ly2 - 0.02, lz2,
        lx2 - nx * shoulderW, ly2 - dropY, lz2 - nz * shoulderW
      );
      embIdx.push(bL, bL + 1, bL + 2, bL + 1, bL + 3, bL + 2);

      // Right sloped shoulder
      const bR = embPos.length / 3;
      embPos.push(
        rx1 + nx * shoulderW, ry1 - dropY, rz1 + nz * shoulderW,
        rx1, ry1 - 0.02, rz1,
        rx2 + nx * shoulderW, ry2 - dropY, rz2 + nz * shoulderW,
        rx2, ry2 - 0.02, rz2
      );
      embIdx.push(bR, bR + 1, bR + 2, bR + 1, bR + 3, bR + 2);
    };

    const emitRoadStrip = (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      width: number,
      passBias: number,
      stepLen = 28,
      extraPredicate?: (mx: number, mz: number) => boolean
    ) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 1) return;
      const ux = dx / len;
      const uz = dz / len;
      // Right-hand perpendicular vector
      const nx = uz;
      const nz = -ux;
      const hw = width * 0.5;
      const steps = Math.max(1, Math.ceil(len / stepLen));

      let activeStrip = false;
      let prevLx = 0;
      let prevLy = 0;
      let prevLz = 0;
      let prevRx = 0;
      let prevRy = 0;
      let prevRz = 0;

      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const tm = (t0 + t1) * 0.5;
        const mx = x1 + dx * tm;
        const mz = z1 + dz * tm;

        const valid =
          !isRoadPointExcluded(mx, mz) &&
          (!extraPredicate || extraPredicate(mx, mz));

        if (!valid) {
          activeStrip = false;
          continue;
        }

        const ax = x1 + dx * t0;
        const az = z1 + dz * t0;
        const bx = x1 + dx * t1;
        const bz = z1 + dz * t1;

        const bxL = bx - nx * hw;
        const bzL = bz - nz * hw;
        const bxR = bx + nx * hw;
        const bzR = bz + nz * hw;
        const byL = roadElevAt(bxL, bzL, passBias);
        const byR = roadElevAt(bxR, bzR, passBias);
        const v1 = (t1 * len) / 32;

        if (!activeStrip) {
          const axL = ax - nx * hw;
          const azL = az - nz * hw;
          const axR = ax + nx * hw;
          const azR = az + nz * hw;
          const ayL = roadElevAt(axL, azL, passBias);
          const ayR = roadElevAt(axR, azR, passBias);
          const v0 = (t0 * len) / 32;

          const base = expRoadPos.length / 3;
          expRoadPos.push(axL, ayL, azL, axR, ayR, azR, bxL, byL, bzL, bxR, byR, bzR);
          expRoadUv.push(0, v0, 1, v0, 0, v1, 1, v1);
          expRoadIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);

          pushEmbankmentQuad(axL, ayL, azL, axR, ayR, azR, bxL, byL, bzL, bxR, byR, bzR, nx, nz);
          activeStrip = true;
          prevLx = bxL;
          prevLy = byL;
          prevLz = bzL;
          prevRx = bxR;
          prevRy = byR;
          prevRz = bzR;
        } else {
          const prevBase = expRoadPos.length / 3 - 2;
          expRoadPos.push(bxL, byL, bzL, bxR, byR, bzR);
          expRoadUv.push(0, v1, 1, v1);
          expRoadIdx.push(prevBase, prevBase + 1, prevBase + 2, prevBase + 1, prevBase + 3, prevBase + 2);

          pushEmbankmentQuad(prevLx, prevLy, prevLz, prevRx, prevRy, prevRz, bxL, byL, bzL, bxR, byR, bzR, nx, nz);
          prevLx = bxL;
          prevLy = byL;
          prevLz = bzL;
          prevRx = bxR;
          prevRy = byR;
          prevRz = bzR;
        }
      }
    };

    const emitRingRoadStrip = (radius: number, width: number, segsCount: number, passBias: number) => {
      const hw = width * 0.5;
      const circumference = Math.PI * 2 * radius;
      let activeStrip = false;
      let prevLx = 0;
      let prevLy = 0;
      let prevLz = 0;
      let prevRx = 0;
      let prevRy = 0;
      let prevRz = 0;

      for (let i = 0; i < segsCount; i++) {
        const a0 = (i / segsCount) * Math.PI * 2;
        const a1 = ((i + 1) / segsCount) * Math.PI * 2;
        const am = (a0 + a1) * 0.5;
        const mx = Math.cos(am) * radius;
        const mz = Math.sin(am) * radius;
        if (isRoadPointExcluded(mx, mz)) {
          activeStrip = false;
          continue;
        }

        const c1 = Math.cos(a1);
        const s1 = Math.sin(a1);
        const bxL = c1 * (radius - hw);
        const bzL = s1 * (radius - hw);
        const bxR = c1 * (radius + hw);
        const bzR = s1 * (radius + hw);
        const byL = roadElevAt(bxL, bzL, passBias);
        const byR = roadElevAt(bxR, bzR, passBias);
        const v1 = ((i + 1) / segsCount) * (circumference / 32);

        if (!activeStrip) {
          const c0 = Math.cos(a0);
          const s0 = Math.sin(a0);
          const axL = c0 * (radius - hw);
          const azL = s0 * (radius - hw);
          const axR = c0 * (radius + hw);
          const azR = s0 * (radius + hw);
          const ayL = roadElevAt(axL, azL, passBias);
          const ayR = roadElevAt(axR, azR, passBias);
          const v0 = (i / segsCount) * (circumference / 32);

          const base = expRoadPos.length / 3;
          expRoadPos.push(axL, ayL, azL, axR, ayR, azR, bxL, byL, bzL, bxR, byR, bzR);
          expRoadUv.push(0, v0, 1, v0, 0, v1, 1, v1);
          expRoadIdx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);

          pushEmbankmentQuad(axL, ayL, azL, axR, ayR, azR, bxL, byL, bzL, bxR, byR, bzR, c1, s1);
          activeStrip = true;
          prevLx = bxL;
          prevLy = byL;
          prevLz = bzL;
          prevRx = bxR;
          prevRy = byR;
          prevRz = bzR;
        } else {
          const prevBase = expRoadPos.length / 3 - 2;
          expRoadPos.push(bxL, byL, bzL, bxR, byR, bzR);
          expRoadUv.push(0, v1, 1, v1);
          expRoadIdx.push(prevBase, prevBase + 1, prevBase + 2, prevBase + 1, prevBase + 3, prevBase + 2);

          pushEmbankmentQuad(prevLx, prevLy, prevLz, prevRx, prevRy, prevRz, bxL, byL, bzL, bxR, byR, bzR, c1, s1);
          prevLx = bxL;
          prevLy = byL;
          prevLz = bzL;
          prevRx = bxR;
          prevRy = byR;
          prevRz = bzR;
        }
      }
    };

    // A. Midtown Perimeter Loop (±540m, connecting into Horizon GP Circuit)
    emitRoadStrip(-MIDTOWN_PERIMETER_OFFSET, -325, -MIDTOWN_PERIMETER_OFFSET, 325, 14, 0.001);
    emitRoadStrip(MIDTOWN_PERIMETER_OFFSET, -325, MIDTOWN_PERIMETER_OFFSET, 325, 14, 0.001);
    emitRoadStrip(-325, -MIDTOWN_PERIMETER_OFFSET, 325, -MIDTOWN_PERIMETER_OFFSET, 14, 0.0);
    emitRoadStrip(-325, MIDTOWN_PERIMETER_OFFSET, 325, MIDTOWN_PERIMETER_OFFSET, 14, 0.0);

    // B. Outer Metropolis Grid (635m .. 1375m, 168m spacing) + 980m Ring Boulevard
    for (let m = -1344; m <= 1344; m += OUTER_METRO_STEP) {
      if (m === 0) continue;
      emitRoadStrip(m, -1370, m, 1370, 14, 0.001, 28, (mx, mz) => {
        const r = Math.hypot(mx, mz);
        return r >= 635 && r <= 1375;
      });
      emitRoadStrip(-1370, m, 1370, m, 14, 0.0, 28, (mx, mz) => {
        const r = Math.hypot(mx, mz);
        return r >= 635 && r <= 1375;
      });
    }
    emitRingRoadStrip(OUTER_METRO_RING_R, 18, 180, 0.002);

    // C. Expanded Satellite City Road Grids + 4 Interstate Connector Highways
    for (let i = 0; i < SATELLITE_CITIES.length; i++) {
      const city = SATELLITE_CITIES[i];
      for (let j = 0; j < SATELLITE_GRID_OFFSETS.length; j++) {
        const d = SATELLITE_GRID_OFFSETS[j];
        const isCoreLane = Math.abs(d) <= 85;
        emitRoadStrip(city.cx + d, city.cz - 790, city.cx + d, city.cz + 790, 16, 0.001, 28, (mx, mz) => {
          if (Math.hypot(mx - city.cx, mz - city.cz) > 790) return false;
          if (isCoreLane && Math.abs(mz - city.cz) < 252) return false;
          return true;
        });
        emitRoadStrip(city.cx - 790, city.cz + d, city.cx + 790, city.cz + d, 16, 0.0, 28, (mx, mz) => {
          if (Math.hypot(mx - city.cx, mz - city.cz) > 790) return false;
          if (isCoreLane && Math.abs(mx - city.cx) < 252) return false;
          return true;
        });
      }
    }
    // East Harbor Connector Highways
    emitRoadStrip(3200, 0, 3200, -2015, 20, 0.0015, 30);
    emitRoadStrip(0, -2800, 2415, -2800, 20, 0.0015, 30);
    // West Mesa Connector Highways
    emitRoadStrip(-3400, 0, -3400, 2115, 20, 0.0015, 30);
    emitRoadStrip(0, 2900, -2615, 2900, 20, 0.0015, 30);

    // D. Coastal Loop (2600m) & Continental Expressway (6400m) Frontage Ring Roads + 15° Cross-Spurs
    emitRingRoadStrip(2475, 14, 220, 0.002);
    emitRingRoadStrip(2725, 14, 220, 0.002);
    emitRingRoadStrip(6260, 14, 300, 0.002);
    emitRingRoadStrip(6540, 14, 300, 0.002);
    for (let k = 0; k < 24; k++) {
      if (k % 3 === 0) continue; // Multiples of 45° handled by Interstates & Diagonals
      const ang = (k * Math.PI) / 12;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      emitRoadStrip(cos * 2475, sin * 2475, cos * 2725, sin * 2725, 14, 0.001, 25);
      emitRoadStrip(cos * 6260, sin * 6260, cos * 6540, sin * 6540, 14, 0.001, 25);
    }

    // E. Four 45-degree Diagonal Radial Expressways (635m .. 6555m)
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.25, -Math.PI * 0.75]) {
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      emitRoadStrip(cos * 635, sin * 635, cos * 6555, sin * 6555, 20, 0.0025, 30);
    }

    // F. Open Valley 240m Street Grid (1365m .. 7480m, outside Satellite Cities)
    const isNotInSatCity = (mx: number, mz: number): boolean => {
      const r = Math.hypot(mx, mz);
      if (r < 1365 || r > 7480) return false;
      for (let i = 0; i < SATELLITE_CITIES.length; i++) {
        if (Math.hypot(mx - SATELLITE_CITIES[i].cx, mz - SATELLITE_CITIES[i].cz) < 775) {
          return false;
        }
      }
      return true;
    };

    for (let coord = -7200; coord <= 7200; coord += VALLEY_ROAD_STEP) {
      if (!isActiveValleyRoadLine(coord)) continue;
      const maxSpan = Math.min(7480, Math.sqrt(Math.max(0, 7480 * 7480 - coord * coord)));
      if (maxSpan < 40) continue;
      emitRoadStrip(coord, -maxSpan, coord, maxSpan, 14, 0.001, 30, isNotInSatCity);
      emitRoadStrip(-maxSpan, coord, maxSpan, coord, 14, 0.0, 30, isNotInSatCity);
    }

    if (expRoadPos.length > 0) {
      const expRoadGeo = new THREE.BufferGeometry();
      expRoadGeo.setAttribute('position', new THREE.Float32BufferAttribute(expRoadPos, 3));
      expRoadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(expRoadUv, 2));
      expRoadGeo.setIndex(expRoadIdx);
      expRoadGeo.computeVertexNormals();
      const expRoadMesh = new THREE.Mesh(expRoadGeo, roadMat);
      expRoadMesh.receiveShadow = true;
      worldGroup.add(expRoadMesh);
      disposables.push(expRoadGeo);
    }

    if (embPos.length > 0) {
      const embGeo = new THREE.BufferGeometry();
      embGeo.setAttribute('position', new THREE.Float32BufferAttribute(embPos, 3));
      embGeo.setIndex(embIdx);
      embGeo.computeVertexNormals();
      const embMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.9,
        metalness: 0.04,
      });
      const embMesh = new THREE.Mesh(embGeo, embMat);
      embMesh.receiveShadow = true;
      worldGroup.add(embMesh);
      disposables.push(embGeo, embMat);
    }
  }

  // Outer Metallic Guardrail Posts along Horizon GP Circuit (r=640m)
  const railPostGeo = new THREE.BoxGeometry(0.24, 0.95, 0.24);
  railPostGeo.translate(0, 0.48, 0);
  const railPostMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 });
  const railCount = 128;
  const railPosts = new THREE.InstancedMesh(railPostGeo, railPostMat, railCount);
  const railDummy = new THREE.Object3D();
  for (let i = 0; i < railCount; i++) {
    const a = (i / railCount) * Math.PI * 2;
    const rx = Math.cos(a) * 640;
    const rz = Math.sin(a) * 640;
    railDummy.position.set(rx, 0, rz);
    railDummy.rotation.set(0, -a, 0);
    railDummy.updateMatrix();
    railPosts.setMatrixAt(i, railDummy.matrix);
    circleColliders.push({ x: rx, z: rz, radius: 0.38, height: 1.2 });
  }
  railPosts.instanceMatrix.needsUpdate = true;
  railPosts.computeBoundingSphere();
  worldGroup.add(railPosts);
  disposables.push(railPostGeo, railPostMat);

  // 4. Apex Drift Yard Asphalt Pad (centered at x=520, z=0)
  const driftPadGeo = new THREE.CircleGeometry(125, 48);
  driftPadGeo.rotateX(-Math.PI / 2);
  const driftPadMat = new THREE.MeshStandardMaterial({
    color: 0x1e222b,
    roughness: 0.5,
    metalness: 0.12,
  });
  const driftPad = new THREE.Mesh(driftPadGeo, driftPadMat);
  driftPad.position.set(520, 0.045, 0);
  driftPad.receiveShadow = true;
  worldGroup.add(driftPad);
  disposables.push(driftPadGeo, driftPadMat);

  const ringMarkerGeo = new THREE.RingGeometry(18, 19.5, 40);
  ringMarkerGeo.rotateX(-Math.PI / 2);
  const ringMarkerMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.4,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.25,
  });
  for (const dz of [-42, 42]) {
    const marker = new THREE.Mesh(ringMarkerGeo, ringMarkerMat);
    marker.position.set(520, 0.07, dz);
    worldGroup.add(marker);
  }
  disposables.push(ringMarkerGeo, ringMarkerMat);

  // 5. Start/Finish Racing Gantry over North Road (x=0, z=-620)
  const gantryGroup = new THREE.Group();
  const pillarGeo = new THREE.BoxGeometry(1.5, 10, 1.5);
  const gantryMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.75,
    roughness: 0.3,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  const leftPillar = new THREE.Mesh(pillarGeo, gantryMat);
  leftPillar.position.set(-16.5, 5, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, gantryMat);
  rightPillar.position.set(16.5, 5, 0);
  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(35, 2.4, 2.0), gantryMat);
  crossBeam.position.set(0, 9.6, 0);
  const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(32, 0.5, 2.2), bannerMat);
  glowStrip.position.set(0, 9.6, 0);
  gantryGroup.add(leftPillar, rightPillar, crossBeam, glowStrip);
  gantryGroup.position.set(0, 0, -620);
  worldGroup.add(gantryGroup);
  disposables.push(pillarGeo, gantryMat, bannerMat, crossBeam.geometry, glowStrip.geometry);
  colliders.push(
    { minX: -17.3, maxX: -15.7, minZ: -620.8, maxZ: -619.2, height: 10 },
    { minX: 15.7, maxX: 17.3, minZ: -620.8, maxZ: -619.2, height: 10 }
  );

  // 6. Downtown Skyscrapers + Satellite City Skylines (cleanly buffered inside city blocks)
  const buildingMat = new THREE.MeshStandardMaterial({
    map: textures.buildingFacade,
    emissiveMap: textures.buildingEmissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.78,
    roughness: 0.3,
    metalness: 0.48,
  });
  const glassTowerMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    map: textures.buildingFacade,
    emissiveMap: textures.buildingEmissive,
    emissive: new THREE.Color(0xbae6fd),
    emissiveIntensity: 0.62,
    roughness: 0.2,
    metalness: 0.68,
  });
  const warmStoneTowerMat = new THREE.MeshStandardMaterial({
    color: 0xd6cfc2,
    map: textures.buildingFacade,
    emissiveMap: textures.buildingEmissive,
    emissive: new THREE.Color(0xfef08a),
    emissiveIntensity: 0.56,
    roughness: 0.46,
    metalness: 0.26,
  });
  const roofCapMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.58,
    metalness: 0.55,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.45,
  });
  const goldBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.35,
  });
  disposables.push(buildingMat, glassTowerMat, warmStoneTowerMat, roofCapMat, beaconMat, goldBeaconMat);

  const buildingBlocks: Array<{ x: number; z: number; w: number; d: number; h: number }> = [
    // Inner Downtown Blocks (±55m, cleanly between 0 and ±110 avenues)
    { x: -55, z: -55, w: 34, d: 30, h: 185 }, // Replaced by Monolith Art-Deco Tower
    { x: 55, z: -55, w: 30, d: 30, h: 190 },  // Replaced by Jade Pagoda Tower
    { x: -55, z: 55, w: 28, d: 30, h: 98 },
    { x: 55, z: 55, w: 32, d: 32, h: 260 },  // Replaced by Zenith Sky Needle

    // Inner-Midtown Core Blocks (between ±110 and ±300 avenues)
    { x: -195, z: -55, w: 34, d: 34, h: 170 }, // Replaced by Iron Lattice Spire
    { x: -252, z: -55, w: 26, d: 28, h: 112 },
    { x: 195, z: -55, w: 34, d: 34, h: 215 },  // Replaced by Apex Diamond Needle
    { x: 146, z: -55, w: 22, d: 24, h: 96 },
    { x: 252, z: -55, w: 26, d: 26, h: 128 },
    { x: 195, z: 55, w: 30, d: 28, h: 118 },
    { x: 146, z: 55, w: 24, d: 24, h: 86 },
    { x: 252, z: 55, w: 26, d: 26, h: 102 },

    // North Central Midtown (x = ±55, z = -150..-252)
    { x: -55, z: -152, w: 26, d: 24, h: 104 },
    { x: -55, z: -202, w: 28, d: 28, h: 146 },
    { x: -55, z: -252, w: 24, d: 24, h: 92 },
    { x: 55, z: -152, w: 24, d: 26, h: 88 },
    { x: 55, z: -202, w: 28, d: 30, h: 132 },
    { x: 55, z: -252, w: 26, d: 24, h: 114 },

    // South Central Midtown (x = ±55, z = 150..252)
    { x: -55, z: 195, w: 42, d: 30, h: 210 }, // Replaced by Twin Helix Spire
    { x: -55, z: 252, w: 26, d: 24, h: 96 },
    { x: 55, z: 150, w: 26, d: 24, h: 94 },
    { x: 55, z: 198, w: 28, d: 28, h: 126 },
    { x: 55, z: 252, w: 24, d: 24, h: 84 },

    // NW Quadrant Cluster (no pond/park)
    { x: -195, z: -195, w: 34, d: 34, h: 138 },
    { x: -150, z: -250, w: 26, d: 26, h: 108 },
    { x: -248, z: -152, w: 28, d: 26, h: 120 },
    { x: -248, z: -248, w: 30, d: 30, h: 154 },

    // SE Quadrant Cluster around Tri-Tower Skybridge (195, 195)
    { x: 195, z: 195, w: 68, d: 24, h: 104 }, // Replaced by Tri-Tower Skybridge
    { x: 152, z: 148, w: 24, d: 24, h: 92 },
    { x: 246, z: 148, w: 26, d: 24, h: 124 },
    { x: 152, z: 248, w: 26, d: 26, h: 110 },
    { x: 246, z: 248, w: 28, d: 28, h: 142 },

    // Outer Midtown Skyline Belt (between ±300 and ±460, clear of ramps & ponds)
    { x: -55, z: -385, w: 30, d: 30, h: 136 },
    { x: 55, z: -385, w: 30, d: 28, h: 148 },
    { x: -195, z: -385, w: 32, d: 30, h: 116 },
    { x: 195, z: -385, w: 30, d: 30, h: 126 },
    { x: -55, z: 385, w: 28, d: 28, h: 122 },
    { x: 55, z: 385, w: 30, d: 28, h: 134 },
    { x: -195, z: 385, w: 28, d: 30, h: 106 },
    { x: 195, z: 385, w: 32, d: 30, h: 144 },
    { x: 385, z: -55, w: 30, d: 28, h: 132 },
    { x: 385, z: 55, w: 28, d: 30, h: 118 },
    { x: 385, z: 195, w: 32, d: 32, h: 156 },
    { x: -362, z: -64, w: 28, d: 26, h: 114 },

    // East Harbor Skyline (3200, -2800)
    { x: 3155, z: -2845, w: 32, d: 32, h: 134 },
    { x: 3245, z: -2755, w: 36, d: 30, h: 195 }, // Replaced by Harbor Sail Tower
    { x: 3155, z: -2755, w: 28, d: 30, h: 108 },
    { x: 3245, z: -2845, w: 26, d: 26, h: 96 },
    { x: 3155, z: -2925, w: 28, d: 26, h: 118 },
    { x: 3245, z: -2925, w: 26, d: 26, h: 92 },

    // West Mesa Skyline (-3400, 2900)
    { x: -3445, z: 2855, w: 30, d: 30, h: 116 },
    { x: -3355, z: 2945, w: 36, d: 36, h: 185 }, // Replaced by Mesa Solar Citadel
    { x: -3445, z: 2945, w: 26, d: 26, h: 96 },
    { x: -3355, z: 2855, w: 28, d: 28, h: 128 },
    { x: -3445, z: 3025, w: 26, d: 26, h: 104 },
  ];

  // Standalone monumental landmarks outside buildingBlocks so scenery respects their plazas
  const EXTRA_LANDMARK_FOOTPRINTS: Array<{ x: number; z: number; w: number; d: number; h: number }> = [
    { x: 385, z: -195, w: 92, d: 92, h: 110 },   // Horizon Celestial Wheel plaza
    { x: -385, z: -195, w: 78, d: 78, h: 134 },  // Solar Crown Pyramid plaza
    { x: -385, z: 200, w: 94, d: 94, h: 64 },    // Kinetic Orbit Arena
    { x: 0, z: -380, w: 58, d: 18, h: 36 },      // Grand Triumph Archway
  ];

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(unitBox);

  // Blocks replaced by bespoke multi-part world landmarks in landmarks.ts
  const LANDMARK_BLOCK_KEYS = new Set([
    '-55,-55',
    '55,-55',
    '55,55',
    '-195,-55',
    '195,195',
    '-55,195',
    '195,-55',
    '3245,-2755',
    '-3355,2945',
  ]);

  let towerStyleIdx = 0;
  for (const b of buildingBlocks) {
    if (LANDMARK_BLOCK_KEYS.has(`${b.x},${b.z}`)) continue;
    const style = towerStyleIdx++ % 4;
    const g = new THREE.Group();
    const baseY = groundHeightAt(b.x, b.z);
    const towerMat = style === 1 ? glassTowerMat : style === 3 ? warmStoneTowerMat : buildingMat;
    const trimMat = style % 2 === 0 ? beaconMat : goldBeaconMat;

    const podium = new THREE.Mesh(unitBox, roofCapMat);
    podium.scale.set(b.w + 3, 7, b.d + 3);
    podium.position.y = 3.5;
    podium.castShadow = !isSoftwareGl;
    podium.receiveShadow = true;
    g.add(podium);

    // Lower + stepped upper tower shafts for rich skyline silhouettes
    const lowerH = b.h * 0.62;
    const upperH = b.h * 0.38;

    const lowerShaft = new THREE.Mesh(unitBox, towerMat);
    lowerShaft.scale.set(b.w, lowerH, b.d);
    lowerShaft.position.y = lowerH * 0.5;
    lowerShaft.castShadow = !isSoftwareGl;
    lowerShaft.receiveShadow = true;

    const midCollar = new THREE.Mesh(unitBox, trimMat);
    midCollar.scale.set(b.w + 0.6, 0.7, b.d + 0.6);
    midCollar.position.y = lowerH;

    const upperRatio = style === 0 ? 0.76 : style === 1 ? 0.82 : 0.7;
    const upperShaft = new THREE.Mesh(unitBox, towerMat);
    upperShaft.scale.set(b.w * upperRatio, upperH, b.d * upperRatio);
    upperShaft.position.y = lowerH + upperH * 0.5;
    upperShaft.castShadow = !isSoftwareGl;
    upperShaft.receiveShadow = true;
    if (style === 2) {
      upperShaft.rotation.y = Math.PI / 4;
    }

    const crown = new THREE.Mesh(unitBox, roofCapMat);
    crown.scale.set(b.w * upperRatio * 0.74, 5.2, b.d * upperRatio * 0.74);
    crown.position.y = b.h + 2.6;

    const trim = new THREE.Mesh(unitBox, trimMat);
    trim.scale.set(b.w * upperRatio * 0.78, 0.75, b.d * upperRatio * 0.78);
    trim.position.y = b.h + 0.4;

    g.add(lowerShaft, midCollar, upperShaft, crown, trim);

    // Tall rooftop spire/mast on taller towers
    if (b.h >= 110) {
      const spire = new THREE.Mesh(unitBox, roofCapMat);
      spire.scale.set(1.2, 20 + (style % 3) * 6, 1.2);
      spire.position.y = b.h + 13;
      g.add(spire);
    }

    g.position.set(b.x, baseY, b.z);
    worldGroup.add(g);

    colliders.push({
      minX: b.x - b.w / 2 - 1.5,
      maxX: b.x + b.w / 2 + 1.5,
      minZ: b.z - b.d / 2 - 1.5,
      maxZ: b.z + b.d / 2 + 1.5,
      height: baseY + b.h,
    });
  }

  // 6a. Iconic World Landmarks, Horizon Airport, Apex Proving Ground Park & Mountain Snow Park
  const landmarks = buildWorldLandmarks(textures, isSoftwareGl, colliders, circleColliders);
  worldGroup.add(landmarks.group);
  disposables.push(landmarks);

  // 6b. Roadside Shops, Multi-Story Apartments, Skyscrapers, Gas/EV Stations, Billboards & Urban Props
  const scenery = buildWorldScenery(
    {
      avenueOffsets: AVENUE_OFFSETS,
      suburbanOffsets: SUBURBAN_OFFSETS,
      spurCoords: HIGHWAY_SPUR_COORDS,
      ponds: PONDS,
      jumpRamps: JUMP_RAMPS,
      skyscrapers: [...buildingBlocks, ...EXTRA_LANDMARK_FOOTPRINTS],
      towerMaterials: {
        buildingMat,
        glassTowerMat,
        warmStoneTowerMat,
        roofCapMat,
        beaconMat,
        goldBeaconMat,
      },
      groundHeightAt,
      isSoftwareGl,
    },
    colliders,
    circleColliders
  );
  worldGroup.add(scenery.group);
  disposables.push(scenery);

  // 7. Stunt Jump Ramps (Urban, Proving Ground & Frostpeak Snow Park themed)
  const rampBodyMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.5,
  });
  const rampLipMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  const snowRampBodyMat = new THREE.MeshStandardMaterial({
    map: textures.snowSurface,
    color: 0xeff6ff,
    roughness: 0.65,
    metalness: 0.05,
  });
  const snowRampLipMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  const pgRampBodyMat = new THREE.MeshStandardMaterial({
    map: textures.crusherHazard,
    roughness: 0.5,
    metalness: 0.35,
  });
  disposables.push(rampBodyMat, rampLipMat, snowRampBodyMat, snowRampLipMat, pgRampBodyMat);

  for (const ramp of JUMP_RAMPS) {
    const rGroup = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(-ramp.length / 2, 0);
    shape.lineTo(ramp.length / 2, 0);
    shape.lineTo(ramp.length / 2, ramp.height);
    shape.closePath();

    const wedgeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: ramp.width,
      bevelEnabled: false,
    });
    wedgeGeo.rotateY(Math.PI / 2);
    wedgeGeo.translate(-ramp.width / 2, 0, 0);

    const bodyMatUse =
      ramp.theme === 'snow'
        ? snowRampBodyMat
        : ramp.theme === 'proving'
          ? pgRampBodyMat
          : rampBodyMat;
    const lipMatUse = ramp.theme === 'snow' ? snowRampLipMat : rampLipMat;

    const wedge = new THREE.Mesh(wedgeGeo, bodyMatUse);
    wedge.castShadow = !isSoftwareGl;
    wedge.receiveShadow = true;

    const lip = new THREE.Mesh(new THREE.BoxGeometry(ramp.width, 0.25, 0.8), lipMatUse);
    lip.position.set(0, ramp.height - 0.1, -ramp.length / 2 + 0.4);

    rGroup.add(wedge, lip);
    const yBase = Math.max(0, groundHeightAt(ramp.x, ramp.z));
    rGroup.position.set(ramp.x, yBase, ramp.z);
    rGroup.rotation.y = ramp.heading;
    worldGroup.add(rGroup);
    disposables.push(wedgeGeo, lip.geometry);
  }

  // 8. Instanced Two-Tier Pine / Cypress Forests across Continental Biomes (with solid trunk colliders!)
  const treePositions: Array<{ x: number; z: number; scale: number }> = [];
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 2400 && treePositions.length < 1600; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = 350 + Math.pow(rand(), 0.72) * 9500;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    if (Math.abs(tx) < 42 || Math.abs(tz) < 42) continue;
    if (Math.abs(tx) < 520 && Math.abs(tz) < 520) continue;
    // Clear Airport, Proving Ground, Connectors, Mountain Ascent Highway & Snow Park, and Satellite Cities
    if (tx > -1960 && tx < -720 && tz > 840 && tz < 1820) continue;
    if (tx > 880 && tx < 1820 && tz > 780 && tz < 1720) continue;
    if (Math.abs(tz - 1450) < 90 && tx > -1960 && tx < 1820) continue;
    if (Math.abs(tx + 1450) < 90 && tz > -40 && tz < 1820) continue;
    if (tz < -6340 && Math.abs(tx) < 280) continue;
    if (Math.hypot(tx - 3200, tz + 2800) < 360 || Math.hypot(tx + 3400, tz - 2900) < 360) continue;
    if (
      HIGHWAY_SPUR_COORDS.some(
        (s) =>
          (Math.abs(tx) < 380 && Math.abs(tz - s) < 200) ||
          (Math.abs(tz) < 380 && Math.abs(tx - s) < 200)
      )
    ) {
      continue;
    }
    if (
      Math.abs(dist - 620) < 52 ||
      Math.abs(dist - 2600) < 44 ||
      Math.abs(dist - 6400) < 48
    ) {
      continue;
    }
    if (Math.hypot(tx - 520, tz) < 160) continue;
    if (isNearExpandedRoad(tx, tz, 4.5)) continue;
    if (scenery.hasBuildingAt(tx, tz, 4.5)) continue;
    const h = groundHeightAt(tx, tz);
    if (h < WATER_LEVEL + 0.5 || h > 95) continue;
    treePositions.push({ x: tx, z: tz, scale: 0.9 + rand() * 0.7 });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.58, 5.1, 7);
  trunkGeo.translate(0, 2.05, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.9 });

  const foliageLowerGeo = new THREE.ConeGeometry(2.9, 6.4, 8);
  foliageLowerGeo.translate(0, 5.4, 0);
  const foliageUpperGeo = new THREE.ConeGeometry(2.05, 5.8, 8);
  foliageUpperGeo.translate(0, 9.0, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  const foliageLowerInst = new THREE.InstancedMesh(foliageLowerGeo, foliageMat, treePositions.length);
  const foliageUpperInst = new THREE.InstancedMesh(foliageUpperGeo, foliageMat, treePositions.length);
  foliageLowerInst.castShadow = !isSoftwareGl;
  foliageLowerInst.receiveShadow = true;
  foliageUpperInst.castShadow = !isSoftwareGl;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < treePositions.length; i++) {
    const { x, z, scale } = treePositions[i];
    const y = groundHeightAt(x, z);
    const sy = scale * (0.9 + rand() * 0.25);
    dummy.position.set(x, y - 0.15, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(scale, sy, scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    foliageLowerInst.setMatrixAt(i, dummy.matrix);
    foliageUpperInst.setMatrixAt(i, dummy.matrix);

    tint.setHSL(0.28 + (rand() - 0.5) * 0.06, 0.36 + rand() * 0.14, 0.21 + rand() * 0.1);
    foliageLowerInst.setColorAt(i, tint);
    tint.offsetHSL(0, 0, 0.03);
    foliageUpperInst.setColorAt(i, tint);

    circleColliders.push({ x, z, radius: 0.58 * scale, height: y + 10 * sy });
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  foliageLowerInst.instanceMatrix.needsUpdate = true;
  foliageUpperInst.instanceMatrix.needsUpdate = true;
  if (foliageLowerInst.instanceColor) foliageLowerInst.instanceColor.needsUpdate = true;
  if (foliageUpperInst.instanceColor) foliageUpperInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  foliageLowerInst.computeBoundingSphere();
  foliageUpperInst.computeBoundingSphere();
  worldGroup.add(trunkInst, foliageLowerInst, foliageUpperInst);
  disposables.push(trunkGeo, trunkMat, foliageLowerGeo, foliageUpperGeo, foliageMat);

  // 9. Instanced Street Lamps along Central Highways & Boulevards (with solid pole colliders)
  const lampPositions: Array<{ x: number; z: number; rotY: number }> = [];
  for (let d = -680; d <= 680; d += 56) {
    if (AVENUE_OFFSETS.some((o) => Math.abs(d - o) < 22)) continue;
    lampPositions.push({ x: -16.8, z: d, rotY: 0 });
    lampPositions.push({ x: 16.8, z: d, rotY: Math.PI });
    lampPositions.push({ x: d, z: -16.8, rotY: -Math.PI / 2 });
    if (!(d > -216 && d < -174)) {
      lampPositions.push({ x: d, z: 16.8, rotY: Math.PI / 2 });
    }
  }
  for (const off of [-110, 110]) {
    for (let d = -560; d <= 560; d += 72) {
      if (AVENUE_OFFSETS.some((o) => Math.abs(d - o) < 22)) continue;
      lampPositions.push({ x: off - 13.8, z: d, rotY: 0 });
      lampPositions.push({ x: off + 13.8, z: d, rotY: Math.PI });
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.2, 7.5, 6);
  poleGeo.translate(0, 3.45, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
  const bulbGeo = new THREE.BoxGeometry(1.4, 0.22, 0.45);
  bulbGeo.translate(0.65, 7.1, 0);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.5,
  });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampPositions.length);
  for (let i = 0; i < lampPositions.length; i++) {
    const lp = lampPositions[i];
    dummy.position.set(lp.x, 0, lp.z);
    dummy.rotation.set(0, lp.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    bulbInst.setMatrixAt(i, dummy.matrix);
    circleColliders.push({ x: lp.x, z: lp.z, radius: 0.32, height: 7.5 });
  }
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  worldGroup.add(poleInst, bulbInst);
  disposables.push(poleGeo, poleMat, bulbGeo, bulbMat);

  // 10. Earth-Scale Gradient Sky Dome, Cloud Deck & Solar Disc
  const skyRadius = 15500;
  const skyGeo = new THREE.SphereGeometry(skyRadius, 32, 18);
  const skyPos = skyGeo.attributes.position;
  const skyColors = new Float32Array(skyPos.count * 3);
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyColors, 3));
  const skyMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  worldGroup.add(skyDome);
  disposables.push(skyGeo, skyMat);

  const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.58,
    fog: false,
  });
  const cloudCount = 48;
  const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
  const cDummy = new THREE.Object3D();
  for (let i = 0; i < cloudCount; i++) {
    const ca = (i / cloudCount) * Math.PI * 2 + (i % 3) * 0.12;
    const dist = 1800 + (i % 6) * 1650;
    cDummy.position.set(Math.cos(ca) * dist, 620 + (i % 4) * 160, Math.sin(ca) * dist);
    cDummy.scale.set(220 + (i % 4) * 95, 42 + (i % 3) * 18, 140 + (i % 3) * 75);
    cDummy.rotation.set(0, ca, 0);
    cDummy.updateMatrix();
    cloudInst.setMatrixAt(i, cDummy.matrix);
  }
  cloudInst.instanceMatrix.needsUpdate = true;
  cloudInst.computeBoundingSphere();
  worldGroup.add(cloudInst);

  const sunDiscGeo = new THREE.CircleGeometry(380, 24);
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb, fog: false });
  const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
  sunDisc.position.set(5200, 4800, 3200);
  sunDisc.lookAt(0, 0, 0);
  worldGroup.add(sunDisc);
  disposables.push(cloudGeo, cloudMat, sunDiscGeo, sunDiscMat);

  const updateSkyDome = (topHex: number, midHex: number, horizonHex: number) => {
    const topC = new THREE.Color(topHex);
    const midC = new THREE.Color(midHex);
    const horC = new THREE.Color(horizonHex);
    const c = new THREE.Color();
    const colAttr = skyGeo.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < skyPos.count; i++) {
      const yNorm = THREE.MathUtils.clamp(skyPos.getY(i) / skyRadius, 0, 1);
      if (yNorm < 0.25) {
        c.lerpColors(horC, midC, yNorm / 0.25);
      } else {
        c.lerpColors(midC, topC, (yNorm - 0.25) / 0.75);
      }
      colAttr.setXYZ(i, c.r, c.g, c.b);
    }
    colAttr.needsUpdate = true;
  };

  scene.add(worldGroup);

  const setTimeOfDay = (mode: TimeOfDay, targetScene: THREE.Scene) => {
    if (mode === 'sunset') {
      updateSkyDome(0x1f3a5f, 0x9c5b48, 0xe89b5a);
      cloudMat.color.setHex(0xfed7aa);
      cloudMat.opacity = 0.45;
      sunDisc.visible = true;
      sunDiscMat.color.setHex(0xfdba74);
      sunDisc.position.set(6200, 2200, -4500);
      sunDisc.lookAt(0, 0, 0);
      targetScene.background = new THREE.Color(0xc98456);
      targetScene.fog = new THREE.FogExp2(0x9b6447, 0.00024);
      skyLight.color.setHex(0xfdba74);
      skyLight.groundColor.setHex(0x27303f);
      skyLight.intensity = 0.95;
      sunLight.color.setHex(0xffc98b);
      sunLight.intensity = 2.45;
      sunLight.position.set(220, 95, -160);
      rimLight.color.setHex(0x7dd3fc);
      rimLight.intensity = 0.6;
      waterMat.color.setHex(0x164e63);
      buildingMat.emissiveIntensity = 0.85;
      glassTowerMat.emissiveIntensity = 0.72;
      warmStoneTowerMat.emissiveIntensity = 0.68;
    } else if (mode === 'night') {
      updateSkyDome(0x050914, 0x0b1628, 0x16243d);
      cloudMat.color.setHex(0x1e293b);
      cloudMat.opacity = 0.28;
      sunDisc.visible = false;
      targetScene.background = new THREE.Color(0x0a1324);
      targetScene.fog = new THREE.FogExp2(0x0d172a, 0.00034);
      skyLight.color.setHex(0x3b82f6);
      skyLight.groundColor.setHex(0x090d16);
      skyLight.intensity = 0.65;
      sunLight.color.setHex(0x93c5fd);
      sunLight.intensity = 1.05;
      sunLight.position.set(-160, 180, 120);
      rimLight.color.setHex(0x22d3ee);
      rimLight.intensity = 0.55;
      waterMat.color.setHex(0x082f49);
      buildingMat.emissiveIntensity = 1.35;
      glassTowerMat.emissiveIntensity = 1.15;
      warmStoneTowerMat.emissiveIntensity = 1.05;
    } else {
      updateSkyDome(0x2563eb, 0x67b0e8, 0xc2e2fa);
      cloudMat.color.setHex(0xffffff);
      cloudMat.opacity = 0.62;
      sunDisc.visible = true;
      sunDiscMat.color.setHex(0xfffbeb);
      sunDisc.position.set(5200, 4800, 3200);
      sunDisc.lookAt(0, 0, 0);
      targetScene.background = new THREE.Color(0x9fd0f5);
      targetScene.fog = new THREE.FogExp2(0xb2daf7, 0.00018);
      skyLight.color.setHex(0xe0f2fe);
      skyLight.groundColor.setHex(0x3f4c36);
      skyLight.intensity = 1.1;
      sunLight.color.setHex(0xfffbeb);
      sunLight.intensity = 2.55;
      sunLight.position.set(160, 210, 100);
      rimLight.color.setHex(0xe0f2fe);
      rimLight.intensity = 0.48;
      waterMat.color.setHex(0x0e7490);
      buildingMat.emissiveIntensity = 0.15;
      glassTowerMat.emissiveIntensity = 0.18;
      warmStoneTowerMat.emissiveIntensity = 0.16;
    }
  };

  setTimeOfDay('day', scene);

  let worldTime = 0;
  let lastSignalTick = -1;

  const updateSignals = () => {
    for (const sg of signalGroups) {
      const state = getIntersectionSignal(sg.ix, sg.iz, worldTime);
      for (const m of sg.nsRed) m.material = state.ns === 'red' ? sigRedOnMat : sigOffMat;
      for (const m of sg.nsYellow) m.material = state.ns === 'yellow' ? sigYellowOnMat : sigOffMat;
      for (const m of sg.nsGreen) m.material = state.ns === 'green' ? sigGreenOnMat : sigOffMat;

      for (const m of sg.ewRed) m.material = state.ew === 'red' ? sigRedOnMat : sigOffMat;
      for (const m of sg.ewYellow) m.material = state.ew === 'yellow' ? sigYellowOnMat : sigOffMat;
      for (const m of sg.ewGreen) m.material = state.ew === 'green' ? sigGreenOnMat : sigOffMat;
    }
  };
  updateSignals();

  const update = (dt: number) => {
    worldTime += dt;
    textures.waterNormal.offset.x = (textures.waterNormal.offset.x + dt * 0.032) % 1;
    textures.waterNormal.offset.y = (textures.waterNormal.offset.y + dt * 0.021) % 1;
    const sigTick = Math.floor(worldTime * 4);
    if (sigTick !== lastSignalTick) {
      lastSignalTick = sigTick;
      updateSignals();
    }
    scenery.update(dt);
    landmarks.update(dt, worldTime);
  };

  return {
    group: worldGroup,
    colliders,
    circleColliders,
    getCrushers: () => landmarks.getCrushers(),
    skyLight,
    sunLight,
    rimLight,
    buildingMat,
    waterMat,
    getWorldTime: () => worldTime,
    update,
    setTimeOfDay,
    dispose: () => {
      scene.remove(worldGroup, skyLight, sunLight, sunLight.target, rimLight);
      for (const d of disposables) d.dispose();
    },
  };
}
