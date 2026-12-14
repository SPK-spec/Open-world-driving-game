export interface EngineAudioParams {
  rpm: number;
  baseHz: number;
  exhaustPitch: number;
  speedKmh: number;
  gear: string;
  drifting: boolean;
  boosting: boolean;
  inWater: boolean;
  waterKind?: 'none' | 'water' | 'mud';
  throttle: number;
  isElectric?: boolean;
  nearbyCarDist?: number;
  nearbyCarSpeedKmh?: number;
}

export const SPEAKER_SHOUT_PHRASES = [
  'YEA BOYYY!',
  'SEND IT!',
  'MASSIVE AIR!',
  'CRUSH THAT RIDE!',
  'CLEAN DRIFT!',
  "LET'S GOOO!",
  'OHHH LOOK AT THAT!',
  'FULL SEND!',
] as const;

function makeWarmSaturationCurve(amount = 3.2): Float32Array<ArrayBuffer> {
  const n = 512;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

export class ProceduralCarAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compNode: DynamicsCompressorNode | null = null;

  // Multi-harmonic Engine Nodes
  private oscFund: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscHarm: OscillatorNode | null = null;
  private oscRasp: OscillatorNode | null = null;
  private subGain: GainNode | null = null;
  private harmGain: GainNode | null = null;
  private raspGain: GainNode | null = null;
  private lopeOsc: OscillatorNode | null = null;
  private lopeGain: GainNode | null = null;
  private engineShaper: WaveShaperNode | null = null;
  private exhaustResonance: BiquadFilterNode | null = null;
  private bassShelf: BiquadFilterNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Road, Wind, Tire Screech, Water & Turbo Nodes
  private roadFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  // Nearby Traffic / Remote Car Proximity Audio
  private otherCarOsc: OscillatorNode | null = null;
  private otherCarFilter: BiquadFilterNode | null = null;
  private otherCarGain: GainNode | null = null;
  private otherWhooshFilter: BiquadFilterNode | null = null;
  private otherWhooshGain: GainNode | null = null;

  // Dual-tone Horn
  private hornGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private initialized = false;
  private muted = false;
  private volume = 1.0;
  private lastCrashMs = 0;
  private lastSplashMs = 0;
  private lastGear = 'N';
  private lastThrottle = 0;
  private lastRpm = 900;
  private lastBovMs = 0;
  private lastShoutMs = 0;

  private kickSilentBuffer(ctx: AudioContext): void {
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore silent buffer errors
    }
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && (this.ctx.state as string) !== 'closed') {
        if ((this.ctx.state as string) !== 'running') {
          void this.ctx
            .resume()
            .then(() => {
              if (this.ctx && (this.ctx.state as string) === 'running') {
                this.kickSilentBuffer(this.ctx);
              }
            })
            .catch(() => {});
        }
        if (this.masterGain) {
          this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
        }
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext;
    try {
      ctx = new AudioCtx();
    } catch {
      return;
    }
    this.ctx = ctx;
    if ((ctx.state as string) !== 'running') {
      void ctx.resume().catch(() => {});
    }
    this.kickSilentBuffer(ctx);

    // Gentle master dynamics compressor prevents clipping on heavy crashes + engine + horns
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -7;
    comp.knee.value = 12;
    comp.ratio.value = 4.2;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;
    this.compNode = comp;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    comp.connect(master);
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. Multi-harmonic Engine Drivetrain Bus
    const mixBus = ctx.createGain();
    mixBus.gain.value = 1.1;

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeWarmSaturationCurve(2.8);
    shaper.oversample = '2x';
    this.engineShaper = shaper;

    // Exhaust body chest resonance peaking ~175 Hz
    const resFilter = ctx.createBiquadFilter();
    resFilter.type = 'peaking';
    resFilter.frequency.value = 175;
    resFilter.Q.value = 1.3;
    resFilter.gain.value = 7.0;
    this.exhaustResonance = resFilter;

    // Deep sub-bass low-shelf boost for rich, punchy low-end presence
    const bassShelf = ctx.createBiquadFilter();
    bassShelf.type = 'lowshelf';
    bassShelf.frequency.value = 110;
    bassShelf.gain.value = 6.5;
    this.bassShelf = bassShelf;

    // Throttle-coupled lowpass valve
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 460;
    engFilter.Q.value = 1.6;
    this.engineFilter = engFilter;

    const engGain = ctx.createGain();
    engGain.gain.value = 0.24;
    this.engineGain = engGain;

    const oscFund = ctx.createOscillator();
    oscFund.type = 'sawtooth';
    oscFund.frequency.value = 58;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'triangle';
    oscSub.frequency.value = 29;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.7;

    const oscHarm = ctx.createOscillator();
    oscHarm.type = 'sawtooth';
    oscHarm.frequency.value = 116;
    oscHarm.detune.value = 8;
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.42;

    const oscRasp = ctx.createOscillator();
    oscRasp.type = 'square';
    oscRasp.frequency.value = 174;
    oscRasp.detune.value = -11;
    const raspGain = ctx.createGain();
    raspGain.gain.value = 0.1;

    // Idle cam lope modulation
    const lopeOsc = ctx.createOscillator();
    lopeOsc.type = 'sine';
    lopeOsc.frequency.value = 8.5;
    const lopeGain = ctx.createGain();
    lopeGain.gain.value = 0.028;
    lopeOsc.connect(lopeGain);
    lopeGain.connect(engGain.gain);

    oscFund.connect(mixBus);
    oscSub.connect(subGain);
    subGain.connect(mixBus);
    oscHarm.connect(harmGain);
    harmGain.connect(mixBus);
    oscRasp.connect(raspGain);
    raspGain.connect(mixBus);

    mixBus.connect(shaper);
    shaper.connect(resFilter);
    resFilter.connect(bassShelf);
    bassShelf.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(comp);

    oscFund.start();
    oscSub.start();
    oscHarm.start();
    oscRasp.start();
    lopeOsc.start();

    this.oscFund = oscFund;
    this.oscSub = oscSub;
    this.oscHarm = oscHarm;
    this.oscRasp = oscRasp;
    this.subGain = subGain;
    this.harmGain = harmGain;
    this.raspGain = raspGain;
    this.lopeOsc = lopeOsc;
    this.lopeGain = lopeGain;

    // 2. Shared Noise Buffer (pink-ish sculpted noise for road rumble, tire squeal, water splash)
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const out = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      out[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.4));
    }
    this.noiseBuffer = noiseBuf;

    // Road/Wind Tire Roll Noise
    const roadSrc = ctx.createBufferSource();
    roadSrc.buffer = noiseBuf;
    roadSrc.loop = true;
    const roadFilter = ctx.createBiquadFilter();
    roadFilter.type = 'bandpass';
    roadFilter.frequency.value = 180;
    roadFilter.Q.value = 0.85;
    const roadGain = ctx.createGain();
    roadGain.gain.value = 0;
    roadSrc.connect(roadFilter);
    roadFilter.connect(roadGain);
    roadGain.connect(comp);
    roadSrc.start();
    this.roadFilter = roadFilter;
    this.roadGain = roadGain;

    // Tire Drift Screech Noise
    const screechSrc = ctx.createBufferSource();
    screechSrc.buffer = noiseBuf;
    screechSrc.loop = true;
    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1520;
    screechFilter.Q.value = 7.5;
    const screechGain = ctx.createGain();
    screechGain.gain.value = 0;
    screechSrc.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(comp);
    screechSrc.start();
    this.screechFilter = screechFilter;
    this.screechGain = screechGain;

    // Pond & Mud Water Splash Spray Noise
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = noiseBuf;
    waterSrc.loop = true;
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 820;
    waterFilter.Q.value = 0.95;
    const waterGain = ctx.createGain();
    waterGain.gain.value = 0;
    waterSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(comp);
    waterSrc.start();
    this.waterFilter = waterFilter;
    this.waterGain = waterGain;

    // Nearby Traffic / Remote Car Proximity Engine + Pass-By Whoosh
    const otherOsc = ctx.createOscillator();
    otherOsc.type = 'sawtooth';
    otherOsc.frequency.value = 76;
    const otherFilt = ctx.createBiquadFilter();
    otherFilt.type = 'lowpass';
    otherFilt.frequency.value = 420;
    otherFilt.Q.value = 1.2;
    const otherGain = ctx.createGain();
    otherGain.gain.value = 0;
    otherOsc.connect(otherFilt);
    otherFilt.connect(otherGain);
    otherGain.connect(comp);
    otherOsc.start();
    this.otherCarOsc = otherOsc;
    this.otherCarFilter = otherFilt;
    this.otherCarGain = otherGain;

    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = noiseBuf;
    whooshSrc.loop = true;
    const whooshFilt = ctx.createBiquadFilter();
    whooshFilt.type = 'bandpass';
    whooshFilt.frequency.value = 320;
    whooshFilt.Q.value = 0.8;
    const whooshGain = ctx.createGain();
    whooshGain.gain.value = 0;
    whooshSrc.connect(whooshFilt);
    whooshFilt.connect(whooshGain);
    whooshGain.connect(comp);
    whooshSrc.start();
    this.otherWhooshFilter = whooshFilt;
    this.otherWhooshGain = whooshGain;

    // 3. Turbo Spool / EV Inverter Whine
    const turboOsc = ctx.createOscillator();
    turboOsc.type = 'sine';
    turboOsc.frequency.value = 1100;
    const turboGain = ctx.createGain();
    turboGain.gain.value = 0;
    turboOsc.connect(turboGain);
    turboGain.connect(comp);
    turboOsc.start();
    this.turboOsc = turboOsc;
    this.turboGain = turboGain;

    // 4. Dual-Tone Real Automotive Horn
    const hGain = ctx.createGain();
    hGain.gain.value = 0;
    const hA = ctx.createOscillator();
    hA.type = 'sawtooth';
    hA.frequency.value = 415;
    const hB = ctx.createOscillator();
    hB.type = 'sawtooth';
    hB.frequency.value = 523;
    const hFilter = ctx.createBiquadFilter();
    hFilter.type = 'lowpass';
    hFilter.frequency.value = 1850;
    hA.connect(hFilter);
    hB.connect(hFilter);
    hFilter.connect(hGain);
    hGain.connect(comp);
    hA.start();
    hB.start();
    this.hornGain = hGain;

    this.initialized = true;
  }

  public playWaterEntrySplash(speedKmh: number, isMud = false): void {
    if (!this.initialized || !this.ctx || !this.compNode || !this.noiseBuffer) return;
    const nowPerf = performance.now();
    if (nowPerf - this.lastSplashMs < 240) return;
    this.lastSplashMs = nowPerf;

    const intensity = Math.max(0.28, Math.min(1, speedKmh / 95));
    const now = this.ctx.currentTime;

    // 1. Crisp Water Spray Burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(isMud ? 620 : 1250, now);
    filt.frequency.exponentialRampToValueAtTime(isMud ? 260 : 480, now + 0.45);
    filt.Q.value = 0.85;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42 * intensity, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.46 + intensity * 0.2);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.compNode);
    src.start(now, Math.random() * 0.5, 0.7);

    // 2. Low Hydrodynamic Impact Plunge
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(isMud ? 115 : 148, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.24 * intensity, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thump.connect(tg);
    tg.connect(this.compNode);
    thump.start(now);
    thump.stop(now + 0.19);
  }

  private playExhaustPop(intensity: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(480 + intensity * 350, now);
    filt.frequency.exponentialRampToValueAtTime(110, now + 0.09);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, 0.11);
  }

  private playTurboFlutter(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBovMs < 480) return;
    this.lastBovMs = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);

    // 3 quick wastegate flutter pulses
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.068;
      const amp = 0.055 * Math.pow(0.68, i);
      osc.frequency.setValueAtTime(1950 - i * 240, t);
      osc.frequency.exponentialRampToValueAtTime(1250 - i * 180, t + 0.055);
      g.gain.setValueAtTime(amp, t);
      g.gain.exponentialRampToValueAtTime(0.003, t + 0.06);
    }

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public update(params: EngineAudioParams): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.oscFund ||
      !this.oscSub ||
      !this.oscHarm ||
      !this.oscRasp ||
      !this.engineFilter ||
      !this.engineGain
    ) {
      return;
    }

    // Auto-recover from browser-suspended or iOS-interrupted AudioContext whenever driving
    if ((this.ctx.state as string) === 'closed') return;
    if (
      (this.ctx.state as string) !== 'running' &&
      (params.throttle > 0.04 || params.speedKmh > 1.5 || params.boosting)
    ) {
      void this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const rpmNorm = Math.max(0.08, Math.min(1.05, params.rpm / 8000));
    const load = Math.max(0, Math.min(1, params.throttle));
    const speedNorm = Math.min(1, params.speedKmh / 260);
    const isEv = Boolean(params.isElectric);

    if (isEv) {
      // Smooth dual-motor EV harmonic inverter + planetary gear whine (clearly audible on laptop/mobile)
      const evBase = 135 + speedNorm * 460 + load * 55;
      this.oscFund.frequency.setTargetAtTime(evBase, now, 0.04);
      this.oscSub.frequency.setTargetAtTime(evBase * 0.5, now, 0.04);
      this.oscHarm.frequency.setTargetAtTime(evBase * 2.0, now, 0.04);
      this.oscRasp.frequency.setTargetAtTime(evBase * 3.0, now, 0.04);

      this.subGain?.gain.setTargetAtTime(0.58, now, 0.05);
      this.harmGain?.gain.setTargetAtTime(0.62, now, 0.05);
      this.raspGain?.gain.setTargetAtTime(0.06, now, 0.05);
      this.lopeGain?.gain.setTargetAtTime(0.0, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(620 + speedNorm * 2100 + load * 260, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.11 + speedNorm * 0.18 + load * 0.08, now, 0.05);
    } else {
      // Authentic firing-pulse ICE synthesis with deep sub-bass and clear mid-harmonic presence
      const firingFreq = Math.max(34, params.baseHz * params.exhaustPitch * (0.58 + rpmNorm * 2.25));
      this.oscFund.frequency.setTargetAtTime(firingFreq, now, 0.035);
      this.oscSub.frequency.setTargetAtTime(firingFreq * 0.5, now, 0.035);
      this.oscHarm.frequency.setTargetAtTime(firingFreq * 1.98, now, 0.035);
      this.oscRasp.frequency.setTargetAtTime(firingFreq * 3.02, now, 0.035);

      this.subGain?.gain.setTargetAtTime(1.18 + (1 - rpmNorm) * 0.34, now, 0.06);
      this.harmGain?.gain.setTargetAtTime(0.46 + load * 0.28 + rpmNorm * 0.2, now, 0.06);
      this.raspGain?.gain.setTargetAtTime(0.1 + rpmNorm * 0.13 + (params.boosting ? 0.09 : 0), now, 0.06);

      // Subtle cam lope wobble only near idle (< 1700 RPM)
      const idleFactor = Math.max(0, 1 - (params.rpm - 850) / 1100);
      this.lopeOsc?.frequency.setTargetAtTime(6.5 + rpmNorm * 14, now, 0.08);
      this.lopeGain?.gain.setTargetAtTime(idleFactor * 0.042, now, 0.08);

      const cutoff = 410 + rpmNorm * 1900 + load * 720 + (params.boosting ? 500 : 0);
      this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.045);
      this.exhaustResonance?.frequency.setTargetAtTime(150 + rpmNorm * 115, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.22 + rpmNorm * 0.19 + load * 0.11, now, 0.045);

      // Gear upshift / downshift exhaust crackle & rev-match
      if (params.gear !== this.lastGear && params.speedKmh > 18) {
        if (this.lastGear !== 'N' && params.gear !== 'N') {
          this.playExhaustPop(0.75 + load * 0.35);
        }
      }

      // Turbocharger blow-off flutter on sudden throttle lift after high boost/RPM
      if (this.lastThrottle > 0.55 && load < 0.15 && this.lastRpm > 4600) {
        this.playTurboFlutter();
      }
    }

    this.lastGear = params.gear;
    this.lastThrottle = load;
    this.lastRpm = params.rpm;

    // Road Tire Roll & Wind Noise
    if (this.roadFilter && this.roadGain) {
      this.roadFilter.frequency.setTargetAtTime(140 + speedNorm * 680, now, 0.08);
      this.roadGain.gain.setTargetAtTime(speedNorm > 0.03 ? 0.015 + speedNorm * 0.12 : 0, now, 0.08);
    }

    // Tire Screech (modulated pitch with speed/slide)
    if (this.screechFilter && this.screechGain) {
      this.screechFilter.frequency.setTargetAtTime(1250 + speedNorm * 650, now, 0.06);
      this.screechGain.gain.setTargetAtTime(params.drifting ? 0.115 : 0, now, 0.05);
    }

    // Water & Mud Splash Spray Noise
    if (this.waterFilter && this.waterGain) {
      const splashing = params.inWater && params.speedKmh > 3;
      const isMud = params.waterKind === 'mud';
      const wSpeed = Math.min(1, params.speedKmh / 110);
      this.waterFilter.frequency.setTargetAtTime((isMud ? 420 : 680) + wSpeed * 780, now, 0.07);
      this.waterGain.gain.setTargetAtTime(splashing ? Math.min(0.32, 0.08 + wSpeed * 0.28) : 0, now, 0.05);
    }

    // Nearby Traffic / Multiplayer Car Pass-by Audio
    if (this.otherCarOsc && this.otherCarFilter && this.otherCarGain && this.otherWhooshFilter && this.otherWhooshGain) {
      const dist = params.nearbyCarDist ?? Infinity;
      const otherSpd = params.nearbyCarSpeedKmh ?? 0;
      if (dist < 55 && otherSpd > 2) {
        const prox = Math.pow(Math.max(0, 1 - dist / 55), 1.6);
        const oSpeedNorm = Math.min(1, otherSpd / 140);
        this.otherCarOsc.frequency.setTargetAtTime(62 + oSpeedNorm * 135, now, 0.08);
        this.otherCarFilter.frequency.setTargetAtTime(280 + prox * 850 + oSpeedNorm * 400, now, 0.08);
        this.otherCarGain.gain.setTargetAtTime(prox * (0.045 + oSpeedNorm * 0.055), now, 0.08);
        this.otherWhooshFilter.frequency.setTargetAtTime(260 + oSpeedNorm * 580, now, 0.08);
        this.otherWhooshGain.gain.setTargetAtTime(prox * oSpeedNorm * 0.09, now, 0.08);
      } else {
        this.otherCarGain.gain.setTargetAtTime(0, now, 0.09);
        this.otherWhooshGain.gain.setTargetAtTime(0, now, 0.09);
      }
    }

    // Turbo / Supercharger Spool Whine under load or NOS
    if (this.turboGain && this.turboOsc) {
      const boostLevel = params.boosting ? 1.0 : load > 0.5 && rpmNorm > 0.45 ? (rpmNorm - 0.4) * 0.75 : 0;
      this.turboOsc.frequency.setTargetAtTime(1150 + rpmNorm * 2200, now, 0.07);
      this.turboGain.gain.setTargetAtTime(params.boosting ? 0.042 : boostLevel * 0.018, now, 0.06);
    }
  }

  public setHorn(active: boolean): void {
    if (!this.initialized || !this.ctx || !this.hornGain) return;
    this.hornGain.gain.setTargetAtTime(active ? 0.14 : 0, this.ctx.currentTime, 0.02);
  }

  public playRemoteHorn(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 466;
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playCrash(severity: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const nowPerf = performance.now();
    if (nowPerf - this.lastCrashMs < 110) return;
    this.lastCrashMs = nowPerf;

    const sev = Math.max(0.2, Math.min(1, severity));
    const now = this.ctx.currentTime;

    // 1. Deep Chassis Thud
    const thudOsc = this.ctx.createOscillator();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(102 + sev * 55, now);
    thudOsc.frequency.exponentialRampToValueAtTime(24, now + 0.22);
    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(0.42 * sev, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    thudOsc.connect(thudGain);
    thudGain.connect(this.masterGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.25);

    // 2. Metallic Sheet-Metal Crunch Burst
    const dur = 0.18 + sev * 0.2;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.35);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const crunchFilter = this.ctx.createBiquadFilter();
    crunchFilter.type = 'bandpass';
    crunchFilter.frequency.setValueAtTime(720 + sev * 680, now);
    crunchFilter.Q.value = 1.5;

    const crunchGain = this.ctx.createGain();
    crunchGain.gain.setValueAtTime(0.35 * sev, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(crunchFilter);
    crunchFilter.connect(crunchGain);
    crunchGain.connect(this.masterGain);
    noise.start(now);

    // 3. High Metallic Scrape / Glass Transient on heavy hits
    if (sev > 0.42) {
      const glassFilter = this.ctx.createBiquadFilter();
      glassFilter.type = 'highpass';
      glassFilter.frequency.value = 2700;
      const glassGain = this.ctx.createGain();
      glassGain.gain.setValueAtTime(0.16 * sev, now);
      glassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      noise.connect(glassFilter);
      glassFilter.connect(glassGain);
      glassGain.connect(this.masterGain);
    }
  }

  public playSpeakerShout(phrase: string): boolean {
    if (this.muted) return false;
    const nowPerf = performance.now();
    if (nowPerf - this.lastShoutMs < 3200) return false;
    this.lastShoutMs = nowPerf;

    // 1. Stadium PA Chime + Crowd Cheer Swell on Web Audio (if initialized)
    if (this.initialized && this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;

      const chimeA = this.ctx.createOscillator();
      chimeA.type = 'triangle';
      chimeA.frequency.setValueAtTime(784, now);
      chimeA.frequency.setValueAtTime(1046.5, now + 0.08);
      const chimeGain = this.ctx.createGain();
      chimeGain.gain.setValueAtTime(0.0001, now);
      chimeGain.gain.linearRampToValueAtTime(0.16, now + 0.02);
      chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      chimeA.connect(chimeGain);
      chimeGain.connect(this.masterGain);
      chimeA.start(now);
      chimeA.stop(now + 0.3);

      if (this.noiseBuffer) {
        const crowdSrc = this.ctx.createBufferSource();
        crowdSrc.buffer = this.noiseBuffer;
        const crowdFilter = this.ctx.createBiquadFilter();
        crowdFilter.type = 'bandpass';
        crowdFilter.frequency.setValueAtTime(980, now);
        crowdFilter.Q.value = 0.9;
        const crowdGain = this.ctx.createGain();
        crowdGain.gain.setValueAtTime(0.001, now);
        crowdGain.gain.linearRampToValueAtTime(0.14, now + 0.08);
        crowdGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
        crowdSrc.connect(crowdFilter);
        crowdFilter.connect(crowdGain);
        crowdGain.connect(this.masterGain);
        crowdSrc.start(now, Math.random() * 0.4, 0.88);
      }
    }

    // 2. Spoken Megaphone Voice Callout via guarded SpeechSynthesis
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
        const synth = window.speechSynthesis;
        if (synth.speaking || synth.pending) {
          synth.cancel();
        }
        const spokenText = phrase
          .replace(/BOYYY/g, 'boy')
          .replace(/OHHH/g, 'oh');
        const utter = new SpeechSynthesisUtterance(spokenText);
        utter.rate = 1.18;
        utter.pitch = 1.24;
        utter.volume = Math.min(1, this.volume * 1.9);
        synth.speak(utter);
      }
    } catch {
      // Ignore speech synthesis errors on restricted browsers
    }

    return true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted) {
      this.unlock();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
    if (muted) {
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
    }
  }

  public dispose(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
    if (this.ctx) {
      if ((this.ctx.state as string) !== 'closed') {
        void this.ctx.close().catch(() => {});
      }
      this.ctx = null;
    }
    this.initialized = false;
  }
}
