import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltRoad: THREE.CanvasTexture;
  intersectionRoad: THREE.CanvasTexture;
  circuitRoad: THREE.CanvasTexture;
  runwayAsphalt: THREE.CanvasTexture;
  snowSurface: THREE.CanvasTexture;
  offroadDirt: THREE.CanvasTexture;
  crusherHazard: THREE.CanvasTexture;
  buildingFacade: THREE.CanvasTexture;
  buildingEmissive: THREE.CanvasTexture;
  terrainGrass: THREE.CanvasTexture;
  tireTread: THREE.CanvasTexture;
  carbonFiber: THREE.CanvasTexture;
  waterNormal: THREE.DataTexture;
  contactShadow: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  waterDroplet: THREE.CanvasTexture;
  waterRipple: THREE.CanvasTexture;
  sparkGlow: THREE.CanvasTexture;
  underglow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Polished 4-Lane Boulevard / Highway Asphalt Texture
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 512;
  roadCanvas.height = 512;
  const rctx = roadCanvas.getContext('2d')!;
  rctx.fillStyle = '#1e222b';
  rctx.fillRect(0, 0, 512, 512);

  // Subtle shoulder tarmac edges
  rctx.fillStyle = '#2a2f3a';
  rctx.fillRect(0, 0, 18, 512);
  rctx.fillRect(494, 0, 18, 512);

  // Fine asphalt stone aggregate grain
  for (let i = 0; i < 11000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 22 + Math.floor(Math.random() * 24);
    rctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
    rctx.fillRect(x, y, 2, 2);
  }

  // Polished tire-wear grooves across all 4 lanes
  const laneGrad = rctx.createLinearGradient(0, 0, 512, 0);
  laneGrad.addColorStop(0, 'rgba(0,0,0,0)');
  laneGrad.addColorStop(0.14, 'rgba(8,10,14,0.22)');
  laneGrad.addColorStop(0.24, 'rgba(0,0,0,0)');
  laneGrad.addColorStop(0.36, 'rgba(8,10,14,0.24)');
  laneGrad.addColorStop(0.47, 'rgba(0,0,0,0)');
  laneGrad.addColorStop(0.53, 'rgba(0,0,0,0)');
  laneGrad.addColorStop(0.64, 'rgba(8,10,14,0.24)');
  laneGrad.addColorStop(0.76, 'rgba(0,0,0,0)');
  laneGrad.addColorStop(0.86, 'rgba(8,10,14,0.22)');
  laneGrad.addColorStop(1, 'rgba(0,0,0,0)');
  rctx.fillStyle = laneGrad;
  rctx.fillRect(0, 0, 512, 512);

  // Crisp outer white shoulder lines
  rctx.fillStyle = '#f1f5f9';
  rctx.fillRect(20, 0, 7, 512);
  rctx.fillRect(485, 0, 7, 512);

  // Dashed white inner lane dividers (splits each direction into 2 wide lanes)
  rctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  for (let y = 16; y < 512; y += 96) {
    rctx.fillRect(134, y, 6, 44);
    rctx.fillRect(372, y, 6, 44);
  }

  // Double solid amber center divider
  rctx.fillStyle = '#f59e0b';
  rctx.fillRect(247, 0, 6, 512);
  rctx.fillRect(259, 0, 6, 512);

  const asphaltRoad = new THREE.CanvasTexture(roadCanvas);
  asphaltRoad.colorSpace = THREE.SRGBColorSpace;
  asphaltRoad.wrapS = THREE.RepeatWrapping;
  asphaltRoad.wrapT = THREE.RepeatWrapping;
  asphaltRoad.anisotropy = maxAnisotropy;

  // 1b. Clean Intersection Pad Asphalt (with subtle stop-grid texture, no overlapping center lines)
  const intCanvas = document.createElement('canvas');
  intCanvas.width = 512;
  intCanvas.height = 512;
  const ictx = intCanvas.getContext('2d')!;
  ictx.fillStyle = '#1e222b';
  ictx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 22 + Math.floor(Math.random() * 22);
    ictx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
    ictx.fillRect(x, y, 2, 2);
  }
  // Subtle rounded box-junction diamond / turn guide
  ictx.strokeStyle = 'rgba(241, 245, 249, 0.14)';
  ictx.lineWidth = 5;
  ictx.setLineDash([18, 18]);
  ictx.strokeRect(40, 40, 432, 432);
  ictx.setLineDash([]);

  const intersectionRoad = new THREE.CanvasTexture(intCanvas);
  intersectionRoad.colorSpace = THREE.SRGBColorSpace;
  intersectionRoad.anisotropy = maxAnisotropy;

  // 2. Circuit Asphalt with Red/White Apex Kerbs
  const circCanvas = document.createElement('canvas');
  circCanvas.width = 512;
  circCanvas.height = 512;
  const cctx = circCanvas.getContext('2d')!;
  cctx.fillStyle = '#1c2028';
  cctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 20 + Math.floor(Math.random() * 20);
    cctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    cctx.fillRect(x, y, 2, 2);
  }
  for (let y = 0; y < 512; y += 64) {
    const isRed = (y / 64) % 2 === 0;
    cctx.fillStyle = isRed ? '#dc2626' : '#f8fafc';
    cctx.fillRect(0, y, 24, 64);
    cctx.fillRect(488, y, 24, 64);
  }
  // Racing start/lane guide dashes
  cctx.fillStyle = 'rgba(241, 245, 249, 0.35)';
  for (let y = 16; y < 512; y += 96) {
    cctx.fillRect(253, y, 6, 42);
  }
  const groove = cctx.createLinearGradient(0, 0, 512, 0);
  groove.addColorStop(0, 'rgba(0,0,0,0)');
  groove.addColorStop(0.35, 'rgba(0,0,0,0.22)');
  groove.addColorStop(0.65, 'rgba(0,0,0,0.22)');
  groove.addColorStop(1, 'rgba(0,0,0,0)');
  cctx.fillStyle = groove;
  cctx.fillRect(0, 0, 512, 512);

  const circuitRoad = new THREE.CanvasTexture(circCanvas);
  circuitRoad.colorSpace = THREE.SRGBColorSpace;
  circuitRoad.wrapS = THREE.RepeatWrapping;
  circuitRoad.wrapT = THREE.RepeatWrapping;
  circuitRoad.anisotropy = maxAnisotropy;

  // 2b. International Airport Runway Asphalt (piano-key markings + centerline + tire rubber marks)
  const rwCanvas = document.createElement('canvas');
  rwCanvas.width = 512;
  rwCanvas.height = 512;
  const rwctx = rwCanvas.getContext('2d')!;
  rwctx.fillStyle = '#1d222b';
  rwctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8500; i++) {
    const shade = 20 + Math.floor(Math.random() * 24);
    rwctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 6})`;
    rwctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  rwctx.fillStyle = '#f8fafc';
  rwctx.fillRect(18, 0, 10, 512);
  rwctx.fillRect(484, 0, 10, 512);
  // Touchdown rubber streaks
  const rubber = rwctx.createLinearGradient(0, 0, 512, 0);
  rubber.addColorStop(0.28, 'rgba(0,0,0,0)');
  rubber.addColorStop(0.42, 'rgba(5,7,10,0.42)');
  rubber.addColorStop(0.58, 'rgba(5,7,10,0.42)');
  rubber.addColorStop(0.72, 'rgba(0,0,0,0)');
  rwctx.fillStyle = rubber;
  rwctx.fillRect(0, 0, 512, 512);
  // Crisp dashed white runway centerline + side touchdown blocks
  rwctx.fillStyle = '#f8fafc';
  for (let y = 20; y < 512; y += 128) {
    rwctx.fillRect(249, y, 14, 72);
  }
  rwctx.fillRect(110, 32, 18, 84);
  rwctx.fillRect(384, 32, 18, 84);

  const runwayAsphalt = new THREE.CanvasTexture(rwCanvas);
  runwayAsphalt.colorSpace = THREE.SRGBColorSpace;
  runwayAsphalt.wrapS = THREE.RepeatWrapping;
  runwayAsphalt.wrapT = THREE.RepeatWrapping;
  runwayAsphalt.anisotropy = maxAnisotropy;

  // 2c. Frostpeak Snow & Packed Ice Surface
  const snCanvas = document.createElement('canvas');
  snCanvas.width = 512;
  snCanvas.height = 512;
  const snctx = snCanvas.getContext('2d')!;
  snctx.fillStyle = '#e8f2f9';
  snctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const shade = 215 + Math.floor(Math.random() * 40);
    snctx.fillStyle = `rgb(${Math.max(195, shade - 10)},${shade},${Math.min(255, shade + 6)})`;
    snctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }
  snctx.strokeStyle = 'rgba(148, 197, 232, 0.25)';
  snctx.lineWidth = 3;
  for (let i = 0; i < 18; i++) {
    snctx.beginPath();
    const sy = Math.random() * 512;
    snctx.moveTo(0, sy);
    snctx.quadraticCurveTo(256, sy + (Math.random() - 0.5) * 40, 512, sy);
    snctx.stroke();
  }
  const snowSurface = new THREE.CanvasTexture(snCanvas);
  snowSurface.colorSpace = THREE.SRGBColorSpace;
  snowSurface.wrapS = THREE.RepeatWrapping;
  snowSurface.wrapT = THREE.RepeatWrapping;
  snowSurface.repeat.set(16, 16);
  snowSurface.anisotropy = maxAnisotropy;

  // 2d. Off-Road Dirt, Mud & Gravel Course Texture
  const dirtCanvas = document.createElement('canvas');
  dirtCanvas.width = 512;
  dirtCanvas.height = 512;
  const dctx = dirtCanvas.getContext('2d')!;
  dctx.fillStyle = '#6f523b';
  dctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const r = 82 + Math.floor(Math.random() * 58);
    const g = 58 + Math.floor(Math.random() * 42);
    const b = 38 + Math.floor(Math.random() * 32);
    dctx.fillStyle = `rgb(${r},${g},${b})`;
    dctx.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 2, 2 + Math.random() * 2);
  }
  const offroadDirt = new THREE.CanvasTexture(dirtCanvas);
  offroadDirt.colorSpace = THREE.SRGBColorSpace;
  offroadDirt.wrapS = THREE.RepeatWrapping;
  offroadDirt.wrapT = THREE.RepeatWrapping;
  offroadDirt.repeat.set(12, 12);
  offroadDirt.anisotropy = maxAnisotropy;

  // 2e. Industrial Yellow & Black Hazard Chevron Stripes (Crushers & Stunt Ramps)
  const hzCanvas = document.createElement('canvas');
  hzCanvas.width = 256;
  hzCanvas.height = 256;
  const hzctx = hzCanvas.getContext('2d')!;
  hzctx.fillStyle = '#eab308';
  hzctx.fillRect(0, 0, 256, 256);
  hzctx.fillStyle = '#18181b';
  for (let i = -256; i < 512; i += 64) {
    hzctx.beginPath();
    hzctx.moveTo(i, 0);
    hzctx.lineTo(i + 32, 0);
    hzctx.lineTo(i + 288, 256);
    hzctx.lineTo(i + 256, 256);
    hzctx.closePath();
    hzctx.fill();
  }
  const crusherHazard = new THREE.CanvasTexture(hzCanvas);
  crusherHazard.colorSpace = THREE.SRGBColorSpace;
  crusherHazard.wrapS = THREE.RepeatWrapping;
  crusherHazard.wrapT = THREE.RepeatWrapping;
  crusherHazard.repeat.set(3, 1);
  crusherHazard.anisotropy = maxAnisotropy;

  // 3. Building Facade (Albedo + Lit Windows Emissive)
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 512;
  const bctx = bCanvas.getContext('2d')!;
  bctx.fillStyle = '#1e2430';
  bctx.fillRect(0, 0, 256, 512);

  const eCanvas = document.createElement('canvas');
  eCanvas.width = 256;
  eCanvas.height = 512;
  const ectx = eCanvas.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 20;
  const padX = 6;
  const padY = 6;
  const winW = 256 / cols - padX * 2;
  const winH = 512 / rows - padY * 2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * (256 / cols) + padX;
      const y = r * (512 / rows) + padY;
      bctx.fillStyle = '#2c3546';
      bctx.fillRect(x, y, winW, winH);

      if (Math.random() > 0.42) {
        const warm = Math.random() > 0.35;
        ectx.fillStyle = warm ? '#fde68a' : '#7dd3fc';
        ectx.fillRect(x + 1, y + 1, winW - 2, winH - 2);
      }
    }
  }

  const buildingFacade = new THREE.CanvasTexture(bCanvas);
  buildingFacade.colorSpace = THREE.SRGBColorSpace;
  buildingFacade.wrapS = THREE.RepeatWrapping;
  buildingFacade.wrapT = THREE.RepeatWrapping;
  buildingFacade.anisotropy = maxAnisotropy;

  const buildingEmissive = new THREE.CanvasTexture(eCanvas);
  buildingEmissive.colorSpace = THREE.SRGBColorSpace;
  buildingEmissive.wrapS = THREE.RepeatWrapping;
  buildingEmissive.wrapT = THREE.RepeatWrapping;
  buildingEmissive.anisotropy = maxAnisotropy;

  // 4. Terrain Natural Ground Texture
  const tCanvas = document.createElement('canvas');
  tCanvas.width = 512;
  tCanvas.height = 512;
  const tctx = tCanvas.getContext('2d')!;
  tctx.fillStyle = '#b9c4b0';
  tctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 148 + Math.floor(Math.random() * 68);
    tctx.fillStyle = `rgb(${v},${Math.min(255, v + 8)},${Math.max(0, v - 10)})`;
    tctx.fillRect(x, y, 3, 3);
  }
  const terrainGrass = new THREE.CanvasTexture(tCanvas);
  terrainGrass.colorSpace = THREE.SRGBColorSpace;
  terrainGrass.wrapS = THREE.RepeatWrapping;
  terrainGrass.wrapT = THREE.RepeatWrapping;
  terrainGrass.repeat.set(320, 320);
  terrainGrass.anisotropy = maxAnisotropy;

  // 5. Realistic Performance Tire Tread Texture
  const tireCanvas = document.createElement('canvas');
  tireCanvas.width = 256;
  tireCanvas.height = 256;
  const trctx = tireCanvas.getContext('2d')!;
  trctx.fillStyle = '#181a20';
  trctx.fillRect(0, 0, 256, 256);
  trctx.fillStyle = '#090a0d';
  trctx.fillRect(72, 0, 12, 256);
  trctx.fillRect(122, 0, 12, 256);
  trctx.fillRect(172, 0, 12, 256);
  trctx.strokeStyle = '#0b0d12';
  trctx.lineWidth = 6;
  for (let y = -32; y < 288; y += 24) {
    trctx.beginPath();
    trctx.moveTo(8, y);
    trctx.lineTo(74, y + 18);
    trctx.moveTo(248, y);
    trctx.lineTo(182, y + 18);
    trctx.stroke();
  }
  const tireTread = new THREE.CanvasTexture(tireCanvas);
  tireTread.colorSpace = THREE.SRGBColorSpace;
  tireTread.wrapS = THREE.RepeatWrapping;
  tireTread.wrapT = THREE.RepeatWrapping;
  tireTread.repeat.set(1, 5);
  tireTread.anisotropy = maxAnisotropy;

  // 6. Woven Carbon Fiber 2x2 Twill Texture
  const cfCanvas = document.createElement('canvas');
  cfCanvas.width = 128;
  cfCanvas.height = 128;
  const cfctx = cfCanvas.getContext('2d')!;
  cfctx.fillStyle = '#0f1218';
  cfctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const alt = ((x + y) / 8) % 2 === 0;
      cfctx.fillStyle = alt ? '#1f2530' : '#11141b';
      cfctx.fillRect(x, y, 7, 7);
    }
  }
  const carbonFiber = new THREE.CanvasTexture(cfCanvas);
  carbonFiber.colorSpace = THREE.SRGBColorSpace;
  carbonFiber.wrapS = THREE.RepeatWrapping;
  carbonFiber.wrapT = THREE.RepeatWrapping;
  carbonFiber.repeat.set(8, 8);
  carbonFiber.anisotropy = maxAnisotropy;

  // 7. Seamless Procedural Water Normal Map (DataTexture in linear NoColorSpace)
  const wSize = 128;
  const wData = new Uint8Array(wSize * wSize * 4);
  for (let y = 0; y < wSize; y++) {
    for (let x = 0; x < wSize; x++) {
      const u = (x / wSize) * Math.PI * 2;
      const v = (y / wSize) * Math.PI * 2;
      const dx =
        Math.cos(u * 3 + v * 2) * 0.35 +
        Math.cos(u * 7 - v * 5) * 0.2 +
        Math.sin(u * 11 + v * 9) * 0.1;
      const dy =
        Math.sin(v * 4 - u * 2) * 0.35 +
        Math.cos(v * 6 + u * 6) * 0.2 +
        Math.cos(v * 10 - u * 8) * 0.1;
      const nx = Math.max(-1, Math.min(1, dx));
      const ny = Math.max(-1, Math.min(1, dy));
      const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
      const idx = (y * wSize + x) * 4;
      wData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      wData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      wData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      wData[idx + 3] = 255;
    }
  }
  const waterNormal = new THREE.DataTexture(wData, wSize, wSize, THREE.RGBAFormat);
  waterNormal.wrapS = THREE.RepeatWrapping;
  waterNormal.wrapT = THREE.RepeatWrapping;
  waterNormal.repeat.set(16, 16);
  waterNormal.needsUpdate = true;

  // 8. Contact Shadow Radial Texture
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 256;
  sCanvas.height = 256;
  const sctx = sCanvas.getContext('2d')!;
  const grad = sctx.createRadialGradient(128, 128, 22, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.88)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.48)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(sCanvas);

  // 9. Soft Smoke / Spray Puff Texture
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 128;
  pCanvas.height = 128;
  const pctx = pCanvas.getContext('2d')!;
  const pgrad = pctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  pgrad.addColorStop(0, 'rgba(241, 245, 249, 0.85)');
  pgrad.addColorStop(0.45, 'rgba(203, 213, 225, 0.4)');
  pgrad.addColorStop(1, 'rgba(203, 213, 225, 0)');
  pctx.fillStyle = pgrad;
  pctx.fillRect(0, 0, 128, 128);
  const smokePuff = new THREE.CanvasTexture(pCanvas);

  // 9b. Crisp Water Splash Droplet & Foam Ripple Textures
  const wdCanvas = document.createElement('canvas');
  wdCanvas.width = 64;
  wdCanvas.height = 64;
  const wdctx = wdCanvas.getContext('2d')!;
  const wdGrad = wdctx.createRadialGradient(32, 32, 3, 32, 32, 30);
  wdGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  wdGrad.addColorStop(0.38, 'rgba(224, 242, 254, 0.85)');
  wdGrad.addColorStop(0.72, 'rgba(125, 211, 252, 0.35)');
  wdGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
  wdctx.fillStyle = wdGrad;
  wdctx.fillRect(0, 0, 64, 64);
  const waterDroplet = new THREE.CanvasTexture(wdCanvas);

  const wrCanvas = document.createElement('canvas');
  wrCanvas.width = 128;
  wrCanvas.height = 128;
  const wrctx = wrCanvas.getContext('2d')!;
  wrctx.strokeStyle = 'rgba(240, 249, 255, 0.85)';
  wrctx.lineWidth = 7;
  wrctx.beginPath();
  wrctx.arc(64, 64, 52, 0, Math.PI * 2);
  wrctx.stroke();
  wrctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
  wrctx.lineWidth = 4;
  wrctx.beginPath();
  wrctx.arc(64, 64, 38, 0, Math.PI * 2);
  wrctx.stroke();
  const waterRipple = new THREE.CanvasTexture(wrCanvas);

  // 10. Bright Collision Spark Texture
  const spCanvas = document.createElement('canvas');
  spCanvas.width = 64;
  spCanvas.height = 64;
  const spctx = spCanvas.getContext('2d')!;
  const spgrad = spctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  spgrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  spgrad.addColorStop(0.35, 'rgba(251, 191, 36, 0.95)');
  spgrad.addColorStop(0.75, 'rgba(249, 115, 22, 0.5)');
  spgrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
  spctx.fillStyle = spgrad;
  spctx.fillRect(0, 0, 64, 64);
  const sparkGlow = new THREE.CanvasTexture(spCanvas);

  // 11. Underglow Neon Texture
  const uCanvas = document.createElement('canvas');
  uCanvas.width = 256;
  uCanvas.height = 256;
  const uctx = uCanvas.getContext('2d')!;
  const ugrad = uctx.createRadialGradient(128, 128, 10, 128, 128, 122);
  ugrad.addColorStop(0, 'rgba(255,255,255,0.95)');
  ugrad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  ugrad.addColorStop(1, 'rgba(255,255,255,0)');
  uctx.fillStyle = ugrad;
  uctx.fillRect(0, 0, 256, 256);
  const underglow = new THREE.CanvasTexture(uCanvas);

  return {
    asphaltRoad,
    intersectionRoad,
    circuitRoad,
    runwayAsphalt,
    snowSurface,
    offroadDirt,
    crusherHazard,
    buildingFacade,
    buildingEmissive,
    terrainGrass,
    tireTread,
    carbonFiber,
    waterNormal,
    contactShadow,
    smokePuff,
    waterDroplet,
    waterRipple,
    sparkGlow,
    underglow,
    dispose: () => {
      asphaltRoad.dispose();
      intersectionRoad.dispose();
      circuitRoad.dispose();
      runwayAsphalt.dispose();
      snowSurface.dispose();
      offroadDirt.dispose();
      crusherHazard.dispose();
      buildingFacade.dispose();
      buildingEmissive.dispose();
      terrainGrass.dispose();
      tireTread.dispose();
      carbonFiber.dispose();
      waterNormal.dispose();
      contactShadow.dispose();
      smokePuff.dispose();
      waterDroplet.dispose();
      waterRipple.dispose();
      sparkGlow.dispose();
      underglow.dispose();
    },
  };
}
