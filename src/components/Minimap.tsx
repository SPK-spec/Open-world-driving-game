import React, { useEffect, useRef } from 'react';
import type { RemotePlayer } from '../types/game';
import {
  AIRPORT_CENTER,
  AVENUE_OFFSETS,
  SPIRE_PARK_BOUNDS,
  HIGHWAY_SPUR_COORDS,
  isActiveValleyRoadLine,
  JUMP_RAMPS,
  MIDTOWN_PERIMETER_OFFSET,
  MOUNTAIN_ROAD_Z_END,
  MOUNTAIN_ROAD_Z_START,
  OUTER_METRO_RING_R,
  OUTER_METRO_STEP,
  PONDS,
  PROVING_GROUND_CENTER,
  SATELLITE_CITIES,
  SATELLITE_GRID_OFFSETS,
  SIGNAL_COORDS,
  SNOW_PARK_CENTER,
  SUBURBAN_OFFSETS,
  VALLEY_ROAD_STEP,
  WORLD_RADIUS,
} from '../game/world';

interface MinimapProps {
  x: number;
  z: number;
  heading: number;
  remotePlayers: RemotePlayer[];
  trackedPlayerId?: string | null;
  compact?: boolean;
}

const VIEW_RADIUS_M = 1350;

export const Minimap: React.FC<MinimapProps> = ({
  x,
  z,
  heading,
  remotePlayers,
  trackedPlayerId = null,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const size = compact ? 88 : 132;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const half = size / 2;
    const scale = (half - 6) / VIEW_RADIUS_M;

    const toRadarX = (wx: number) => half + (wx - x) * scale;
    const toRadarZ = (wz: number) => half + (wz - z) * scale;

    ctx.clearRect(0, 0, size, size);

    // Circular radar mask
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(11, 14, 20, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.clip();

    // Subtle concentric radar distance rings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (const rM of [450, 900]) {
      ctx.beginPath();
      ctx.arc(half, half, rM * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Continental Coastline Boundary
    ctx.beginPath();
    ctx.arc(toRadarX(0), toRadarZ(0), (WORLD_RADIUS - 850) * scale, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(14, 116, 144, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Frostpeak Snow Park Plateau
    ctx.fillStyle = 'rgba(224, 242, 254, 0.28)';
    ctx.fillRect(
      toRadarX(SNOW_PARK_CENTER.x - 205),
      toRadarZ(SNOW_PARK_CENTER.z - 210),
      410 * scale,
      420 * scale
    );

    // Horizon International Airport Tarmac & Parallel Runways
    ctx.fillStyle = 'rgba(71, 85, 105, 0.42)';
    ctx.fillRect(
      toRadarX(AIRPORT_CENTER.x - 490),
      toRadarZ(AIRPORT_CENTER.z - 350),
      980 * scale,
      700 * scale
    );
    ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.fillRect(
      toRadarX(AIRPORT_CENTER.x - 440),
      toRadarZ(AIRPORT_CENTER.z + 210 - 24),
      880 * scale,
      48 * scale
    );
    ctx.fillRect(
      toRadarX(AIRPORT_CENTER.x - 390),
      toRadarZ(AIRPORT_CENTER.z + 75 - 20),
      780 * scale,
      40 * scale
    );

    // Apex Proving Ground Park & Off-Road Sector
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.fillRect(
      toRadarX(PROVING_GROUND_CENTER.x - 360),
      toRadarZ(PROVING_GROUND_CENTER.z - 340),
      720 * scale,
      680 * scale
    );
    ctx.fillStyle = 'rgba(146, 64, 14, 0.35)';
    ctx.fillRect(toRadarX(1045), toRadarZ(965), 240 * scale, 230 * scale);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(
      toRadarX(PROVING_GROUND_CENTER.x),
      toRadarZ(PROVING_GROUND_CENTER.z),
      310 * scale,
      290 * scale,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Spire Off-Road & Obstacle Park (directly south across the street from Iron Lattice Spire)
    ctx.fillStyle = 'rgba(146, 64, 14, 0.42)';
    ctx.fillRect(
      toRadarX(SPIRE_PARK_BOUNDS.minX),
      toRadarZ(SPIRE_PARK_BOUNDS.minZ),
      (-168 - SPIRE_PARK_BOUNDS.minX) * scale,
      (SPIRE_PARK_BOUNDS.maxZ - SPIRE_PARK_BOUNDS.minZ) * scale
    );
    ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
    ctx.fillRect(
      toRadarX(-168),
      toRadarZ(SPIRE_PARK_BOUNDS.minZ),
      (SPIRE_PARK_BOUNDS.maxX - -168) * scale,
      (SPIRE_PARK_BOUNDS.maxZ - SPIRE_PARK_BOUNDS.minZ) * scale
    );
    // Iconic City Landmark beacon dots
    ctx.fillStyle = 'rgba(253, 224, 71, 0.78)';
    for (const [lx, lz] of [
      [-195, -55],
      [-55, -55],
      [55, -55],
      [55, 55],
      [-55, 195],
      [195, -55],
      [195, 195],
      [0, -380],
      [385, -195],
      [-385, -195],
      [-385, 200],
    ] as const) {
      ctx.beginPath();
      ctx.arc(toRadarX(lx), toRadarZ(lz), 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ponds & Lakes (rendered in glowing cyan-blue)
    for (const pond of PONDS) {
      const px = toRadarX(pond.x);
      const pz = toRadarZ(pond.z);
      ctx.beginPath();
      ctx.ellipse(px, pz, Math.max(2.5, pond.rx * scale), Math.max(2, pond.rz * scale), 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(14, 165, 233, 0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.7)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }

    // Expanded Valley Street Grid (only lines near current radar view for speed)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    const minGX = Math.floor((x - VIEW_RADIUS_M) / VALLEY_ROAD_STEP) * VALLEY_ROAD_STEP;
    const maxGX = Math.ceil((x + VIEW_RADIUS_M) / VALLEY_ROAD_STEP) * VALLEY_ROAD_STEP;
    const minGZ = Math.floor((z - VIEW_RADIUS_M) / VALLEY_ROAD_STEP) * VALLEY_ROAD_STEP;
    const maxGZ = Math.ceil((z + VIEW_RADIUS_M) / VALLEY_ROAD_STEP) * VALLEY_ROAD_STEP;
    for (let gx = minGX; gx <= maxGX; gx += VALLEY_ROAD_STEP) {
      if (!isActiveValleyRoadLine(gx)) continue;
      const span = Math.min(7480, Math.sqrt(Math.max(0, 7480 * 7480 - gx * gx)));
      if (span < 1365) continue;
      ctx.moveTo(toRadarX(gx), toRadarZ(-span));
      ctx.lineTo(toRadarX(gx), toRadarZ(span));
    }
    for (let gz = minGZ; gz <= maxGZ; gz += VALLEY_ROAD_STEP) {
      if (!isActiveValleyRoadLine(gz)) continue;
      const span = Math.min(7480, Math.sqrt(Math.max(0, 7480 * 7480 - gz * gz)));
      if (span < 1365) continue;
      ctx.moveTo(toRadarX(-span), toRadarZ(gz));
      ctx.lineTo(toRadarX(span), toRadarZ(gz));
    }
    ctx.stroke();

    // Frontage Ring Loops & Outer Metro Ring Boulevard (980m, 2475m, 2725m, 6260m, 6540m)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
    ctx.lineWidth = 1.25;
    for (const ringR of [OUTER_METRO_RING_R, 2475, 2725, 6260, 6540]) {
      ctx.beginPath();
      ctx.arc(toRadarX(0), toRadarZ(0), ringR * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ring Highways & Horizon GP Circuit
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 2.4;
    for (const ringR of [620, 2600, 6400]) {
      ctx.beginPath();
      ctx.arc(toRadarX(0), toRadarZ(0), ringR * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Four 45-degree Diagonal Radial Expressways + Satellite City Connector Highways
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.25, -Math.PI * 0.75]) {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      ctx.moveTo(toRadarX(c * 635), toRadarZ(s * 635));
      ctx.lineTo(toRadarX(c * 6555), toRadarZ(s * 6555));
    }
    ctx.moveTo(toRadarX(3200), toRadarZ(0));
    ctx.lineTo(toRadarX(3200), toRadarZ(-2800));
    ctx.moveTo(toRadarX(0), toRadarZ(-2800));
    ctx.lineTo(toRadarX(3200), toRadarZ(-2800));
    ctx.moveTo(toRadarX(-3400), toRadarZ(0));
    ctx.lineTo(toRadarX(-3400), toRadarZ(2900));
    ctx.moveTo(toRadarX(0), toRadarZ(2900));
    ctx.lineTo(toRadarX(-3400), toRadarZ(2900));
    ctx.stroke();

    // Main N-S & E-W Interstates + Airport/Proving Connector Roads + Mountain Ascent Highway
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(toRadarX(0), toRadarZ(MOUNTAIN_ROAD_Z_END));
    ctx.lineTo(toRadarX(0), toRadarZ(10800));
    ctx.moveTo(toRadarX(-10800), toRadarZ(0));
    ctx.lineTo(toRadarX(10800), toRadarZ(0));
    ctx.moveTo(toRadarX(-1700), toRadarZ(1450));
    ctx.lineTo(toRadarX(1700), toRadarZ(1450));
    ctx.moveTo(toRadarX(-1450), toRadarZ(0));
    ctx.lineTo(toRadarX(-1450), toRadarZ(1525));
    ctx.stroke();

    // Mountain Highway cyan accent stripe
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(toRadarX(0), toRadarZ(MOUNTAIN_ROAD_Z_START));
    ctx.lineTo(toRadarX(0), toRadarZ(MOUNTAIN_ROAD_Z_END));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (const off of AVENUE_OFFSETS) {
      if (off === 0) continue;
      ctx.moveTo(toRadarX(off), toRadarZ(-620));
      ctx.lineTo(toRadarX(off), toRadarZ(620));
      ctx.moveTo(toRadarX(-620), toRadarZ(off));
      ctx.lineTo(toRadarX(620), toRadarZ(off));
    }
    ctx.stroke();

    // Suburban Side Streets (±460m), Midtown Loop (±540m), Outer Metro Grid, Satellite Grids & Spur Roads
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const off of SUBURBAN_OFFSETS) {
      ctx.moveTo(toRadarX(off), toRadarZ(-490));
      ctx.lineTo(toRadarX(off), toRadarZ(490));
      ctx.moveTo(toRadarX(-490), toRadarZ(off));
      ctx.lineTo(toRadarX(490), toRadarZ(off));
    }
    ctx.moveTo(toRadarX(-MIDTOWN_PERIMETER_OFFSET), toRadarZ(-325));
    ctx.lineTo(toRadarX(-MIDTOWN_PERIMETER_OFFSET), toRadarZ(325));
    ctx.moveTo(toRadarX(MIDTOWN_PERIMETER_OFFSET), toRadarZ(-325));
    ctx.lineTo(toRadarX(MIDTOWN_PERIMETER_OFFSET), toRadarZ(325));
    ctx.moveTo(toRadarX(-325), toRadarZ(-MIDTOWN_PERIMETER_OFFSET));
    ctx.lineTo(toRadarX(325), toRadarZ(-MIDTOWN_PERIMETER_OFFSET));
    ctx.moveTo(toRadarX(-325), toRadarZ(MIDTOWN_PERIMETER_OFFSET));
    ctx.lineTo(toRadarX(325), toRadarZ(MIDTOWN_PERIMETER_OFFSET));

    // Outer Metro 168m grid clipped to 635..1370m
    for (let m = -1344; m <= 1344; m += OUTER_METRO_STEP) {
      if (m === 0) continue;
      const outerSpan = Math.sqrt(Math.max(0, 1370 * 1370 - m * m));
      if (outerSpan < 30) continue;
      const innerSpan = Math.abs(m) < 635 ? Math.sqrt(635 * 635 - m * m) : 0;
      if (innerSpan > 0) {
        ctx.moveTo(toRadarX(m), toRadarZ(-outerSpan));
        ctx.lineTo(toRadarX(m), toRadarZ(-innerSpan));
        ctx.moveTo(toRadarX(m), toRadarZ(innerSpan));
        ctx.lineTo(toRadarX(m), toRadarZ(outerSpan));
        ctx.moveTo(toRadarX(-outerSpan), toRadarZ(m));
        ctx.lineTo(toRadarX(-innerSpan), toRadarZ(m));
        ctx.moveTo(toRadarX(innerSpan), toRadarZ(m));
        ctx.lineTo(toRadarX(outerSpan), toRadarZ(m));
      } else {
        ctx.moveTo(toRadarX(m), toRadarZ(-outerSpan));
        ctx.lineTo(toRadarX(m), toRadarZ(outerSpan));
        ctx.moveTo(toRadarX(-outerSpan), toRadarZ(m));
        ctx.lineTo(toRadarX(outerSpan), toRadarZ(m));
      }
    }

    for (const city of SATELLITE_CITIES) {
      for (const d of SATELLITE_GRID_OFFSETS) {
        const span = Math.sqrt(Math.max(0, 790 * 790 - d * d));
        ctx.moveTo(toRadarX(city.cx + d), toRadarZ(city.cz - span));
        ctx.lineTo(toRadarX(city.cx + d), toRadarZ(city.cz + span));
        ctx.moveTo(toRadarX(city.cx - span), toRadarZ(city.cz + d));
        ctx.lineTo(toRadarX(city.cx + span), toRadarZ(city.cz + d));
      }
    }

    for (const s of HIGHWAY_SPUR_COORDS) {
      ctx.moveTo(toRadarX(-360), toRadarZ(s));
      ctx.lineTo(toRadarX(360), toRadarZ(s));
      ctx.moveTo(toRadarX(s), toRadarZ(-360));
      ctx.lineTo(toRadarX(s), toRadarZ(360));
      for (const f of [-110, 110]) {
        ctx.moveTo(toRadarX(f), toRadarZ(s - 180));
        ctx.lineTo(toRadarX(f), toRadarZ(s + 180));
        ctx.moveTo(toRadarX(s - 180), toRadarZ(f));
        ctx.lineTo(toRadarX(s + 180), toRadarZ(f));
      }
    }
    ctx.stroke();

    // Signalized Intersections
    ctx.fillStyle = 'rgba(34, 197, 94, 0.72)';
    for (const ix of SIGNAL_COORDS) {
      for (const iz of SIGNAL_COORDS) {
        ctx.beginPath();
        ctx.arc(toRadarX(ix), toRadarZ(iz), 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Drift Yard Circle
    ctx.beginPath();
    ctx.arc(toRadarX(520), toRadarZ(0), 125 * scale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.2)';
    ctx.fill();

    // Jump Ramps
    ctx.fillStyle = '#f59e0b';
    for (const r of JUMP_RAMPS) {
      ctx.fillRect(toRadarX(r.x) - 1.5, toRadarZ(r.z) - 1.5, 3, 3);
    }

    // Remote Drivers (pinned on radar rim when beyond radar range; tracked driver gets bearing line & reticle)
    for (const rp of remotePlayers) {
      const isTracked = rp.id === trackedPlayerId;
      let dx = (rp.state.x - x) * scale;
      let dz = (rp.state.z - z) * scale;
      const dist = Math.hypot(dx, dz);
      const maxR = half - 6;
      if (dist > maxR && dist > 0) {
        dx = (dx / dist) * maxR;
        dz = (dz / dist) * maxR;
      }

      if (isTracked) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(half, half);
        ctx.lineTo(half + dx, half + dz);
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(half + dx, half + dz, compact ? 5.5 : 7, 0, Math.PI * 2);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(
        half + dx,
        half + dz,
        isTracked ? (compact ? 3.2 : 4) : compact ? 2.6 : 3.2,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = isTracked ? '#22d3ee' : '#e2e8f0';
      ctx.fill();
    }

    // Local Player Arrow (centered)
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-heading);
    ctx.beginPath();
    ctx.moveTo(0, compact ? -5 : -6.5);
    ctx.lineTo(compact ? 3.5 : 4.4, compact ? 3.5 : 4.5);
    ctx.lineTo(0, compact ? 1.5 : 2);
    ctx.lineTo(compact ? -3.5 : -4.4, compact ? 3.5 : 4.5);
    ctx.closePath();
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }, [x, z, heading, remotePlayers, trackedPlayerId, size, compact]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      aria-label="Open World Radar"
      className="block rounded-full"
    />
  );
};

