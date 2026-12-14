import React, { useEffect, useRef } from 'react';
import type { RemotePlayer } from '../types/game';
import {
  AIRPORT_CENTER,
  SPIRE_PARK_BOUNDS,
  MOUNTAIN_ROAD_Z_END,
  MOUNTAIN_ROAD_Z_START,
  OUTER_METRO_RING_R,
  PONDS,
  PROVING_GROUND_CENTER,
  SATELLITE_CITIES,
  SNOW_PARK_CENTER,
  VALLEY_ROAD_STEP,
  WORLD_RADIUS,
} from '../game/world';

interface WorldOverviewMapProps {
  localX: number;
  localZ: number;
  localHeading: number;
  remotePlayers: RemotePlayer[];
  highlightedIds: Set<string>;
  trackedPlayerId: string | null;
  onSelectPlayer: (playerId: string) => void;
}

const WORLD_SPAN = 20500; // -10250 .. +10250 meters

export const WorldOverviewMap: React.FC<WorldOverviewMapProps> = ({
  localX,
  localZ,
  localHeading,
  remotePlayers,
  highlightedIds,
  trackedPlayerId,
  onSelectPlayer,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const scale = Math.min(w, h) / WORLD_SPAN;
    const cx = w / 2;
    const cy = h / 2;

    const toMapX = (wx: number) => cx + wx * scale;
    const toMapY = (wz: number) => cy + wz * scale;

    ctx.clearRect(0, 0, w, h);

    // Continental dark canvas
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, w, h);

    // Subtle coordinate grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let g = -8000; g <= 8000; g += 2000) {
      const gx = toMapX(g);
      const gy = toMapY(g);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Island coastline boundary
    ctx.beginPath();
    ctx.arc(cx, cy, (WORLD_RADIUS - 1200) * scale, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(14, 116, 144, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Ponds & Lakes
    for (const pond of PONDS) {
      ctx.beginPath();
      ctx.ellipse(
        toMapX(pond.x),
        toMapY(pond.z),
        Math.max(2, pond.rx * scale),
        Math.max(1.5, pond.rz * scale),
        0,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = 'rgba(14, 165, 233, 0.5)';
      ctx.fill();
    }

    // Valley Arterial Grid (every 720m major collector lines so world map stays crisp & legible)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let g = -6480; g <= 6480; g += VALLEY_ROAD_STEP * 3) {
      if (g === 0) continue;
      const span = Math.sqrt(Math.max(0, 7400 * 7400 - g * g));
      if (span < 1400) continue;
      ctx.moveTo(toMapX(g), toMapY(-span));
      ctx.lineTo(toMapX(g), toMapY(span));
      ctx.moveTo(toMapX(-span), toMapY(g));
      ctx.lineTo(toMapX(span), toMapY(g));
    }
    ctx.stroke();

    // Ring Highways & Outer Metro Ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    for (const r of [620, OUTER_METRO_RING_R, 2600, 6400]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Diagonal Expressways & Satellite City Connector Highways
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.25, -Math.PI * 0.75]) {
      const cA = Math.cos(ang);
      const sA = Math.sin(ang);
      ctx.moveTo(toMapX(cA * 635), toMapY(sA * 635));
      ctx.lineTo(toMapX(cA * 6555), toMapY(sA * 6555));
    }
    ctx.moveTo(toMapX(3200), toMapY(0));
    ctx.lineTo(toMapX(3200), toMapY(-2800));
    ctx.moveTo(toMapX(0), toMapY(-2800));
    ctx.lineTo(toMapX(3200), toMapY(-2800));
    ctx.moveTo(toMapX(-3400), toMapY(0));
    ctx.lineTo(toMapX(-3400), toMapY(2900));
    ctx.moveTo(toMapX(0), toMapY(2900));
    ctx.lineTo(toMapX(-3400), toMapY(2900));
    ctx.stroke();

    // Satellite City Hubs
    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    for (const city of SATELLITE_CITIES) {
      ctx.beginPath();
      ctx.arc(toMapX(city.cx), toMapY(city.cz), 780 * scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Interstates & Connectors
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(toMapX(0), toMapY(MOUNTAIN_ROAD_Z_END));
    ctx.lineTo(toMapX(0), toMapY(9800));
    ctx.moveTo(toMapX(-9800), toMapY(0));
    ctx.lineTo(toMapX(9800), toMapY(0));
    ctx.moveTo(toMapX(-1700), toMapY(1450));
    ctx.lineTo(toMapX(1700), toMapY(1450));
    ctx.stroke();

    // Key Landmarks Labels (quiet reference markers)
    ctx.fillStyle = 'rgba(224, 242, 254, 0.26)';
    ctx.fillRect(
      toMapX(SNOW_PARK_CENTER.x - 280),
      toMapY(SNOW_PARK_CENTER.z - 280),
      560 * scale,
      560 * scale
    );
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.fillRect(
      toMapX(AIRPORT_CENTER.x - 490),
      toMapY(AIRPORT_CENTER.z - 350),
      980 * scale,
      700 * scale
    );
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.fillRect(
      toMapX(PROVING_GROUND_CENTER.x - 360),
      toMapY(PROVING_GROUND_CENTER.z - 340),
      720 * scale,
      680 * scale
    );
    ctx.fillStyle = 'rgba(217, 119, 6, 0.65)';
    ctx.fillRect(
      toMapX(SPIRE_PARK_BOUNDS.minX),
      toMapY(SPIRE_PARK_BOUNDS.minZ),
      Math.max(3, (SPIRE_PARK_BOUNDS.maxX - SPIRE_PARK_BOUNDS.minX) * scale),
      Math.max(2, (SPIRE_PARK_BOUNDS.maxZ - SPIRE_PARK_BOUNDS.minZ) * scale)
    );

    ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
    ctx.fillText('Snow Park', toMapX(SNOW_PARK_CENTER.x), toMapY(SNOW_PARK_CENTER.z) - 6);
    ctx.fillStyle = 'rgba(203, 213, 225, 0.7)';
    ctx.fillText('Airport', toMapX(AIRPORT_CENTER.x), toMapY(AIRPORT_CENTER.z) + 12);
    ctx.fillStyle = 'rgba(253, 230, 138, 0.75)';
    ctx.fillText('Proving Park', toMapX(PROVING_GROUND_CENTER.x), toMapY(PROVING_GROUND_CENTER.z) + 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillText('City', cx + 16, cy - 8);

    // Mountain Road segment highlight
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(toMapX(0), toMapY(MOUNTAIN_ROAD_Z_START));
    ctx.lineTo(toMapX(0), toMapY(MOUNTAIN_ROAD_Z_END));
    ctx.stroke();

    // Bearing line to tracked player
    const tracked = remotePlayers.find((p) => p.id === trackedPlayerId);
    if (tracked) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(toMapX(localX), toMapY(localZ));
      ctx.lineTo(toMapX(tracked.state.x), toMapY(tracked.state.z));
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.75)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // Remote Players
    for (const rp of remotePlayers) {
      const rx = toMapX(rp.state.x);
      const ry = toMapY(rp.state.z);
      const isTracked = rp.id === trackedPlayerId;
      const isMatch = highlightedIds.has(rp.id);

      if (isTracked || isMatch) {
        ctx.beginPath();
        ctx.arc(rx, ry, isTracked ? 8 : 6, 0, Math.PI * 2);
        ctx.strokeStyle = isTracked ? '#22d3ee' : 'rgba(245, 158, 11, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(rx, ry, isTracked ? 4 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isTracked ? '#22d3ee' : isMatch ? '#fbbf24' : '#e2e8f0';
      ctx.fill();

      if (isTracked || isMatch) {
        ctx.font = 'bold 9.5px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = isTracked ? '#67e8f9' : '#fef3c7';
        ctx.textAlign = 'center';
        ctx.fillText(rp.name.slice(0, 14), rx, ry - 9);
      }
    }

    // Local Player Arrow
    ctx.save();
    ctx.translate(toMapX(localX), toMapY(localZ));
    ctx.rotate(-localHeading);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 4);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.restore();
  }, [localX, localZ, localHeading, remotePlayers, highlightedIds, trackedPlayerId]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || remotePlayers.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const clickY = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const scale = Math.min(canvas.width, canvas.height) / WORLD_SPAN;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;

    let closestId: string | null = null;
    let bestDist = 18;
    for (const rp of remotePlayers) {
      const rx = cx + rp.state.x * scale;
      const ry = cy + rp.state.z * scale;
      const d = Math.hypot(clickX - rx, clickY - ry);
      if (d < bestDist) {
        bestDist = d;
        closestId = rp.id;
      }
    }
    if (closestId) {
      onSelectPlayer(closestId);
    }
  };

  return (
    <div className="relative rounded-lg overflow-hidden border border-white/12 bg-[#090d14]">
      <canvas
        ref={canvasRef}
        width={340}
        height={176}
        onClick={handleCanvasClick}
        aria-label="Full World Vehicle Map"
        className="w-full h-[160px] block cursor-crosshair"
      />
      <div className="px-2.5 py-1.5 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
        <span>You: Amber · Online Drivers: Dots</span>
        <span>Click dot to track</span>
      </div>
    </div>
  );
};
