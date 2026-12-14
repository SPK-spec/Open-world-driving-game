import React, { useEffect, useRef, useState } from 'react';
import type { TouchInputState } from './GameViewport';

interface MobileDriveControlsProps {
  touchInputRef: React.MutableRefObject<TouchInputState>;
  shiftDownForChat?: boolean;
}

const MAX_WHEEL_DEG = 120;
const ANGLE_GAIN = 1.35;

function normalizeAngleDelta(deltaRad: number): number {
  let d = deltaRad;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export const MobileDriveControls: React.FC<MobileDriveControlsProps> = ({
  touchInputRef,
  shiftDownForChat = false,
}) => {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const activeWheelPointerRef = useRef<number | null>(null);
  const lastAngleRadRef = useRef<number | null>(null);
  const wheelDegRef = useRef<number>(0);

  const [wheelDeg, setWheelDeg] = useState(0);
  const [gasPressed, setGasPressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);
  const [boostPressed, setBoostPressed] = useState(false);
  const [driftPressed, setDriftPressed] = useState(false);

  // Smoothly auto-center the steering wheel when released
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const animateReturn = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      if (activeWheelPointerRef.current === null && Math.abs(wheelDegRef.current) > 0.35) {
        const nextDeg = wheelDegRef.current * Math.exp(-13 * dt);
        wheelDegRef.current = Math.abs(nextDeg) < 0.5 ? 0 : nextDeg;
        touchInputRef.current.steer = -wheelDegRef.current / MAX_WHEEL_DEG;
        setWheelDeg(wheelDegRef.current);
      }
      rafId = requestAnimationFrame(animateReturn);
    };

    rafId = requestAnimationFrame(animateReturn);
    return () => cancelAnimationFrame(rafId);
  }, [touchInputRef]);

  const computePointerAngle = (clientX: number, clientY: number): number | null => {
    const el = wheelRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = clientX - cx;
    const dy = clientY - cy;
    if (Math.hypot(dx, dy) < 6) return null;
    return Math.atan2(dy, dx);
  };

  const onWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    activeWheelPointerRef.current = e.pointerId;
    const angle = computePointerAngle(e.clientX, e.clientY);
    lastAngleRadRef.current = angle;

    if (angle !== null) {
      // If user taps left or right side of rim, nudge steering smoothly toward grip
      const el = wheelRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const relX = (e.clientX - (rect.left + rect.width * 0.5)) / (rect.width * 0.5);
        if (Math.abs(wheelDegRef.current) < 6 && Math.abs(relX) > 0.22) {
          wheelDegRef.current = Math.max(-MAX_WHEEL_DEG, Math.min(MAX_WHEEL_DEG, relX * 56));
          touchInputRef.current.steer = -wheelDegRef.current / MAX_WHEEL_DEG;
          setWheelDeg(wheelDegRef.current);
        }
      }
    }
  };

  const onWheelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeWheelPointerRef.current !== e.pointerId) return;
    const angle = computePointerAngle(e.clientX, e.clientY);
    if (angle === null) return;
    if (lastAngleRadRef.current === null) {
      lastAngleRadRef.current = angle;
      return;
    }
    const deltaRad = normalizeAngleDelta(angle - lastAngleRadRef.current);
    lastAngleRadRef.current = angle;
    const deltaDeg = ((deltaRad * 180) / Math.PI) * ANGLE_GAIN;
    const nextDeg = Math.max(-MAX_WHEEL_DEG, Math.min(MAX_WHEEL_DEG, wheelDegRef.current + deltaDeg));
    wheelDegRef.current = nextDeg;
    touchInputRef.current.steer = -nextDeg / MAX_WHEEL_DEG;
    setWheelDeg(nextDeg);
  };

  const releaseWheel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeWheelPointerRef.current !== e.pointerId) return;
    activeWheelPointerRef.current = null;
    lastAngleRadRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  if (shiftDownForChat) return null;

  const steerNorm = -wheelDeg / MAX_WHEEL_DEG;
  const turningLeft = steerNorm > 0.08;
  const turningRight = steerNorm < -0.08;

  return (
    <>
      {/* Left Side: Tactile Motorsport Steering Wheel */}
      <div className="fixed left-3 sm:left-5 bottom-20 sm:bottom-24 z-20 select-none touch-none pointer-events-auto">
        <div
          ref={wheelRef}
          role="slider"
          aria-label="Steering Wheel"
          aria-valuemin={-100}
          aria-valuemax={100}
          aria-valuenow={Math.round((wheelDeg / MAX_WHEEL_DEG) * 100)}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={onWheelPointerDown}
          onPointerMove={onWheelPointerMove}
          onPointerUp={releaseWheel}
          onPointerCancel={releaseWheel}
          onLostPointerCapture={() => {
            activeWheelPointerRef.current = null;
            lastAngleRadRef.current = null;
          }}
          className={`relative w-[138px] h-[138px] sm:w-[158px] sm:h-[158px] rounded-full bg-[#0B0E14]/58 border shadow-2xl flex items-center justify-center cursor-grab active:cursor-grabbing touch-none transition-colors ${
            turningLeft || turningRight
              ? 'border-amber-400/70 shadow-[0_0_20px_rgba(245,158,11,0.24)]'
              : 'border-white/14'
          }`}
        >
          <svg
            viewBox="0 0 160 160"
            style={{ transform: `rotate(${wheelDeg}deg)` }}
            className="w-full h-full pointer-events-none"
          >
            {/* Outer Grip Rim */}
            <circle
              cx="80"
              cy="80"
              r="65"
              fill="none"
              stroke="#1e293b"
              strokeWidth="15"
            />
            <circle
              cx="80"
              cy="80"
              r="65"
              fill="none"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
            {/* Top 12-o'clock Center Stripe */}
            <rect x="76" y="8" width="8" height="14" rx="2" fill="#f59e0b" />

            {/* Three Forged Alloy Spokes */}
            <path d="M22 72 L62 76 L62 86 L22 86 Z" fill="#64748b" />
            <path d="M138 72 L98 76 L98 86 L138 86 Z" fill="#64748b" />
            <path d="M73 96 L87 96 L85 140 L75 140 Z" fill="#64748b" />

            {/* Center Hub & Horn Boss */}
            <circle cx="80" cy="80" r="22" fill="#0f172a" stroke="#475569" strokeWidth="3" />
            <circle cx="80" cy="80" r="9" fill="#f59e0b" />
          </svg>
        </div>
      </div>

      {/* Right Side: Brake/Reverse & Gas Pedals + NOS/Drift Triggers */}
      <div className="fixed right-3 sm:right-5 bottom-20 sm:bottom-24 z-20 select-none touch-none pointer-events-auto flex flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Nitrous Boost"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              touchInputRef.current.boost = true;
              setBoostPressed(true);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              touchInputRef.current.boost = false;
              setBoostPressed(false);
            }}
            onPointerCancel={() => {
              touchInputRef.current.boost = false;
              setBoostPressed(false);
            }}
            onLostPointerCapture={() => {
              touchInputRef.current.boost = false;
              setBoostPressed(false);
            }}
            className={`min-w-[54px] min-h-[44px] px-3 rounded-xl border text-xs font-bold tracking-wide transition-transform cursor-pointer ${
              boostPressed
                ? 'bg-cyan-400 text-slate-950 border-cyan-300 scale-95'
                : 'bg-[#0B0E14]/90 text-cyan-300 border-cyan-400/40'
            }`}
          >
            NOS
          </button>

          <button
            type="button"
            aria-label="Handbrake Drift"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              touchInputRef.current.handbrake = true;
              setDriftPressed(true);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              touchInputRef.current.handbrake = false;
              setDriftPressed(false);
            }}
            onPointerCancel={() => {
              touchInputRef.current.handbrake = false;
              setDriftPressed(false);
            }}
            onLostPointerCapture={() => {
              touchInputRef.current.handbrake = false;
              setDriftPressed(false);
            }}
            className={`min-w-[60px] min-h-[44px] px-3 rounded-xl border text-xs font-bold tracking-wide transition-transform cursor-pointer ${
              driftPressed
                ? 'bg-amber-400 text-slate-950 border-amber-300 scale-95'
                : 'bg-[#0B0E14]/90 text-slate-200 border-white/16'
            }`}
          >
            DRIFT
          </button>
        </div>

        {/* Ergonomic Brake & Accelerator Pedals */}
        <div className="flex items-end gap-2.5">
          {/* Brake / Reverse Pedal */}
          <button
            type="button"
            aria-label="Brake and Reverse Pedal"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              touchInputRef.current.brake = 1;
              setBrakePressed(true);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              touchInputRef.current.brake = 0;
              setBrakePressed(false);
            }}
            onPointerCancel={() => {
              touchInputRef.current.brake = 0;
              setBrakePressed(false);
            }}
            onLostPointerCapture={() => {
              touchInputRef.current.brake = 0;
              setBrakePressed(false);
            }}
            className={`w-[64px] h-[82px] sm:w-[74px] sm:h-[94px] rounded-xl border-2 flex flex-col items-center justify-between py-2.5 px-2 shadow-xl transition-transform cursor-pointer ${
              brakePressed
                ? 'bg-red-500/85 border-red-300 text-white scale-95 translate-y-1'
                : 'bg-[#0F141D]/92 border-red-400/50 text-red-200'
            }`}
          >
            <div className="w-full space-y-1.5 px-1 opacity-70 pointer-events-none">
              <div className="h-1 rounded-full bg-current" />
              <div className="h-1 rounded-full bg-current" />
              <div className="h-1 rounded-full bg-current" />
            </div>
            <span className="font-display text-[11px] font-bold tracking-wider uppercase pointer-events-none">
              BRAKE
            </span>
          </button>

          {/* Gas / Accelerator Pedal */}
          <button
            type="button"
            aria-label="Gas Accelerator Pedal"
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              touchInputRef.current.throttle = 1;
              setGasPressed(true);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              touchInputRef.current.throttle = 0;
              setGasPressed(false);
            }}
            onPointerCancel={() => {
              touchInputRef.current.throttle = 0;
              setGasPressed(false);
            }}
            onLostPointerCapture={() => {
              touchInputRef.current.throttle = 0;
              setGasPressed(false);
            }}
            className={`w-[66px] h-[106px] sm:w-[76px] sm:h-[120px] rounded-xl border-2 flex flex-col items-center justify-between py-3 px-2 shadow-xl transition-transform cursor-pointer ${
              gasPressed
                ? 'bg-amber-400 border-amber-200 text-slate-950 scale-95 translate-y-1'
                : 'bg-[#121824]/92 border-amber-400/65 text-amber-300'
            }`}
          >
            <div className="w-full flex justify-center gap-1.5 opacity-75 pointer-events-none">
              <div className="w-1 h-9 rounded-full bg-current" />
              <div className="w-1 h-9 rounded-full bg-current" />
              <div className="w-1 h-9 rounded-full bg-current" />
            </div>
            <span className="font-display text-xs font-bold tracking-wider uppercase pointer-events-none">
              GAS
            </span>
          </button>
        </div>
      </div>
    </>
  );
};
