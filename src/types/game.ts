export type CarId = string;

export type PaintFinish = 'metallic' | 'matte' | 'pearl' | 'chrome';
export type WheelStyle = 'sport5' | 'mesh' | 'turbofan' | 'beadlock';
export type SpoilerStyle = 'none' | 'lip' | 'street' | 'gt';
export type TimeOfDay = 'sunset' | 'night' | 'day';
export type CameraMode = 'chase' | 'far' | 'hood' | 'orbit';
export type TransmissionMode = 'auto' | 'manual';

export const SPAWN_POINT: {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
} = {
  x: -253,
  y: 0,
  z: -5.0,
  heading: -Math.PI / 2,
};

export type BodyStyle =
  | 'hypercar'
  | 'supercar'
  | 'jdm_coupe'
  | 'muscle'
  | 'truck'
  | 'suv'
  | 'sedan'
  | 'hatchback'
  | 'roadster'
  | 'rally'
  | 'gt_coupe'
  | 'wagon';

export type GrilleStyle =
  | 'hex_mesh'
  | 'kidney'
  | 'panamericana'
  | 'closed_ev'
  | 'bullbar'
  | 'muscle_split';

export type TaillightStyle =
  | 'lightbar'
  | 'quad_rings'
  | 'split_blade'
  | 'retro_tri'
  | 'claw';

export type HeroFeature =
  | 'none'
  | 'mid_engine_louvres'
  | 'blower'
  | 'offroad_rack'
  | 'widebody'
  | 'quad_exhaust'
  | 'roof_scoop'
  | 'bull_bar';

export type CarCategoryGroup =
  | 'Hypercar'
  | 'Supercar'
  | 'JDM'
  | 'Muscle'
  | 'GT & Sedan'
  | 'Rally & Hatch'
  | 'Off-Road & SUV';

export interface CarTuning {
  paintColor: string;
  paintFinish: PaintFinish;
  rimColor: string;
  wheelStyle: WheelStyle;
  spoilerStyle: SpoilerStyle;
  underglowColor: string | null;
  windowTint: number;
  rideHeight: number;
  camber: number;
  trackWidth: number;
  powerMult: number;
  driftBias: number;
  suspensionStiffness: number;
  steeringResponse: number;
  exhaustPitch: number;
}

export interface CarSpec {
  id: CarId;
  make: string;
  name: string;
  year: number;
  category: string;
  categoryGroup: CarCategoryGroup;
  drivetrain: 'RWD' | 'AWD' | 'FWD';
  horsepower: number;
  tagline: string;
  bodyStyle: BodyStyle;
  grilleStyle: GrilleStyle;
  taillightStyle: TaillightStyle;
  heroFeature: HeroFeature;
  caliperColor: string;
  topSpeedKmh: number;
  acceleration: number;
  handling: number;
  driftFactor: number;
  mass: number;
  dimensions: {
    length: number;
    width: number;
    height: number;
    wheelbase: number;
    wheelRadius: number;
    wheelWidth: number;
    baseGroundClearance: number;
  };
  defaultTuning: CarTuning;
  engineBaseHz: number;
}

export interface PlayerTransform {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  roll: number;
  speed: number;
  steerAngle: number;
  drifting: boolean;
  boosting: boolean;
  braking: boolean;
  headlights: boolean;
  crushLevel?: number;
  crushBiasX?: number;
  crushBiasZ?: number;
}

export interface RemotePlayer {
  id: string;
  name: string;
  carId: CarId;
  tuning: CarTuning;
  state: PlayerTransform;
  lastSeen: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: 'chat' | 'system';
  timestamp: number;
}

export interface HudTelemetry {
  speedKmh: number;
  rpm: number;
  gear: string;
  transmission: TransmissionMode;
  nitro: number;
  drifting: boolean;
  driftAngleDeg: number;
  airborne: boolean;
  zone: string;
  x: number;
  z: number;
  heading: number;
  damage: number;
  crushLevel: number;
}

export interface TuningPreset {
  id: string;
  label: string;
  tuning: Partial<CarTuning>;
}

export type ServerToClientMessage =
  | {
      type: 'welcome';
      playerId: string;
      players: RemotePlayer[];
      chatHistory: ChatMessage[];
    }
  | {
      type: 'player:joined';
      player: RemotePlayer;
    }
  | {
      type: 'player:left';
      playerId: string;
    }
  | {
      type: 'player:state';
      playerId: string;
      state: PlayerTransform;
    }
  | {
      type: 'player:profile';
      playerId: string;
      name: string;
      carId: CarId;
      tuning: CarTuning;
    }
  | {
      type: 'player:horn';
      playerId: string;
      active: boolean;
    }
  | {
      type: 'chat:message';
      message: ChatMessage;
    };

export type ClientToServerMessage =
  | {
      type: 'join';
      name: string;
      carId: CarId;
      tuning: CarTuning;
      state: PlayerTransform;
    }
  | {
      type: 'state';
      state: PlayerTransform;
    }
  | {
      type: 'profile';
      name: string;
      carId: CarId;
      tuning: CarTuning;
    }
  | {
      type: 'horn';
      active: boolean;
    }
  | {
      type: 'chat';
      text: string;
    };
