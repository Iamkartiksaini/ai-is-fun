export type GamePhase = 'menu' | 'playing' | 'paused' | 'warping' | 'gameover';

export type PowerupKind = 'shield' | 'magnet' | 'surge';

export interface GalaxyTheme {
  id: string;
  numeral: string;
  name: string;
  subtitle: string;
  bgHex: string;
  fogHex: string;
  coreColor: string;
  armInnerColor: string;
  armOuterColor: string;
  nebulaA: string;
  nebulaB: string;
  nebulaC: string;
  starTint: string;
  planetA: string;
  planetB: string;
  ringColor: string;
  accentHex: string;
  snakePrimary: string;
  snakeSecondary: string;
  snakeFin: string;
  coresRequired: number;
  baseSpeed: number;
  asteroidCount: number;
  mineCount: number;
  rootMidi: number; // Musical key root for procedural drone/chimes
}

export interface RadarBlip {
  x: number; // normalized -1..1 relative to snake right
  y: number; // normalized -1..1 relative to snake forward (positive = ahead)
  dz: number; // relative up/down for opacity/size hint
  kind: 'core' | 'portal' | 'powerup' | 'mine' | 'asteroid';
}

export interface WaypointState {
  visible: boolean;
  onScreen: boolean;
  screenX: number; // px
  screenY: number; // px
  angleRad: number;
  distance: number;
  kind: 'core' | 'portal';
}

export interface HudToast {
  id: number;
  text: string;
  tone: 'gold' | 'cyan' | 'emerald' | 'coral';
}

export type MouseEmote = 'cool' | 'joy' | 'hype' | 'shock' | 'party' | 'love' | 'peace';

export interface MouseBubbleState {
  visible: boolean;
  screenX: number;
  screenY: number;
  emoji: string;
  label: string;
  emote: MouseEmote;
  pulseKey: number;
}

export interface ActiveFlightInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  brake: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  highScore: number;
  isNewRecord: boolean;
  length: number;
  speed: number;
  combo: number;
  comboTimeRatio: number; // 0..1
  boost: number; // 0..100
  isBoosting: boolean;
  isBraking: boolean;
  hasShield: boolean;
  magnetRatio: number; // 0..1
  surgeRatio: number; // 0..1
  galaxyIndex: number;
  galaxyNumeral: string;
  galaxyName: string;
  galaxySubtitle: string;
  galaxyAccent: string;
  coresCollected: number;
  coresRequired: number;
  portalActive: boolean;
  muted: boolean;
  pointerMode: boolean;
  invertPitch: boolean;
  turnSensitivity: number; // 0.6..1.5
  activeInput: ActiveFlightInput;
  deathReason: string;
  totalCoresRun: number;
  galaxiesCrossed: number;
  bestCombo: number;
  radar: RadarBlip[];
  waypoint: WaypointState;
  mouseBubble: MouseBubbleState;
  bannerNonce: number;
}
