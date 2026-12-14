import React, { useMemo, useState } from 'react';
import { CarFront, RotateCcw, Search, Sliders, X } from 'lucide-react';
import type {
  CarCategoryGroup,
  CarId,
  CarTuning,
  PaintFinish,
  SpoilerStyle,
  WheelStyle,
} from '../types/game';
import {
  CAR_CATEGORIES,
  CAR_LIST,
  CAR_SPECS,
  PAINT_SWATCHES,
  TUNING_PRESETS,
  UNDERGLOW_OPTIONS,
} from '../game/cars';

interface GaragePanelProps {
  openTab: 'cars' | 'tuning' | null;
  carId: CarId;
  tuning: CarTuning;
  onSelectCar: (id: CarId) => void;
  onChangeTuning: (next: CarTuning) => void;
  onResetStock: () => void;
  onSwitchTab: (tab: 'cars' | 'tuning') => void;
  onInputFocusChange?: (focused: boolean) => void;
  onClose: () => void;
}

const FINISH_OPTIONS: Array<{ id: PaintFinish; label: string }> = [
  { id: 'metallic', label: 'Metallic' },
  { id: 'matte', label: 'Matte' },
  { id: 'pearl', label: 'Pearl' },
  { id: 'chrome', label: 'Chrome' },
];

const WHEEL_OPTIONS: Array<{ id: WheelStyle; label: string }> = [
  { id: 'sport5', label: '5-Spoke' },
  { id: 'mesh', label: 'Mesh' },
  { id: 'turbofan', label: 'Turbofan' },
  { id: 'beadlock', label: 'Beadlock' },
];

const SPOILER_OPTIONS: Array<{ id: SpoilerStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'lip', label: 'Lip' },
  { id: 'street', label: 'Street' },
  { id: 'gt', label: 'GT Carbon' },
];

const RIM_SWATCHES = ['#cbd5e1', '#18181b', '#fbbf24', '#ef4444', '#38bdf8', '#f8fafc'];

export const GaragePanel: React.FC<GaragePanelProps> = ({
  openTab,
  carId,
  tuning,
  onSelectCar,
  onChangeTuning,
  onResetStock,
  onSwitchTab,
  onInputFocusChange,
  onClose,
}) => {
  const [tuningSection, setTuningSection] = useState<'visual' | 'stance' | 'performance'>('visual');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CarCategoryGroup | 'All'>('All');

  const filteredCars = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CAR_LIST.filter((spec) => {
      if (selectedCategory !== 'All' && spec.categoryGroup !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const hay = `${spec.make} ${spec.name} ${spec.year} ${spec.category} ${spec.drivetrain}`.toLowerCase();
      return hay.includes(q);
    });
  }, [searchQuery, selectedCategory]);

  if (!openTab) return null;

  const activeSpec = CAR_SPECS[carId] ?? CAR_SPECS.valkyrie;

  const updateField = <K extends keyof CarTuning>(key: K, value: CarTuning[K]) => {
    onChangeTuning({ ...tuning, [key]: value });
  };

  return (
    <aside
      aria-label="Garage and Car Tuning"
      className="fixed inset-x-2 sm:inset-x-auto top-2 sm:top-4 sm:right-4 bottom-20 sm:bottom-24 w-auto sm:w-[410px] z-25 flex flex-col bg-[#0B0E14]/96 border border-white/12 rounded-xl shadow-2xl overflow-hidden pointer-events-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => onSwitchTab('cars')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openTab === 'cars' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <CarFront className="w-3.5 h-3.5" />
            Cars ({CAR_LIST.length})
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('tuning')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              openTab === 'tuning' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Custom Tuning
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Garage"
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto hud-scroll p-4 space-y-3.5">
        {openTab === 'cars' ? (
          <div className="space-y-3">
            {/* Search Box */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => onInputFocusChange?.(true)}
                onBlur={() => onInputFocusChange?.(false)}
                placeholder="Search 100 custom rides (hypercars, drift, off-road...)"
                className="w-full pl-8 pr-8 py-2 rounded-lg bg-white/5 border border-white/12 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear car search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category Filter Buttons */}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                  selectedCategory === 'All'
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                    : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                }`}
              >
                All ({CAR_LIST.length})
              </button>
              {CAR_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Showing {filteredCars.length} vehicles · Keys 1–5 quick-swap</span>
              <span className="text-amber-400 font-medium">{activeSpec.make} {activeSpec.name}</span>
            </div>

            {filteredCars.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-white/10 rounded-xl">
                No matching cars found for "{searchQuery}".
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredCars.map((spec) => {
                  const selected = spec.id === carId;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => onSelectCar(spec.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                        selected
                          ? 'bg-amber-500/14 border-amber-500/75'
                          : 'bg-white/[0.03] border-white/10 hover:border-white/25 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                            <span
                              className="w-2.5 h-2.5 rounded-sm border border-white/30 shrink-0"
                              style={{ backgroundColor: spec.defaultTuning.paintColor }}
                            />
                            <span className="font-semibold text-slate-300">{spec.make}</span>
                            <span>·</span>
                            <span className="font-mono-num">{spec.year}</span>
                            <span>·</span>
                            <span className="text-amber-400/90 font-medium">{spec.drivetrain}</span>
                          </div>
                          <div className="font-display font-bold text-sm text-white mt-0.5 truncate">
                            {spec.name}
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                          {spec.category}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-400 mt-1 leading-relaxed line-clamp-2">
                        {spec.tagline}
                      </p>

                      <div className="grid grid-cols-4 gap-2 mt-2.5 pt-2 border-t border-white/10 text-[11px]">
                        <div>
                          <div className="text-slate-500">Power</div>
                          <div className="font-mono-num font-bold text-white">{spec.horsepower} HP</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Top Speed</div>
                          <div className="font-mono-num font-bold text-white">{spec.topSpeedKmh} km/h</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Launch</div>
                          <div className="font-mono-num font-bold text-white">{spec.acceleration}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">Drift</div>
                          <div className="font-mono-num font-bold text-white">
                            {Math.round(spec.driftFactor * 100)}%
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Active Vehicle Summary + Reset */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
              <div className="min-w-0">
                <div className="text-[11px] text-amber-400 font-semibold">
                  {activeSpec.make} · {activeSpec.year} · {activeSpec.horsepower} HP
                </div>
                <div className="font-display font-bold text-base text-white truncate">
                  {activeSpec.name}
                </div>
                <div className="text-xs text-slate-400">
                  Drag viewport to orbit · Changes sync live
                </div>
              </div>
              <button
                type="button"
                onClick={onResetStock}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Stock
              </button>
            </div>

            {/* Quick Presets */}
            <div>
              <div className="text-xs font-medium text-slate-300 mb-2">Build Presets</div>
              <div className="flex flex-wrap gap-1.5">
                {TUNING_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChangeTuning({ ...tuning, ...preset.tuning })}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-amber-500/20 text-slate-200 hover:text-amber-300 border border-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Section Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-white/5 rounded-lg">
              {(
                [
                  { id: 'visual', label: 'Exterior' },
                  { id: 'stance', label: 'Stance' },
                  { id: 'performance', label: 'Power' },
                ] as const
              ).map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setTuningSection(sec.id)}
                  className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    tuningSection === sec.id
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </div>

            {tuningSection === 'visual' && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-medium text-slate-300">Body Paint</span>
                    <input
                      type="color"
                      value={tuning.paintColor}
                      onChange={(e) => updateField('paintColor', e.target.value)}
                      aria-label="Custom Body Paint Color"
                      className="w-7 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {PAINT_SWATCHES.map((s) => (
                      <button
                        key={s.hex}
                        type="button"
                        title={s.name}
                        onClick={() => updateField('paintColor', s.hex)}
                        className={`w-7 h-7 rounded-lg border-2 transition-transform cursor-pointer ${
                          tuning.paintColor.toLowerCase() === s.hex.toLowerCase()
                            ? 'border-white scale-110'
                            : 'border-white/20 hover:scale-105'
                        }`}
                        style={{ backgroundColor: s.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-300 mb-2">Paint Finish</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {FINISH_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => updateField('paintFinish', f.id)}
                        className={`py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          tuning.paintFinish === f.id
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                            : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-300 mb-2">Wheel Style</div>
                  <div className="grid grid-cols-4 gap-1.5 mb-2.5">
                    {WHEEL_OPTIONS.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => updateField('wheelStyle', w.id)}
                        className={`py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          tuning.wheelStyle === w.id
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                            : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 mr-1">Rims</span>
                    {RIM_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateField('rimColor', hex)}
                        className={`w-6 h-6 rounded-md border-2 cursor-pointer ${
                          tuning.rimColor.toLowerCase() === hex.toLowerCase()
                            ? 'border-amber-400 scale-110'
                            : 'border-white/20'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-300 mb-2">Rear Aero / Wing</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SPOILER_OPTIONS.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => updateField('spoilerStyle', sp.id)}
                        className={`py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          tuning.spoilerStyle === sp.id
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                            : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        {sp.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-300 mb-2">Underglow Neon</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {UNDERGLOW_OPTIONS.map((ug) => {
                      const active = tuning.underglowColor === ug.hex;
                      return (
                        <button
                          key={ug.name}
                          type="button"
                          onClick={() => updateField('underglowColor', ug.hex)}
                          className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-white/15 text-white border-white/50'
                              : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-white/30"
                            style={{ backgroundColor: ug.hex ?? 'transparent' }}
                          />
                          {ug.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SliderRow
                  label="Window Tint"
                  valueLabel={`${Math.round(tuning.windowTint * 100)}%`}
                  min={0.25}
                  max={0.95}
                  step={0.05}
                  value={tuning.windowTint}
                  onChange={(v) => updateField('windowTint', v)}
                />
              </div>
            )}

            {tuningSection === 'stance' && (
              <div className="space-y-4">
                <SliderRow
                  label="Ride Height"
                  valueLabel={`${tuning.rideHeight >= 0 ? '+' : ''}${Math.round(tuning.rideHeight * 100)} cm`}
                  min={-0.13}
                  max={0.24}
                  step={0.01}
                  value={tuning.rideHeight}
                  onChange={(v) => updateField('rideHeight', v)}
                />
                <SliderRow
                  label="Wheel Camber"
                  valueLabel={`-${tuning.camber.toFixed(1)}°`}
                  min={0}
                  max={14}
                  step={0.5}
                  value={tuning.camber}
                  onChange={(v) => updateField('camber', v)}
                />
                <SliderRow
                  label="Track Width Offset"
                  valueLabel={`${tuning.trackWidth >= 0 ? '+' : ''}${Math.round(tuning.trackWidth * 100)} cm`}
                  min={-0.05}
                  max={0.14}
                  step={0.01}
                  value={tuning.trackWidth}
                  onChange={(v) => updateField('trackWidth', v)}
                />
                <SliderRow
                  label="Suspension Stiffness"
                  valueLabel={`${tuning.suspensionStiffness.toFixed(2)}x`}
                  min={0.55}
                  max={1.75}
                  step={0.05}
                  value={tuning.suspensionStiffness}
                  onChange={(v) => updateField('suspensionStiffness', v)}
                />
              </div>
            )}

            {tuningSection === 'performance' && (
              <div className="space-y-4">
                <SliderRow
                  label="Engine Power Boost"
                  valueLabel={`${Math.round(tuning.powerMult * 100)}%`}
                  min={0.75}
                  max={1.6}
                  step={0.05}
                  value={tuning.powerMult}
                  onChange={(v) => updateField('powerMult', v)}
                />
                <SliderRow
                  label="Handling vs Drift Bias"
                  valueLabel={tuning.driftBias > 0.65 ? 'Drift' : tuning.driftBias < 0.4 ? 'Grip' : 'Balanced'}
                  min={0.2}
                  max={1.0}
                  step={0.05}
                  value={tuning.driftBias}
                  onChange={(v) => updateField('driftBias', v)}
                />
                <SliderRow
                  label="Steering Response"
                  valueLabel={`${tuning.steeringResponse.toFixed(2)}x`}
                  min={0.75}
                  max={1.45}
                  step={0.05}
                  value={tuning.steeringResponse}
                  onChange={(v) => updateField('steeringResponse', v)}
                />
                <SliderRow
                  label="Exhaust Note Pitch"
                  valueLabel={`${tuning.exhaustPitch.toFixed(2)}x`}
                  min={0.75}
                  max={1.38}
                  step={0.03}
                  value={tuning.exhaustPitch}
                  onChange={(v) => updateField('exhaustPitch', v)}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

interface SliderRowProps {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}) => (
  <div>
    <div className="flex items-center justify-between text-xs mb-1.5">
      <span className="font-medium text-slate-300">{label}</span>
      <span className="font-mono-num text-amber-400 font-semibold">{valueLabel}</span>
    </div>
    <input
      type="range"
      className="w-full tuning-slider"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
    />
  </div>
);
