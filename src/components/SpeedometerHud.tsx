import React from 'react';
import { ChevronDown, ChevronUp, Wrench } from 'lucide-react';
import type { HudTelemetry } from '../types/game';

interface SpeedometerHudProps {
  telemetry: HudTelemetry;
  isTouchDevice?: boolean;
  onShiftUp: () => void;
  onShiftDown: () => void;
  onToggleTransmission: () => void;
  onRepairCar?: () => void;
}

export const SpeedometerHud: React.FC<SpeedometerHudProps> = ({
  telemetry,
  isTouchDevice = false,
  onShiftUp,
  onShiftDown,
  onToggleTransmission,
  onRepairCar,
}) => {
  const rpmRatio = Math.min(1, Math.max(0, telemetry.rpm / 8200));
  const arcLen = 188;
  const dashOffset = arcLen * (1 - rpmRatio);
  const isManual = telemetry.transmission === 'manual';

  return (
    <div
      className={`fixed z-10 select-none flex items-end gap-2 sm:gap-3 pointer-events-none ${
        isTouchDevice
          ? 'top-3 right-3 flex-col items-end'
          : 'bottom-5 right-5 flex-row'
      }`}
    >
      {telemetry.drifting && (
        <div className="bg-[#0B0E14]/90 border border-amber-500/40 rounded-lg px-2.5 py-1 text-right">
          <div className="text-[10px] sm:text-[11px] font-medium text-amber-300">Drift</div>
          <div className="font-mono-num font-bold text-sm sm:text-base text-white">
            {telemetry.driftAngleDeg}°
          </div>
        </div>
      )}

      <div
        className={`bg-[#0B0E14]/92 border border-white/12 rounded-xl shadow-xl pointer-events-auto ${
          isTouchDevice ? 'px-3 py-2 w-[178px] sm:w-[205px]' : 'px-4 py-3 w-[228px]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-baseline gap-1">
            <span
              className={`font-mono-num font-bold text-white leading-none ${
                isTouchDevice ? 'text-2xl' : 'text-3xl'
              }`}
            >
              {telemetry.speedKmh}
            </span>
            <span className="text-[10px] sm:text-[11px] font-medium text-slate-400">KM/H</span>
          </div>

          {/* Gear Paddles + Active Gear */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Shift Down (Q)"
              aria-label="Shift Down"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onShiftDown}
              className={`${
                isTouchDevice ? 'w-7 h-8' : 'w-6 h-8'
              } rounded-md bg-white/6 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer`}
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <div
              className={`w-8 h-8 rounded-lg border flex items-center justify-center font-display font-bold text-base ${
                isManual
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                  : 'bg-white/8 border-white/12 text-amber-400'
              }`}
            >
              {telemetry.gear}
            </div>
            <button
              type="button"
              title="Shift Up (E)"
              aria-label="Shift Up"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onShiftUp}
              className={`${
                isTouchDevice ? 'w-7 h-8' : 'w-6 h-8'
              } rounded-md bg-white/6 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer`}
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* RPM Linear Bar */}
        <svg viewBox="0 0 180 14" className="w-full h-3 overflow-visible my-0.5">
          <line
            x1="4"
            y1="7"
            x2="176"
            y2="7"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <line
            x1="4"
            y1="7"
            x2="176"
            y2="7"
            stroke={rpmRatio > 0.85 ? '#ef4444' : '#f59e0b'}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
          />
        </svg>

        {/* Nitrous & Transmission Mode Row */}
        <div className="flex items-center justify-between gap-2 mt-1">
          <span className="text-[10px] sm:text-[11px] font-medium text-cyan-400">NOS</span>
          <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-75"
              style={{ width: `${telemetry.nitro}%` }}
            />
          </div>
          <span className="font-mono-num text-[10px] sm:text-[11px] text-slate-300 w-7 text-right">
            {telemetry.nitro}%
          </span>
        </div>

        <div className="flex items-center justify-between mt-1.5 pt-1.5 border-t border-white/10 text-[10px] sm:text-[11px]">
          <span className={isManual && telemetry.gear === 'N' ? 'text-amber-300 font-semibold' : 'text-slate-400'}>
            {isManual && telemetry.gear === 'N' ? 'Neutral' : isTouchDevice ? 'Shift' : 'Gears: Q / E'}
          </span>
          <button
            type="button"
            title="Toggle Automatic / Manual Transmission (G)"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleTransmission}
            className={`px-2 py-0.5 rounded font-semibold border cursor-pointer transition-colors ${
              isManual
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-white/6 hover:bg-white/12 text-slate-200 border-white/12'
            }`}
          >
            {isManual ? 'MANUAL' : 'AUTO'}{!isTouchDevice ? ' (G)' : ''}
          </button>
        </div>

        {(telemetry.crushLevel > 0.03 || telemetry.damage > 0.25) && (
          <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between text-[10px] text-rose-300 font-semibold mb-0.5">
                <span>{telemetry.crushLevel > 0.22 ? 'CHASSIS CRUSHED' : 'BODY DAMAGE'}</span>
                <span className="font-mono-num">
                  {Math.max(0, Math.round((1 - Math.max(telemetry.damage, telemetry.crushLevel)) * 100))}%
                </span>
              </div>
              <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-500 transition-all duration-150"
                  style={{
                    width: `${Math.max(0, Math.round((1 - Math.max(telemetry.damage, telemetry.crushLevel)) * 100))}%`,
                  }}
                />
              </div>
            </div>
            {onRepairCar && (
              <button
                type="button"
                title="Repair & Reset Car (R)"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onRepairCar}
                className="px-2 py-1 rounded bg-rose-500 hover:bg-rose-400 text-white text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Wrench className="w-3 h-3" />
                <span>Repair{!isTouchDevice ? ' (R)' : ''}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
