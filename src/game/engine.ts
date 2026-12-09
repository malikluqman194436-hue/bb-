import {
  BoosterType,
  BOOSTER_META,
  BusBeltState,
  ConveyorPassenger,
  ConveyorSegment,
  FloatingText,
  GameOutcome,
  GameUiState,
  JumpingPassenger,
  LevelDefinition,
  Particle,
  PlayerProgress,
  SlotKind,
  TunnelSide,
  TunnelState,
  VehicleColorKey,
  VehicleEntity,
  VehicleStage,
  VipHelicopterState,
  VipHeliPhase,
  WaitingSlotState,
  getCurrentVisualAngleDeg,
  getEffectiveAngleDeg,
  getEffectiveDx,
  getEffectiveDy,
  getLengthInCells,
  getTunnelEffectiveSpawnDx,
  getTunnelEffectiveSpawnDy,
  getWidthInCells,
  oppositeDirection,
  vehicleLengthForCapacity,
} from './types';
import {
  EXIT_SLOT_CENTERS_X_NORM,
  EXIT_SLOT_CENTERS_X_NORM_WINTER,
  ExitPathData,
  ExitPathSample,
  IsoProjection,
  buildBusExitPath,
  busCapsuleSurfaceGap,
  exitEase,
} from './busExitPath';
import { boxForVehicle, checkPath, firstUnblockedVehicleId, overlaps, pointHitsVehicle } from './collision';
import { LaneGeometry, trackShapeForLevel } from './conveyorLanePath';
import { getLevel } from './levels';
import { prewarmLevelAssets } from './busSprites';
import { soundEngine } from './sound';
import {
  ActiveBoardStreamSnapshot,
  ActiveLevelSnapshot,
  clearActiveLevelSnapshot,
  loadActiveLevelSnapshot,
  loadPlayerProgress,
  saveActiveLevelSnapshot,
  savePlayerProgress,
} from './storage';

const COLOR_SHUFFLE_FLASH_DURATION = 0.52;
const INTRO_INITIAL_PAUSE_SEC = 0.45;
const INTRO_TOTAL_SEC = 1.65;
const GOLD_COIN = '#FFD438';
const PLAY_GREEN = '#58C419';

interface IntroRowSpec {
  rowGroupId: number;
  branch: number;
  targetFinalSegment: ConveyorSegment;
  targetFinalDistDp: number;
  targetPathDist: number;
}

interface ActiveBoardStream {
  targetVehicleId: number;
  targetSlotIndex: number;
  color: VehicleColorKey;
  remainingToLaunch: number;
  cooldownSec: number;
  centerRingOnly: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function isoGridToPlayfieldNorm(
  gx: number,
  gy: number,
  gridCols: number,
  gridRows: number,
  isOrthographicLot: boolean,
  levelNumber: number,
  widthDp: number,
  heightDp: number
): [number, number] {
  const isWinter = levelNumber >= 11;
  const isExpandedWinter = levelNumber >= 17;
  const w = Math.max(320, widthDp);
  const h = Math.max(600, heightDp);
  const lotTop = h * (isWinter ? 0.448 : 0.452);
  const lotH = h * (isWinter ? 0.465 : 0.455);
  const du = gx - gridCols * 0.5;
  const dv = gy - gridRows * 0.5;

  if (isOrthographicLot) {
    const spanX = Math.max(4, gridCols);
    const spanY = Math.max(4, gridRows);
    let fillW = 0.8;
    if (gridCols === 14 && gridRows === 16) fillW = 0.91;
    else if (gridCols === 14 && gridRows === 11 && isExpandedWinter) fillW = 0.87;
    else if (gridCols === 14 && gridRows === 11 && isWinter) fillW = 0.77;
    else if (gridCols === 13 && gridRows === 14) fillW = 0.91;
    else if (gridCols === 12 && gridRows === 14) fillW = 0.91;
    else if (gridCols === 12 && gridRows === 13 && isWinter) fillW = 0.855;
    else if (gridCols === 12 && gridRows === 13) fillW = 0.86;
    else if (gridCols === 12 && gridRows === 12) fillW = 0.94;
    else if (gridCols === 11 && gridRows === 12) fillW = 0.89;
    else if (gridCols === 11 && gridRows === 11) fillW = 0.9;
    else if (gridCols === 10 && gridRows === 10) fillW = 0.9;

    let fillH = 0.84;
    if (gridCols === 14 && gridRows === 16) fillH = 0.965;
    else if (gridCols === 14 && gridRows === 11 && isExpandedWinter) fillH = 0.85;
    else if (gridCols === 14 && gridRows === 11 && isWinter) fillH = 0.72;
    else if (gridCols === 13 && gridRows === 14) fillH = 0.975;
    else if (gridCols === 12 && gridRows === 14) fillH = 0.975;
    else if (gridCols === 12 && gridRows === 13 && isWinter) fillH = 0.91;
    else if (gridCols === 12 && gridRows === 13) fillH = 0.88;
    else if (gridCols === 12 && gridRows === 12) fillH = 0.92;
    else if (gridCols === 11 && gridRows === 12) fillH = 0.88;
    else if (gridCols === 11 && gridRows === 11) fillH = 0.9;
    else if (gridCols === 10 && gridRows === 10) fillH = 0.89;

    const cellDp = clamp(Math.min((w * fillW) / spanX, (lotH * fillH) / spanY), 14, 44);
    let centerX = w * 0.495;
    if (gridCols === 14 && gridRows === 16) centerX = w * 0.493;
    else if (gridCols === 14 && gridRows === 11 && isWinter) centerX = w * 0.498;
    else if (gridCols === 12 && gridRows === 13 && isWinter) centerX = w * 0.5;
    else if (
      (gridCols === 12 && gridRows === 12) ||
      (gridCols === 11 && gridRows === 12) ||
      (gridCols === 11 && gridRows === 11) ||
      (gridCols === 10 && gridRows === 10)
    ) {
      centerX = w * 0.5;
    }

    let centerYFrac = 0.515;
    if (gridCols === 14 && gridRows === 16) centerYFrac = 0.484;
    else if (gridCols === 14 && gridRows === 11 && isExpandedWinter) centerYFrac = 0.46;
    else if (gridCols === 14 && gridRows === 11 && isWinter) centerYFrac = 0.428;
    else if (gridCols === 13 && gridRows === 14) centerYFrac = 0.478;
    else if (gridCols === 12 && gridRows === 14) centerYFrac = 0.495;
    else if (gridCols === 12 && gridRows === 13 && isWinter) centerYFrac = 0.48;
    else if (gridCols === 12 && gridRows === 12) centerYFrac = 0.515;
    else if (gridCols === 11 && gridRows === 12) centerYFrac = 0.46;
    else if (gridCols === 11 && gridRows === 11) centerYFrac = 0.47;
    else if (gridCols === 10 && gridRows === 10) centerYFrac = 0.47;

    const sx = centerX + du * cellDp;
    const sy = lotTop + lotH * centerYFrac + dv * cellDp;
    return [clamp(sx / w, 0.04, 0.96), clamp(sy / h, 0.42, 0.94)];
  }

  const spanX = Math.max(3.5, gridCols * IsoProjection.UX + gridRows * IsoProjection.VX);
  const spanY = Math.max(3.5, gridCols * Math.abs(IsoProjection.UY) + gridRows * IsoProjection.VY);
  const cellDp = clamp(Math.min((w * 0.88) / spanX, (lotH * 0.9) / spanY), 18, 44);
  const centerX = w * 0.49;
  const centerY = lotTop + lotH * 0.49;
  const sx = centerX + (du * IsoProjection.UX + dv * IsoProjection.VX) * cellDp;
  const sy = centerY + (du * IsoProjection.UY + dv * IsoProjection.VY) * cellDp;
  return [clamp(sx / w, 0.04, 0.96), clamp(sy / h, 0.42, 0.94)];
}

export function slotNormalizedX(slotIndex: number, _totalSlots: number, isWinter: boolean): number {
  const centers = isWinter ? EXIT_SLOT_CENTERS_X_NORM_WINTER : EXIT_SLOT_CENTERS_X_NORM;
  if (slotIndex >= 0 && slotIndex < centers.length) return centers[slotIndex];
  return clamp(0.128 + slotIndex * 0.101, 0.08, 0.92);
}

function computeColorShuffleMapping(vehicles: VehicleEntity[]): Map<number, VehicleColorKey> {
  const eligible = vehicles.filter(
    (v) => (v.stage === VehicleStage.IN_LOT || v.stage === VehicleStage.INTRO_SLIDING) && !v.isMystery
  );
  if (eligible.length < 2) return new Map();

  const result = new Map<number, VehicleColorKey>();
  const byCap = new Map<number, VehicleEntity[]>();
  for (const v of eligible) {
    const arr = byCap.get(v.capacity) ?? [];
    arr.push(v);
    byCap.set(v.capacity, arr);
  }

  for (const group of byCap.values()) {
    if (group.length < 2) continue;
    const origColors = group.map((v) => v.color);
    if (new Set(origColors).size < 2) continue;

    let bestPerm = [...origColors];
    let bestChanged = -1;
    for (let attempt = 0; attempt < 40; attempt++) {
      const cand = [...origColors];
      for (let i = cand.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = cand[i];
        cand[i] = cand[j];
        cand[j] = tmp;
      }
      let changed = 0;
      for (let i = 0; i < cand.length; i++) {
        if (cand[i] !== origColors[i]) changed++;
      }
      if (changed > bestChanged) {
        bestChanged = changed;
        bestPerm = cand;
      }
    }
    if (bestChanged <= 0) {
      const mutable = [...origColors];
      const diffIdx = mutable.findIndex((c) => c !== mutable[0]);
      if (diffIdx > 0) {
        const tmp = mutable[0];
        mutable[0] = mutable[diffIdx];
        mutable[diffIdx] = tmp;
        bestPerm = mutable;
      }
    }
    group.forEach((v, idx) => {
      const assigned = bestPerm[idx];
      if (assigned !== v.color) {
        result.set(v.id, assigned);
      }
    });
  }
  return result;
}

export class GameEngine {
  progress: PlayerProgress;
  uiState: GameUiState;
  laneGeometry: LaneGeometry;

  private listeners = new Set<() => void>();
  private nextEntityId = 1;
  private nextExitOrder = 1;
  private conveyorSpeedDpPerSec = 40;
  private perBusBoardingCooldown = new Map<number, number>();
  private activeBoardStreams: ActiveBoardStream[] = [];
  private comboCounter = 0;
  private comboResetTimer = 0;
  private loseGraceTimer = 0;
  private statusBannerTimer = 0;
  private introElapsedSec = 0;
  private introRingFillComplete = false;
  private introCommonSlideDist = 0;
  private introRowSpecs: IntroRowSpec[] = [];
  private introRowSpecById = new Map<number, IntroRowSpec>();
  private lotLayoutDirtyForMystery = false;
  private hasStartedAnyLevel = false;
  private hasPlayerActedInCurrentLevel = false;
  private cachedSnapshotJson: string | null = null;
  private notEnoughCoinsTimeout: number | null = null;
  private hardIntroTimeout: number | null = null;

  constructor() {
    this.progress = loadPlayerProgress();
    soundEngine.soundEnabled = this.progress.soundEnabled;
    soundEngine.vibrationEnabled = this.progress.vibrationEnabled;
    this.laneGeometry = new LaneGeometry(
      411,
      915,
      this.progress.passengerSizeScale,
      trackShapeForLevel(this.progress.currentLevel)
    );
    this.uiState = this.createEmptyState(this.progress);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  private createEmptyState(p: PlayerProgress): GameUiState {
    return {
      levelNumber: p.currentLevel,
      gridCols: 6,
      gridRows: 6,
      isOrthographicLot: false,
      uprightMysteryGlyph: true,
      vehicles: [],
      tunnels: [],
      busBelt: null,
      slots: [],
      passengers: [],
      jumpingPassengers: [],
      particles: [],
      floatingTexts: [],
      totalPassengersInLevel: 0,
      boardedPassengersTotal: 0,
      conveyorOffsetPx: 0,
      outcome: GameOutcome.PLAYING,
      starsEarned: 3,
      isTutorial: false,
      tutorialVehicleId: null,
      tutorialHintText: null,
      statusBannerText: null,
      coins: p.coins,
      boardBoosters: p.boardBoosters,
      refreshBoosters: p.refreshBoosters,
      vipBoosters: p.vipBoosters,
      soundEnabled: p.soundEnabled,
      vibrationEnabled: p.vibrationEnabled,
      cloudSaveEnabled: p.cloudSaveEnabled,
      languageLabel: p.languageLabel,
      activeBoosterShop: null,
      activeSlotUnlockIndex: null,
      showHelpDialog: false,
      showMainShopDialog: false,
      shopNotice: null,
      usedRevive: false,
      bumpsCount: 0,
      showLaneDebug: false,
      isSpeedBoosted: false,
      passengerSizeScale: p.passengerSizeScale,
      passengerHeadScale: p.passengerHeadScale,
      passengerWidthScale: p.passengerWidthScale,
      passengerHeightScale: p.passengerHeightScale,
      showBoardUnlockedPopup: false,
      showRefreshUnlockedPopup: false,
      showMysteryTruckUnlockedPopup: false,
      showRemoveUnlockedPopup: false,
      showTunnelUnlockedPopup: false,
      showNewSceneUnlockedPopup: false,
      showDesertSceneUnlockedPopup: false,
      showConveyorUnlockedPopup: false,
      showBoardBoosterHand: false,
      showRefreshBoosterHand: false,
      showVipBoosterHand: false,
      isShuffling: false,
      isVipSelectionActive: false,
      vipHelicopter: null,
      showNotEnoughCoinsBanner: false,
      notEnoughCoinsEventId: 0,
      showHardIntroOverlay: false,
      hardIntroEventId: 0,
    };
  }

  private updateProgress(partial: Partial<PlayerProgress>): void {
    this.progress = { ...this.progress, ...partial };
    savePlayerProgress(this.progress);
    this.uiState = {
      ...this.uiState,
      coins: this.progress.coins,
      boardBoosters: this.progress.boardBoosters,
      refreshBoosters: this.progress.refreshBoosters,
      vipBoosters: this.progress.vipBoosters,
      soundEnabled: this.progress.soundEnabled,
      vibrationEnabled: this.progress.vibrationEnabled,
      cloudSaveEnabled: this.progress.cloudSaveEnabled,
      languageLabel: this.progress.languageLabel,
      passengerSizeScale: this.progress.passengerSizeScale,
      passengerHeadScale: this.progress.passengerHeadScale,
      passengerWidthScale: this.progress.passengerWidthScale,
      passengerHeightScale: this.progress.passengerHeightScale,
    };
    this.emit();
  }

  private updateUi(patch: Partial<GameUiState>): void {
    this.uiState = { ...this.uiState, ...patch };
    this.emit();
  }

  updateLaneViewport(widthDp: number, heightDp: number): void {
    if (widthDp < 100 || heightDp < 100) return;
    const targetShape = trackShapeForLevel(this.uiState.levelNumber);
    if (
      Math.abs(this.laneGeometry.widthDp - widthDp) < 4 &&
      Math.abs(this.laneGeometry.heightDp - heightDp) < 4 &&
      this.laneGeometry.trackShape === targetShape
    ) {
      return;
    }
    const oldGeom = this.laneGeometry;
    const newGeom = new LaneGeometry(widthDp, heightDp, this.uiState.passengerSizeScale, targetShape);
    this.laneGeometry = newGeom;

    if (!this.introRingFillComplete && this.uiState.passengers.length > 0) {
      const def = getLevel(this.uiState.levelNumber);
      this.buildIntroRowSpecs(def.passengerSequence, def.levelNumber);
      const rawP = clamp((this.introElapsedSec - INTRO_INITIAL_PAUSE_SEC) / (INTRO_TOTAL_SEC - INTRO_INITIAL_PAUSE_SEC), 0, 1);
      const easedP = rawP * rawP * (3 - 2 * rawP);
      const updated = this.uiState.passengers.map((p) => {
        const spec = this.introRowSpecById.get(p.rowGroupId);
        if (!spec) return p;
        const [seg, dist] = this.computeRowSegmentAndDist(spec, easedP, newGeom, this.introCommonSlideDist);
        return { ...p, segment: seg, distDp: dist, branch: spec.branch, isWalking: rawP > 0 };
      });
      this.updateUi({ passengers: updated });
      return;
    }

    if (this.uiState.passengers.length === 0) return;
    const oldLeftHold = Math.max(0, oldGeom.leftArmLenDp - oldGeom.armHoldStopOffsetDp);
    const newLeftHold = Math.max(0, newGeom.leftArmLenDp - newGeom.armHoldStopOffsetDp);
    const oldRightHold = Math.max(0, oldGeom.rightArmLenDp - oldGeom.armHoldStopOffsetDp);
    const newRightHold = Math.max(0, newGeom.rightArmLenDp - newGeom.armHoldStopOffsetDp);
    const rowScale = newGeom.rowSpacingDp / Math.max(1, oldGeom.rowSpacingDp);

    const rescaled = this.uiState.passengers.map((p) => {
      let newDist = p.distDp;
      if (p.segment === ConveyorSegment.RING) {
        newDist = (p.distDp / Math.max(1, oldGeom.ringLenDp)) * newGeom.ringLenDp;
      } else if (p.segment === ConveyorSegment.LEFT_ARM) {
        if (p.distDp <= oldLeftHold) {
          newDist = newLeftHold - (oldLeftHold - p.distDp) * rowScale;
        } else {
          const frac = clamp((p.distDp - oldLeftHold) / Math.max(1, oldGeom.leftArmLenDp - oldLeftHold), 0, 1);
          newDist = newLeftHold + frac * (newGeom.leftArmLenDp - newLeftHold);
        }
      } else {
        if (p.distDp <= oldRightHold) {
          newDist = newRightHold - (oldRightHold - p.distDp) * rowScale;
        } else {
          const frac = clamp((p.distDp - oldRightHold) / Math.max(1, oldGeom.rightArmLenDp - oldRightHold), 0, 1);
          newDist = newRightHold + frac * (newGeom.rightArmLenDp - newRightHold);
        }
      }
      return { ...p, distDp: newDist };
    });
    this.updateUi({ passengers: rescaled });
  }

  setSpeedBoosted(boosted: boolean): void {
    const effective = boosted && this.uiState.outcome === GameOutcome.PLAYING;
    if (this.uiState.isSpeedBoosted !== effective) {
      this.updateUi({ isSpeedBoosted: effective });
    }
  }

  private clearMidLevelProgress(): void {
    this.hasPlayerActedInCurrentLevel = false;
    this.cachedSnapshotJson = null;
    clearActiveLevelSnapshot();
  }

  private buildCurrentSnapshot(): ActiveLevelSnapshot | null {
    const state = this.uiState;
    if (!this.hasStartedAnyLevel || !this.hasPlayerActedInCurrentLevel) return null;
    if (state.outcome === GameOutcome.WON || state.outcome === GameOutcome.LOST) return null;

    const vehiclesSnap: VehicleEntity[] = [];
    for (const v of state.vehicles) {
      if (v.stage === VehicleStage.DEPARTING_FULL) continue;
      if (
        v.stage === VehicleStage.DRIVING_TO_SLOT ||
        v.stage === VehicleStage.EXITING_LOT ||
        v.stage === VehicleStage.VIP_AIRLIFT
      ) {
        const sIdx = v.slotIndex >= 0 ? v.slotIndex : 0;
        const isWinter = state.levelNumber >= 11;
        vehiclesSnap.push({
          ...v,
          stage: VehicleStage.PARKED,
          slotIndex: sIdx,
          x: slotNormalizedX(sIdx, state.slots.length, isWinter),
          y: isWinter ? 0.3924 : 0.3633,
          startX: v.targetX,
          startY: v.targetY,
          animProgress: 1,
          roofOpenProgress: 1,
          boardedCount: v.reservedCount,
        });
      } else if (v.stage === VehicleStage.SHUFFLING || v.stage === VehicleStage.INTRO_SLIDING) {
        vehiclesSnap.push({
          ...v,
          x: v.targetX,
          y: v.targetY,
          stage: VehicleStage.IN_LOT,
          animProgress: 1,
        });
      } else if (v.stage === VehicleStage.SPAWNING_FROM_TUNNEL) {
        vehiclesSnap.push({
          ...v,
          x: v.targetX,
          y: v.targetY,
          stage: VehicleStage.IN_LOT,
          animProgress: 1,
          sourceTunnelId: undefined,
        });
      } else {
        vehiclesSnap.push({
          ...v,
          boardedCount: v.stage === VehicleStage.PARKED ? v.reservedCount : v.boardedCount,
          bumpOffset: 0,
          bumpMaxDist: 0,
          shakePhase: 0,
          flashRedTimer: 0,
        });
      }
    }

    const streamsSnap: ActiveBoardStreamSnapshot[] = this.activeBoardStreams.map((st) => ({
      targetVehicleId: st.targetVehicleId,
      targetSlotIndex: st.targetSlotIndex,
      color: st.color,
      remainingToLaunch: st.remainingToLaunch,
      centerRingOnly: st.centerRingOnly,
    }));

    return {
      levelNumber: state.levelNumber,
      vehicles: vehiclesSnap,
      tunnels: state.tunnels,
      busBelt: state.busBelt,
      slots: state.slots.map((s) =>
        s.occupantVehicleId !== undefined && !vehiclesSnap.some((v) => v.id === s.occupantVehicleId)
          ? { ...s, occupantVehicleId: undefined }
          : s
      ),
      passengers: state.passengers,
      activeBoardStreams: streamsSnap,
      totalPassengersInLevel: state.totalPassengersInLevel,
      boardedPassengersTotal: state.boardedPassengersTotal + state.jumpingPassengers.length,
      conveyorOffsetPx: state.conveyorOffsetPx,
      usedRevive: state.usedRevive,
      bumpsCount: state.bumpsCount,
      introRingFillComplete: this.introRingFillComplete,
      introElapsedSec: this.introElapsedSec,
      introCommonSlideDist: this.introCommonSlideDist,
      armFeedLatched: false,
      armFeedPreferRight: false,
      nextEntityId: this.nextEntityId,
      nextExitOrder: this.nextExitOrder,
      showBoardBoosterHand: state.showBoardBoosterHand,
      showRefreshBoosterHand: state.showRefreshBoosterHand,
      showVipBoosterHand: state.showVipBoosterHand,
      laneWidthDp: this.laneGeometry.widthDp,
      laneHeightDp: this.laneGeometry.heightDp,
    };
  }

  saveMidLevelProgressIfActive(): void {
    const snap = this.buildCurrentSnapshot();
    if (!snap) return;
    saveActiveLevelSnapshot(snap);
  }

  transitionToLevel(levelNumber: number, options: { isJump?: boolean; isFreshStart?: boolean } = {}): void {
    const targetLevel = Math.max(1, levelNumber);
    const { isJump = false, isFreshStart = false } = options;

    if (
      !isJump &&
      !isFreshStart &&
      this.hasPlayerActedInCurrentLevel &&
      this.uiState.levelNumber === targetLevel &&
      (this.uiState.outcome === GameOutcome.PLAYING || this.uiState.outcome === GameOutcome.PAUSED)
    ) {
      if (this.uiState.outcome === GameOutcome.PAUSED) {
        this.updateUi({ outcome: GameOutcome.PLAYING });
        if (this.uiState.vipHelicopter) {
          soundEngine.startHelicopterSound();
        }
      }
      prewarmLevelAssets(getLevel(targetLevel));
      return;
    }

    if (isJump) {
      this.clearMidLevelProgress();
      this.updateProgress({
        currentLevel: targetLevel,
        highestLevelUnlocked: Math.max(this.progress.highestLevelUnlocked, targetLevel),
      });
      this.startLevel(targetLevel, true);
      this.updateUi({
        boardBoosters: targetLevel >= 2 ? Math.max(1, this.uiState.boardBoosters) : this.uiState.boardBoosters,
        refreshBoosters: targetLevel >= 3 ? Math.max(1, this.uiState.refreshBoosters) : this.uiState.refreshBoosters,
        vipBoosters: targetLevel >= 5 ? Math.max(1, this.uiState.vipBoosters) : this.uiState.vipBoosters,
      });
      return;
    }

    if (!isFreshStart) {
      const snap = loadActiveLevelSnapshot(targetLevel);
      if (snap) {
        this.restoreFromSnapshot(snap);
        prewarmLevelAssets(getLevel(targetLevel));
        return;
      }
    }

    this.startLevel(targetLevel, true);
  }

  private restoreFromSnapshot(snapshot: ActiveLevelSnapshot): void {
    const safeLevel = Math.max(1, snapshot.levelNumber);
    if (this.progress.currentLevel !== safeLevel) {
      this.updateProgress({ currentLevel: safeLevel });
    }
    if (this.hardIntroTimeout !== null) {
      window.clearTimeout(this.hardIntroTimeout);
      this.hardIntroTimeout = null;
    }
    this.hasStartedAnyLevel = true;
    this.hasPlayerActedInCurrentLevel = true;
    const levelDef = getLevel(safeLevel);
    const targetShape = trackShapeForLevel(levelDef.levelNumber);
    this.laneGeometry = new LaneGeometry(
      Math.max(100, snapshot.laneWidthDp),
      Math.max(100, snapshot.laneHeightDp),
      this.progress.passengerSizeScale,
      targetShape
    );
    this.conveyorSpeedDpPerSec = levelDef.conveyorSpeedDpPerSec ?? 40;
    this.perBusBoardingCooldown.clear();
    this.activeBoardStreams = (snapshot.activeBoardStreams ?? []).map((st) => ({
      targetVehicleId: st.targetVehicleId,
      targetSlotIndex: st.targetSlotIndex,
      color: st.color,
      remainingToLaunch: st.remainingToLaunch,
      cooldownSec: 0,
      centerRingOnly: st.centerRingOnly,
    }));
    soundEngine.stopHelicopterSound();
    this.comboCounter = 0;
    this.comboResetTimer = 0;
    this.loseGraceTimer = 0;
    this.statusBannerTimer = 0;
    this.introRingFillComplete = snapshot.introRingFillComplete;
    this.introElapsedSec = snapshot.introElapsedSec;
    this.introCommonSlideDist = snapshot.introCommonSlideDist;
    this.lotLayoutDirtyForMystery = true;
    if (!this.introRingFillComplete) {
      this.buildIntroRowSpecs(levelDef.passengerSequence, levelDef.levelNumber);
    }

    let maxId = snapshot.nextEntityId || 1;
    for (const v of snapshot.vehicles) if (v.id >= maxId) maxId = v.id + 1;
    for (const p of snapshot.passengers) if (p.id >= maxId) maxId = p.id + 1;
    for (const t of snapshot.tunnels) if (t.id >= maxId) maxId = t.id + 1;
    this.nextEntityId = maxId;
    this.nextExitOrder = Math.max(1, snapshot.nextExitOrder || 1);

    const tutorialId = levelDef.isTutorial
      ? firstUnblockedVehicleId(snapshot.vehicles, levelDef.gridCols, levelDef.gridRows)
      : null;

    const p = this.progress;
    this.uiState = {
      ...this.createEmptyState(p),
      levelNumber: levelDef.levelNumber,
      gridCols: levelDef.gridCols,
      gridRows: levelDef.gridRows,
      isOrthographicLot: levelDef.isOrthographicLot ?? false,
      uprightMysteryGlyph: levelDef.uprightMysteryGlyph ?? true,
      vehicles: snapshot.vehicles,
      tunnels: snapshot.tunnels,
      busBelt: snapshot.busBelt,
      slots: snapshot.slots,
      passengers: snapshot.passengers,
      totalPassengersInLevel: snapshot.totalPassengersInLevel,
      boardedPassengersTotal: snapshot.boardedPassengersTotal,
      conveyorOffsetPx: snapshot.conveyorOffsetPx,
      outcome: GameOutcome.PLAYING,
      isTutorial: levelDef.isTutorial ?? false,
      tutorialVehicleId: tutorialId,
      tutorialHintText: levelDef.tutorialHintText ?? null,
      usedRevive: snapshot.usedRevive,
      bumpsCount: snapshot.bumpsCount,
      showLaneDebug: this.uiState.showLaneDebug,
      showBoardBoosterHand: snapshot.showBoardBoosterHand,
      showRefreshBoosterHand: snapshot.showRefreshBoosterHand,
      showVipBoosterHand: snapshot.showVipBoosterHand,
      notEnoughCoinsEventId: this.uiState.notEnoughCoinsEventId,
      hardIntroEventId: this.uiState.hardIntroEventId,
    };
    this.emit();
  }

  startLevel(levelNumber: number = this.progress.currentLevel, clearSavedSnapshot = true): void {
    const safeLevel = Math.max(1, levelNumber);
    if (this.progress.currentLevel !== safeLevel) {
      this.updateProgress({
        currentLevel: safeLevel,
        highestLevelUnlocked: Math.max(this.progress.highestLevelUnlocked, safeLevel),
      });
    }
    this.hasStartedAnyLevel = true;
    if (clearSavedSnapshot) {
      this.clearMidLevelProgress();
    } else {
      this.hasPlayerActedInCurrentLevel = false;
    }

    const levelDef: LevelDefinition = getLevel(safeLevel);
    prewarmLevelAssets(levelDef);
    const targetShape = trackShapeForLevel(levelDef.levelNumber);
    this.laneGeometry = new LaneGeometry(
      this.laneGeometry.widthDp,
      this.laneGeometry.heightDp,
      this.progress.passengerSizeScale,
      targetShape
    );
    this.nextEntityId = 1;
    this.nextExitOrder = 1;
    this.conveyorSpeedDpPerSec = levelDef.conveyorSpeedDpPerSec ?? 40;
    this.perBusBoardingCooldown.clear();
    this.activeBoardStreams = [];
    soundEngine.stopHelicopterSound();
    this.comboCounter = 0;
    this.comboResetTimer = 0;
    this.loseGraceTimer = 0;
    this.statusBannerTimer = 0;
    if (this.notEnoughCoinsTimeout !== null) {
      window.clearTimeout(this.notEnoughCoinsTimeout);
      this.notEnoughCoinsTimeout = null;
    }
    if (this.hardIntroTimeout !== null) {
      window.clearTimeout(this.hardIntroTimeout);
      this.hardIntroTimeout = null;
    }
    this.introElapsedSec = 0;
    this.introRingFillComplete = false;
    this.lotLayoutDirtyForMystery = false;

    const beltSpec = levelDef.busBelt;
    const wrapStartX = beltSpec ? beltSpec.trackLeftX - 0.56 : 0;
    const beltVehicles: VehicleEntity[] = beltSpec
      ? beltSpec.buses.map((spec, idx) => {
          const loopLen = beltSpec.loopLenCells ?? 7.8;
          const initLoopPos = ((beltSpec.initialOffsetCells ?? 0) + idx * (beltSpec.slotPitchCells ?? 1.08)) % loopLen;
          return this.makeVehicleEntity({
            id: this.nextEntityId++,
            color: spec.color,
            direction: spec.direction,
            capacity: spec.capacity,
            x: wrapStartX + initLoopPos,
            y: beltSpec.y,
            lengthOverrideCells: spec.lengthOverrideCells,
            widthOverrideCells: spec.widthOverrideCells,
            isOnBelt: true,
            beltLoopPos: initLoopPos,
          });
        })
      : [];

    const vehicles: VehicleEntity[] = [
      ...levelDef.vehicles.map((spec) =>
        this.makeVehicleEntity({
          id: this.nextEntityId++,
          color: spec.color,
          direction: spec.direction,
          capacity: spec.capacity,
          x: spec.x,
          y: spec.y,
          customAngleDeg: spec.customAngleDeg,
          isMystery: spec.isMystery,
          isRotate: spec.isRotate,
          lengthOverrideCells: spec.lengthOverrideCells,
          widthOverrideCells: spec.widthOverrideCells,
        })
      ),
      ...beltVehicles,
    ];

    const busBeltState: BusBeltState | null = beltSpec
      ? {
          y: beltSpec.y,
          trackLeftX: beltSpec.trackLeftX,
          trackRightX: beltSpec.trackRightX,
          speedCellsPerSec: beltSpec.speedCellsPerSec ?? 0.46,
          slotPitchCells: beltSpec.slotPitchCells ?? 1.08,
          loopLenCells: beltSpec.loopLenCells ?? 7.8,
          phaseCells: 0,
        }
      : null;

    const tunnels: TunnelState[] = (levelDef.tunnels ?? []).map((t) => ({
      id: this.nextEntityId++,
      side: t.side,
      row: t.row,
      queue: [...t.queue],
      portalX: t.portalX,
      portalY: t.portalY,
      spawnX: t.spawnX,
      spawnY: t.spawnY,
      spawnDirection: t.spawnDirection ?? (t.side === TunnelSide.LEFT ? 'RIGHT' : 'LEFT') as TunnelState['spawnDirection'],
      spawnAngleDeg: t.spawnAngleDeg,
    }));

    const freeNormalCount = clamp(levelDef.freeSlots ?? 4, 2, 4);
    const slots: WaitingSlotState[] = [];
    slots.push({ index: 0, kind: SlotKind.VIP, unlocked: false });
    for (let i = 1; i <= 4; i++) {
      const isFree = i <= freeNormalCount;
      slots.push({ index: i, kind: isFree ? SlotKind.NORMAL : SlotKind.LOCKED, unlocked: isFree });
    }
    for (let i = 5; i <= 7; i++) {
      slots.push({ index: i, kind: SlotKind.LOCKED, unlocked: false });
    }

    const passengers = this.buildInitialConveyorPassengers(levelDef.passengerSequence, levelDef.levelNumber);
    const initialTutorialId = levelDef.isTutorial
      ? firstUnblockedVehicleId(vehicles, levelDef.gridCols, levelDef.gridRows)
      : null;
    const isHardIntro = levelDef.levelNumber === 8 || levelDef.levelNumber === 11;
    const p = this.progress;

    this.uiState = {
      ...this.createEmptyState(p),
      levelNumber: levelDef.levelNumber,
      gridCols: levelDef.gridCols,
      gridRows: levelDef.gridRows,
      isOrthographicLot: levelDef.isOrthographicLot ?? false,
      uprightMysteryGlyph: levelDef.uprightMysteryGlyph ?? true,
      vehicles,
      tunnels,
      busBelt: busBeltState,
      slots,
      passengers,
      totalPassengersInLevel: passengers.length,
      boardedPassengersTotal: 0,
      outcome: GameOutcome.PLAYING,
      isTutorial: levelDef.isTutorial ?? false,
      tutorialVehicleId: initialTutorialId,
      tutorialHintText: levelDef.tutorialHintText ?? null,
      showLaneDebug: this.uiState.showLaneDebug,
      notEnoughCoinsEventId: this.uiState.notEnoughCoinsEventId,
      showHardIntroOverlay: isHardIntro,
      hardIntroEventId: isHardIntro ? this.uiState.hardIntroEventId + 1 : this.uiState.hardIntroEventId,
    };
    this.emit();

    if (isHardIntro) {
      this.hardIntroTimeout = window.setTimeout(() => {
        this.hardIntroTimeout = null;
        this.updateUi({ showHardIntroOverlay: false });
      }, 2700);
    }
  }

  private makeVehicleEntity(opts: {
    id: number;
    color: VehicleColorKey;
    direction: VehicleEntity['direction'];
    capacity: number;
    x: number;
    y: number;
    customAngleDeg?: number;
    isMystery?: boolean;
    isRotate?: boolean;
    lengthOverrideCells?: number;
    widthOverrideCells?: number;
    isOnBelt?: boolean;
    beltLoopPos?: number;
  }): VehicleEntity {
    return {
      id: opts.id,
      color: opts.color,
      direction: opts.direction,
      capacity: opts.capacity,
      x: opts.x,
      y: opts.y,
      stage: VehicleStage.IN_LOT,
      slotIndex: -1,
      boardedCount: 0,
      reservedCount: 0,
      bumpOffset: 0,
      bumpMaxDist: 0,
      shakePhase: 0,
      bumpDurationSec: 0,
      bumpDirX: 0,
      bumpDirY: 0,
      hitWobbleTiltDeg: 0,
      hitDelayRemaining: 0,
      isHitWobble: false,
      flashRedTimer: 0,
      colorShuffleFlashTimer: 0,
      animProgress: 0,
      introDelayRemaining: 0,
      startX: opts.x,
      startY: opts.y,
      targetX: opts.x,
      targetY: opts.y,
      bounceTimer: 0,
      squashFactor: 1,
      roofOpenProgress: 0,
      shuffleStartAngleDeg: 0,
      shuffleMidX: 0,
      shuffleMidY: 0,
      shuffleMidAngleDeg: 0,
      shuffleLiftOffset: 0,
      exitOrder: opts.id,
      customAngleDeg: opts.customAngleDeg,
      isMystery: opts.isMystery ?? false,
      isRotate: opts.isRotate ?? false,
      rotateAnimElapsed: 0,
      rotateAnimDuration: 0,
      lengthOverrideCells: opts.lengthOverrideCells,
      widthOverrideCells: opts.widthOverrideCells,
      isOnBelt: opts.isOnBelt ?? false,
      beltLoopPos: opts.beltLoopPos ?? 0,
    };
  }

  private buildIntroRowSpecs(sequence: VehicleColorKey[], levelNumber: number): void {
    this.introRowSpecs = [];
    const geom = this.laneGeometry;
    const rowStep = geom.rowSpacingDp;
    const rows: VehicleColorKey[][] = [];
    for (let i = 0; i < sequence.length; i += 4) {
      rows.push(sequence.slice(i, i + 4));
    }
    const maxRingRows = Math.max(12, Math.floor(geom.ringLenDp / rowStep));
    const ringRowCount = Math.min(rows.length, maxRingRows);
    const ringPitch = ringRowCount > 0 ? geom.ringLenDp / ringRowCount : rowStep;
    const overflowCount = Math.max(0, rows.length - ringRowCount);
    const splitBothArmsEvenly = levelNumber >= 2;
    const leftOverflowCount = levelNumber === 1 ? overflowCount : Math.min(overflowCount, 48);
    const leftHoldDist = Math.max(0, geom.leftArmLenDp - geom.armHoldStopOffsetDp);
    const rightHoldDist = Math.max(0, geom.rightArmLenDp - geom.armHoldStopOffsetDp);
    const topArchLen = geom.forwardRingDistance(geom.leftEntryRingDistDp, geom.rightEntryRingDistDp);
    let leftRank = 0;
    let rightRank = 0;

    for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
      if (rowIdx < ringRowCount) {
        const finalRingDist = geom.wrapRing(geom.boardingGateCenterDp - rowIdx * ringPitch);
        const distFromLeft = geom.forwardRingDistance(geom.leftEntryRingDistDp, finalRingDist);
        if (levelNumber === 1 || distFromLeft < topArchLen) {
          this.introRowSpecs.push({
            rowGroupId: rowIdx,
            branch: 0,
            targetFinalSegment: ConveyorSegment.RING,
            targetFinalDistDp: finalRingDist,
            targetPathDist: geom.leftArmLenDp + distFromLeft,
          });
        } else {
          const distFromRight = geom.forwardRingDistance(geom.rightEntryRingDistDp, finalRingDist);
          this.introRowSpecs.push({
            rowGroupId: rowIdx,
            branch: 1,
            targetFinalSegment: ConveyorSegment.RING,
            targetFinalDistDp: finalRingDist,
            targetPathDist: geom.rightArmLenDp + distFromRight,
          });
        }
      } else if (splitBothArmsEvenly) {
        const overflowIdx = rowIdx - ringRowCount;
        if (overflowIdx % 2 === 0) {
          const d = leftHoldDist - leftRank++ * rowStep;
          this.introRowSpecs.push({
            rowGroupId: rowIdx,
            branch: 0,
            targetFinalSegment: ConveyorSegment.LEFT_ARM,
            targetFinalDistDp: d,
            targetPathDist: d,
          });
        } else {
          const d = rightHoldDist - rightRank++ * rowStep;
          this.introRowSpecs.push({
            rowGroupId: rowIdx,
            branch: 1,
            targetFinalSegment: ConveyorSegment.RIGHT_ARM,
            targetFinalDistDp: d,
            targetPathDist: d,
          });
        }
      } else if (rowIdx < ringRowCount + leftOverflowCount) {
        const rank = rowIdx - ringRowCount;
        const d = leftHoldDist - rank * rowStep;
        this.introRowSpecs.push({
          rowGroupId: rowIdx,
          branch: 0,
          targetFinalSegment: ConveyorSegment.LEFT_ARM,
          targetFinalDistDp: d,
          targetPathDist: d,
        });
      } else {
        const rank = rowIdx - (ringRowCount + leftOverflowCount);
        const d = rightHoldDist - rank * rowStep;
        this.introRowSpecs.push({
          rowGroupId: rowIdx,
          branch: 1,
          targetFinalSegment: ConveyorSegment.RIGHT_ARM,
          targetFinalDistDp: d,
          targetPathDist: d,
        });
      }
    }

    let maxTargetPathL = 0;
    let maxTargetPathR = 0;
    this.introRowSpecById.clear();
    for (const spec of this.introRowSpecs) {
      this.introRowSpecById.set(spec.rowGroupId, spec);
      if (spec.branch === 0 && spec.targetPathDist > maxTargetPathL) maxTargetPathL = spec.targetPathDist;
      if (spec.branch === 1 && spec.targetPathDist > maxTargetPathR) maxTargetPathR = spec.targetPathDist;
    }
    this.introCommonSlideDist = Math.max(maxTargetPathL + 2 * rowStep, maxTargetPathR + 2 * rowStep);
  }

  private computeRowSegmentAndDist(
    spec: IntroRowSpec,
    progress: number,
    geom: LaneGeometry,
    slideDist: number
  ): [ConveyorSegment, number] {
    if (progress >= 1) {
      return [spec.targetFinalSegment, spec.targetFinalDistDp];
    }
    const curPathDist = spec.targetPathDist - (1 - progress) * slideDist;
    if (spec.branch === 0) {
      if (spec.targetFinalSegment === ConveyorSegment.RING && curPathDist > geom.leftArmLenDp) {
        return [ConveyorSegment.RING, geom.wrapRing(geom.leftEntryRingDistDp + (curPathDist - geom.leftArmLenDp))];
      }
      return [ConveyorSegment.LEFT_ARM, curPathDist];
    } else {
      if (spec.targetFinalSegment === ConveyorSegment.RING && curPathDist > geom.rightArmLenDp) {
        return [ConveyorSegment.RING, geom.wrapRing(geom.rightEntryRingDistDp + (curPathDist - geom.rightArmLenDp))];
      }
      return [ConveyorSegment.RIGHT_ARM, curPathDist];
    }
  }

  private buildInitialConveyorPassengers(sequence: VehicleColorKey[], levelNumber: number): ConveyorPassenger[] {
    this.buildIntroRowSpecs(sequence, levelNumber);
    const geom = this.laneGeometry;
    const rows: VehicleColorKey[][] = [];
    for (let i = 0; i < sequence.length; i += 4) {
      rows.push(sequence.slice(i, i + 4));
    }
    const result: ConveyorPassenger[] = [];
    let qIdx = 0;
    for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
      const rowColors = rows[rowIdx];
      const spec = this.introRowSpecById.get(rowIdx);
      const [segment, distDp] = spec
        ? this.computeRowSegmentAndDist(spec, 0, geom, this.introCommonSlideDist)
        : [ConveyorSegment.LEFT_ARM, -50];
      for (let colIdx = 0; colIdx < rowColors.length; colIdx++) {
        result.push({
          id: this.nextEntityId++,
          color: rowColors[colIdx],
          queueIndex: qIdx++,
          trackPos: distDp,
          rowGroupId: rowIdx,
          branch: spec?.branch ?? 0,
          colInRow: colIdx,
          segment,
          distDp,
          isWalking: false,
        });
      }
    }
    return result;
  }

  stepFrame(rawDtSec: number): void {
    const state = this.uiState;
    if (state.outcome !== GameOutcome.PLAYING) return;
    const dt = Math.min(0.05, rawDtSec);
    if (dt <= 0) return;

    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer === 0) this.comboCounter = 0;
    }
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
    }
    for (const [busId, rem] of this.perBusBoardingCooldown.entries()) {
      if (rem - dt <= 0) this.perBusBoardingCooldown.delete(busId);
      else this.perBusBoardingCooldown.set(busId, rem - dt);
    }

    let nextBusBelt = state.busBelt;
    if (nextBusBelt) {
      const l = Math.max(1, nextBusBelt.loopLenCells);
      nextBusBelt = {
        ...nextBusBelt,
        phaseCells: (((nextBusBelt.phaseCells + nextBusBelt.speedCellsPerSec * dt) % l) + l) % l,
      };
    }

    const vehicles = [...state.vehicles];
    const tunnels = [...state.tunnels];
    const slots = [...state.slots];
    let passengers = [...state.passengers];
    let jumps = [...state.jumpingPassengers];
    let particles = [...state.particles];
    let floats = [...state.floatingTexts];
    let boardedTotal = state.boardedPassengersTotal;
    let tutorialId = state.tutorialVehicleId;
    let didBusDepartThisFrame = false;

    const vehiclesToRemove = new Set<number>();
    const isWinter = state.levelNumber >= 11;

    // 1. Update vehicles
    for (let i = 0; i < vehicles.length; i++) {
      let v = vehicles[i];
      if (v.flashRedTimer > 0) {
        v = { ...v, flashRedTimer: Math.max(0, v.flashRedTimer - dt) };
      }
      if (v.colorShuffleFlashTimer > 0) {
        const nextShuffleTimer = Math.max(0, v.colorShuffleFlashTimer - dt);
        v = {
          ...v,
          colorShuffleFlashTimer: nextShuffleTimer,
          colorShufflePrevColor: nextShuffleTimer <= 0 ? undefined : v.colorShufflePrevColor,
        };
      }
      if (v.rotateAnimDuration > 0) {
        const nextElapsed = v.rotateAnimElapsed + dt;
        if (nextElapsed >= v.rotateAnimDuration) {
          v = { ...v, rotateAnimFromAngleDeg: undefined, rotateAnimElapsed: 0, rotateAnimDuration: 0 };
        } else {
          v = { ...v, rotateAnimElapsed: nextElapsed };
        }
      }
      if (v.hitDelayRemaining > 0) {
        const remDelay = v.hitDelayRemaining - dt;
        if (remDelay > 0) {
          v = { ...v, hitDelayRemaining: remDelay };
        } else {
          v = this.advanceBumpAnimation({ ...v, hitDelayRemaining: 0 }, -remDelay);
        }
      } else if (v.shakePhase > 0) {
        const prevPhase = v.shakePhase;
        const nextV = this.advanceBumpAnimation(v, dt);
        if (!v.isHitWobble && v.bumpDurationSec >= 0.28 && nextV.shakePhase > 0) {
          const prevP = 1 - prevPhase;
          const nextP = 1 - nextV.shakePhase;
          if (nextP < 0.48 && Math.floor(prevP / 0.095) !== Math.floor(nextP / 0.095)) {
            const trailAdvance = nextV.bumpOffset - getLengthInCells(nextV) * 0.34;
            const trailGx = nextV.x + getEffectiveDx(nextV) * trailAdvance;
            const trailGy = nextV.y + getEffectiveDy(nextV) * trailAdvance;
            const [trailNx, trailNy] = isoGridToPlayfieldNorm(
              trailGx,
              trailGy,
              state.gridCols,
              state.gridRows,
              state.isOrthographicLot,
              state.levelNumber,
              this.laneGeometry.widthDp,
              this.laneGeometry.heightDp
            );
            particles.push({
              id: this.nextEntityId++,
              x: trailNx,
              y: trailNy,
              vx: 0,
              vy: 0,
              color: '#FFFFFF',
              sizeDp: 3.4,
              life: 0.22,
              maxLife: 0.22,
              isTrailDot: true,
            });
          }
        }
        v = nextV;
      } else if (v.bounceTimer > 0) {
        const bt = Math.max(0, v.bounceTimer - dt * 2.2);
        const normB = clamp(bt / 0.24, 0, 1);
        v = { ...v, bounceTimer: bt, squashFactor: 1 + 0.036 * Math.sin(normB * Math.PI) };
      } else if (v.squashFactor !== 1) {
        v = { ...v, squashFactor: 1 };
      }

      if (v.stage === VehicleStage.INTRO_SLIDING) {
        if (v.introDelayRemaining > 0) {
          v = { ...v, introDelayRemaining: Math.max(0, v.introDelayRemaining - dt) };
        } else {
          const p = Math.min(1, v.animProgress + dt * 3);
          const eased = 1 - (1 - p) * (1 - p) * (1 - p);
          const ny = v.startY + (v.targetY - v.startY) * eased;
          if (p >= 1) {
            this.lotLayoutDirtyForMystery = true;
            v = { ...v, x: v.targetX, y: v.targetY, animProgress: 1, stage: VehicleStage.IN_LOT, bounceTimer: 0.14 };
          } else {
            v = { ...v, y: ny, animProgress: p };
          }
        }
      } else if (v.stage === VehicleStage.SPAWNING_FROM_TUNNEL) {
        const p = Math.min(1, v.animProgress + dt * 2.1);
        const eased = 1 - (1 - p) * (1 - p);
        const nx = v.startX + (v.targetX - v.startX) * eased;
        const ny = v.startY + (v.targetY - v.startY) * eased;
        if (p >= 1) {
          this.lotLayoutDirtyForMystery = true;
          const srcId = v.sourceTunnelId;
          if (srcId !== undefined) {
            const srcTunnelIdx = tunnels.findIndex((t) => t.id === srcId);
            if (srcTunnelIdx >= 0) {
              const srcTunnel = tunnels[srcTunnelIdx];
              if (srcTunnel.portalX !== undefined && srcTunnel.portalY !== undefined && srcTunnel.queue.length === 0) {
                const [pnx, pny] = isoGridToPlayfieldNorm(
                  srcTunnel.portalX,
                  srcTunnel.portalY,
                  state.gridCols,
                  state.gridRows,
                  state.isOrthographicLot,
                  state.levelNumber,
                  this.laneGeometry.widthDp,
                  this.laneGeometry.heightDp
                );
                for (let k = 0; k < 6; k++) {
                  particles.push({
                    id: this.nextEntityId++,
                    x: pnx + (Math.random() - 0.5) * 0.04,
                    y: pny + (Math.random() - 0.5) * 0.03,
                    vx: (Math.random() - 0.5) * 0.1,
                    vy: -0.04 - Math.random() * 0.06,
                    color: '#DAB6FF',
                    sizeDp: 7 + Math.random() * 4,
                    life: 0.28,
                    maxLife: 0.28,
                    isSmokePuff: true,
                  });
                }
                tunnels.splice(srcTunnelIdx, 1);
              }
            }
          }
          v = { ...v, x: v.targetX, y: v.targetY, animProgress: 1, stage: VehicleStage.IN_LOT, sourceTunnelId: undefined };
        } else {
          v = { ...v, x: nx, y: ny, animProgress: p };
        }
      } else if (v.stage === VehicleStage.PARKED) {
        if (v.boardedCount >= v.capacity) {
          didBusDepartThisFrame = true;
          soundEngine.playBusDepart();
          const sIdx = v.slotIndex;
          if (sIdx >= 0 && sIdx < slots.length && slots[sIdx].occupantVehicleId === v.id) {
            const s = slots[sIdx];
            slots[sIdx] =
              s.kind === SlotKind.VIP
                ? { ...s, unlocked: false, occupantVehicleId: undefined }
                : { ...s, occupantVehicleId: undefined };
          }
          const slotXNorm = slotNormalizedX(Math.max(0, sIdx), slots.length, isWinter);
          floats.push({
            id: this.nextEntityId++,
            x: slotXNorm,
            y: 0.315,
            text: 'FULL!',
            color: GOLD_COIN,
            life: 0.9,
            maxLife: 0.9,
          });
          this.spawnSmokeCloud(particles, slotXNorm, 0.359, 10);
          this.spawnConfettiBurst(particles, slotXNorm, 0.352, 18);
          v = { ...v, stage: VehicleStage.DEPARTING_FULL, animProgress: 0, roofOpenProgress: 1 };
        } else if (v.roofOpenProgress < 1) {
          v = { ...v, roofOpenProgress: Math.min(1, v.roofOpenProgress + dt / 0.16) };
        }
      } else if (v.stage === VehicleStage.DEPARTING_FULL) {
        const p = Math.min(1, v.animProgress + dt / 0.78);
        const sIdx = v.slotIndex;
        if (sIdx >= 0 && sIdx < slots.length && slots[sIdx].occupantVehicleId === v.id) {
          const s = slots[sIdx];
          slots[sIdx] =
            s.kind === SlotKind.VIP
              ? { ...s, unlocked: false, occupantVehicleId: undefined }
              : { ...s, occupantVehicleId: undefined };
        }
        v = { ...v, animProgress: p, roofOpenProgress: 1 };
        if (p >= 1) vehiclesToRemove.add(v.id);
      } else if (v.stage === VehicleStage.SHUFFLING) {
        const duration = 1.05;
        const t = Math.min(1, v.animProgress + dt / duration);
        if (t >= 1) {
          this.lotLayoutDirtyForMystery = true;
          v = {
            ...v,
            x: v.targetX,
            y: v.targetY,
            animProgress: 1,
            stage: VehicleStage.IN_LOT,
            shuffleLiftOffset: 0,
            shuffleRenderAngleDeg: undefined,
            squashFactor: 1,
            bounceTimer: 0.16,
          };
        } else if (t < 0.46) {
          const p1 = clamp(t / 0.46, 0, 1);
          const posEase = 1 - (1 - p1) * (1 - p1);
          const angleEase = p1 * p1 * (3 - 2 * p1);
          const nx = v.startX + (v.shuffleMidX - v.startX) * posEase;
          const ny = v.startY + (v.shuffleMidY - v.startY) * posEase;
          const nAngle = v.shuffleStartAngleDeg + (v.shuffleMidAngleDeg - v.shuffleStartAngleDeg) * angleEase;
          const lift = Math.sin(p1 * Math.PI * 0.5) * 0.44;
          v = {
            ...v,
            x: nx,
            y: ny,
            animProgress: t,
            shuffleLiftOffset: lift,
            shuffleRenderAngleDeg: nAngle,
            squashFactor: 1 + 0.1 * (lift / 0.44),
          };
        } else {
          const p2 = clamp((t - 0.46) / 0.54, 0, 1);
          const posEase = p2 * p2 * (3 - 2 * p2);
          const nx = v.shuffleMidX + (v.targetX - v.shuffleMidX) * posEase;
          const ny = v.shuffleMidY + (v.targetY - v.shuffleMidY) * posEase;
          const targetAngle = getEffectiveAngleDeg(v);
          const delta = ((((targetAngle - v.shuffleMidAngleDeg) % 360) + 540) % 360) - 180;
          const nAngle = v.shuffleMidAngleDeg + delta * posEase;
          const lift = Math.cos(p2 * Math.PI * 0.5) * 0.44;
          v = {
            ...v,
            x: nx,
            y: ny,
            animProgress: t,
            shuffleLiftOffset: lift,
            shuffleRenderAngleDeg: nAngle,
            squashFactor: 1 + 0.1 * (lift / 0.44),
          };
        }
      } else if (v.stage === VehicleStage.IN_LOT && v.isOnBelt && nextBusBelt) {
        const wrapStartX = nextBusBelt.trackLeftX - 0.56;
        const loopLen = Math.max(1, nextBusBelt.loopLenCells);
        const nextLoopPos =
          (((v.beltLoopPos + nextBusBelt.speedCellsPerSec * dt) % loopLen) + loopLen) % loopLen;
        v = { ...v, beltLoopPos: nextLoopPos, x: wrapStartX + nextLoopPos, y: nextBusBelt.y };
      }

      vehicles[i] = v;
    }

    if (vehiclesToRemove.size > 0) {
      for (let i = vehicles.length - 1; i >= 0; i--) {
        if (vehiclesToRemove.has(vehicles[i].id)) vehicles.splice(i, 1);
      }
    }

    // 1b. Multi-bus driving-to-slot with headway & non-overlapping distance keeper
    const drivingIndices: number[] = [];
    for (let i = 0; i < vehicles.length; i++) {
      if (vehicles[i].stage === VehicleStage.DRIVING_TO_SLOT) drivingIndices.push(i);
    }
    if (drivingIndices.length > 0) {
      drivingIndices.sort((a, b) => {
        const va = vehicles[a];
        const vb = vehicles[b];
        if (va.exitOrder !== vb.exitOrder) return va.exitOrder - vb.exitOrder;
        return va.id - vb.id;
      });
      const pathsById = new Map<number, ExitPathData>();
      const samplesById = new Map<number, ExitPathSample>();
      const viewW = Math.max(320, this.laneGeometry.widthDp);
      const viewH = Math.max(600, this.laneGeometry.heightDp);

      for (const idx of drivingIndices) {
        const dv = vehicles[idx];
        const sIdx = dv.slotIndex >= 0 ? dv.slotIndex : 0;
        const p = buildBusExitPath({
          canvasW: viewW,
          canvasH: viewH,
          density: 1,
          gridCols: state.gridCols,
          gridRows: state.gridRows,
          isOrthographicLot: state.isOrthographicLot,
          vehicle: dv.slotIndex >= 0 ? dv : { ...dv, slotIndex: sIdx },
          useWinterSlotLayout: isWinter,
          isExpandedWinterLot: state.levelNumber >= 17,
        });
        pathsById.set(dv.id, p);
        samplesById.set(dv.id, p.sampleAtFraction(exitEase(clamp(dv.animProgress, 0, 1))));
      }

      for (const idx of drivingIndices) {
        let dv = vehicles[idx];
        const path = pathsById.get(dv.id);
        if (!path) continue;

        const baseSpeed = 420;
        const totalDuration = Math.max(0.42, path.totalLenPx / baseSpeed);
        const rawStep = dt / totalDuration;
        const p0 = clamp(dv.animProgress, 0, 1);
        const pWant = Math.min(1, p0 + rawStep);
        const curDist = exitEase(p0) * path.totalLenPx;
        let maxDistAllowed = exitEase(pWant) * path.totalLenPx;
        let speedFactor = 1;
        const curSample = samplesById.get(dv.id) ?? path.sampleAtFraction(exitEase(p0));
        const curRad = (curSample.angleDeg * Math.PI) / 180;
        const curFwdX = Math.cos(curRad);
        const curFwdY = Math.sin(curRad);

        for (const otherIdx of drivingIndices) {
          if (otherIdx === idx) continue;
          const other = vehicles[otherIdx];
          if (other.stage !== VehicleStage.DRIVING_TO_SLOT) continue;
          const otherPath = pathsById.get(other.id);
          const otherSample = samplesById.get(other.id);
          if (!otherPath || !otherSample) continue;
          const isEarlier =
            other.exitOrder < dv.exitOrder || (other.exitOrder === dv.exitOrder && other.id < dv.id);
          if (!isEarlier) continue;

          if ((path.usesLeftRoad && otherPath.usesLeftRoad) || (path.usesRightRoad && otherPath.usesRightRoad)) {
            const otherPassedMerge = otherSample.pos.y <= path.exitPtY - getLengthInCells(other) * path.cellPx * 0.6;
            const otherNearTop = otherSample.pos.y <= path.entryLaneY + path.cellPx * 0.8;
            if (!otherPassedMerge && !otherNearTop) {
              const holdDist = Math.max(curDist, path.sideRoadMergeDistPx);
              const distToHold = holdDist - curDist;
              if (distToHold <= 22) {
                speedFactor = Math.min(speedFactor, clamp(distToHold / 22, 0, 1));
              }
              maxDistAllowed = Math.min(maxDistAllowed, holdDist);
            }
          }

          const dxToOther = otherSample.pos.x - curSample.pos.x;
          const dyToOther = otherSample.pos.y - curSample.pos.y;
          const aheadProj = dxToOther * curFwdX + dyToOther * curFwdY;
          const otherIsAhead = aheadProj > getLengthInCells(dv) * path.cellPx * 0.14;
          const candSample = path.sampleAtDist(maxDistAllowed);
          const candGap = busCapsuleSurfaceGap(
            candSample.pos,
            candSample.angleDeg,
            getLengthInCells(dv),
            getWidthInCells(dv),
            otherSample.pos,
            otherSample.angleDeg,
            getLengthInCells(other),
            getWidthInCells(other),
            path.cellPx
          );
          const hardGap = otherIsAhead ? 7 : 3;
          const softGap = hardGap + 18;
          if (candGap < softGap && (otherIsAhead || candGap < 2)) {
            const curGap = busCapsuleSurfaceGap(
              curSample.pos,
              curSample.angleDeg,
              getLengthInCells(dv),
              getWidthInCells(dv),
              otherSample.pos,
              otherSample.angleDeg,
              getLengthInCells(other),
              getWidthInCells(other),
              path.cellPx
            );
            const movingCloser = candGap < curGap - 0.01;
            if (!otherIsAhead && !movingCloser) continue;
            if (curGap <= hardGap) {
              if (movingCloser || (otherIsAhead && candGap <= curGap + 0.1)) {
                maxDistAllowed = curDist;
                speedFactor = 0;
              }
            } else {
              const slow = clamp((curGap - hardGap) / (softGap - hardGap), 0, 1);
              speedFactor = Math.min(speedFactor, slow);
              if (candGap < hardGap) {
                let lo = curDist;
                let hi = maxDistAllowed;
                for (let iter = 0; iter < 6; iter++) {
                  const mid = (lo + hi) * 0.5;
                  const ms = path.sampleAtDist(mid);
                  const g = busCapsuleSurfaceGap(
                    ms.pos,
                    ms.angleDeg,
                    getLengthInCells(dv),
                    getWidthInCells(dv),
                    otherSample.pos,
                    otherSample.angleDeg,
                    getLengthInCells(other),
                    getWidthInCells(other),
                    path.cellPx
                  );
                  if (g >= hardGap) lo = mid;
                  else hi = mid;
                }
                maxDistAllowed = Math.min(maxDistAllowed, lo);
              }
            }
          }
        }

        const pScaled = clamp(p0 + rawStep * speedFactor, p0, pWant);
        const scaledDist = exitEase(pScaled) * path.totalLenPx;
        let finalP = pScaled;
        if (scaledDist > maxDistAllowed + 1e-3) {
          let lo = p0;
          let hi = pScaled;
          for (let iter = 0; iter < 7; iter++) {
            const mid = (lo + hi) * 0.5;
            if (exitEase(mid) * path.totalLenPx <= maxDistAllowed) lo = mid;
            else hi = mid;
          }
          finalP = lo;
        }
        const arriveRoofOpen = clamp((finalP - 0.62) / 0.28, 0, 1);
        if (finalP >= 0.999) {
          if (dv.boardedCount >= dv.capacity) {
            didBusDepartThisFrame = true;
            soundEngine.playBusDepart();
            const sIdx = dv.slotIndex;
            if (sIdx >= 0 && sIdx < slots.length && slots[sIdx].occupantVehicleId === dv.id) {
              const s = slots[sIdx];
              slots[sIdx] =
                s.kind === SlotKind.VIP
                  ? { ...s, unlocked: false, occupantVehicleId: undefined }
                  : { ...s, occupantVehicleId: undefined };
            }
            const slotXNorm = slotNormalizedX(Math.max(0, sIdx), slots.length, isWinter);
            floats.push({
              id: this.nextEntityId++,
              x: slotXNorm,
              y: 0.315,
              text: 'FULL!',
              color: GOLD_COIN,
              life: 0.9,
              maxLife: 0.9,
            });
            this.spawnSmokeCloud(particles, slotXNorm, 0.359, 10);
            this.spawnConfettiBurst(particles, slotXNorm, 0.352, 18);
            dv = { ...dv, animProgress: 0, stage: VehicleStage.DEPARTING_FULL, roofOpenProgress: 1 };
          } else {
            dv = {
              ...dv,
              animProgress: 1,
              stage: VehicleStage.PARKED,
              bounceTimer: 0.24,
              roofOpenProgress: Math.max(dv.roofOpenProgress, arriveRoofOpen, 0.95),
            };
          }
        } else {
          dv = { ...dv, animProgress: finalP, roofOpenProgress: Math.max(dv.roofOpenProgress, arriveRoofOpen) };
        }
        vehicles[idx] = dv;
        if (dv.stage === VehicleStage.DRIVING_TO_SLOT) {
          samplesById.set(dv.id, path.sampleAtFraction(exitEase(finalP)));
        }
      }
    }

    // 1c. VIP Helicopter state machine
    let heli: VipHelicopterState | null = state.vipHelicopter;
    if (heli) {
      const nextRotorTimer = heli.rotorTimerSec + dt;
      if (heli.phase === VipHeliPhase.APPROACHING_BUS) {
        const p = heli.phaseProgress + dt / 0.28;
        heli =
          p >= 1
            ? { ...heli, phase: VipHeliPhase.HOVER_GRABBING, phaseProgress: 0, rotorTimerSec: nextRotorTimer }
            : { ...heli, phaseProgress: p, rotorTimerSec: nextRotorTimer };
      } else if (heli.phase === VipHeliPhase.HOVER_GRABBING) {
        const p = heli.phaseProgress + dt / 0.26;
        heli =
          p >= 1
            ? { ...heli, phase: VipHeliPhase.CARRYING_TO_VIP, phaseProgress: 0, rotorTimerSec: nextRotorTimer }
            : { ...heli, phaseProgress: p, rotorTimerSec: nextRotorTimer };
      } else if (heli.phase === VipHeliPhase.CARRYING_TO_VIP) {
        const p = heli.phaseProgress + dt / 0.72;
        const vIdx = vehicles.findIndex((v) => v.id === heli!.targetVehicleId);
        if (p >= 1) {
          if (vIdx >= 0) {
            const bus = vehicles[vIdx];
            vehicles[vIdx] = {
              ...bus,
              stage: VehicleStage.PARKED,
              slotIndex: heli.targetSlotIndex,
              animProgress: 1,
              roofOpenProgress: 1,
              bounceTimer: 0.28,
              squashFactor: 1,
            };
            if (heli.targetSlotIndex >= 0 && heli.targetSlotIndex < slots.length) {
              slots[heli.targetSlotIndex] = {
                ...slots[heli.targetSlotIndex],
                unlocked: true,
                occupantVehicleId: bus.id,
              };
            }
            const needed = Math.max(0, bus.capacity - bus.reservedCount);
            if (needed > 0) {
              this.activeBoardStreams.push({
                targetVehicleId: bus.id,
                targetSlotIndex: heli.targetSlotIndex,
                color: bus.color,
                remainingToLaunch: needed,
                cooldownSec: 0,
                centerRingOnly: false,
              });
            }
          }
          soundEngine.playUnlock();
          const slotXNorm = slotNormalizedX(heli.targetSlotIndex, slots.length, isWinter);
          this.spawnConfettiBurst(particles, slotXNorm, 0.354, 12);
          heli = { ...heli, phase: VipHeliPhase.FLYING_AWAY, phaseProgress: 0, rotorTimerSec: nextRotorTimer };
        } else {
          if (vIdx >= 0) {
            vehicles[vIdx] = { ...vehicles[vIdx], animProgress: p, roofOpenProgress: 0 };
          }
          heli = { ...heli, phaseProgress: p, rotorTimerSec: nextRotorTimer };
        }
      } else if (heli.phase === VipHeliPhase.FLYING_AWAY) {
        const p = heli.phaseProgress + dt / 0.34;
        if (p >= 1) {
          soundEngine.stopHelicopterSound();
          heli = null;
        } else {
          heli = { ...heli, phaseProgress: p, rotorTimerSec: nextRotorTimer };
        }
      }
    }

    // 2. Spawn queued vehicles from tunnels
    if (tunnels.some((t) => t.queue.length > 0)) {
      const lotBlockers: VehicleEntity[] = [];
      for (const it of vehicles) {
        if (it.stage === VehicleStage.IN_LOT || it.stage === VehicleStage.SPAWNING_FROM_TUNNEL) {
          lotBlockers.push(it);
        } else if (it.stage === VehicleStage.SHUFFLING) {
          lotBlockers.push({ ...it, x: it.targetX, y: it.targetY });
        } else if (it.stage === VehicleStage.DRIVING_TO_SLOT && it.animProgress < 0.14) {
          lotBlockers.push(it);
        }
      }
      for (let tIdx = 0; tIdx < tunnels.length; tIdx++) {
        const tunnel = tunnels[tIdx];
        if (tunnel.queue.length === 0) continue;
        const nextSpec = tunnel.queue[0];
        const length = nextSpec.lengthOverrideCells ?? vehicleLengthForCapacity(nextSpec.capacity);
        const spawnTargetX =
          tunnel.spawnX ??
          (tunnel.side === TunnelSide.LEFT ? length * 0.5 + 0.12 : state.gridCols - length * 0.5 - 0.12);
        const spawnTargetY = tunnel.spawnY ?? tunnel.row + 0.5;
        const dummy = this.makeVehicleEntity({
          id: -1,
          color: nextSpec.color,
          direction: nextSpec.direction,
          capacity: nextSpec.capacity,
          x: spawnTargetX,
          y: spawnTargetY,
          customAngleDeg: nextSpec.customAngleDeg ?? tunnel.spawnAngleDeg,
          lengthOverrideCells: nextSpec.lengthOverrideCells,
          widthOverrideCells: nextSpec.widthOverrideCells,
        });
        const box = boxForVehicle(dummy);
        const blocked = lotBlockers.some((it) => overlaps(box, boxForVehicle(it)));
        if (!blocked) {
          const sDx = getTunnelEffectiveSpawnDx(tunnel);
          const sDy = getTunnelEffectiveSpawnDy(tunnel);
          const startX =
            tunnel.portalX !== undefined
              ? tunnel.portalX - sDx * 0.18
              : tunnel.side === TunnelSide.LEFT
              ? -1
              : state.gridCols + 1;
          const startY = tunnel.portalY !== undefined ? tunnel.portalY - sDy * 0.18 : spawnTargetY;
          const spawned: VehicleEntity = {
            ...dummy,
            id: this.nextEntityId++,
            x: startX,
            y: startY,
            startX,
            startY,
            targetX: spawnTargetX,
            targetY: spawnTargetY,
            stage: VehicleStage.SPAWNING_FROM_TUNNEL,
            animProgress: 0,
            sourceTunnelId: tunnel.id,
          };
          vehicles.push(spawned);
          lotBlockers.push(spawned);
          tunnels[tIdx] = { ...tunnel, queue: tunnel.queue.slice(1) };
        }
      }
    }

    // 3. Advance conveyor passengers cleanly by row
    const geom = this.laneGeometry;
    const rowStep = geom.rowSpacingDp;
    const maxRingRows = Math.max(12, Math.floor(geom.ringLenDp / rowStep));
    const effectiveConveyorSpeed = state.isSpeedBoosted
      ? this.conveyorSpeedDpPerSec * 3.0
      : this.conveyorSpeedDpPerSec;
    const moveStep = effectiveConveyorSpeed * dt;

    if (!this.introRingFillComplete) {
      this.introElapsedSec += dt;
      const rawP = clamp(
        (this.introElapsedSec - INTRO_INITIAL_PAUSE_SEC) / (INTRO_TOTAL_SEC - INTRO_INITIAL_PAUSE_SEC),
        0,
        1
      );
      const easedP = rawP * rawP * (3 - 2 * rawP);
      if (this.introElapsedSec >= INTRO_TOTAL_SEC) {
        this.introRingFillComplete = true;
        for (let idx = 0; idx < passengers.length; idx++) {
          const p = passengers[idx];
          const spec = this.introRowSpecById.get(p.rowGroupId);
          if (spec) {
            passengers[idx] = {
              ...p,
              segment: spec.targetFinalSegment,
              distDp: spec.targetFinalDistDp,
              branch: spec.branch,
              isWalking: false,
            };
          }
        }
      } else {
        const walking = rawP > 0;
        for (let idx = 0; idx < passengers.length; idx++) {
          const p = passengers[idx];
          const spec = this.introRowSpecById.get(p.rowGroupId);
          if (spec) {
            const [seg, dist] = this.computeRowSegmentAndDist(spec, easedP, geom, this.introCommonSlideDist);
            passengers[idx] = {
              ...p,
              segment: seg,
              distDp: dist,
              branch: spec.branch,
              isWalking: walking,
            };
          }
        }
      }
    } else {
      const ringByRow = new Map<number, number[]>();
      for (let idx = 0; idx < passengers.length; idx++) {
        if (passengers[idx].segment === ConveyorSegment.RING) {
          const rg = passengers[idx].rowGroupId;
          const arr = ringByRow.get(rg) ?? [];
          arr.push(idx);
          ringByRow.set(rg, arr);
        }
      }
      const packPitch = maxRingRows > 0 ? Math.max(rowStep, geom.ringLenDp / maxRingRows) : rowStep;
      if (ringByRow.size > 0) {
        const ringRows = Array.from(ringByRow.values()).map((indices) => ({
          curDist: geom.wrapRing(passengers[indices[0]].distDp),
          indices,
          step: moveStep,
        }));
        ringRows.sort((a, b) => a.curDist - b.curDist);
        const n = ringRows.length;
        if (n > 1) {
          const minSpacing = Math.min(packPitch * 0.96, geom.ringLenDp / n);
          for (let pass = 0; pass < n; pass++) {
            let changed = false;
            for (let i = n - 1; i >= 0; i--) {
              const nextIdx = (i + 1) % n;
              const curGap = geom.forwardRingDistance(ringRows[i].curDist, ringRows[nextIdx].curDist);
              const allowedStep = Math.max(0, curGap + ringRows[nextIdx].step - minSpacing);
              if (ringRows[i].step > allowedStep + 0.0005) {
                ringRows[i].step = allowedStep;
                changed = true;
              }
            }
            if (!changed) break;
          }
        }
        for (let i = 0; i < n; i++) {
          const row = ringRows[i];
          const moved = row.step > 0.001;
          const nextDist = geom.wrapRing(row.curDist + row.step);
          for (const idx of row.indices) {
            passengers[idx] = { ...passengers[idx], distDp: nextDist, isWalking: moved };
          }
        }
      }

      let currentRingRowCount = ringByRow.size;
      const advanceArm = (
        seg: ConveyorSegment,
        armLen: number,
        entryRingDist: number,
        allowRingEntry: boolean
      ) => {
        const armByRow = new Map<number, number[]>();
        for (let idx = 0; idx < passengers.length; idx++) {
          if (passengers[idx].segment === seg) {
            const rg = passengers[idx].rowGroupId;
            const arr = armByRow.get(rg) ?? [];
            arr.push(idx);
            armByRow.set(rg, arr);
          }
        }
        if (armByRow.size === 0) return;

        const sortedArmRows = Array.from(armByRow.entries())
          .map(([rowId, indices]) => ({ rowId, curDist: passengers[indices[0]].distDp, indices }))
          .sort((a, b) => b.curDist - a.curDist);

        const holdStopDist = Math.max(0, armLen - geom.armHoldStopOffsetDp);
        const transitDist = Math.max(1, armLen - holdStopDist);

        let aheadRingDist = Infinity;
        let behindRingDist = Infinity;
        for (let idx = 0; idx < passengers.length; idx++) {
          const p = passengers[idx];
          if (p.segment !== ConveyorSegment.RING) continue;
          const fwd = geom.forwardRingDistance(entryRingDist, p.distDp);
          const bwd = geom.forwardRingDistance(p.distDp, entryRingDist);
          if (fwd < aheadRingDist) aheadRingDist = fwd;
          if (bwd < behindRingDist) behindRingDist = bwd;
        }

        let crossingCount = sortedArmRows.filter((r) => r.curDist > holdStopDist + 0.05).length;
        const crossMultiplier = Math.max(1.65, clamp(transitDist / (packPitch * 0.72), 1.65, 3.25));
        const ringAdvanceDuringCross = transitDist / crossMultiplier;
        const requiredAhead = Math.max(packPitch * 0.22, packPitch * 0.94 - ringAdvanceDuringCross);
        const requiredBehind = packPitch * 0.92 + ringAdvanceDuringCross;
        let blockerDistOnArm = aheadRingDist < Infinity ? armLen + aheadRingDist : Infinity;

        for (let rank = 0; rank < sortedArmRows.length; rank++) {
          const { curDist, indices: rowIndices } = sortedArmRows[rank];
          const alreadyCrossing = curDist > holdStopDist + 0.05;
          const stepMultiplier = alreadyCrossing ? crossMultiplier : 1.15;
          let candidate = curDist + moveStep * stepMultiplier;
          if (!alreadyCrossing) {
            const maxTarget =
              blockerDistOnArm < Infinity ? Math.min(blockerDistOnArm - rowStep, holdStopDist) : holdStopDist;
            const gapAheadArm = Math.max(0, maxTarget - candidate);
            if (gapAheadArm > 0.02) {
              candidate += Math.min(gapAheadArm * 10 * dt, moveStep * 2.5);
            }
          }
          let allowedPastHold = alreadyCrossing;
          if (candidate > holdStopDist) {
            if (alreadyCrossing) {
              if (candidate >= armLen) {
                const maxOnRingClamp = aheadRingDist < Infinity ? armLen + aheadRingDist - packPitch * 0.92 : Infinity;
                const clampedOnEntry = Math.min(candidate, maxOnRingClamp);
                if (clampedOnEntry >= armLen && currentRingRowCount < maxRingRows) {
                  const overshoot = clampedOnEntry - armLen;
                  const ringStart = geom.wrapRing(entryRingDist + overshoot);
                  for (const idx of rowIndices) {
                    passengers[idx] = {
                      ...passengers[idx],
                      segment: ConveyorSegment.RING,
                      distDp: ringStart,
                      isWalking: true,
                    };
                  }
                  currentRingRowCount++;
                  crossingCount = Math.max(0, crossingCount - 1);
                  aheadRingDist = overshoot;
                  blockerDistOnArm = armLen + overshoot;
                  continue;
                } else {
                  candidate = Math.min(armLen - 0.05, Math.max(curDist, maxOnRingClamp));
                  allowedPastHold = true;
                }
              }
            } else {
              const canEnterByCapacity = allowRingEntry && crossingCount === 0 && currentRingRowCount < maxRingRows;
              const aheadClear = aheadRingDist >= requiredAhead;
              const behindClear = behindRingDist >= requiredBehind;
              const gapBigEnough =
                aheadRingDist === Infinity ||
                behindRingDist === Infinity ||
                aheadRingDist + behindRingDist >= packPitch * 1.84;
              const ringClear = canEnterByCapacity && aheadClear && behindClear && gapBigEnough;
              const spacingFromCrossingOk =
                blockerDistOnArm === Infinity || blockerDistOnArm - holdStopDist >= rowStep * 0.96;
              if (ringClear && spacingFromCrossingOk) {
                candidate = holdStopDist + moveStep * crossMultiplier;
                allowedPastHold = true;
                crossingCount++;
              } else {
                candidate = Math.min(candidate, holdStopDist);
                allowedPastHold = false;
              }
            }
          }
          const maxAllowed = allowedPastHold
            ? blockerDistOnArm - rowStep
            : Math.min(blockerDistOnArm - rowStep, holdStopDist);
          const clamped = Math.max(curDist, Math.min(candidate, maxAllowed));
          const moved = clamped - curDist > 0.001;
          for (const idx of rowIndices) {
            passengers[idx] = { ...passengers[idx], distDp: clamped, isWalking: moved };
          }
          blockerDistOnArm = clamped;
        }
      };

      advanceArm(ConveyorSegment.LEFT_ARM, geom.leftArmLenDp, geom.leftEntryRingDistDp, true);
      const leftArmStillHasRows = passengers.some((p) => p.segment === ConveyorSegment.LEFT_ARM);
      advanceArm(ConveyorSegment.RIGHT_ARM, geom.rightArmLenDp, geom.rightEntryRingDistDp, !leftArmStillHasRows);
    }

    // 4. Orderly 4-by-4 whole-row boarding at bottom boarding gate
    const isEligibleForGate = (v: VehicleEntity): boolean =>
      v.slotIndex >= 0 &&
      ((v.stage === VehicleStage.PARKED && v.roofOpenProgress >= 0.1) ||
        (v.stage === VehicleStage.DRIVING_TO_SLOT && v.animProgress >= 0.64)) &&
      v.reservedCount < v.capacity &&
      (this.perBusBoardingCooldown.get(v.id) ?? 0) <= 0 &&
      !this.activeBoardStreams.some((s) => s.targetVehicleId === v.id);

    if (vehicles.some(isEligibleForGate)) {
      const gateGroups = new Map<
        number,
        { members: Array<{ idx: number; p: ConveyorPassenger }>; gateOff: number; queueIdx: number }
      >();
      for (let idx = 0; idx < passengers.length; idx++) {
        const p = passengers[idx];
        const gateOff = geom.signedGateOffsetDp(p.segment, p.distDp);
        if (gateOff === null) continue;
        const existing = gateGroups.get(p.rowGroupId);
        if (!existing) {
          gateGroups.set(p.rowGroupId, { members: [{ idx, p }], gateOff, queueIdx: p.queueIndex });
        } else {
          existing.members.push({ idx, p });
        }
      }
      if (gateGroups.size > 0) {
        const gateRows = Array.from(gateGroups.values());
        gateRows.sort((a, b) => Math.abs(a.gateOff) - Math.abs(b.gateOff) || a.queueIdx - b.queueIdx);
        for (const r of gateRows) {
          if (r.members.length > 1) r.members.sort((a, b) => a.p.colInRow - b.p.colInRow);
        }
        const removedIndices = new Set<number>();
        const busesUsedThisFrame = new Set<number>();

        for (const row of gateRows) {
          const rowColor = row.members[0].p.color;
          const uniformRow = row.members.every((m) => m.p.color === rowColor);
          if (uniformRow) {
            const matchingBusIndices = vehicles
              .map((v, i) => ({ v, i }))
              .filter(({ v }) => v.color === rowColor && !busesUsedThisFrame.has(v.id) && isEligibleForGate(v))
              .sort((a, b) => a.v.slotIndex - b.v.slotIndex)
              .map(({ i }) => i);
            const totalSeatsAvail = matchingBusIndices.reduce(
              (acc, bIdx) => acc + (vehicles[bIdx].capacity - vehicles[bIdx].reservedCount),
              0
            );
            if (totalSeatsAvail <= 0) continue;
            const boardCount = Math.min(row.members.length, totalSeatsAvail);
            const rowBusesUsed = new Set<number>();
            for (let mIdx = 0; mIdx < boardCount; mIdx++) {
              const { idx: passIdx, p: candidate } = row.members[mIdx];
              const targetBusIdx = matchingBusIndices.find((bIdx) => vehicles[bIdx].reservedCount < vehicles[bIdx].capacity);
              if (targetBusIdx === undefined) break;
              const bus = vehicles[targetBusIdx];
              vehicles[targetBusIdx] = { ...bus, reservedCount: bus.reservedCount + 1 };
              rowBusesUsed.add(bus.id);
              removedIndices.add(passIdx);
              const posDp = geom.passengerCoords(candidate.segment, candidate.distDp, candidate.colInRow);
              jumps.push({
                id: this.nextEntityId++,
                color: candidate.color,
                targetVehicleId: bus.id,
                targetSlotIndex: bus.slotIndex,
                startNormX: clamp(posDp.x / geom.widthDp, 0.05, 0.95),
                startNormY: clamp(posDp.y / geom.heightDp, 0.05, 0.44),
                progress: 0,
                speed: 1 / (0.24 + mIdx * 0.032),
              });
              this.loseGraceTimer = 0;
            }
            for (const id of rowBusesUsed) busesUsedThisFrame.add(id);
          } else {
            const rowBusesUsed = new Set<number>();
            for (let mIdx = 0; mIdx < row.members.length; mIdx++) {
              const { idx: passIdx, p: candidate } = row.members[mIdx];
              let matchingBusIdx = -1;
              let minSlot = Infinity;
              for (let bIdx = 0; bIdx < vehicles.length; bIdx++) {
                const v = vehicles[bIdx];
                if (v.color === candidate.color && !busesUsedThisFrame.has(v.id) && isEligibleForGate(v)) {
                  if (v.slotIndex < minSlot) {
                    minSlot = v.slotIndex;
                    matchingBusIdx = bIdx;
                  }
                }
              }
              if (matchingBusIdx >= 0) {
                const bus = vehicles[matchingBusIdx];
                vehicles[matchingBusIdx] = { ...bus, reservedCount: bus.reservedCount + 1 };
                rowBusesUsed.add(bus.id);
                removedIndices.add(passIdx);
                const posDp = geom.passengerCoords(candidate.segment, candidate.distDp, candidate.colInRow);
                jumps.push({
                  id: this.nextEntityId++,
                  color: candidate.color,
                  targetVehicleId: bus.id,
                  targetSlotIndex: bus.slotIndex,
                  startNormX: clamp(posDp.x / geom.widthDp, 0.05, 0.95),
                  startNormY: clamp(posDp.y / geom.heightDp, 0.05, 0.44),
                  progress: 0,
                  speed: 1 / (0.24 + mIdx * 0.032),
                });
                this.loseGraceTimer = 0;
              }
            }
            for (const id of rowBusesUsed) busesUsedThisFrame.add(id);
          }
        }

        for (const busId of busesUsedThisFrame) {
          this.perBusBoardingCooldown.set(busId, 0.07);
        }
        if (removedIndices.size > 0) {
          passengers = passengers.filter((_, idx) => !removedIndices.has(idx));
          for (let k = 0; k < passengers.length; k++) {
            passengers[k] = { ...passengers[k], queueIndex: k };
          }
        }
      }
    }

    // 4b. Active Board-booster / VIP-Helicopter streams
    if (this.activeBoardStreams.length > 0) {
      const removedIndices = new Set<number>();
      const gateEnd = geom.wrapRing(geom.boardingGateCenterDp + geom.boardingGateHalfWindowDp);
      const streamStep = Math.max(1, geom.rowSpacingDp * 0.85);
      const remainingStreams: ActiveBoardStream[] = [];

      for (const stream of this.activeBoardStreams) {
        const vIdx = vehicles.findIndex((v) => v.id === stream.targetVehicleId);
        if (vIdx < 0) continue;
        const bus = vehicles[vIdx];
        const seatsLeft = Math.max(0, bus.capacity - bus.reservedCount);
        if (bus.stage === VehicleStage.DEPARTING_FULL || Math.min(seatsLeft, stream.remainingToLaunch) <= 0) {
          continue;
        }
        if (bus.stage !== VehicleStage.PARKED) {
          if (bus.stage === VehicleStage.DRIVING_TO_SLOT || bus.stage === VehicleStage.VIP_AIRLIFT) {
            remainingStreams.push(stream);
          }
          continue;
        }
        stream.cooldownSec -= dt;
        let removeThis = false;
        while (stream.cooldownSec <= 0) {
          const curBus = vehicles[vIdx];
          const curSeatsLeft = Math.max(0, curBus.capacity - curBus.reservedCount);
          const curCanTake = Math.min(curSeatsLeft, stream.remainingToLaunch);
          if (curBus.stage === VehicleStage.DEPARTING_FULL || curCanTake <= 0) {
            removeThis = true;
            break;
          }
          const rowGroups = new Map<number, Array<{ idx: number; p: ConveyorPassenger }>>();
          for (let idx = 0; idx < passengers.length; idx++) {
            if (removedIndices.has(idx)) continue;
            const p = passengers[idx];
            if (p.color !== stream.color) continue;
            if (stream.centerRingOnly && p.segment !== ConveyorSegment.RING) continue;
            const arr = rowGroups.get(p.rowGroupId) ?? [];
            arr.push({ idx, p });
            rowGroups.set(p.rowGroupId, arr);
          }

          let bestRow: Array<{ idx: number; p: ConveyorPassenger }> | null = null;
          let bestScore: [number, number, number, number] | null = null;
          for (const group of rowGroups.values()) {
            const rep = group[0].p;
            const s0 = rep.segment === ConveyorSegment.RING ? 0 : 1;
            const s1 =
              rep.segment === ConveyorSegment.RING
                ? Math.floor(geom.forwardRingDistance(geom.wrapRing(rep.distDp), gateEnd) / streamStep)
                : rep.segment === ConveyorSegment.LEFT_ARM
                ? Math.floor(Math.max(0, geom.leftArmLenDp - rep.distDp) / streamStep)
                : Math.floor(Math.max(0, geom.rightArmLenDp - rep.distDp) / streamStep);
            const s2 = rep.segment === ConveyorSegment.RING ? 2 : rep.segment === ConveyorSegment.LEFT_ARM ? 0 : 1;
            const s3 = rep.queueIndex;
            const score: [number, number, number, number] = [s0, s1, s2, s3];
            if (
              !bestScore ||
              score[0] < bestScore[0] ||
              (score[0] === bestScore[0] &&
                (score[1] < bestScore[1] ||
                  (score[1] === bestScore[1] &&
                    (score[2] < bestScore[2] || (score[2] === bestScore[2] && score[3] < bestScore[3])))))
            ) {
              bestScore = score;
              bestRow = group;
            }
          }

          if (!bestRow) {
            removeThis = true;
            break;
          }
          bestRow.sort((a, b) => a.p.colInRow - b.p.colInRow);
          const takeCount = Math.min(bestRow.length, curCanTake);
          for (let mIdx = 0; mIdx < takeCount; mIdx++) {
            const { idx: passIdx, p: candidate } = bestRow[mIdx];
            removedIndices.add(passIdx);
            const posDp = geom.passengerCoords(candidate.segment, candidate.distDp, candidate.colInRow);
            jumps.push({
              id: this.nextEntityId++,
              color: candidate.color,
              targetVehicleId: curBus.id,
              targetSlotIndex: curBus.slotIndex,
              startNormX: clamp(posDp.x / geom.widthDp, 0.03, 0.97),
              startNormY: clamp(posDp.y / geom.heightDp, 0.02, 0.44),
              progress: 0,
              speed: 1 / (0.36 + mIdx * 0.016),
            });
          }
          vehicles[vIdx] = { ...curBus, reservedCount: curBus.reservedCount + takeCount };
          stream.remainingToLaunch -= takeCount;
          stream.cooldownSec += 0.018;
          this.loseGraceTimer = 0;
          if (stream.remainingToLaunch <= 0) {
            removeThis = true;
            break;
          }
        }
        if (!removeThis) remainingStreams.push(stream);
      }
      this.activeBoardStreams = remainingStreams;
      if (removedIndices.size > 0) {
        passengers = passengers.filter((_, idx) => !removedIndices.has(idx));
        for (let k = 0; k < passengers.length; k++) {
          passengers[k] = { ...passengers[k], queueIndex: k };
        }
      }
    }

    // 5. Update jumping passengers
    const finishedJumps: JumpingPassenger[] = [];
    const aliveJumps: JumpingPassenger[] = [];
    for (const j of jumps) {
      const nextP = j.progress + dt * j.speed;
      if (nextP >= 1) finishedJumps.push(j);
      else aliveJumps.push({ ...j, progress: nextP });
    }
    jumps = aliveJumps;
    if (finishedJumps.length > 0) {
      for (const j of finishedJumps) {
        const vIdx = vehicles.findIndex((v) => v.id === j.targetVehicleId);
        if (vIdx >= 0) {
          const bus = vehicles[vIdx];
          if (bus.stage === VehicleStage.DEPARTING_FULL) continue;
          const newBoarded = Math.min(bus.capacity, bus.boardedCount + 1);
          boardedTotal++;
          soundEngine.playPop(this.comboCounter);
          this.comboCounter = Math.min(9, this.comboCounter + 1);
          this.comboResetTimer = 0.8;
          const slotXNorm = slotNormalizedX(j.targetSlotIndex, slots.length, isWinter);
          for (let k = 0; k < 3; k++) {
            particles.push({
              id: this.nextEntityId++,
              x: slotXNorm + (Math.random() - 0.5) * 0.025,
              y: 0.332,
              vx: (Math.random() - 0.5) * 0.14,
              vy: -0.08 - Math.random() * 0.1,
              color: '#FFFFFF',
              sizeDp: 5,
              life: 0.24,
              maxLife: 0.24,
            });
          }
          if (newBoarded >= bus.capacity) {
            if (bus.stage === VehicleStage.PARKED) {
              didBusDepartThisFrame = true;
              soundEngine.playBusDepart();
              const sIdx = bus.slotIndex;
              if (sIdx >= 0 && sIdx < slots.length && slots[sIdx].occupantVehicleId === bus.id) {
                const s = slots[sIdx];
                slots[sIdx] =
                  s.kind === SlotKind.VIP
                    ? { ...s, unlocked: false, occupantVehicleId: undefined }
                    : { ...s, occupantVehicleId: undefined };
              }
              vehicles[vIdx] = {
                ...bus,
                boardedCount: newBoarded,
                stage: VehicleStage.DEPARTING_FULL,
                animProgress: 0,
                roofOpenProgress: 1,
              };
              floats.push({
                id: this.nextEntityId++,
                x: slotXNorm,
                y: 0.315,
                text: 'FULL!',
                color: GOLD_COIN,
                life: 0.9,
                maxLife: 0.9,
              });
              this.spawnSmokeCloud(particles, slotXNorm, 0.359, 10);
              this.spawnConfettiBurst(particles, slotXNorm, 0.352, 18);
            } else {
              vehicles[vIdx] = { ...bus, boardedCount: newBoarded };
            }
          } else {
            vehicles[vIdx] = {
              ...bus,
              boardedCount: newBoarded,
              bounceTimer: bus.bounceTimer <= 0.02 ? 0.24 : bus.bounceTimer,
            };
          }
        }
      }
    }

    // 6. Update particles and floating text
    if (particles.length > 0) {
      const alive: Particle[] = [];
      for (const p of particles) {
        const delay = p.delaySec ?? 0;
        if (delay > 0) {
          alive.push({ ...p, delaySec: Math.max(0, delay - dt) });
          continue;
        }
        const nl = p.life - dt;
        if (nl <= 0) continue;
        if (p.isStarburstFlash || p.isExpandingRing || p.isTrailDot) {
          alive.push({ ...p, life: nl });
        } else if (p.isTwinkleSparkle) {
          const drag = Math.max(0.75, 1 - 2.4 * dt);
          alive.push({
            ...p,
            x: p.x + p.vx * dt,
            y: p.y + p.vy * dt,
            vx: p.vx * drag,
            vy: p.vy * drag,
            rotationDeg: (p.rotationDeg ?? 0) + 35 * dt,
            life: nl,
          });
        } else if (p.isYellowStar) {
          const drag = Math.max(0.65, 1 - 5.2 * dt);
          alive.push({
            ...p,
            x: p.x + p.vx * dt,
            y: p.y + p.vy * dt,
            vx: p.vx * drag,
            vy: p.vy * drag - 0.015 * dt,
            rotationDeg: (p.rotationDeg ?? 0) + 42 * dt,
            life: nl,
          });
        } else if (p.isSmokePuff) {
          const drag = Math.max(0.75, 1 - 2.6 * dt);
          alive.push({
            ...p,
            x: p.x + p.vx * dt,
            y: p.y + p.vy * dt,
            vx: p.vx * drag,
            vy: p.vy * drag - 0.12 * dt,
            life: nl,
          });
        } else {
          alive.push({
            ...p,
            x: p.x + p.vx * dt,
            y: p.y + p.vy * dt,
            vy: p.vy + 0.55 * dt,
            life: nl,
          });
        }
      }
      particles = alive;
    }

    if (floats.length > 0) {
      const alive: FloatingText[] = [];
      for (const f of floats) {
        const nl = f.life - dt;
        if (nl > 0) alive.push({ ...f, y: f.y - 0.12 * dt, life: nl });
      }
      floats = alive;
    }

    const stillShuffling = vehicles.some((v) => v.stage === VehicleStage.SHUFFLING || v.colorShuffleFlashTimer > 0);
    if (this.lotLayoutDirtyForMystery && !stillShuffling && this.hasPlayerActedInCurrentLevel) {
      this.lotLayoutDirtyForMystery = false;
      if (vehicles.some((v) => v.stage === VehicleStage.IN_LOT && v.isMystery)) {
        if (this.revealClearMysteryVehicles(vehicles, particles, state.gridCols, state.gridRows, state.isOrthographicLot, tunnels)) {
          soundEngine.playUnlock();
        }
      }
    }

    if (state.isTutorial && !stillShuffling) {
      const stillInLot = vehicles.some(
        (v) => v.id === tutorialId && (v.stage === VehicleStage.IN_LOT || v.stage === VehicleStage.INTRO_SLIDING)
      );
      if (!stillInLot) {
        tutorialId = firstUnblockedVehicleId(vehicles, state.gridCols, state.gridRows);
      }
    }

    // 7. Win & Lose conditions
    let nextOutcome: GameOutcome = GameOutcome.PLAYING;
    let starsEarned = state.starsEarned;
    const allDone =
      passengers.length === 0 &&
      jumps.length === 0 &&
      !heli &&
      !vehicles.some(
        (v) =>
          v.stage === VehicleStage.INTRO_SLIDING ||
          v.stage === VehicleStage.IN_LOT ||
          v.stage === VehicleStage.SHUFFLING ||
          v.stage === VehicleStage.SPAWNING_FROM_TUNNEL ||
          v.stage === VehicleStage.VIP_AIRLIFT ||
          v.stage === VehicleStage.EXITING_LOT ||
          v.stage === VehicleStage.DRIVING_TO_SLOT ||
          v.stage === VehicleStage.PARKED ||
          v.stage === VehicleStage.DEPARTING_FULL
      );

    if (allDone) {
      nextOutcome = GameOutcome.WON;
      starsEarned = !state.usedRevive && state.bumpsCount <= 2 ? 3 : !state.usedRevive ? 2 : 1;
      soundEngine.playWin();
      soundEngine.playApplause();
      this.spawnConfettiBurst(particles, 0.3, 0.35, 24);
      this.spawnConfettiBurst(particles, 0.7, 0.35, 24);
      this.hasPlayerActedInCurrentLevel = false;
      this.cachedSnapshotJson = null;
      clearActiveLevelSnapshot();
      const targetSavedLevel =
        state.levelNumber >= this.progress.currentLevel ? state.levelNumber + 1 : this.progress.currentLevel;
      this.updateProgress({
        coins: this.progress.coins + 50,
        currentLevel: targetSavedLevel,
        highestLevelUnlocked: Math.max(this.progress.highestLevelUnlocked, targetSavedLevel),
      });
    } else {
      const anyTransit =
        jumps.length > 0 ||
        !!heli ||
        vehicles.some(
          (v) =>
            v.stage === VehicleStage.SHUFFLING ||
            v.stage === VehicleStage.VIP_AIRLIFT ||
            v.stage === VehicleStage.EXITING_LOT ||
            v.stage === VehicleStage.DRIVING_TO_SLOT ||
            v.stage === VehicleStage.DEPARTING_FULL
        );
      const anyFreeSlot = slots.some((s) => s.unlocked && s.occupantVehicleId === undefined);
      if (this.activeBoardStreams.length === 0 && !anyTransit && !anyFreeSlot && passengers.length > 0) {
        const parkedColors = new Set(
          vehicles.filter((v) => v.stage === VehicleStage.PARKED && v.reservedCount < v.capacity).map((v) => v.color)
        );
        const ringHasMatching = passengers.some(
          (p) => p.segment === ConveyorSegment.RING && parkedColors.has(p.color)
        );
        if (!ringHasMatching) {
          const ringRowIds = new Set<number>();
          const leftArmMap = new Map<number, number>();
          const rightArmMap = new Map<number, number>();
          for (const p of passengers) {
            if (p.segment === ConveyorSegment.RING) {
              ringRowIds.add(p.rowGroupId);
            } else if (p.segment === ConveyorSegment.LEFT_ARM) {
              const cur = leftArmMap.get(p.rowGroupId);
              if (cur === undefined || p.distDp > cur) leftArmMap.set(p.rowGroupId, p.distDp);
            } else {
              const cur = rightArmMap.get(p.rowGroupId);
              if (cur === undefined || p.distDp > cur) rightArmMap.set(p.rowGroupId, p.distDp);
            }
          }
          const availableRingSlots = Math.max(0, maxRingRows - ringRowIds.size);
          const reachableArmRows = new Set<number>();
          if (availableRingSlots > 0) {
            let remainingSlots = availableRingSlots;
            if (leftArmMap.size > 0) {
              const leftSorted = Array.from(leftArmMap.entries()).sort((a, b) => b[1] - a[1]);
              const takeLeft = Math.min(remainingSlots, leftSorted.length);
              for (let i = 0; i < takeLeft; i++) reachableArmRows.add(leftSorted[i][0]);
              remainingSlots -= takeLeft;
            }
            if (remainingSlots > 0 && rightArmMap.size > 0) {
              const rightSorted = Array.from(rightArmMap.entries()).sort((a, b) => b[1] - a[1]);
              const takeRight = Math.min(remainingSlots, rightSorted.length);
              for (let i = 0; i < takeRight; i++) reachableArmRows.add(rightSorted[i][0]);
            }
          }
          const canArmReach =
            reachableArmRows.size > 0 &&
            passengers.some((p) => reachableArmRows.has(p.rowGroupId) && parkedColors.has(p.color));
          if (!canArmReach) {
            if (!this.introRingFillComplete) {
              this.loseGraceTimer = 0;
            } else {
              this.loseGraceTimer += dt;
              if (this.loseGraceTimer >= 0.65) {
                nextOutcome = GameOutcome.LOST;
                soundEngine.playLose();
                this.clearMidLevelProgress();
              }
            }
          } else {
            this.loseGraceTimer = 0;
          }
        } else {
          this.loseGraceTimer = 0;
        }
      } else {
        this.loseGraceTimer = 0;
      }
    }

    this.uiState = {
      ...this.uiState,
      vehicles,
      tunnels,
      busBelt: nextBusBelt,
      slots,
      passengers,
      jumpingPassengers: jumps,
      particles,
      floatingTexts: floats,
      boardedPassengersTotal: boardedTotal,
      conveyorOffsetPx: (this.uiState.conveyorOffsetPx + effectiveConveyorSpeed * dt) % 12000,
      outcome: nextOutcome,
      isSpeedBoosted: nextOutcome === GameOutcome.PLAYING ? this.uiState.isSpeedBoosted : false,
      starsEarned,
      tutorialVehicleId: tutorialId,
      statusBannerText: this.statusBannerTimer > 0 ? this.uiState.statusBannerText : null,
      isShuffling: stillShuffling,
      vipHelicopter: heli,
    };
    this.emit();

    if (nextOutcome === GameOutcome.PLAYING && (didBusDepartThisFrame || vehiclesToRemove.size > 0)) {
      this.saveMidLevelProgressIfActive();
    }
  }

  cancelVipSelection(): void {
    if (this.uiState.isVipSelectionActive) {
      this.statusBannerTimer = 0;
      this.updateUi({ isVipSelectionActive: false, statusBannerText: null });
    }
  }

  onLotTap(gridX: number, gridY: number): void {
    const state = this.uiState;
    if (state.outcome !== GameOutcome.PLAYING || state.isShuffling) return;
    const beltBounds = state.busBelt;
    const tapped = state.vehicles.find(
      (v) =>
        v.stage === VehicleStage.IN_LOT &&
        (!v.isOnBelt || !beltBounds || (v.x >= beltBounds.trackLeftX - 0.14 && v.x <= beltBounds.trackRightX + 0.14)) &&
        pointHitsVehicle(gridX, gridY, v)
    );

    if (state.isVipSelectionActive) {
      if (!tapped) return;
      const vipSlotIdx = 0;
      const vipSlot = state.slots[vipSlotIdx];
      if (state.vipHelicopter || (vipSlot && vipSlot.occupantVehicleId !== undefined)) {
        soundEngine.playBonk();
        this.statusBannerTimer = 1.5;
        this.updateUi({ isVipSelectionActive: false, statusBannerText: 'VIP stand is occupied!' });
        return;
      }
      const updatedSlots = [...state.slots];
      if (vipSlotIdx < updatedSlots.length) {
        updatedSlots[vipSlotIdx] = { ...updatedSlots[vipSlotIdx], unlocked: true, occupantVehicleId: tapped.id };
      }
      const updatedVehicles = state.vehicles.map((v) =>
        v.id === tapped.id
          ? {
              ...v,
              stage: VehicleStage.VIP_AIRLIFT,
              slotIndex: vipSlotIdx,
              isOnBelt: false,
              startX: v.x,
              startY: v.y,
              targetX: v.x,
              targetY: v.y,
              animProgress: 0,
              isMystery: false,
              bumpOffset: 0,
              bumpMaxDist: 0,
              shakePhase: 0,
              bumpDirX: 0,
              bumpDirY: 0,
              hitWobbleTiltDeg: 0,
              hitDelayRemaining: 0,
              isHitWobble: false,
              flashRedTimer: 0,
              rotateAnimFromAngleDeg: undefined,
              rotateAnimElapsed: 0,
              rotateAnimDuration: 0,
            }
          : v
      );
      if (!tapped.isRotate) this.rotateFlipEligibleVehicles(updatedVehicles);
      const nextParticles = [...state.particles];
      if (this.revealClearMysteryVehicles(updatedVehicles, nextParticles, state.gridCols, state.gridRows, state.isOrthographicLot, state.tunnels)) {
        soundEngine.playUnlock();
      }
      const nextVip = Math.max(0, this.progress.vipBoosters - 1);
      this.progress = { ...this.progress, vipBoosters: nextVip };
      savePlayerProgress(this.progress);
      soundEngine.startHelicopterSound();
      this.statusBannerTimer = 0;
      this.updateUi({
        vehicles: updatedVehicles,
        slots: updatedSlots,
        particles: nextParticles,
        vipBoosters: nextVip,
        isVipSelectionActive: false,
        statusBannerText: null,
        vipHelicopter: {
          targetVehicleId: tapped.id,
          phase: VipHeliPhase.APPROACHING_BUS,
          phaseProgress: 0,
          rotorTimerSec: 0,
          busStartX: tapped.x,
          busStartY: tapped.y,
          targetSlotIndex: vipSlotIdx,
        },
      });
      this.hasPlayerActedInCurrentLevel = true;
      this.saveMidLevelProgressIfActive();
      return;
    }

    if (!tapped) return;
    const lotBlockers: VehicleEntity[] = [];
    for (const it of state.vehicles) {
      if (it.stage === VehicleStage.IN_LOT || it.stage === VehicleStage.SPAWNING_FROM_TUNNEL) lotBlockers.push(it);
      else if (it.stage === VehicleStage.INTRO_SLIDING || it.stage === VehicleStage.SHUFFLING) {
        lotBlockers.push({ ...it, x: it.targetX, y: it.targetY });
      }
    }
    const sweep = checkPath(tapped, lotBlockers, state.gridCols, state.gridRows, state.tunnels);
    const freeSlotIndex = state.slots.findIndex((s) => s.unlocked && s.occupantVehicleId === undefined);
    const isStandFull = freeSlotIndex < 0;

    if (!sweep.isClear) {
      const hasFreeSpace = sweep.freeDistance >= 0.04;
      const lungeDist = hasFreeSpace ? sweep.freeDistance : 0.04;
      const totalBumpSec = 0.3;
      const impactTimeSec = hasFreeSpace ? totalBumpSec * 0.48 : 0.02;
      if (hasFreeSpace) {
        window.setTimeout(() => soundEngine.playTakBump(), Math.round(impactTimeSec * 1000));
      } else {
        soundEngine.playTakBump();
      }
      const impactAdvance = lungeDist + getLengthInCells(tapped) * 0.46;
      const impactGx = tapped.x + getEffectiveDx(tapped) * impactAdvance;
      const impactGy = tapped.y + getEffectiveDy(tapped) * impactAdvance;
      const [impactNormX, impactNormY] = isoGridToPlayfieldNorm(
        impactGx,
        impactGy,
        state.gridCols,
        state.gridRows,
        state.isOrthographicLot,
        state.levelNumber,
        this.laneGeometry.widthDp,
        this.laneGeometry.heightDp
      );
      const blockerVehicle = state.vehicles.find((v) => v.id === sweep.blockerId);
      const [blockerNormX, blockerNormY] = blockerVehicle
        ? isoGridToPlayfieldNorm(
            blockerVehicle.x,
            blockerVehicle.y,
            state.gridCols,
            state.gridRows,
            state.isOrthographicLot,
            state.levelNumber,
            this.laneGeometry.widthDp,
            this.laneGeometry.heightDp
          )
        : [impactNormX, impactNormY];
      const [tappedNormX, tappedNormY] = isoGridToPlayfieldNorm(
        tapped.x,
        tapped.y,
        state.gridCols,
        state.gridRows,
        state.isOrthographicLot,
        state.levelNumber,
        this.laneGeometry.widthDp,
        this.laneGeometry.heightDp
      );
      const collisionParticles = [...state.particles];
      const collisionFloats = [...state.floatingTexts];
      this.spawnBlockedBumpEffects(collisionParticles, impactNormX, impactNormY, blockerNormX, blockerNormY, impactTimeSec);
      if (isStandFull) {
        this.spawnBusClickMaxEffect(collisionParticles, collisionFloats, tappedNormX, tappedNormY);
      }
      const updated = state.vehicles.map((v) => {
        if (v.id === tapped.id) {
          return {
            ...v,
            bumpOffset: 0,
            bumpMaxDist: lungeDist,
            shakePhase: 1,
            bumpDurationSec: totalBumpSec,
            bumpDirX: 0,
            bumpDirY: 0,
            hitWobbleTiltDeg: 0,
            hitDelayRemaining: 0,
            isHitWobble: false,
            squashFactor: 1,
          };
        }
        if (v.id === sweep.blockerId && v.stage === VehicleStage.IN_LOT && !(v.shakePhase > 0 && !v.isHitWobble)) {
          return {
            ...v,
            flashRedTimer: 0,
            bumpOffset: 0,
            bumpMaxDist: 0.07,
            shakePhase: 1,
            bumpDurationSec: 0.22,
            bumpDirX: getEffectiveDx(tapped),
            bumpDirY: getEffectiveDy(tapped),
            hitWobbleTiltDeg: 0,
            hitDelayRemaining: impactTimeSec,
            isHitWobble: true,
            squashFactor: 1,
          };
        }
        return v;
      });
      this.updateUi({
        vehicles: updated,
        particles: collisionParticles,
        floatingTexts: collisionFloats,
        bumpsCount: state.bumpsCount + 1,
      });
      return;
    }

    if (isStandFull) {
      soundEngine.playBonk();
      const [nx, ny] = isoGridToPlayfieldNorm(
        tapped.x,
        tapped.y,
        state.gridCols,
        state.gridRows,
        state.isOrthographicLot,
        state.levelNumber,
        this.laneGeometry.widthDp,
        this.laneGeometry.heightDp
      );
      const fullBayParticles = [...state.particles];
      const fullBayFloats = [...state.floatingTexts];
      this.spawnBusClickMaxEffect(fullBayParticles, fullBayFloats, nx, ny);
      const updated = state.vehicles.map((v) =>
        v.id === tapped.id
          ? {
              ...v,
              bumpOffset: 0,
              bumpMaxDist: 0.14,
              shakePhase: 0.9,
              bumpDurationSec: 0.24,
              bumpDirX: 0,
              bumpDirY: 0,
              hitWobbleTiltDeg: 0,
              hitDelayRemaining: 0,
              isHitWobble: false,
            }
          : v
      );
      this.updateUi({ vehicles: updated, particles: fullBayParticles, floatingTexts: fullBayFloats });
      return;
    }

    soundEngine.playBusTap();
    const updatedSlots = [...state.slots];
    updatedSlots[freeSlotIndex] = { ...updatedSlots[freeSlotIndex], occupantVehicleId: tapped.id };
    const assignedExitOrder = this.nextExitOrder++;
    const updatedVehicles = state.vehicles.map((v) =>
      v.id === tapped.id
        ? {
            ...v,
            stage: VehicleStage.DRIVING_TO_SLOT,
            slotIndex: freeSlotIndex,
            isOnBelt: false,
            startX: v.x,
            startY: v.y,
            targetX: v.x,
            targetY: v.y,
            animProgress: 0,
            exitOrder: assignedExitOrder,
            isMystery: false,
            bumpOffset: 0,
            bumpMaxDist: 0,
            shakePhase: 0,
            bumpDirX: 0,
            bumpDirY: 0,
            hitWobbleTiltDeg: 0,
            hitDelayRemaining: 0,
            isHitWobble: false,
            squashFactor: 1,
            rotateAnimFromAngleDeg: undefined,
            rotateAnimElapsed: 0,
            rotateAnimDuration: 0,
          }
        : v
    );
    if (!tapped.isRotate) this.rotateFlipEligibleVehicles(updatedVehicles);
    const newParticles = [...state.particles];
    const [normX, normY] = isoGridToPlayfieldNorm(
      tapped.x,
      tapped.y,
      state.gridCols,
      state.gridRows,
      state.isOrthographicLot,
      state.levelNumber,
      this.laneGeometry.widthDp,
      this.laneGeometry.heightDp
    );
    for (let k = 0; k < 6; k++) {
      newParticles.push({
        id: this.nextEntityId++,
        x: normX,
        y: normY,
        vx: (Math.random() - 0.5) * 0.25,
        vy: (Math.random() - 0.5) * 0.25,
        color: '#E5ECF5',
        sizeDp: 7,
        life: 0.4,
        maxLife: 0.4,
      });
    }
    if (this.revealClearMysteryVehicles(updatedVehicles, newParticles, state.gridCols, state.gridRows, state.isOrthographicLot, state.tunnels)) {
      soundEngine.playUnlock();
    }
    this.updateUi({ vehicles: updatedVehicles, slots: updatedSlots, particles: newParticles });
    this.hasPlayerActedInCurrentLevel = true;
    this.saveMidLevelProgressIfActive();
  }

  onSlotTapped(slotIndex: number): void {
    const state = this.uiState;
    if (state.outcome !== GameOutcome.PLAYING) return;
    const slot = state.slots[slotIndex];
    if (!slot || slot.unlocked || slot.kind === SlotKind.VIP) return;
    soundEngine.playClick();
    if (slot.kind === SlotKind.LOCKED) {
      this.updateUi({ activeSlotUnlockIndex: slotIndex, shopNotice: null });
    }
  }

  confirmUnlockSlot(slotIndex: number): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    const updatedSlots = this.uiState.slots.map((s, idx) => (idx === slotIndex ? { ...s, unlocked: true } : s));
    this.statusBannerTimer = 0;
    this.updateUi({
      slots: updatedSlots,
      activeSlotUnlockIndex: null,
      shopNotice: null,
      statusBannerText: null,
    });
    this.hasPlayerActedInCurrentLevel = true;
    this.saveMidLevelProgressIfActive();
  }

  private triggerNotEnoughCoinsBanner(): void {
    if (this.notEnoughCoinsTimeout !== null) window.clearTimeout(this.notEnoughCoinsTimeout);
    this.updateUi({
      showNotEnoughCoinsBanner: true,
      notEnoughCoinsEventId: this.uiState.notEnoughCoinsEventId + 1,
      shopNotice: null,
    });
    this.notEnoughCoinsTimeout = window.setTimeout(() => {
      this.notEnoughCoinsTimeout = null;
      this.updateUi({ showNotEnoughCoinsBanner: false });
    }, 1600);
  }

  hasStandingBusesForBoardBooster(state: GameUiState = this.uiState): boolean {
    const streamingIds = new Set(this.activeBoardStreams.map((s) => s.targetVehicleId));
    return state.vehicles.some(
      (v) =>
        v.stage === VehicleStage.PARKED &&
        v.slotIndex >= 0 &&
        v.reservedCount < v.capacity &&
        !streamingIds.has(v.id)
    );
  }

  onBoosterTapped(type: BoosterType): void {
    const state = this.uiState;
    if (state.outcome !== GameOutcome.PLAYING || state.isShuffling) return;
    if (type === BoosterType.BOARD && !this.hasStandingBusesForBoardBooster(state)) return;
    soundEngine.playClick();
    if (state.isVipSelectionActive && type !== BoosterType.VIP_SLOT) {
      this.updateUi({ isVipSelectionActive: false, statusBannerText: null });
    }
    const owned =
      type === BoosterType.BOARD
        ? state.boardBoosters
        : type === BoosterType.REFRESH
        ? state.refreshBoosters
        : state.vipBoosters;

    if (type === BoosterType.BOARD && state.showBoardBoosterHand) this.updateUi({ showBoardBoosterHand: false });
    else if (type === BoosterType.REFRESH && state.showRefreshBoosterHand) this.updateUi({ showRefreshBoosterHand: false });
    else if (type === BoosterType.VIP_SLOT && state.showVipBoosterHand) this.updateUi({ showVipBoosterHand: false });

    if (owned <= 0) {
      this.updateUi({ activeBoosterShop: type, shopNotice: null });
      return;
    }
    this.executeBooster(type);
  }

  buyAndUseBooster(type: BoosterType): void {
    soundEngine.playClick();
    const cost = BOOSTER_META[type].costCoins;
    if (this.progress.coins < cost) {
      soundEngine.playBonk();
      this.triggerNotEnoughCoinsBanner();
      return;
    }
    soundEngine.playDing();
    this.updateProgress({
      coins: Math.max(0, this.progress.coins - cost),
      boardBoosters: this.progress.boardBoosters + (type === BoosterType.BOARD ? 1 : 0),
      refreshBoosters: this.progress.refreshBoosters + (type === BoosterType.REFRESH ? 1 : 0),
      vipBoosters: this.progress.vipBoosters + (type === BoosterType.VIP_SLOT ? 1 : 0),
    });
    this.statusBannerTimer = 0;
    this.updateUi({ activeBoosterShop: null, shopNotice: null, statusBannerText: null });
  }

  claimFreeBooster(type: BoosterType): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    this.updateProgress({
      boardBoosters: this.progress.boardBoosters + (type === BoosterType.BOARD ? 1 : 0),
      refreshBoosters: this.progress.refreshBoosters + (type === BoosterType.REFRESH ? 1 : 0),
      vipBoosters: this.progress.vipBoosters + (type === BoosterType.VIP_SLOT ? 1 : 0),
    });
    this.statusBannerTimer = 0;
    this.updateUi({ activeBoosterShop: null, shopNotice: null, statusBannerText: null });
  }

  private executeBooster(type: BoosterType): void {
    const state = this.uiState;
    if (type === BoosterType.BOARD) {
      const streamingIds = new Set(this.activeBoardStreams.map((s) => s.targetVehicleId));
      const bufferedBuses = state.vehicles
        .filter(
          (v) =>
            v.stage === VehicleStage.PARKED &&
            v.slotIndex >= 0 &&
            v.reservedCount < v.capacity &&
            !streamingIds.has(v.id)
        )
        .sort((a, b) => a.slotIndex - b.slotIndex);
      if (bufferedBuses.length === 0) return;

      const availableByColor = new Map<VehicleColorKey, number>();
      for (const p of state.passengers) {
        availableByColor.set(p.color, (availableByColor.get(p.color) ?? 0) + 1);
      }
      const eligibleTargets: Array<[number, number]> = [];
      for (const cand of bufferedBuses) {
        const avail = availableByColor.get(cand.color) ?? 0;
        const needed = Math.max(0, cand.capacity - cand.reservedCount);
        if (avail > 0 && needed > 0) {
          eligibleTargets.push([cand.id, needed]);
          availableByColor.set(cand.color, Math.max(0, avail - Math.min(avail, needed)));
        }
      }
      if (eligibleTargets.length === 0) {
        this.statusBannerTimer = 1.5;
        this.updateUi({ statusBannerText: 'No matching passengers left on track!' });
        return;
      }

      const workingVehicles = [...state.vehicles];
      const workingSlots = [...state.slots];
      eligibleTargets.forEach(([targetId, needed], idx) => {
        const vIdx = workingVehicles.findIndex((v) => v.id === targetId);
        if (vIdx < 0) return;
        const bus = {
          ...workingVehicles[vIdx],
          stage: VehicleStage.PARKED,
          animProgress: 1,
          roofOpenProgress: 1,
          bounceTimer: 0.24,
        };
        workingVehicles[vIdx] = bus;
        if (bus.slotIndex >= 0 && bus.slotIndex < workingSlots.length && workingSlots[bus.slotIndex].occupantVehicleId !== bus.id) {
          workingSlots[bus.slotIndex] = { ...workingSlots[bus.slotIndex], unlocked: true, occupantVehicleId: bus.id };
        }
        this.activeBoardStreams.push({
          targetVehicleId: bus.id,
          targetSlotIndex: bus.slotIndex,
          color: bus.color,
          remainingToLaunch: needed,
          cooldownSec: idx * 0.04,
          centerRingOnly: false,
        });
      });

      soundEngine.playUnlock();
      const nextBoard = Math.max(0, this.progress.boardBoosters - 1);
      this.updateProgress({ boardBoosters: nextBoard });
      this.updateUi({ vehicles: workingVehicles, slots: workingSlots });
      this.hasPlayerActedInCurrentLevel = true;
      this.saveMidLevelProgressIfActive();
    } else if (type === BoosterType.REFRESH) {
      const inLotColored = state.vehicles.filter(
        (v) => (v.stage === VehicleStage.IN_LOT || v.stage === VehicleStage.INTRO_SLIDING) && !v.isMystery
      );
      if (inLotColored.length < 2) {
        soundEngine.playBonk();
        this.statusBannerTimer = 1.5;
        this.updateUi({ statusBannerText: 'No colored buses left to shuffle!' });
        return;
      }
      const colorMapping = computeColorShuffleMapping(state.vehicles);
      if (colorMapping.size === 0) {
        soundEngine.playBonk();
        this.statusBannerTimer = 1.5;
        this.updateUi({ statusBannerText: 'All available bus colors match!' });
        return;
      }
      const particles = [...state.particles];
      const updatedVehicles = state.vehicles.map((v) => {
        const newColor = colorMapping.get(v.id);
        if (!newColor) return v;
        const [nx, ny] = isoGridToPlayfieldNorm(
          v.x,
          v.y,
          state.gridCols,
          state.gridRows,
          state.isOrthographicLot,
          state.levelNumber,
          this.laneGeometry.widthDp,
          this.laneGeometry.heightDp
        );
        this.spawnVehicleColorSparkles(particles, nx, ny, colorMapping.size);
        return {
          ...v,
          color: newColor,
          colorShuffleFlashTimer: COLOR_SHUFFLE_FLASH_DURATION,
          colorShufflePrevColor: v.color,
        };
      });
      soundEngine.playUnlock();
      const nextRefresh = Math.max(0, this.progress.refreshBoosters - 1);
      this.updateProgress({ refreshBoosters: nextRefresh });
      this.updateUi({
        vehicles: updatedVehicles,
        particles,
        isShuffling: true,
        tutorialVehicleId: null,
      });
      this.hasPlayerActedInCurrentLevel = true;
      this.saveMidLevelProgressIfActive();
    } else if (type === BoosterType.VIP_SLOT) {
      if (state.isVipSelectionActive) {
        this.statusBannerTimer = 0;
        this.updateUi({ isVipSelectionActive: false, statusBannerText: null });
        return;
      }
      if (state.vipHelicopter) {
        soundEngine.playBonk();
        this.statusBannerTimer = 1.4;
        this.updateUi({ statusBannerText: 'VIP Helicopter is already in flight!' });
        return;
      }
      const vipSlot = state.slots.find((s) => s.kind === SlotKind.VIP);
      if (vipSlot && vipSlot.occupantVehicleId !== undefined) {
        soundEngine.playBonk();
        this.statusBannerTimer = 1.5;
        this.updateUi({ statusBannerText: 'VIP stand is occupied!' });
        return;
      }
      if (!state.vehicles.some((v) => v.stage === VehicleStage.IN_LOT)) {
        soundEngine.playBonk();
        this.statusBannerTimer = 1.5;
        this.updateUi({ statusBannerText: 'No buses left in the parking lot!' });
        return;
      }
      this.statusBannerTimer = 0;
      this.updateUi({ isVipSelectionActive: true, statusBannerText: null });
    }
  }

  private rotateFlipEligibleVehicles(vehicles: VehicleEntity[]): void {
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.stage === VehicleStage.IN_LOT && !v.isOnBelt && v.isRotate) {
        const curVisual = getCurrentVisualAngleDeg(v);
        const flippedCustom =
          v.customAngleDeg !== undefined ? (((v.customAngleDeg + 180) % 360) + 360) % 360 : undefined;
        vehicles[i] = {
          ...v,
          direction: oppositeDirection(v.direction),
          customAngleDeg: flippedCustom,
          rotateAnimFromAngleDeg: curVisual,
          rotateAnimElapsed: 0,
          rotateAnimDuration: 0.26,
        };
      }
    }
  }

  private revealClearMysteryVehicles(
    vehicles: VehicleEntity[],
    particles: Particle[],
    gridCols: number,
    gridRows: number,
    isOrthographicLot: boolean,
    tunnels: TunnelState[]
  ): boolean {
    const blockers: VehicleEntity[] = [];
    for (const it of vehicles) {
      if (it.stage === VehicleStage.IN_LOT || it.stage === VehicleStage.SPAWNING_FROM_TUNNEL) blockers.push(it);
      else if (it.stage === VehicleStage.INTRO_SLIDING || it.stage === VehicleStage.SHUFFLING) {
        blockers.push({ ...it, x: it.targetX, y: it.targetY });
      }
    }
    let anyRevealed = false;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.stage !== VehicleStage.IN_LOT || !v.isMystery) continue;
      if (checkPath(v, blockers, gridCols, gridRows, tunnels).isClear) {
        vehicles[i] = { ...v, isMystery: false, bounceTimer: 0.28 };
        anyRevealed = true;
        const [nx, ny] = isoGridToPlayfieldNorm(
          v.x,
          v.y,
          gridCols,
          gridRows,
          isOrthographicLot,
          this.uiState.levelNumber,
          this.laneGeometry.widthDp,
          this.laneGeometry.heightDp
        );
        for (let k = 0; k < 10; k++) {
          const angle = (k / 10) * Math.PI * 2 + Math.random() * 0.35;
          const speed = 0.12 + Math.random() * 0.16;
          particles.push({
            id: this.nextEntityId++,
            x: nx,
            y: ny,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 0.05,
            color: k % 2 === 0 ? GOLD_COIN : '#FFFFFF',
            sizeDp: 5.5 + Math.random() * 3,
            life: 0.38,
            maxLife: 0.38,
            isSpark: true,
          });
        }
      }
    }
    return anyRevealed;
  }

  reviveFreeOnLose(): void {
    this.performReviveOnLose(0);
  }

  reviveOnLose(): void {
    this.performReviveOnLose(2000);
  }

  private performReviveOnLose(costCoins: number): void {
    soundEngine.playClick();
    const state = this.uiState;
    if (costCoins > 0 && state.coins < costCoins) {
      soundEngine.playBonk();
      this.triggerNotEnoughCoinsBanner();
      return;
    }
    soundEngine.playDing();
    if (costCoins > 0) {
      this.updateProgress({ coins: Math.max(0, this.progress.coins - costCoins) });
    }
    const lockedIdx = state.slots.findIndex((s) => s.kind === SlotKind.LOCKED && !s.unlocked);
    const updatedSlots =
      lockedIdx >= 0
        ? (soundEngine.playLockOpen(),
          state.slots.map((s, idx) => (idx === lockedIdx ? { ...s, unlocked: true } : s)))
        : state.slots;
    const isWinter = state.levelNumber >= 11;
    const updatedParticles = [...state.particles];
    if (lockedIdx >= 0) {
      const slotX = slotNormalizedX(lockedIdx, updatedSlots.length, isWinter);
      this.spawnConfettiBurst(updatedParticles, slotX, 0.352, 14);
    }
    const parkedBuses = state.vehicles
      .filter((v) => v.stage === VehicleStage.PARKED && v.reservedCount < v.capacity)
      .sort((a, b) => a.slotIndex - b.slotIndex);
    const updatedVehicles = state.vehicles.map((v) =>
      v.stage === VehicleStage.PARKED && v.reservedCount < v.capacity
        ? { ...v, roofOpenProgress: 1, bounceTimer: 0.22 }
        : v
    );
    parkedBuses.forEach((bus, idx) => {
      const needed = Math.max(0, bus.capacity - bus.reservedCount);
      if (needed > 0 && !this.activeBoardStreams.some((s) => s.targetVehicleId === bus.id)) {
        this.activeBoardStreams.push({
          targetVehicleId: bus.id,
          targetSlotIndex: bus.slotIndex,
          color: bus.color,
          remainingToLaunch: needed,
          cooldownSec: idx * 0.04,
          centerRingOnly: false,
        });
      }
    });
    this.loseGraceTimer = 0;
    this.updateUi({
      slots: updatedSlots,
      vehicles: updatedVehicles,
      particles: updatedParticles,
      outcome: GameOutcome.PLAYING,
      usedRevive: true,
      shopNotice: null,
    });
    this.hasPlayerActedInCurrentLevel = true;
    this.saveMidLevelProgressIfActive();
  }

  pauseGame(): void {
    soundEngine.playPauseClick();
    soundEngine.stopHelicopterSound();
    if (this.uiState.outcome === GameOutcome.PLAYING) {
      this.updateUi({ outcome: GameOutcome.PAUSED, isSpeedBoosted: false });
    }
    this.saveMidLevelProgressIfActive();
  }

  resumeGame(): void {
    soundEngine.playClick();
    if (this.uiState.outcome === GameOutcome.PAUSED) {
      this.updateUi({ outcome: GameOutcome.PLAYING });
      if (this.uiState.vipHelicopter) {
        soundEngine.startHelicopterSound();
      }
    }
  }

  restartLevel(): void {
    soundEngine.playClick();
    this.startLevel(this.uiState.levelNumber, true);
  }

  nextLevel(): void {
    soundEngine.playClick();
    const state = this.uiState;
    if (state.levelNumber === 1 && state.outcome === GameOutcome.WON && !state.showBoardUnlockedPopup) {
      this.updateUi({ showBoardUnlockedPopup: true });
    } else if (state.levelNumber === 2 && state.outcome === GameOutcome.WON && !state.showRefreshUnlockedPopup) {
      this.updateUi({ showRefreshUnlockedPopup: true });
    } else if (state.levelNumber === 3 && state.outcome === GameOutcome.WON && !state.showMysteryTruckUnlockedPopup) {
      this.updateUi({ showMysteryTruckUnlockedPopup: true });
    } else if (state.levelNumber === 4 && state.outcome === GameOutcome.WON && !state.showRemoveUnlockedPopup) {
      this.updateUi({ showRemoveUnlockedPopup: true });
    } else if (state.levelNumber === 8 && state.outcome === GameOutcome.WON && !state.showTunnelUnlockedPopup) {
      this.updateUi({ showTunnelUnlockedPopup: true });
    } else if (state.levelNumber === 10 && state.outcome === GameOutcome.WON && !state.showNewSceneUnlockedPopup) {
      this.updateUi({ showNewSceneUnlockedPopup: true });
    } else if (state.levelNumber === 20 && state.outcome === GameOutcome.WON && !state.showDesertSceneUnlockedPopup) {
      this.updateUi({ showDesertSceneUnlockedPopup: true });
    } else if (state.levelNumber === 21 && state.outcome === GameOutcome.WON && !state.showConveyorUnlockedPopup) {
      this.updateUi({ showConveyorUnlockedPopup: true });
    } else {
      this.startLevel(state.levelNumber + 1);
    }
  }

  confirmTunnelUnlockedAndStartNextLevel(): void {
    soundEngine.playClick();
    soundEngine.playLockOpen();
    this.startLevel(Math.max(9, this.uiState.levelNumber + 1));
  }

  confirmNewSceneUnlockedAndStartNextLevel(): void {
    soundEngine.playClick();
    soundEngine.playLockOpen();
    this.startLevel(Math.max(11, this.uiState.levelNumber + 1));
  }

  confirmDesertSceneUnlockedAndStartNextLevel(): void {
    soundEngine.playClick();
    soundEngine.playLockOpen();
    this.startLevel(Math.max(21, this.uiState.levelNumber + 1));
  }

  confirmConveyorUnlockedAndStartNextLevel(): void {
    soundEngine.playClick();
    soundEngine.playLockOpen();
    this.startLevel(Math.max(22, this.uiState.levelNumber + 1));
  }

  confirmRemoveUnlockedAndStartNextLevel(): void {
    soundEngine.playClick();
    soundEngine.playLockOpen();
    const granted = Math.max(1, this.progress.vipBoosters);
    this.updateProgress({ vipBoosters: granted });
    this.startLevel(Math.max(5, this.uiState.levelNumber + 1));
    this.updateUi({ showVipBoosterHand: true });
  }

  confirmMysteryTruckUnlockedAndStartNextLevel(): void {
    soundEngine.playClick();
    soundEngine.playLockOpen();
    this.startLevel(Math.max(4, this.uiState.levelNumber + 1));
  }

  confirmRefreshUnlockedAndStartNextLevel(): void {
    soundEngine.playClick();
    soundEngine.playLockOpen();
    const granted = Math.max(1, this.progress.refreshBoosters);
    this.updateProgress({ refreshBoosters: granted });
    this.startLevel(Math.max(3, this.uiState.levelNumber + 1));
    this.updateUi({ showRefreshBoosterHand: true });
  }

  confirmBoardUnlockedAndStartNextLevel(): void {
    soundEngine.playClick();
    soundEngine.playLockOpen();
    const granted = Math.max(1, this.progress.boardBoosters);
    this.updateProgress({ boardBoosters: granted });
    this.startLevel(Math.max(2, this.uiState.levelNumber + 1));

    const state = this.uiState;
    const freeSlotIdx = state.slots.findIndex((s) => s.unlocked && s.occupantVehicleId === undefined);
    const lotVehicles = state.vehicles.filter((v) => v.stage === VehicleStage.IN_LOT);
    const ringCounts = new Map<VehicleColorKey, number>();
    const trackColors = new Set<VehicleColorKey>();
    for (const p of state.passengers) {
      trackColors.add(p.color);
      if (p.segment === ConveyorSegment.RING) {
        ringCounts.set(p.color, (ringCounts.get(p.color) ?? 0) + 1);
      }
    }
    const chosenBus =
      freeSlotIdx >= 0
        ? lotVehicles.find(
            (v) =>
              v.capacity === 24 &&
              (ringCounts.get(v.color) ?? 0) >= 24 &&
              checkPath(v, lotVehicles, state.gridCols, state.gridRows, state.tunnels).isClear
          ) ??
          lotVehicles.find((v) => v.capacity === 24 && (ringCounts.get(v.color) ?? 0) >= 24) ??
          lotVehicles.find(
            (v) =>
              v.capacity === 24 &&
              ringCounts.has(v.color) &&
              checkPath(v, lotVehicles, state.gridCols, state.gridRows, state.tunnels).isClear
          ) ??
          lotVehicles.find((v) => v.capacity === 24 && ringCounts.has(v.color)) ??
          lotVehicles.find(
            (v) =>
              ringCounts.has(v.color) &&
              checkPath(v, lotVehicles, state.gridCols, state.gridRows, state.tunnels).isClear
          ) ??
          lotVehicles.find(
            (v) =>
              trackColors.has(v.color) &&
              checkPath(v, lotVehicles, state.gridCols, state.gridRows, state.tunnels).isClear
          ) ??
          lotVehicles.find((v) => ringCounts.has(v.color))
        : undefined;

    if (freeSlotIdx >= 0 && chosenBus) {
      const updatedSlots = state.slots.map((s, idx) =>
        idx === freeSlotIdx ? { ...s, occupantVehicleId: chosenBus.id } : s
      );
      const updatedVehicles = state.vehicles.map((v) =>
        v.id === chosenBus.id
          ? {
              ...v,
              stage: VehicleStage.PARKED,
              slotIndex: freeSlotIdx,
              animProgress: 1,
              roofOpenProgress: 1,
              boardedCount: 0,
              reservedCount: 0,
            }
          : v
      );
      this.updateUi({ vehicles: updatedVehicles, slots: updatedSlots, showBoardBoosterHand: true });
    } else {
      this.updateUi({ showBoardBoosterHand: true });
    }
  }

  toggleHelp(show: boolean): void {
    soundEngine.playClick();
    this.updateUi({ showHelpDialog: show });
  }

  toggleMainShop(show: boolean): void {
    soundEngine.playClick();
    this.updateUi({ showMainShopDialog: show, shopNotice: null });
  }

  dismissBoosterShop(): void {
    soundEngine.playClick();
    this.updateUi({ activeBoosterShop: null, shopNotice: null });
  }

  dismissSlotUnlock(): void {
    soundEngine.playClick();
    this.updateUi({ activeSlotUnlockIndex: null, shopNotice: null });
  }

  toggleSound(enabled: boolean): void {
    if (enabled) {
      soundEngine.soundEnabled = true;
      soundEngine.playClick();
    } else {
      soundEngine.playClick();
      soundEngine.stopHelicopterSound();
      soundEngine.soundEnabled = false;
    }
    this.updateProgress({ soundEnabled: enabled });
  }

  toggleVibration(enabled: boolean): void {
    soundEngine.vibrationEnabled = enabled;
    soundEngine.playClick();
    this.updateProgress({ vibrationEnabled: enabled });
  }

  toggleCloudSave(enabled: boolean): void {
    soundEngine.playClick();
    this.updateProgress({ cloudSaveEnabled: enabled });
  }

  cycleLanguage(): void {
    soundEngine.playClick();
    this.updateProgress({ languageLabel: this.progress.languageLabel === 'English' ? 'اردو' : 'English' });
  }

  setPassengerSizeScale(scale: number): void {
    const clamped = clamp(scale, 0.65, 1.5);
    this.laneGeometry = new LaneGeometry(
      this.laneGeometry.widthDp,
      this.laneGeometry.heightDp,
      clamped,
      this.laneGeometry.trackShape
    );
    this.updateProgress({ passengerSizeScale: clamped });
  }

  setPassengerHeadScale(scale: number): void {
    this.updateProgress({ passengerHeadScale: clamp(scale, 0.65, 1.65) });
  }

  setPassengerWidthScale(scale: number): void {
    this.updateProgress({ passengerWidthScale: clamp(scale, 0.65, 1.65) });
  }

  setPassengerHeightScale(scale: number): void {
    this.updateProgress({ passengerHeightScale: clamp(scale, 0.65, 1.65) });
  }

  resetPassengerTuning(): void {
    this.laneGeometry = new LaneGeometry(
      this.laneGeometry.widthDp,
      this.laneGeometry.heightDp,
      1.0,
      this.laneGeometry.trackShape
    );
    this.updateProgress({
      passengerSizeScale: 1.0,
      passengerHeadScale: 1.0,
      passengerWidthScale: 1.0,
      passengerHeightScale: 1.0,
    });
  }

  claimStarterPack(): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    if (!this.progress.starterPackClaimed) {
      this.updateProgress({
        starterPackClaimed: true,
        coins: this.progress.coins + 1000,
        boardBoosters: this.progress.boardBoosters + 2,
        refreshBoosters: this.progress.refreshBoosters + 2,
        vipBoosters: this.progress.vipBoosters + 2,
      });
    }
    this.updateUi({ shopNotice: 'Starter Pack claimed! +1000 coins & x2 boosters' });
  }

  claimNoAdsPack(): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    if (!this.progress.noAdsUnlocked) {
      this.updateProgress({
        noAdsUnlocked: true,
        coins: this.progress.coins + 1000,
        boardBoosters: this.progress.boardBoosters + 1,
        refreshBoosters: this.progress.refreshBoosters + 1,
        vipBoosters: this.progress.vipBoosters + 1,
      });
    }
    this.updateUi({ shopNotice: 'No Ads Pack claimed! +1000 coins & x1 boosters' });
  }

  claimSmallPack(): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    this.updateProgress({
      coins: this.progress.coins + 5000,
      boardBoosters: this.progress.boardBoosters + 1,
      refreshBoosters: this.progress.refreshBoosters + 1,
      vipBoosters: this.progress.vipBoosters + 1,
    });
    this.updateUi({ shopNotice: 'Small Pack added! +5000 coins & x1 boosters' });
  }

  addBonusCoins(amount: number): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    this.updateProgress({ coins: Math.max(0, this.progress.coins + amount) });
    this.updateUi({ shopNotice: `+${amount} coins added!` });
  }

  buyBoosterFromShop(type: BoosterType): void {
    soundEngine.playClick();
    const cost = BOOSTER_META[type].costCoins;
    if (this.progress.coins < cost) {
      soundEngine.playBonk();
      this.triggerNotEnoughCoinsBanner();
      return;
    }
    soundEngine.playDing();
    this.updateProgress({
      coins: Math.max(0, this.progress.coins - cost),
      boardBoosters: this.progress.boardBoosters + (type === BoosterType.BOARD ? 1 : 0),
      refreshBoosters: this.progress.refreshBoosters + (type === BoosterType.REFRESH ? 1 : 0),
      vipBoosters: this.progress.vipBoosters + (type === BoosterType.VIP_SLOT ? 1 : 0),
    });
    this.updateUi({ shopNotice: null });
  }

  claimFreeRewardTopBonus(): boolean {
    soundEngine.playClick();
    const now = Date.now();
    if (now < this.progress.freeRewardTopReadyAtMs) return false;
    this.updateProgress({
      coins: this.progress.coins + 100,
      freeRewardTopReadyAtMs: now + 3_600_000,
    });
    soundEngine.playCoinRewardBurst();
    return true;
  }

  claimFreeRewardAdSlot(slotIndex: number): boolean {
    const amounts = [200, 300, 400, 500];
    if (slotIndex < 0 || slotIndex >= amounts.length) return false;
    soundEngine.playClick();
    const now = Date.now();
    let count = clamp(this.progress.freeRewardAdsCollectedCount, 0, 4);
    let resetUntil = Math.max(0, this.progress.freeRewardAdsResetUntilMs);
    if (resetUntil > 0 && now >= resetUntil) {
      count = 0;
      resetUntil = 0;
    }
    if (slotIndex !== count || count > 3) return false;
    const nextReset = resetUntil <= now ? now + 12 * 3_600_000 : resetUntil;
    this.updateProgress({
      coins: this.progress.coins + amounts[slotIndex],
      freeRewardAdsCollectedCount: count + 1,
      freeRewardAdsResetUntilMs: nextReset,
    });
    soundEngine.playCoinRewardBurst();
    return true;
  }

  resetFreeRewardAdsIfExpired(): void {
    const now = Date.now();
    const resetUntil = Math.max(0, this.progress.freeRewardAdsResetUntilMs);
    const count = clamp(this.progress.freeRewardAdsCollectedCount, 0, 4);
    if ((resetUntil > 0 && now >= resetUntil) || (resetUntil === 0 && count !== 0)) {
      this.updateProgress({ freeRewardAdsCollectedCount: 0, freeRewardAdsResetUntilMs: 0 });
    }
  }

  startSavedLevelIfNeeded(): boolean {
    if (this.hasStartedAnyLevel) return this.hasPlayerActedInCurrentLevel;
    const snap = loadActiveLevelSnapshot();
    if (snap) {
      this.restoreFromSnapshot(snap);
      prewarmLevelAssets(getLevel(snap.levelNumber));
      return true;
    }
    this.startLevel(this.progress.currentLevel, false);
    return false;
  }

  prewarmUpcomingLevel(levelNumber: number): void {
    prewarmLevelAssets(getLevel(Math.max(1, levelNumber)));
  }

  onNavigateHomeFromGame(): void {
    const currentLvl = Math.max(1, this.uiState.levelNumber);
    if (this.progress.currentLevel !== currentLvl) {
      this.updateProgress({ currentLevel: currentLvl });
    }
    this.saveMidLevelProgressIfActive();
    if (this.uiState.outcome === GameOutcome.PAUSED) {
      this.updateUi({ outcome: GameOutcome.PLAYING, isSpeedBoosted: false });
    } else {
      this.updateUi({ isSpeedBoosted: false });
    }
    soundEngine.stopHelicopterSound();
  }

  jumpToLevel(levelNumber: number, playClickSound = true): void {
    if (playClickSound) soundEngine.playClick();
    this.transitionToLevel(levelNumber, { isJump: true });
  }

  claimWinBonusAndNext(bonusCoins = 400): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    this.updateProgress({ coins: this.progress.coins + bonusCoins });
    this.nextLevel();
  }

  unlockNoAds(): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    this.updateProgress({ noAdsUnlocked: true });
    this.updateUi({ shopNotice: 'No Ads activated!' });
  }

  claimSpecialPack(): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    this.updateProgress({
      coins: this.progress.coins + 10000,
      boardBoosters: this.progress.boardBoosters + 2,
      refreshBoosters: this.progress.refreshBoosters + 2,
      vipBoosters: this.progress.vipBoosters + 2,
    });
    this.updateUi({ shopNotice: 'Special Pack added! +10000 coins & x2 boosters' });
  }

  claimLargePack(): void {
    soundEngine.playClick();
    soundEngine.playUnlock();
    this.updateProgress({
      coins: this.progress.coins + 25000,
      boardBoosters: this.progress.boardBoosters + 4,
      refreshBoosters: this.progress.refreshBoosters + 4,
      vipBoosters: this.progress.vipBoosters + 4,
    });
    this.updateUi({ shopNotice: 'Large Pack added! +25000 coins & x4 boosters' });
  }

  dismissShopNotice(): void {
    this.updateUi({ shopNotice: null });
  }

  resetProgressToLevel1(): void {
    soundEngine.playClick();
    this.clearMidLevelProgress();
    this.updateProgress({ currentLevel: 1 });
  }

  resetAllProgress(): void {
    soundEngine.playClick();
    this.clearMidLevelProgress();
    this.updateProgress({
      currentLevel: 1,
      highestLevelUnlocked: 1,
      coins: 160,
      boardBoosters: 0,
      refreshBoosters: 0,
      vipBoosters: 0,
      noAdsUnlocked: false,
      starterPackClaimed: false,
      freeRewardTopReadyAtMs: 0,
      freeRewardAdsCollectedCount: 0,
      freeRewardAdsResetUntilMs: 0,
    });
    this.startLevel(1, true);
  }

  private advanceBumpAnimation(v: VehicleEntity, dt: number): VehicleEntity {
    const duration = Math.max(0.05, v.bumpDurationSec);
    const nextPhase = Math.max(0, v.shakePhase - dt / duration);
    if (nextPhase <= 0) {
      return {
        ...v,
        shakePhase: 0,
        bumpOffset: 0,
        bumpMaxDist: 0,
        bumpDirX: 0,
        bumpDirY: 0,
        hitWobbleTiltDeg: 0,
        hitDelayRemaining: 0,
        isHitWobble: false,
        squashFactor: 1,
      };
    }
    if (v.isHitWobble) {
      const wobbleP = clamp(1 - nextPhase, 0, 1);
      const shift = Math.sin(wobbleP * Math.PI) * v.bumpMaxDist;
      const tilt = Math.sin(wobbleP * Math.PI * 2) * (1 - wobbleP) * 4.5;
      return { ...v, shakePhase: nextPhase, bumpOffset: shift, hitWobbleTiltDeg: tilt, squashFactor: 1 };
    }
    const progress = clamp(1 - nextPhase, 0, 1);
    const forwardFrac = 0.48;
    const lunge =
      progress < forwardFrac
        ? (() => {
            const f = clamp(progress / forwardFrac, 0, 1);
            return f * f * (3 - 2 * f);
          })()
        : (() => {
            const r = clamp((progress - forwardFrac) / (1 - forwardFrac), 0, 1);
            return 1 - r * r * (3 - 2 * r);
          })();
    const targetDist = v.bumpMaxDist > 0 ? v.bumpMaxDist : v.bumpOffset;
    return { ...v, shakePhase: nextPhase, bumpOffset: targetDist * lunge, hitWobbleTiltDeg: 0, squashFactor: 1 };
  }

  private spawnBusClickMaxEffect(
    particles: Particle[],
    floats: FloatingText[],
    nx: number,
    ny: number
  ): void {
    floats.push({
      id: this.nextEntityId++,
      x: nx,
      y: ny - 0.02,
      text: 'MAX!',
      color: '#FF4655',
      life: 0.72,
      maxLife: 0.72,
    });
    particles.push({
      id: this.nextEntityId++,
      x: nx,
      y: ny,
      vx: 0,
      vy: 0,
      color: '#FF7066',
      sizeDp: 20,
      life: 0.24,
      maxLife: 0.24,
      isExpandingRing: true,
    });
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + 0.35;
      const speed = 0.075 + Math.random() * 0.045;
      particles.push({
        id: this.nextEntityId++,
        x: nx,
        y: ny,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.025,
        color: '#FFE14D',
        sizeDp: 5 + Math.random() * 1.4,
        life: 0.36,
        maxLife: 0.36,
        isYellowStar: true,
        rotationDeg: Math.random() * 45,
      });
    }
  }

  private spawnBlockedBumpEffects(
    list: Particle[],
    impactNx: number,
    impactNy: number,
    hitBusNx: number,
    hitBusNy: number,
    delaySec: number
  ): void {
    list.push({
      id: this.nextEntityId++,
      x: impactNx,
      y: impactNy,
      vx: 0,
      vy: 0,
      color: '#FFFFFF',
      sizeDp: 22,
      life: 0.15,
      maxLife: 0.15,
      delaySec,
      isStarburstFlash: true,
      rotationDeg: Math.random() * 30,
    });
    list.push({
      id: this.nextEntityId++,
      x: impactNx,
      y: impactNy,
      vx: 0,
      vy: 0,
      color: '#FFFFFF',
      sizeDp: 28,
      life: 0.3,
      maxLife: 0.3,
      delaySec,
      isExpandingRing: true,
    });
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + 0.4 + Math.random() * 0.4;
      const speed = 0.032 + Math.random() * 0.03;
      const puffLife = 0.28 + Math.random() * 0.05;
      list.push({
        id: this.nextEntityId++,
        x: impactNx + (Math.random() - 0.5) * 0.014,
        y: impactNy + (Math.random() - 0.5) * 0.01,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.7 - 0.025,
        color: '#FFFFFF',
        sizeDp: 7.5 + Math.random() * 2.5,
        life: puffLife,
        maxLife: puffLife,
        delaySec,
        isSmokePuff: true,
      });
    }
    const starBaseX = impactNx + (hitBusNx - impactNx) * 0.42;
    const starBaseY = impactNy + (hitBusNy - impactNy) * 0.42;
    for (let i = 0; i < 3; i++) {
      const angle = -Math.PI * 0.85 + i * (Math.PI * 0.35) + (Math.random() - 0.5) * 0.2;
      const speed = 0.08 + Math.random() * 0.04;
      list.push({
        id: this.nextEntityId++,
        x: starBaseX + (Math.random() - 0.5) * 0.016,
        y: starBaseY - 0.008,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.03,
        color: '#FFE14D',
        sizeDp: 5 + Math.random() * 1.2,
        life: 0.4,
        maxLife: 0.4,
        delaySec,
        isYellowStar: true,
        rotationDeg: Math.random() * 45,
      });
    }
  }

  private spawnSmokeCloud(list: Particle[], nx: number, ny: number, count: number): void {
    for (let i = 0; i < count; i++) {
      list.push({
        id: this.nextEntityId++,
        x: nx - Math.random() * 0.04,
        y: ny + (Math.random() - 0.5) * 0.025,
        vx: -0.14 - Math.random() * 0.16,
        vy: -0.06 - Math.random() * 0.08,
        color: i % 2 === 0 ? '#F3F6FA' : '#D6E0EC',
        sizeDp: 12 + Math.random() * 8,
        life: 0.65,
        maxLife: 0.65,
        isConfetti: false,
      });
    }
  }

  private spawnVehicleColorSparkles(list: Particle[], nx: number, ny: number, totalShuffled: number): void {
    const count = totalShuffled <= 16 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.014 + Math.random() * 0.022;
      const life = 0.44 + Math.random() * 0.14;
      list.push({
        id: this.nextEntityId++,
        x: nx + (Math.random() - 0.5) * 0.032,
        y: ny + (Math.random() - 0.5) * 0.02 - 0.004,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.55 - 0.02,
        color: i % 2 === 1 ? '#FFF3B0' : '#FFFFFF',
        sizeDp: 5.8 + Math.random() * 2.6,
        life,
        maxLife: life,
        delaySec: Math.random() * 0.1,
        isTwinkleSparkle: true,
        rotationDeg: Math.random() * 45,
      });
    }
  }

  private spawnConfettiBurst(list: Particle[], nx: number, ny: number, count: number): void {
    const colors = [GOLD_COIN, PLAY_GREEN, '#FF4655', '#16C8E8', '#8E44EC'];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 0.18 + Math.random() * 0.28;
      list.push({
        id: this.nextEntityId++,
        x: nx,
        y: ny,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.18,
        color: colors[i % colors.length],
        sizeDp: 6 + Math.random() * 4,
        life: 0.85,
        maxLife: 0.85,
        isConfetti: true,
      });
    }
  }
}

export const gameEngine = new GameEngine();
