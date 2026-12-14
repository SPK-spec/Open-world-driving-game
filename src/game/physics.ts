import * as THREE from 'three';
import {
  SPAWN_POINT,
  type CarSpec,
  type CarTuning,
  type HudTelemetry,
  type PlayerTransform,
  type TransmissionMode,
} from '../types/game';
import {
  getSurfaceTypeAt,
  getZoneAt,
  surfaceHeightAt,
  WATER_LEVEL,
  WORLD_RADIUS,
  type CrusherObstacle,
  type WorldBoxCollider,
  type WorldCircleCollider,
} from './world';

export interface DriveControls {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
  boost: boolean;
  headlights: boolean;
}

export interface ImpactEvent {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  severity: number; // 0.15 .. 1.0
  trafficIdx?: number;
  impulseVx: number;
  impulseVz: number;
  yawSpin: number;
}

export interface TrafficObstacle {
  idx: number;
  x: number;
  z: number;
  radius: number;
  vx: number;
  vz: number;
}

const GEAR_SPEED_RATIOS = [0, 0.24, 0.4, 0.56, 0.72, 0.87, 1.0];
const GEAR_TORQUE_MULTS = [0, 1.38, 1.18, 1.04, 0.94, 0.86, 0.78];

function hashCarSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

const CELL_SIZE = 64;

function cellKey(gx: number, gz: number): number {
  return ((gx + 512) << 11) + (gz + 512);
}

class SpatialColliderIndex {
  private readonly boxCells = new Map<number, number[]>();
  private readonly circleCells = new Map<number, number[]>();
  private readonly largeBoxes: number[] = [];
  private readonly boxStamp: Int32Array;
  private readonly circleStamp: Int32Array;
  private stampId = 1;

  constructor(
    public readonly boxes: WorldBoxCollider[],
    public readonly circles: WorldCircleCollider[]
  ) {
    this.boxStamp = new Int32Array(boxes.length);
    this.circleStamp = new Int32Array(circles.length);

    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const gx0 = Math.floor(b.minX / CELL_SIZE);
      const gx1 = Math.floor(b.maxX / CELL_SIZE);
      const gz0 = Math.floor(b.minZ / CELL_SIZE);
      const gz1 = Math.floor(b.maxZ / CELL_SIZE);
      const span = (gx1 - gx0 + 1) * (gz1 - gz0 + 1);
      if (span > 24) {
        this.largeBoxes.push(i);
        continue;
      }
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = cellKey(gx, gz);
          let arr = this.boxCells.get(k);
          if (!arr) {
            arr = [];
            this.boxCells.set(k, arr);
          }
          arr.push(i);
        }
      }
    }

    for (let i = 0; i < circles.length; i++) {
      const c = circles[i];
      const gx0 = Math.floor((c.x - c.radius) / CELL_SIZE);
      const gx1 = Math.floor((c.x + c.radius) / CELL_SIZE);
      const gz0 = Math.floor((c.z - c.radius) / CELL_SIZE);
      const gz1 = Math.floor((c.z + c.radius) / CELL_SIZE);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = cellKey(gx, gz);
          let arr = this.circleCells.get(k);
          if (!arr) {
            arr = [];
            this.circleCells.set(k, arr);
          }
          arr.push(i);
        }
      }
    }
  }

  public nextStamp(): number {
    this.stampId += 1;
    if (this.stampId > 1_000_000_000) {
      this.boxStamp.fill(0);
      this.circleStamp.fill(0);
      this.stampId = 1;
    }
    return this.stampId;
  }

  public forEachNearbyBox(
    x: number,
    z: number,
    radius: number,
    stamp: number,
    cb: (box: WorldBoxCollider) => void
  ): void {
    for (let i = 0; i < this.largeBoxes.length; i++) {
      cb(this.boxes[this.largeBoxes[i]]);
    }
    const gx0 = Math.floor((x - radius) / CELL_SIZE);
    const gx1 = Math.floor((x + radius) / CELL_SIZE);
    const gz0 = Math.floor((z - radius) / CELL_SIZE);
    const gz1 = Math.floor((z + radius) / CELL_SIZE);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = this.boxCells.get(cellKey(gx, gz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const idx = list[i];
          if (this.boxStamp[idx] === stamp) continue;
          this.boxStamp[idx] = stamp;
          cb(this.boxes[idx]);
        }
      }
    }
  }

  public forEachNearbyCircle(
    x: number,
    z: number,
    radius: number,
    stamp: number,
    cb: (circle: WorldCircleCollider) => void
  ): void {
    const gx0 = Math.floor((x - radius - 4) / CELL_SIZE);
    const gx1 = Math.floor((x + radius + 4) / CELL_SIZE);
    const gz0 = Math.floor((z - radius - 4) / CELL_SIZE);
    const gz1 = Math.floor((z + radius + 4) / CELL_SIZE);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const list = this.circleCells.get(cellKey(gx, gz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const idx = list[i];
          if (this.circleStamp[idx] === stamp) continue;
          this.circleStamp[idx] = stamp;
          cb(this.circles[idx]);
        }
      }
    }
  }
}

export class VehiclePhysics {
  public x: number = SPAWN_POINT.x;
  public y: number = SPAWN_POINT.y;
  public z: number = SPAWN_POINT.z;
  public heading: number = SPAWN_POINT.heading; // Faces +X East down the highway past Iron Lattice Spire and Spire Off-Road
  public vx = 0;
  public vz = 0;
  public vy = 0;
  public angularVel = 0;
  public pitch = 0;
  public roll = 0;
  public steerAngle = 0;
  public wheelSpin = 0;
  public nitro = 100;
  public airborne = false;
  public inWater = false;
  public justEnteredWater = false;
  public waterKind: 'none' | 'water' | 'mud' = 'none';
  public waterSurfaceY = WATER_LEVEL;
  public groundY = 0;
  public drifting = false;
  public driftAngleDeg = 0;
  public rpm = 900;
  public gear = 'N';
  public transmission: TransmissionMode = 'auto';
  public manualGear = 1; // -1 = R, 0 = N, 1..6 = forward gears
  public speedKmh = 0;
  public forwardSpeed = 0;
  public boosting = false;
  public braking = false;
  public damage = 0;
  public crushLevel = 0;
  public crushBiasX = 0;
  public crushBiasZ = 0;
  public lastImpact: ImpactEvent | null = null;

  private bounceOffset = 0;
  private bounceVel = 0;
  private lastCrusherImpactMs = 0;
  private spatialIndex: SpatialColliderIndex | null = null;

  public resetToRoad(): void {
    this.x = SPAWN_POINT.x;
    this.z = SPAWN_POINT.z;
    this.y = surfaceHeightAt(this.x, this.z).height;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.heading = SPAWN_POINT.heading;
    this.pitch = 0;
    this.roll = 0;
    this.angularVel = 0;
    this.steerAngle = 0;
    this.speedKmh = 0;
    this.forwardSpeed = 0;
    this.drifting = false;
    this.boosting = false;
    this.braking = false;
    this.airborne = false;
    this.inWater = false;
    this.justEnteredWater = false;
    this.waterKind = 'none';
    this.damage = 0;
    this.crushLevel = 0;
    this.crushBiasX = 0;
    this.crushBiasZ = 0;
    this.bounceOffset = 0;
    this.bounceVel = 0;
    this.lastImpact = null;
  }

  public teleportTo(x: number, z: number, heading: number): void {
    this.x = x;
    this.z = z;
    this.y = surfaceHeightAt(x, z).height;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.heading = heading;
    this.pitch = 0;
    this.roll = 0;
    this.angularVel = 0;
    this.airborne = false;
    this.inWater = false;
    this.justEnteredWater = false;
    this.waterKind = 'none';
    this.damage = 0;
    this.crushLevel = 0;
    this.crushBiasX = 0;
    this.crushBiasZ = 0;
    this.lastImpact = null;
  }

  public toggleTransmission(): TransmissionMode {
    if (this.transmission === 'auto') {
      this.transmission = 'manual';
      if (this.gear === 'R') this.manualGear = -1;
      else if (this.gear === 'N') this.manualGear = 1;
      else this.manualGear = Math.max(1, Math.min(6, Number(this.gear) || 1));
    } else {
      this.transmission = 'auto';
    }
    return this.transmission;
  }

  public shiftUp(): void {
    if (this.transmission === 'auto') {
      const curr = this.gear === 'R' ? -1 : this.gear === 'N' ? 0 : Number(this.gear) || 1;
      this.transmission = 'manual';
      this.manualGear = Math.min(6, curr + 1);
      return;
    }
    this.manualGear = Math.min(6, this.manualGear + 1);
  }

  public shiftDown(): void {
    if (this.transmission === 'auto') {
      const curr = this.gear === 'R' ? -1 : this.gear === 'N' ? 1 : Number(this.gear) || 1;
      this.transmission = 'manual';
      this.manualGear = Math.max(-1, curr - 1);
      return;
    }
    this.manualGear = Math.max(-1, this.manualGear - 1);
  }

  public step(
    dt: number,
    controls: DriveControls,
    spec: CarSpec,
    tuning: CarTuning,
    colliders: WorldBoxCollider[],
    trafficObstacles: TrafficObstacle[] = [],
    circleColliders: WorldCircleCollider[] = [],
    crushers: CrusherObstacle[] = []
  ): void {
    this.lastImpact = null;
    this.justEnteredWater = false;
    if (
      !this.spatialIndex ||
      this.spatialIndex.boxes !== colliders ||
      this.spatialIndex.circles !== circleColliders
    ) {
      this.spatialIndex = new SpatialColliderIndex(colliders, circleColliders);
    }
    const safeDt = THREE.MathUtils.clamp(dt, 0.001, 0.05);
    const crushSpeedFactor = 1 - this.crushLevel * 0.38;
    const crushAccelFactor = 1 - this.crushLevel * 0.28;
    const maxSpeedMs = (spec.topSpeedKmh / 3.6) * (0.85 + tuning.powerMult * 0.2) * crushSpeedFactor;
    const surfaceKind = getSurfaceTypeAt(this.x, this.z);

    // Local basis vectors: forward = (-sin(heading), -cos(heading)), right = (cos(heading), -sin(heading))
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    const fwdX = -sinH;
    const fwdZ = -cosH;
    const rightX = cosH;
    const rightZ = -sinH;

    let fwdVel = this.vx * fwdX + this.vz * fwdZ;
    let latVel = this.vx * rightX + this.vz * rightZ;
    const totalSpeed = Math.hypot(this.vx, this.vz);

    // Nitrous Boost
    const wantsBoost = controls.boost && controls.throttle > 0.1 && this.nitro > 4;
    this.boosting = wantsBoost;
    if (wantsBoost) {
      this.nitro = Math.max(0, this.nitro - 26 * safeDt);
    } else {
      this.nitro = Math.min(100, this.nitro + (this.drifting ? 18 : 9) * safeDt);
    }

    // Steering angle smoothing
    const targetSteer = controls.steer * 0.52 * tuning.steeringResponse;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, 10, safeDt);

    if (!this.airborne) {
      // Acceleration & Braking / Reverse (Automatic vs Manual transmission)
      const baseAccelForce = spec.acceleration * tuning.powerMult * crushAccelFactor * (wantsBoost ? 1.58 : 1.0);
      this.braking = controls.brake > 0.1 || controls.handbrake;

      if (this.transmission === 'manual') {
        const g = this.manualGear;
        if (g === -1) {
          // Manual Reverse: throttle drives backward, brake slows down
          if (controls.throttle > 0) {
            if (fwdVel > 1.0) {
              fwdVel -= controls.throttle * 48 * safeDt;
            } else {
              fwdVel -= controls.throttle * (spec.acceleration * 0.72) * safeDt;
            }
          }
          if (controls.brake > 0) {
            fwdVel = fwdVel > 0 ? Math.max(0, fwdVel - controls.brake * 54 * safeDt) : Math.min(0, fwdVel + controls.brake * 44 * safeDt);
          }
        } else if (g === 0) {
          // Manual Neutral: free rolling, brake slows car
          if (controls.brake > 0) {
            if (fwdVel > 0) fwdVel = Math.max(0, fwdVel - controls.brake * 54 * safeDt);
            else fwdVel = Math.min(0, fwdVel + controls.brake * 54 * safeDt);
          }
        } else {
          // Manual Forward Gears 1..6
          const gearCap = maxSpeedMs * GEAR_SPEED_RATIOS[g] * (wantsBoost ? 1.12 : 1.0);
          const torqueMult = GEAR_TORQUE_MULTS[g];
          // Slight bogging if lugging a high gear at very low speed
          const minPreferred = g > 1 ? maxSpeedMs * GEAR_SPEED_RATIOS[g - 1] * 0.45 : 0;
          const lugMult = fwdVel < minPreferred ? 0.62 : 1.0;

          if (controls.throttle > 0 && fwdVel < gearCap) {
            fwdVel += controls.throttle * baseAccelForce * torqueMult * lugMult * safeDt;
            if (fwdVel > gearCap) fwdVel = gearCap;
          }
          if (controls.brake > 0) {
            if (fwdVel > 0.4) {
              fwdVel = Math.max(0, fwdVel - controls.brake * 56 * safeDt);
            } else {
              fwdVel = Math.min(0, fwdVel + controls.brake * 40 * safeDt);
            }
          }
          // Engine braking when over gear speed cap
          if (fwdVel > gearCap) {
            fwdVel = THREE.MathUtils.damp(fwdVel, gearCap, 4.5, safeDt);
          }
        }
      } else {
        // Automatic Transmission
        if (controls.throttle > 0) {
          fwdVel += controls.throttle * baseAccelForce * safeDt;
        }
        if (controls.brake > 0) {
          if (fwdVel > 1.5) {
            fwdVel -= controls.brake * 54 * safeDt;
          } else {
            // Reverse gear
            fwdVel -= controls.brake * (spec.acceleration * 0.65) * safeDt;
          }
        }
      }

      if (controls.handbrake) {
        fwdVel *= Math.exp(-2.2 * safeDt);
      }

      // Aerodynamic drag & rolling resistance (+ hydrodynamic drag in ponds & terrain drag on snow/offroad)
      const isOffroader =
        spec.bodyStyle === 'truck' || spec.bodyStyle === 'suv' || spec.bodyStyle === 'rally';
      const surfaceDrag =
        surfaceKind === 'offroad'
          ? isOffroader
            ? 0.08
            : 0.34
          : surfaceKind === 'snow'
            ? isOffroader
              ? 0.1
              : 0.26
            : 0;
      const drag =
        0.24 +
        surfaceDrag +
        (controls.throttle === 0 && controls.brake === 0 ? 0.55 : 0) +
        (this.inWater ? (isOffroader ? 0.72 : 1.45) : 0);
      fwdVel *= Math.exp(-drag * safeDt);
      fwdVel = THREE.MathUtils.clamp(fwdVel, -maxSpeedMs * 0.35, maxSpeedMs * (wantsBoost ? 1.15 : 1.0));

      // Turning & Drift Physics
      const speedFactor = THREE.MathUtils.clamp(Math.abs(fwdVel) / 14, 0, 1);
      const dirSign = fwdVel >= -0.5 ? 1 : -1;
      const steerAuthority =
        spec.handling *
        tuning.steeringResponse *
        (0.55 + 0.45 * (1 - THREE.MathUtils.clamp(Math.abs(fwdVel) / 60, 0, 0.55))) *
        (controls.handbrake ? 1.32 : 1.0);

      const targetYawRate =
        this.steerAngle * steerAuthority * speedFactor * dirSign +
        this.crushBiasX * this.crushLevel * speedFactor * 0.42;
      this.angularVel = THREE.MathUtils.damp(this.angularVel, targetYawRate, 11, safeDt);
      this.heading += this.angularVel * safeDt;

      // Lateral tire grip (snow reduces grip for fun alpine drifting; offroad adds light gravel slip)
      const baseGrip = controls.handbrake
        ? 1.8
        : THREE.MathUtils.lerp(7.8, 2.7, tuning.driftBias * spec.driftFactor);
      const surfaceGripMult =
        surfaceKind === 'snow' ? 0.58 : surfaceKind === 'offroad' ? (isOffroader ? 0.92 : 0.74) : 1.0;
      const grip = baseGrip * surfaceGripMult;

      // Recompute forward/right after heading update
      const nSin = Math.sin(this.heading);
      const nCos = Math.cos(this.heading);
      const nFwdX = -nSin;
      const nFwdZ = -nCos;
      const nRightX = nCos;
      const nRightZ = -nSin;

      // Induce subtle kick-out when turning hard at speed with high driftBias
      if (Math.abs(this.steerAngle) > 0.15 && Math.abs(fwdVel) > 12) {
        latVel += -this.steerAngle * Math.abs(fwdVel) * tuning.driftBias * 0.42 * safeDt;
      }

      latVel *= Math.exp(-grip * safeDt);

      this.vx = nFwdX * fwdVel + nRightX * latVel;
      this.vz = nFwdZ * fwdVel + nRightZ * latVel;
    } else {
      // Airborne air drag
      this.vx *= Math.exp(-0.1 * safeDt);
      this.vz *= Math.exp(-0.1 * safeDt);
      this.heading += controls.steer * 0.65 * safeDt;
    }

    // Sub-step horizontal movement so fast cars NEVER tunnel through solid objects
    const subSteps = Math.max(1, Math.min(5, Math.ceil((totalSpeed * safeDt) / 0.75)));
    const subDt = safeDt / subSteps;
    let nextX = this.x;
    let nextZ = this.z;

    const recordImpact = (
      ix: number,
      iz: number,
      nx: number,
      nz: number,
      impactSpeed: number,
      trafficIdx?: number,
      impulseVx = 0,
      impulseVz = 0,
      yawSpin = 0
    ) => {
      const severity = THREE.MathUtils.clamp((impactSpeed - 2.5) / 36, 0.15, 1.0);
      if (impactSpeed > 3.2) {
        this.damage = Math.min(1, this.damage + severity * 0.22);
        this.bounceVel = Math.max(-2.4, -severity * 1.9);
        const crossSpin = (fwdX * nz - fwdZ * nx) * severity * 3.8;
        this.angularVel += crossSpin;
        this.pitch -= severity * 0.11;
        this.roll += (rightX * nx + rightZ * nz) * severity * 0.12;
        if (!this.lastImpact || severity > this.lastImpact.severity) {
          this.lastImpact = {
            x: ix,
            y: this.y + 0.75,
            z: iz,
            nx,
            nz,
            severity,
            trafficIdx,
            impulseVx,
            impulseVz,
            yawSpin,
          };
        }
      }
    };

    const carRadius = Math.max(1.45, Math.min(2.1, spec.dimensions.width * 0.8));

    for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
      nextX += this.vx * subDt;
      nextZ += this.vz * subDt;

      // Building, Shop, House, Hangar, Terminal, Airliner & Gantry Box Colliders via Spatial Grid
      const stamp = this.spatialIndex.nextStamp();
      this.spatialIndex.forEachNearbyBox(nextX, nextZ, carRadius, stamp, (box) => {
        if (this.y > box.height) return;
        if (
          nextX + carRadius < box.minX ||
          nextX - carRadius > box.maxX ||
          nextZ + carRadius < box.minZ ||
          nextZ - carRadius > box.maxZ
        ) {
          return;
        }
        const closestX = THREE.MathUtils.clamp(nextX, box.minX, box.maxX);
        const closestZ = THREE.MathUtils.clamp(nextZ, box.minZ, box.maxZ);
        const dx = nextX - closestX;
        const dz = nextZ - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < 1e-6) {
          const penLeft = nextX - box.minX;
          const penRight = box.maxX - nextX;
          const penTop = nextZ - box.minZ;
          const penBottom = box.maxZ - nextZ;
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          let nx = 0;
          let nz = 0;
          if (minPen === penLeft) {
            nx = -1;
            nextX = box.minX - carRadius;
          } else if (minPen === penRight) {
            nx = 1;
            nextX = box.maxX + carRadius;
          } else if (minPen === penTop) {
            nz = -1;
            nextZ = box.minZ - carRadius;
          } else {
            nz = 1;
            nextZ = box.maxZ + carRadius;
          }
          const vn = this.vx * nx + this.vz * nz;
          if (vn < 0) {
            recordImpact(nextX, nextZ, nx, nz, Math.max(6, -vn));
            this.vx -= 1.38 * vn * nx;
            this.vz -= 1.38 * vn * nz;
            this.vx *= 0.66;
            this.vz *= 0.66;
          }
        } else if (distSq < carRadius * carRadius) {
          const dist = Math.sqrt(distSq);
          const overlap = carRadius - dist;
          const nx = dx / dist;
          const nz = dz / dist;
          nextX += nx * overlap;
          nextZ += nz * overlap;
          const vn = this.vx * nx + this.vz * nz;
          if (vn < 0) {
            recordImpact(closestX, closestZ, nx, nz, -vn);
            this.vx -= 1.38 * vn * nx;
            this.vz -= 1.38 * vn * nz;
            this.vx *= 0.66;
            this.vz *= 0.66;
          }
        }
      });

      // Cylindrical Solid Props via Spatial Grid
      this.spatialIndex.forEachNearbyCircle(nextX, nextZ, carRadius, stamp, (c) => {
        if (this.y > c.height) return;
        const maxR = carRadius + c.radius;
        const dx = nextX - c.x;
        if (Math.abs(dx) > maxR) return;
        const dz = nextZ - c.z;
        if (Math.abs(dz) > maxR) return;
        const distSq = dx * dx + dz * dz;
        if (distSq < maxR * maxR) {
          const dist = Math.sqrt(distSq) || 0.001;
          const overlap = maxR - dist;
          const nx = dx / dist;
          const nz = dz / dist;
          nextX += nx * overlap;
          nextZ += nz * overlap;
          const vn = this.vx * nx + this.vz * nz;
          if (vn < 0) {
            recordImpact(c.x + nx * c.radius, c.z + nz * c.radius, nx, nz, -vn);
            this.vx -= 1.32 * vn * nx;
            this.vz -= 1.32 * vn * nz;
            this.vx *= 0.68;
            this.vz *= 0.68;
          }
        }
      });

      // Dynamic AI Traffic Vehicle Collisions (momentum transfer + spin + sparks)
      for (const obs of trafficObstacles) {
        const dx = nextX - obs.x;
        const dz = nextZ - obs.z;
        const minDist = carRadius + obs.radius;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist && this.y < 2.8) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minDist - dist;
          nextX += nx * overlap * 0.68;
          nextZ += nz * overlap * 0.68;

          const relVx = this.vx - obs.vx;
          const relVz = this.vz - obs.vz;
          const vn = relVx * nx + relVz * nz;
          if (vn < 0) {
            const closingSpeed = -vn;
            const massRatio = THREE.MathUtils.clamp(spec.mass / 1650, 0.65, 1.8);
            const impulseMag = closingSpeed * (1.28 * massRatio);
            const impulseVx = -nx * impulseMag;
            const impulseVz = -nz * impulseMag;
            const tangentSpin = (nx * fwdZ - nz * fwdX) * closingSpeed * 0.24;

            recordImpact(
              (nextX + obs.x) * 0.5,
              (nextZ + obs.z) * 0.5,
              nx,
              nz,
              closingSpeed,
              obs.idx,
              impulseVx,
              impulseVz,
              tangentSpin
            );

            this.vx -= 1.15 * vn * nx;
            this.vz -= 1.15 * vn * nz;
            this.vx *= 0.78;
            this.vz *= 0.78;
          }
        }
      }
    }

    // Hydraulic Car Crushers (true progressive chassis crushing + car-specific resistance & deformation)
    const effectiveCarHeight = Math.max(
      0.42,
      spec.dimensions.height * (1 - this.crushLevel * 0.52)
    );
    const carTopY = this.y + effectiveCarHeight;
    const carSeed = hashCarSeed(spec.id);
    const isHeavyRig = spec.bodyStyle === 'truck' || spec.bodyStyle === 'suv';
    const massArmor = THREE.MathUtils.clamp((spec.mass - 1100) / 2600, 0, 1);
    const crushCompliance = isHeavyRig ? 0.78 : 1.02 - massArmor * 0.14;

    for (const cr of crushers) {
      const dxCr = nextX - cr.x;
      const dzCr = nextZ - cr.z;
      if (
        Math.abs(dxCr) < cr.halfW + 0.35 &&
        Math.abs(dzCr) < cr.halfD + 0.35 &&
        cr.plateBottomY < carTopY &&
        cr.plateTopY > this.y - 0.25
      ) {
        // Compute local press depth and compress the car rather than popping it outside cleanly
        const desiredClearHeight = Math.max(0.28, cr.plateBottomY - this.y);
        const compressionRatio = THREE.MathUtils.clamp(
          (spec.dimensions.height - desiredClearHeight) / Math.max(0.35, spec.dimensions.height * 0.78),
          0.12,
          1.0
        );
        const targetCrush = THREE.MathUtils.clamp(compressionRatio * crushCompliance, 0.15, 1.0);
        const prevCrush = this.crushLevel;
        if (targetCrush > this.crushLevel) {
          this.crushLevel = THREE.MathUtils.clamp(
            this.crushLevel + Math.min(targetCrush - this.crushLevel, safeDt * (cr.isDescending ? 5.2 : 2.6)),
            0,
            1
          );
        }

        // Compute directional crush bias from entry offset + deterministic per-car signature
        const relRight = (dxCr * rightX + dzCr * rightZ) / Math.max(1, cr.halfW);
        const relFwd = (dxCr * fwdX + dzCr * fwdZ) / Math.max(1, cr.halfD);
        const seedBiasX = (carSeed * 2 - 1) * 0.35;
        const seedBiasZ = (((carSeed * 7.3) % 1) * 2 - 1) * 0.35;
        this.crushBiasX = THREE.MathUtils.clamp(relRight * 0.65 + seedBiasX, -1, 1);
        this.crushBiasZ = THREE.MathUtils.clamp(relFwd * 0.65 + seedBiasZ, -1, 1);

        // Pin & damp velocity under hydraulic ram weight while it compresses
        const pinFactor = cr.isDescending ? 0.72 : 0.88;
        this.vx *= pinFactor;
        this.vz *= pinFactor;
        this.bounceVel = -2.2;
        this.pitch = THREE.MathUtils.clamp(this.pitch - this.crushBiasZ * 0.06, -0.25, 0.25);
        this.roll = THREE.MathUtils.clamp(this.roll + this.crushBiasX * 0.08, -0.25, 0.25);
        this.damage = Math.min(1, Math.max(this.damage, this.crushLevel * 0.94));

        const nowMs = performance.now();
        if (this.crushLevel - prevCrush > 0.035 || nowMs - this.lastCrusherImpactMs > 240) {
          this.lastCrusherImpactMs = nowMs;
          const hitSeverity = cr.isDescending ? 0.92 : 0.45;
          this.lastImpact = {
            x: nextX,
            y: this.y + Math.max(0.45, cr.plateBottomY * 0.75),
            z: nextZ,
            nx: (carSeed - 0.5) * 0.6,
            nz: (0.5 - ((carSeed * 3.1) % 1)) * 0.6,
            severity: hitSeverity,
            impulseVx: 0,
            impulseVz: 0,
            yawSpin: 0,
          };
        }
      }
    }

    // Natural Outer Perimeter Soft Boundary
    const distFromOrigin = Math.hypot(nextX, nextZ);
    if (distFromOrigin > WORLD_RADIUS - 25) {
      const nx = nextX / distFromOrigin;
      const nz = nextZ / distFromOrigin;
      nextX = nx * (WORLD_RADIUS - 25);
      nextZ = nz * (WORLD_RADIUS - 25);
      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) {
        recordImpact(nextX, nextZ, -nx, -nz, vn);
        this.vx -= 1.2 * vn * nx;
        this.vz -= 1.2 * vn * nz;
      }
    }

    this.x = nextX;
    this.z = nextZ;

    // Vertical & Ramp Physics (with shallow-water wading buoyancy floor in ponds & mud splash pits)
    const surf = surfaceHeightAt(this.x, this.z);
    this.groundY = surf.height;
    const isOffroader =
      spec.bodyStyle === 'truck' || spec.bodyStyle === 'suv' || spec.bodyStyle === 'rally';
    const maxWadingDepth = isOffroader ? 0.72 : 0.88;
    const groundY = surf.inWater
      ? Math.max(surf.height, surf.waterSurfaceY - maxWadingDepth)
      : surf.height;
    const prevY = this.y;
    const wasInWater = this.inWater;

    this.vy -= 22 * safeDt; // Gravity
    this.y += this.vy * safeDt;

    if (this.y <= groundY + 0.04) {
      if (this.airborne && this.vy < -4) {
        // Suspension landing compression
        this.bounceVel = Math.max(-2.2, this.vy * 0.14);
      }
      const prevSlopeY = groundY - prevY;
      this.y = groundY;
      // Launch upward when cresting a ramp or steep hill at speed
      if (surf.onRamp && fwdVel > 12) {
        this.vy = Math.max(this.vy, Math.tan(surf.rampSlopePitch) * fwdVel * 0.92);
      } else {
        this.vy = Math.max(0, Math.min(8, prevSlopeY / safeDt) * 0.35);
      }
      this.airborne = false;
    } else {
      this.airborne = this.y > groundY + 0.45;
    }
    this.inWater = !this.airborne && surf.inWater;
    this.waterKind = this.inWater ? surf.waterKind : 'none';
    this.waterSurfaceY = surf.waterSurfaceY;
    if (this.inWater && !wasInWater) {
      this.justEnteredWater = true;
      if (totalSpeed > 5) {
        this.vx *= 0.93;
        this.vz *= 0.93;
        this.bounceVel = Math.min(this.bounceVel, -0.75);
      }
    }

    // Suspension bounce spring
    const stiffness = 65 * tuning.suspensionStiffness;
    const damping = 11 * Math.sqrt(tuning.suspensionStiffness);
    this.bounceVel += (-stiffness * this.bounceOffset - damping * this.bounceVel) * safeDt;
    this.bounceOffset = THREE.MathUtils.clamp(this.bounceOffset + this.bounceVel * safeDt, -0.18, 0.18);

    // Terrain pitch & acceleration squat / brake dive + cornering body roll
    const fwdSample = surfaceHeightAt(this.x + fwdX * 1.4, this.z + fwdZ * 1.4).height;
    const backSample = surfaceHeightAt(this.x - fwdX * 1.4, this.z - fwdZ * 1.4).height;
    const terrainPitch = Math.atan2(fwdSample - backSample, 2.8);

    const accelSquat = (controls.throttle * 0.032 - (this.braking ? 0.045 : 0)) / tuning.suspensionStiffness;
    const targetPitch = this.airborne ? THREE.MathUtils.clamp(this.vy * 0.025, -0.35, 0.4) : terrainPitch - accelSquat;
    const targetRoll = this.airborne
      ? 0
      : THREE.MathUtils.clamp((-latVel * 0.012 + this.angularVel * 0.038) / tuning.suspensionStiffness, -0.14, 0.14);

    this.pitch = THREE.MathUtils.damp(this.pitch, targetPitch, 9, safeDt);
    this.roll = THREE.MathUtils.damp(this.roll, targetRoll, 9, safeDt);

    if (
      !Number.isFinite(this.x) ||
      !Number.isFinite(this.y) ||
      !Number.isFinite(this.z) ||
      !Number.isFinite(this.vy) ||
      !Number.isFinite(this.heading)
    ) {
      this.resetToRoad();
    }

    // Wheel spin & telemetry
    this.forwardSpeed = fwdVel;
    this.speedKmh = Math.round(totalSpeed * 3.6);
    this.wheelSpin += (fwdVel / spec.dimensions.wheelRadius) * safeDt;

    const slipAngle = totalSpeed > 3 ? Math.abs(Math.atan2(latVel, Math.abs(fwdVel) + 0.5)) : 0;
    this.driftAngleDeg = Math.round(THREE.MathUtils.radToDeg(slipAngle));
    this.drifting = !this.airborne && totalSpeed > 7 && (slipAngle > 0.22 || (controls.handbrake && totalSpeed > 5));

    // Gear & RPM calculation
    if (this.transmission === 'manual') {
      const g = this.manualGear;
      this.gear = g === -1 ? 'R' : g === 0 ? 'N' : String(g);
      if (g === 0) {
        const freeRev = 920 + controls.throttle * 6600 + Math.sin(performance.now() * 0.02) * 45;
        this.rpm = THREE.MathUtils.damp(this.rpm, freeRev, 9, safeDt);
      } else if (g === -1) {
        const revRpm = 1100 + Math.abs(fwdVel) * 210 + controls.throttle * 900;
        this.rpm = THREE.MathUtils.damp(this.rpm, Math.min(7600, revRpm), 10, safeDt);
      } else {
        const gearTop = maxSpeedMs * GEAR_SPEED_RATIOS[g];
        const gearPrev = maxSpeedMs * GEAR_SPEED_RATIOS[g - 1] * 0.65;
        const inGearRatio = THREE.MathUtils.clamp((Math.max(0, fwdVel) - gearPrev) / Math.max(4, gearTop - gearPrev), 0, 1);
        const idleFloor = 950 + controls.throttle * 850;
        const targetRpm = idleFloor + inGearRatio * 6350 + (wantsBoost ? 450 : 0);
        this.rpm = THREE.MathUtils.damp(this.rpm, Math.min(8200, targetRpm), 10, safeDt);
      }
    } else {
      if (fwdVel < -1.2) {
        this.gear = 'R';
        this.rpm = Math.min(7200, 1400 + Math.abs(fwdVel) * 180);
      } else if (totalSpeed < 0.8 && controls.throttle < 0.05) {
        this.gear = 'N';
        this.rpm = 880 + Math.sin(performance.now() * 0.015) * 35;
      } else {
        const ratio = THREE.MathUtils.clamp(totalSpeed / maxSpeedMs, 0, 1);
        const gearIdx = Math.min(6, Math.max(1, Math.floor(ratio * 5.99) + 1));
        this.gear = String(gearIdx);
        const gearSpan = 1 / 6;
        const inGearRatio = (ratio - (gearIdx - 1) * gearSpan) / gearSpan;
        const targetRpm = 2200 + THREE.MathUtils.clamp(inGearRatio, 0, 1) * 5400 + (wantsBoost ? 450 : 0);
        this.rpm = THREE.MathUtils.damp(this.rpm, Math.min(8200, targetRpm), 10, safeDt);
      }
    }
  }

  public getSuspensionOffset(): number {
    return this.bounceOffset;
  }

  public toTransform(headlights: boolean): PlayerTransform {
    return {
      x: Number(this.x.toFixed(2)),
      y: Number(this.y.toFixed(2)),
      z: Number(this.z.toFixed(2)),
      heading: Number(this.heading.toFixed(3)),
      pitch: Number(this.pitch.toFixed(3)),
      roll: Number(this.roll.toFixed(3)),
      speed: Number(this.forwardSpeed.toFixed(2)),
      steerAngle: Number(this.steerAngle.toFixed(3)),
      drifting: this.drifting,
      boosting: this.boosting,
      braking: this.braking,
      headlights,
      crushLevel: Number(this.crushLevel.toFixed(3)),
      crushBiasX: Number(this.crushBiasX.toFixed(2)),
      crushBiasZ: Number(this.crushBiasZ.toFixed(2)),
    };
  }

  public getTelemetry(): HudTelemetry {
    return {
      speedKmh: this.speedKmh,
      rpm: Math.round(this.rpm),
      gear: this.gear,
      transmission: this.transmission,
      nitro: Math.round(this.nitro),
      drifting: this.drifting,
      driftAngleDeg: this.driftAngleDeg,
      airborne: this.airborne,
      zone: getZoneAt(this.x, this.z),
      x: this.x,
      z: this.z,
      heading: this.heading,
      damage: Number(this.damage.toFixed(2)),
      crushLevel: Number(this.crushLevel.toFixed(2)),
    };
  }
}
