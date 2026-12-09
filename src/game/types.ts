export type VehicleColorKey =
  | 'red'
  | 'pink'
  | 'blue'
  | 'green'
  | 'yellow'
  | 'purple'
  | 'white'
  | 'cyan'
  | 'orange'
  | 'brown';

export interface VehicleColorInfo {
  key: VehicleColorKey;
  label: string;
  fill: string;
  highlight: string;
  shade: string;
  passengerFill: string;
  roofLight: string;
  roofMain: string;
  roofDark: string;
}

export const VEHICLE_COLORS: Record<VehicleColorKey, VehicleColorInfo> = {
  red: {
    key: 'red',
    label: 'Red',
    fill: '#E51E1E',
    highlight: '#FF4D4D',
    shade: '#A01010',
    passengerFill: '#E51E1E',
    roofLight: '#FF4D4D',
    roofMain: '#E51E1E',
    roofDark: '#A01010',
  },
  pink: {
    key: 'pink',
    label: 'Pink',
    fill: '#F873A2',
    highlight: '#FF98BE',
    shade: '#B83466',
    passengerFill: '#F873A2',
    roofLight: '#FF98BE',
    roofMain: '#F873A2',
    roofDark: '#B83466',
  },
  blue: {
    key: 'blue',
    label: 'Blue',
    fill: '#026BE0',
    highlight: '#3593FF',
    shade: '#064096',
    passengerFill: '#026BE0',
    roofLight: '#3593FF',
    roofMain: '#026BE0',
    roofDark: '#064096',
  },
  green: {
    key: 'green',
    label: 'Green',
    fill: '#00C544',
    highlight: '#3AE472',
    shade: '#05822C',
    passengerFill: '#00C544',
    roofLight: '#3AE472',
    roofMain: '#00C544',
    roofDark: '#05822C',
  },
  yellow: {
    key: 'yellow',
    label: 'Yellow',
    fill: '#F8C200',
    highlight: '#FFE14A',
    shade: '#B58400',
    passengerFill: '#F8C200',
    roofLight: '#FFE14A',
    roofMain: '#F8C200',
    roofDark: '#B58400',
  },
  purple: {
    key: 'purple',
    label: 'Purple',
    fill: '#8F39DA',
    highlight: '#AD62F2',
    shade: '#581896',
    passengerFill: '#8F39DA',
    roofLight: '#AD62F2',
    roofMain: '#8F39DA',
    roofDark: '#581896',
  },
  white: {
    key: 'white',
    label: 'White',
    fill: '#ECE9E8',
    highlight: '#FFFFFF',
    shade: '#AAB6C8',
    passengerFill: '#ECE9E8',
    roofLight: '#FFFFFF',
    roofMain: '#ECE9E8',
    roofDark: '#AAB6C8',
  },
  cyan: {
    key: 'cyan',
    label: 'Cyan',
    fill: '#18D5F0',
    highlight: '#52ECFF',
    shade: '#088FA8',
    passengerFill: '#18D5F0',
    roofLight: '#52ECFF',
    roofMain: '#18D5F0',
    roofDark: '#088FA8',
  },
  orange: {
    key: 'orange',
    label: 'Orange',
    fill: '#FF7A00',
    highlight: '#FFA638',
    shade: '#C85800',
    passengerFill: '#FF7A00',
    roofLight: '#FFA638',
    roofMain: '#FF7A00',
    roofDark: '#C85800',
  },
  brown: {
    key: 'brown',
    label: 'Brown',
    fill: '#91512D',
    highlight: '#B46F48',
    shade: '#592D14',
    passengerFill: '#91512D',
    roofLight: '#B46F48',
    roofMain: '#91512D',
    roofDark: '#592D14',
  },
};

export const BUS_COLORS: VehicleColorKey[] = [
  'red',
  'blue',
  'yellow',
  'green',
  'purple',
  'orange',
  'pink',
  'brown',
  'white',
];

export enum Direction {
  RIGHT = 'RIGHT',
  DOWN_RIGHT = 'DOWN_RIGHT',
  DOWN = 'DOWN',
  DOWN_LEFT = 'DOWN_LEFT',
  LEFT = 'LEFT',
  UP_LEFT = 'UP_LEFT',
  UP = 'UP',
  UP_RIGHT = 'UP_RIGHT',
}

export const DIRECTION_META: Record<
  Direction,
  { dx: number; dy: number; angleDeg: number; ordinal: number }
> = {
  [Direction.RIGHT]: { dx: 1, dy: 0, angleDeg: 0, ordinal: 0 },
  [Direction.DOWN_RIGHT]: { dx: 0.70710677, dy: 0.70710677, angleDeg: 45, ordinal: 1 },
  [Direction.DOWN]: { dx: 0, dy: 1, angleDeg: 90, ordinal: 2 },
  [Direction.DOWN_LEFT]: { dx: -0.70710677, dy: 0.70710677, angleDeg: 135, ordinal: 3 },
  [Direction.LEFT]: { dx: -1, dy: 0, angleDeg: 180, ordinal: 4 },
  [Direction.UP_LEFT]: { dx: -0.70710677, dy: -0.70710677, angleDeg: 225, ordinal: 5 },
  [Direction.UP]: { dx: 0, dy: -1, angleDeg: 270, ordinal: 6 },
  [Direction.UP_RIGHT]: { dx: 0.70710677, dy: -0.70710677, angleDeg: 315, ordinal: 7 },
};

export function oppositeDirection(dir: Direction): Direction {
  switch (dir) {
    case Direction.RIGHT:
      return Direction.LEFT;
    case Direction.DOWN_RIGHT:
      return Direction.UP_LEFT;
    case Direction.DOWN:
      return Direction.UP;
    case Direction.DOWN_LEFT:
      return Direction.UP_RIGHT;
    case Direction.LEFT:
      return Direction.RIGHT;
    case Direction.UP_LEFT:
      return Direction.DOWN_RIGHT;
    case Direction.UP:
      return Direction.DOWN;
    case Direction.UP_RIGHT:
      return Direction.DOWN_LEFT;
  }
}

export enum TunnelSide {
  LEFT = 'LEFT',
  RIGHT = 'RIGHT',
}

export enum VehicleStage {
  INTRO_SLIDING = 'INTRO_SLIDING',
  IN_LOT = 'IN_LOT',
  SHUFFLING = 'SHUFFLING',
  SPAWNING_FROM_TUNNEL = 'SPAWNING_FROM_TUNNEL',
  VIP_AIRLIFT = 'VIP_AIRLIFT',
  EXITING_LOT = 'EXITING_LOT',
  DRIVING_TO_SLOT = 'DRIVING_TO_SLOT',
  PARKED = 'PARKED',
  DEPARTING_FULL = 'DEPARTING_FULL',
}

export enum VipHeliPhase {
  APPROACHING_BUS = 'APPROACHING_BUS',
  HOVER_GRABBING = 'HOVER_GRABBING',
  CARRYING_TO_VIP = 'CARRYING_TO_VIP',
  FLYING_AWAY = 'FLYING_AWAY',
}

export interface VipHelicopterState {
  targetVehicleId: number;
  phase: VipHeliPhase;
  phaseProgress: number;
  rotorTimerSec: number;
  busStartX: number;
  busStartY: number;
  targetSlotIndex: number;
}

export interface VehicleSpec {
  x: number;
  y: number;
  color: VehicleColorKey;
  direction: Direction;
  capacity: number;
  customAngleDeg?: number;
  isMystery?: boolean;
  isRotate?: boolean;
  lengthOverrideCells?: number;
  widthOverrideCells?: number;
}

export interface TunnelVehicleSpec {
  color: VehicleColorKey;
  direction: Direction;
  capacity: number;
  lengthOverrideCells?: number;
  widthOverrideCells?: number;
  customAngleDeg?: number;
}

export interface TunnelSpec {
  side: TunnelSide;
  row: number;
  queue: TunnelVehicleSpec[];
  portalX?: number;
  portalY?: number;
  spawnX?: number;
  spawnY?: number;
  spawnDirection?: Direction;
  spawnAngleDeg?: number;
}

export interface BusBeltSpec {
  y: number;
  trackLeftX: number;
  trackRightX: number;
  speedCellsPerSec?: number;
  slotPitchCells?: number;
  loopLenCells?: number;
  initialOffsetCells?: number;
  buses: TunnelVehicleSpec[];
}

export interface BusBeltState {
  y: number;
  trackLeftX: number;
  trackRightX: number;
  speedCellsPerSec: number;
  slotPitchCells: number;
  loopLenCells: number;
  phaseCells: number;
}

export interface LevelDefinition {
  levelNumber: number;
  gridCols: number;
  gridRows: number;
  vehicles: VehicleSpec[];
  tunnels?: TunnelSpec[];
  busBelt?: BusBeltSpec;
  passengerSequence: VehicleColorKey[];
  conveyorSpeedDpPerSec?: number;
  freeSlots?: number;
  isTutorial?: boolean;
  tutorialHintText?: string;
  isOrthographicLot?: boolean;
  uprightMysteryGlyph?: boolean;
}

export function vehicleLengthForCapacity(capacity: number): number {
  if (capacity <= 16) return 1.24;
  if (capacity <= 24) return 1.5;
  return 1.72;
}

export const DEPART_CLOSE_FRACTION = 0.26 / 0.96;

export interface VehicleEntity {
  id: number;
  color: VehicleColorKey;
  direction: Direction;
  capacity: number;
  x: number;
  y: number;
  stage: VehicleStage;
  slotIndex: number;
  boardedCount: number;
  reservedCount: number;
  bumpOffset: number;
  bumpMaxDist: number;
  shakePhase: number;
  bumpDurationSec: number;
  bumpDirX: number;
  bumpDirY: number;
  hitWobbleTiltDeg: number;
  hitDelayRemaining: number;
  isHitWobble: boolean;
  flashRedTimer: number;
  colorShuffleFlashTimer: number;
  colorShufflePrevColor?: VehicleColorKey;
  animProgress: number;
  introDelayRemaining: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  bounceTimer: number;
  squashFactor: number;
  roofOpenProgress: number;
  shuffleStartAngleDeg: number;
  shuffleMidX: number;
  shuffleMidY: number;
  shuffleMidAngleDeg: number;
  shuffleLiftOffset: number;
  shuffleRenderAngleDeg?: number;
  exitOrder: number;
  customAngleDeg?: number;
  isMystery: boolean;
  isRotate: boolean;
  rotateAnimFromAngleDeg?: number;
  rotateAnimElapsed: number;
  rotateAnimDuration: number;
  lengthOverrideCells?: number;
  widthOverrideCells?: number;
  sourceTunnelId?: number;
  isOnBelt: boolean;
  beltLoopPos: number;
}

export function getLengthInCells(v: VehicleEntity): number {
  return v.lengthOverrideCells ?? vehicleLengthForCapacity(v.capacity);
}

export function getWidthInCells(v: VehicleEntity): number {
  return v.widthOverrideCells ?? 0.84;
}

export function getEffectiveAngleDeg(v: VehicleEntity): number {
  return v.customAngleDeg ?? DIRECTION_META[v.direction].angleDeg;
}

export function getCurrentVisualAngleDeg(v: VehicleEntity): number {
  const from = v.rotateAnimFromAngleDeg;
  const dur = v.rotateAnimDuration;
  if (from === undefined || dur <= 0) {
    return v.shuffleRenderAngleDeg ?? getEffectiveAngleDeg(v);
  }
  const t = Math.max(0, Math.min(1, v.rotateAnimElapsed / dur));
  const eased = t * t * (3 - 2 * t);
  const target = getEffectiveAngleDeg(v);
  const cwDelta = (((target - from) % 360) + 360) % 360;
  const delta = cwDelta >= 179 && cwDelta <= 181 ? 180 : ((((target - from + 540) % 360) + 360) % 360) - 180;
  return (((from + delta * eased) % 360) + 360) % 360;
}

export function getEffectiveDx(v: VehicleEntity): number {
  if (v.customAngleDeg !== undefined) {
    return Math.cos((v.customAngleDeg * Math.PI) / 180);
  }
  return DIRECTION_META[v.direction].dx;
}

export function getEffectiveDy(v: VehicleEntity): number {
  if (v.customAngleDeg !== undefined) {
    return Math.sin((v.customAngleDeg * Math.PI) / 180);
  }
  return DIRECTION_META[v.direction].dy;
}

export interface TunnelState {
  id: number;
  side: TunnelSide;
  row: number;
  queue: TunnelVehicleSpec[];
  portalX?: number;
  portalY?: number;
  spawnX?: number;
  spawnY?: number;
  spawnDirection: Direction;
  spawnAngleDeg?: number;
}

export function getTunnelEffectiveSpawnDx(t: TunnelState): number {
  if (t.spawnAngleDeg !== undefined) {
    return Math.cos((t.spawnAngleDeg * Math.PI) / 180);
  }
  return DIRECTION_META[t.spawnDirection].dx;
}

export function getTunnelEffectiveSpawnDy(t: TunnelState): number {
  if (t.spawnAngleDeg !== undefined) {
    return Math.sin((t.spawnAngleDeg * Math.PI) / 180);
  }
  return DIRECTION_META[t.spawnDirection].dy;
}

export enum SlotKind {
  VIP = 'VIP',
  NORMAL = 'NORMAL',
  LOCKED = 'LOCKED',
  TEMP_REVIVE = 'TEMP_REVIVE',
}

export interface WaitingSlotState {
  index: number;
  kind: SlotKind;
  unlocked: boolean;
  occupantVehicleId?: number;
}

export enum ConveyorSegment {
  LEFT_ARM = 'LEFT_ARM',
  RIGHT_ARM = 'RIGHT_ARM',
  RING = 'RING',
}

export enum TrackLoopShape {
  LEVEL1_OVAL = 'LEVEL1_OVAL',
  LEVEL2_BLUEGREY_OVAL = 'LEVEL2_BLUEGREY_OVAL',
  LEVEL2_ROUNDED_OVAL = 'LEVEL2_ROUNDED_OVAL',
  LEVEL4_HEART_LOOP = 'LEVEL4_HEART_LOOP',
  LEVEL5_BOOT_LOOP = 'LEVEL5_BOOT_LOOP',
  LEVEL6_7_HEART_LOOP = 'LEVEL6_7_HEART_LOOP',
  LEVEL8_TRIANGLE_LOOP = 'LEVEL8_TRIANGLE_LOOP',
  LEVEL11_CREAM_OVAL = 'LEVEL11_CREAM_OVAL',
  LEVEL12_CREAM_EYE = 'LEVEL12_CREAM_EYE',
  LEVEL13_CREAM_BOOT = 'LEVEL13_CREAM_BOOT',
  LEVEL14_CREAM_TRIANGLE = 'LEVEL14_CREAM_TRIANGLE',
  LEVEL25_CREAM_SMILE = 'LEVEL25_CREAM_SMILE',
}

export interface ConveyorPassenger {
  id: number;
  color: VehicleColorKey;
  queueIndex: number;
  trackPos: number;
  rowGroupId: number;
  branch: number; // 0 = left feeder, 1 = right feeder
  colInRow: number; // 0..3
  segment: ConveyorSegment;
  distDp: number;
  isWalking: boolean;
}

export interface JumpingPassenger {
  id: number;
  color: VehicleColorKey;
  targetVehicleId: number;
  targetSlotIndex: number;
  startNormX: number;
  startNormY: number;
  progress: number;
  speed: number;
}

export interface Particle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  sizeDp: number;
  life: number;
  maxLife: number;
  isConfetti?: boolean;
  isSmokePuff?: boolean;
  isSpark?: boolean;
  delaySec?: number;
  isStarburstFlash?: boolean;
  isExpandingRing?: boolean;
  isYellowStar?: boolean;
  isTrailDot?: boolean;
  isTwinkleSparkle?: boolean;
  rotationDeg?: number;
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export enum BoosterType {
  BOARD = 'BOARD',
  REFRESH = 'REFRESH',
  VIP_SLOT = 'VIP_SLOT',
}

export const BOOSTER_META: Record<
  BoosterType,
  { title: string; description: string; costCoins: number }
> = {
  [BoosterType.BOARD]: {
    title: 'Board',
    description: 'Instantly pulls matching passengers from anywhere on the track into parked buses.',
    costCoins: 200,
  },
  [BoosterType.REFRESH]: {
    title: 'Refresh',
    description: 'Shuffles the colors of visible buses in the parking lot.',
    costCoins: 200,
  },
  [BoosterType.VIP_SLOT]: {
    title: 'VIP Helicopter',
    description: 'Air-lifts any bus to the VIP stand and boards matching passengers from the center loop.',
    costCoins: 200,
  },
};

export enum GameOutcome {
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  WON = 'WON',
  LOST = 'LOST',
}

export enum BusView {
  ISO_1 = 'iso_1',
  ISO_2 = 'iso_2',
  ISO_3 = 'iso_3',
  ISO_4 = 'iso_4',
  SIDE = 'side',
  TOP_REAR = 'top_rear',
  TOP_FRONT = 'top_front',
  HORIZ = 'horiz',
}

export interface PlayerProgress {
  currentLevel: number;
  highestLevelUnlocked: number;
  coins: number;
  boardBoosters: number;
  refreshBoosters: number;
  vipBoosters: number;
  noAdsUnlocked: boolean;
  starterPackClaimed: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  cloudSaveEnabled: boolean;
  languageLabel: string;
  passengerSizeScale: number;
  passengerHeadScale: number;
  passengerWidthScale: number;
  passengerHeightScale: number;
  freeRewardTopReadyAtMs: number;
  freeRewardAdsCollectedCount: number;
  freeRewardAdsResetUntilMs: number;
}

export interface GameUiState {
  levelNumber: number;
  gridCols: number;
  gridRows: number;
  isOrthographicLot: boolean;
  uprightMysteryGlyph: boolean;
  vehicles: VehicleEntity[];
  tunnels: TunnelState[];
  busBelt: BusBeltState | null;
  slots: WaitingSlotState[];
  passengers: ConveyorPassenger[];
  jumpingPassengers: JumpingPassenger[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  totalPassengersInLevel: number;
  boardedPassengersTotal: number;
  conveyorOffsetPx: number;
  outcome: GameOutcome;
  starsEarned: number;
  isTutorial: boolean;
  tutorialVehicleId: number | null;
  tutorialHintText: string | null;
  statusBannerText: string | null;
  coins: number;
  boardBoosters: number;
  refreshBoosters: number;
  vipBoosters: number;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  cloudSaveEnabled: boolean;
  languageLabel: string;
  activeBoosterShop: BoosterType | null;
  activeSlotUnlockIndex: number | null;
  showHelpDialog: boolean;
  showMainShopDialog: boolean;
  shopNotice: string | null;
  usedRevive: boolean;
  bumpsCount: number;
  showLaneDebug: boolean;
  isSpeedBoosted: boolean;
  passengerSizeScale: number;
  passengerHeadScale: number;
  passengerWidthScale: number;
  passengerHeightScale: number;
  showBoardUnlockedPopup: boolean;
  showRefreshUnlockedPopup: boolean;
  showMysteryTruckUnlockedPopup: boolean;
  showRemoveUnlockedPopup: boolean;
  showTunnelUnlockedPopup: boolean;
  showNewSceneUnlockedPopup: boolean;
  showDesertSceneUnlockedPopup: boolean;
  showConveyorUnlockedPopup: boolean;
  showBoardBoosterHand: boolean;
  showRefreshBoosterHand: boolean;
  showVipBoosterHand: boolean;
  isShuffling: boolean;
  isVipSelectionActive: boolean;
  vipHelicopter: VipHelicopterState | null;
  showNotEnoughCoinsBanner: boolean;
  notEnoughCoinsEventId: number;
  showHardIntroOverlay: boolean;
  hardIntroEventId: number;
}
