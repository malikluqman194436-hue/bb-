import {
  BusBeltState,
  ConveyorPassenger,
  PlayerProgress,
  TunnelState,
  VehicleColorKey,
  VehicleEntity,
  WaitingSlotState,
} from './types';

const PROGRESS_KEY = 'bus_jam_player_progress_v1';
const SNAPSHOT_KEY = 'bus_jam_active_level_snapshot_v1';

export interface ActiveBoardStreamSnapshot {
  targetVehicleId: number;
  targetSlotIndex: number;
  color: VehicleColorKey;
  remainingToLaunch: number;
  centerRingOnly: boolean;
}

export interface ActiveLevelSnapshot {
  levelNumber: number;
  vehicles: VehicleEntity[];
  tunnels: TunnelState[];
  busBelt: BusBeltState | null;
  slots: WaitingSlotState[];
  passengers: ConveyorPassenger[];
  activeBoardStreams: ActiveBoardStreamSnapshot[];
  totalPassengersInLevel: number;
  boardedPassengersTotal: number;
  conveyorOffsetPx: number;
  usedRevive: boolean;
  bumpsCount: number;
  introRingFillComplete: boolean;
  introElapsedSec: number;
  introCommonSlideDist: number;
  armFeedLatched: boolean;
  armFeedPreferRight: boolean;
  nextEntityId: number;
  nextExitOrder: number;
  showBoardBoosterHand: boolean;
  showRefreshBoosterHand: boolean;
  showVipBoosterHand: boolean;
  laneWidthDp: number;
  laneHeightDp: number;
}

export function defaultPlayerProgress(): PlayerProgress {
  return {
    currentLevel: 1,
    highestLevelUnlocked: 1,
    coins: 160,
    boardBoosters: 0,
    refreshBoosters: 0,
    vipBoosters: 0,
    noAdsUnlocked: false,
    starterPackClaimed: false,
    soundEnabled: true,
    vibrationEnabled: true,
    cloudSaveEnabled: true,
    languageLabel: 'English',
    passengerSizeScale: 1.0,
    passengerHeadScale: 1.0,
    passengerWidthScale: 1.0,
    passengerHeightScale: 1.0,
    freeRewardTopReadyAtMs: 0,
    freeRewardAdsCollectedCount: 0,
    freeRewardAdsResetUntilMs: 0,
  };
}

export function loadPlayerProgress(): PlayerProgress {
  const def = defaultPlayerProgress();
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    const now = Date.now();
    const rawReset = Math.max(0, parsed.freeRewardAdsResetUntilMs ?? 0);
    const expired = (rawReset > 0 && now >= rawReset) || (rawReset === 0 && (parsed.freeRewardAdsCollectedCount ?? 0) !== 0);
    return {
      ...def,
      ...parsed,
      currentLevel: Math.max(1, parsed.currentLevel ?? 1),
      highestLevelUnlocked: Math.max(1, parsed.highestLevelUnlocked ?? parsed.currentLevel ?? 1),
      coins: Math.max(0, parsed.coins ?? 160),
      boardBoosters: Math.max(0, parsed.boardBoosters ?? 0),
      refreshBoosters: Math.max(0, parsed.refreshBoosters ?? 0),
      vipBoosters: Math.max(0, parsed.vipBoosters ?? 0),
      passengerSizeScale: Math.max(0.65, Math.min(1.5, parsed.passengerSizeScale ?? 1.0)),
      passengerHeadScale: Math.max(0.65, Math.min(1.65, parsed.passengerHeadScale ?? 1.0)),
      passengerWidthScale: Math.max(0.65, Math.min(1.65, parsed.passengerWidthScale ?? 1.0)),
      passengerHeightScale: Math.max(0.65, Math.min(1.65, parsed.passengerHeightScale ?? 1.0)),
      freeRewardTopReadyAtMs: Math.max(0, parsed.freeRewardTopReadyAtMs ?? 0),
      freeRewardAdsCollectedCount: expired ? 0 : Math.max(0, Math.min(4, parsed.freeRewardAdsCollectedCount ?? 0)),
      freeRewardAdsResetUntilMs: expired ? 0 : rawReset,
    };
  } catch {
    return def;
  }
}

export function savePlayerProgress(progress: PlayerProgress): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveLevelSnapshot(expectedLevel?: number): ActiveLevelSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveLevelSnapshot;
    if (!parsed || typeof parsed.levelNumber !== 'number') return null;
    if (expectedLevel !== undefined && parsed.levelNumber !== expectedLevel) return null;
    if ((!parsed.vehicles || parsed.vehicles.length === 0) && (!parsed.passengers || parsed.passengers.length === 0)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveLevelSnapshot(snapshot: ActiveLevelSnapshot): void {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore
  }
}

export function clearActiveLevelSnapshot(): void {
  try {
    localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // Ignore
  }
}
