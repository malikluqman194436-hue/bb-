import {
  BUS_COLORS,
  BusBeltSpec,
  DIRECTION_META,
  Direction,
  LevelDefinition,
  TunnelSide,
  TunnelSpec,
  TunnelState,
  VehicleColorKey,
  VehicleEntity,
  VehicleSpec,
  VehicleStage,
  oppositeDirection,
  vehicleLengthForCapacity,
} from './types';
import { boxForVehicle, canClearAll, checkPath, overlaps } from './collision';

const BUSES_PER_LEVEL = 12;
const BUS_CAPACITY = 16;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function makeEntityFromSpec(spec: VehicleSpec | { color: VehicleColorKey; direction: Direction; capacity: number; x: number; y: number; customAngleDeg?: number; isMystery?: boolean; isRotate?: boolean; lengthOverrideCells?: number; widthOverrideCells?: number; isOnBelt?: boolean }, id: number): VehicleEntity {
  return {
    id,
    color: spec.color,
    direction: spec.direction,
    capacity: spec.capacity,
    x: spec.x,
    y: spec.y,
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
    startX: spec.x,
    startY: spec.y,
    targetX: spec.x,
    targetY: spec.y,
    bounceTimer: 0,
    squashFactor: 1,
    roofOpenProgress: 0,
    shuffleStartAngleDeg: 0,
    shuffleMidX: 0,
    shuffleMidY: 0,
    shuffleMidAngleDeg: 0,
    shuffleLiftOffset: 0,
    exitOrder: id,
    customAngleDeg: spec.customAngleDeg,
    isMystery: spec.isMystery ?? false,
    isRotate: spec.isRotate ?? false,
    rotateAnimElapsed: 0,
    rotateAnimDuration: 0,
    lengthOverrideCells: spec.lengthOverrideCells,
    widthOverrideCells: spec.widthOverrideCells,
    isOnBelt: ('isOnBelt' in spec ? spec.isOnBelt : false) ?? false,
    beltLoopPos: 0,
  };
}

class SeededRng {
  private state: number;
  constructor(seed: number) {
    this.state = (seed >>> 0) || 1;
  }
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  nextInt(bound: number): number {
    return Math.floor(this.next() * bound);
  }
  shuffled<T>(arr: readonly T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.nextInt(i + 1);
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }
}

export function getLevel(levelNumber: number): LevelDefinition {
  const safeLevel = Math.max(1, levelNumber);
  switch (safeLevel) {
    case 1: return buildLevel1DiamondClassic();
    case 2: return buildLevel2TrafficJamClassic();
    case 3: return buildLevel3TrafficJamClassic();
    case 4: return buildLevel4MysteryTrafficJamClassic();
    case 5: return buildLevel5MysteryTrafficJamClassic();
    case 6: return buildLevel6MysteryTrafficJamClassic();
    case 7: return buildLevel7TrafficJamClassic();
    case 8: return buildLevel8TrafficJamClassic();
    case 9: return buildLevel9TrafficJamClassic();
    case 10: return buildLevel10TrafficJamClassic();
    case 11: return buildLevel11GaragesClassic();
    case 12: return buildLevel12TrafficJamClassic();
    case 13: return buildLevel13TrafficJamClassic();
    case 14: return buildLevel14TrafficJamClassic();
    case 15: return buildLevel15TrafficJamClassic();
    case 16: return buildLevel16TrafficJamClassic();
    case 17: return buildLevel17TrafficJamClassic();
    case 18: return buildLevel18TrafficJamClassic();
    case 19: return buildLevel19TrafficJamClassic();
    case 20: return buildLevel20TrafficJamClassic();
    case 21: return buildLevel21TrafficJamClassic();
    case 22: return buildLevel22TrafficJamClassic();
    case 23: return buildLevel23TrafficJamClassic();
    case 24: return buildLevel24TrafficJamClassic();
    case 25: return buildLevel25TrafficJamClassic();
    default: return generateTrafficJamLevel(safeLevel);
  }
}

function paletteForLevel(level: number): VehicleColorKey[] {
  const colorCount = clamp(3 + Math.floor((level - 1) / 2), 3, BUS_COLORS.length);
  return BUS_COLORS.slice(0, colorCount);
}

function freeSlotsForLevel(_level: number): number {
  return 4;
}

interface PlacementCandidate {
  col: number;
  row: number;
  dir: Direction;
  cx: number;
  cy: number;
  cells: Array<[number, number]>;
}

function allPlacements(gridCols: number, gridRows: number): PlacementCandidate[] {
  const list: PlacementCandidate[] = [];
  for (let r = 0; r < gridRows - 1; r++) {
    for (let c = 0; c < gridCols; c++) {
      const cells: Array<[number, number]> = [[c, r], [c, r + 1]];
      list.push({ col: c, row: r, dir: Direction.UP, cx: c + 0.5, cy: r + 1.0, cells });
      list.push({ col: c, row: r, dir: Direction.DOWN, cx: c + 0.5, cy: r + 1.0, cells });
    }
  }
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols - 1; c++) {
      const cells: Array<[number, number]> = [[c, r], [c + 1, r]];
      list.push({ col: c, row: r, dir: Direction.LEFT, cx: c + 1.0, cy: r + 0.5, cells });
      list.push({ col: c, row: r, dir: Direction.RIGHT, cx: c + 1.0, cy: r + 0.5, cells });
    }
  }
  return list;
}

function isGreedySolvable(lotVehicles: VehicleEntity[], gridCols: number, gridRows: number): boolean {
  const remaining = [...lotVehicles];
  let safety = remaining.length + 2;
  while (remaining.length > 0 && safety-- > 0) {
    const idx = remaining.findIndex((v) => checkPath(v, remaining, gridCols, gridRows).isClear);
    if (idx < 0) return false;
    remaining.splice(idx, 1);
  }
  return remaining.length === 0;
}

function generateTrafficJamLevel(levelNumber: number): LevelDefinition {
  const palette = paletteForLevel(levelNumber);
  const baseSpeed = 40 + (levelNumber - 1) * 1;
  const freeSlots = freeSlotsForLevel(levelNumber);
  const baseSeed = levelNumber * 104729 + 7919;

  for (let attempt = 0; attempt < 120; attempt++) {
    const rng = new SeededRng(baseSeed + attempt * 977);
    const gridW = attempt < 80 ? 6 : 7;
    const gridH = attempt < 80 ? 6 : 7;
    const allCandidates = allPlacements(gridW, gridH);
    const levelColors = rng.shuffled(Array.from({ length: BUSES_PER_LEVEL }, (_, idx) => palette[idx % palette.length]));
    const occupiedCells = new Set<string>();
    const placedSpecs: VehicleSpec[] = [];
    const placedEntities: VehicleEntity[] = [];
    const placedCellLists: Array<Array<[number, number]>> = [];
    let nextId = 1;

    for (let busIdx = 0; busIdx < BUSES_PER_LEVEL; busIdx++) {
      const color = levelColors[busIdx];
      const busCapacity = busIdx % 3 === 0 ? 40 : busIdx % 3 === 1 ? 24 : 16;
      const samplePool = rng.shuffled(allCandidates).slice(0, 160);
      let bestCand: PlacementCandidate | null = null;
      let bestEntity: VehicleEntity | null = null;
      let bestScore = -2147483648;

      for (const cand of samplePool) {
        if (cand.cells.some(([cx, cy]) => occupiedCells.has(cx + ',' + cy))) continue;
        const entity = makeEntityFromSpec(
          { x: cand.cx, y: cand.cy, color, direction: cand.dir, capacity: busCapacity },
          nextId
        );
        if (!checkPath(entity, placedEntities, gridW, gridH).isClear) continue;
        const candOnly = [entity];
        let blocksCount = 0;
        for (const prev of placedEntities) {
          if (!checkPath(prev, candOnly, gridW, gridH).isClear) blocksCount++;
        }
        const score = blocksCount * 100 + rng.nextInt(15);
        if (score > bestScore) {
          bestScore = score;
          bestCand = cand;
          bestEntity = entity;
        }
      }

      if (!bestCand || !bestEntity) break;
      for (const [cx, cy] of bestCand.cells) occupiedCells.add(cx + ',' + cy);
      placedCellLists.push(bestCand.cells);
      placedEntities.push(bestEntity);
      placedSpecs.push({
        x: bestEntity.x,
        y: bestEntity.y,
        color: bestEntity.color,
        direction: bestEntity.direction,
        capacity: busCapacity,
      });
      nextId++;
    }

    if (placedSpecs.length !== BUSES_PER_LEVEL) continue;
    const allCells = placedCellLists.flat();
    let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
    for (const [c, r] of allCells) {
      if (c < minC) minC = c;
      if (c > maxC) maxC = c;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    }
    const trimmedCols = Math.max(2, maxC - minC + 1);
    const trimmedRows = Math.max(2, maxR - minR + 1);
    const shiftedSpecs = placedSpecs.map((spec) => ({ ...spec, x: spec.x - minC, y: spec.y - minR }));
    const shiftedEntities = placedEntities.map((e) => ({ ...e, x: e.x - minC, y: e.y - minR }));

    if (!isGreedySolvable(shiftedEntities, trimmedCols, trimmedRows)) continue;
    if (!canClearAll(shiftedEntities, trimmedCols, trimmedRows)) continue;

    let blockedAtStart = 0;
    for (const e of shiftedEntities) {
      if (!checkPath(e, shiftedEntities, trimmedCols, trimmedRows).isClear) blockedAtStart++;
    }
    if (blockedAtStart < 4 && attempt < 90) continue;

    return assembleFromSpecs({
      level: levelNumber,
      cols: trimmedCols,
      rows: trimmedRows,
      vehicles: shiftedSpecs,
      conveyorSpeed: baseSpeed,
      freeSlots,
      isTutorial: false,
    });
  }

  return buildSafeFallbackGrid(levelNumber, palette, baseSpeed, freeSlots);
}

function buildSafeFallbackGrid(
  level: number,
  palette: VehicleColorKey[],
  conveyorSpeed: number,
  freeSlots: number
): LevelDefinition {
  const layout: Array<[number, number, Direction]> = [
    [0.5, 1.0, Direction.UP],
    [1.5, 1.0, Direction.UP],
    [2.5, 1.0, Direction.DOWN],
    [3.5, 1.0, Direction.DOWN],
    [4.5, 1.0, Direction.RIGHT],
    [1.0, 2.5, Direction.LEFT],
    [3.0, 2.5, Direction.RIGHT],
    [5.5, 1.0, Direction.UP],
    [1.0, 3.5, Direction.DOWN],
    [4.0, 3.5, Direction.RIGHT],
    [2.5, 3.0, Direction.DOWN],
    [5.5, 3.0, Direction.RIGHT],
  ];
  const specs: VehicleSpec[] = layout.map(([x, y, dir], idx) => ({
    x,
    y,
    color: palette[idx % palette.length],
    direction: dir,
    capacity: BUS_CAPACITY,
  }));
  return assembleFromSpecs({
    level,
    cols: 6,
    rows: 4,
    vehicles: specs,
    conveyorSpeed,
    freeSlots,
    isTutorial: false,
  });
}

interface AssembleOptions {
  level: number;
  cols: number;
  rows: number;
  vehicles: VehicleSpec[];
  conveyorSpeed: number;
  freeSlots?: number;
  isTutorial?: boolean;
  tutorialHint?: string;
  isOrthographicLot?: boolean;
  uprightMysteryGlyph?: boolean;
  chunkSize?: number;
  tunnels?: TunnelSpec[];
  busBelt?: BusBeltSpec;
  customPassengerSequence?: VehicleColorKey[];
}

function assembleFromSpecs(opts: AssembleOptions): LevelDefinition {
  const {
    level,
    cols,
    rows,
    vehicles,
    conveyorSpeed,
    freeSlots = 4,
    isTutorial = false,
    tutorialHint,
    isOrthographicLot = false,
    uprightMysteryGlyph = true,
    chunkSize = 12,
    tunnels = [],
    busBelt,
    customPassengerSequence,
  } = opts;

  let passengerSequence: VehicleColorKey[];
  if (customPassengerSequence !== undefined) {
    passengerSequence = customPassengerSequence;
  } else {
    const exitOrder = computeExitOrder(vehicles, cols, rows);
    const generated: VehicleColorKey[] = [];
    const remainingPerVehicle = exitOrder.map(([c, cap]) => [c, cap] as [VehicleColorKey, number]);
    const windowSize = clamp(freeSlots, 2, 4);
    let cursor = 0;
    while (cursor < remainingPerVehicle.length) {
      const windowEnd = Math.min(cursor + windowSize, remainingPerVehicle.length);
      let anyLeftInWindow = true;
      while (anyLeftInWindow) {
        anyLeftInWindow = false;
        for (let i = cursor; i < windowEnd; i++) {
          const [color, rem] = remainingPerVehicle[i];
          if (rem > 0) {
            anyLeftInWindow = true;
            const chunk = Math.min(chunkSize, rem);
            for (let k = 0; k < chunk; k++) generated.push(color);
            remainingPerVehicle[i] = [color, rem - chunk];
          }
        }
      }
      cursor = windowEnd;
    }
    passengerSequence = generated;
  }

  return {
    levelNumber: level,
    gridCols: cols,
    gridRows: rows,
    vehicles,
    tunnels,
    busBelt,
    passengerSequence,
    conveyorSpeedDpPerSec: conveyorSpeed,
    freeSlots,
    isTutorial,
    tutorialHintText: tutorialHint,
    isOrthographicLot,
    uprightMysteryGlyph,
  };
}

function deductInitialCounts(
  initialPassengers: VehicleColorKey[],
  exitOrder: Array<[VehicleColorKey, number]>,
  remainingCapacityPerVehicle: number[]
): void {
  const initialCounts = new Map<VehicleColorKey, number>();
  for (const c of initialPassengers) {
    initialCounts.set(c, (initialCounts.get(c) ?? 0) + 1);
  }
  for (const [color, needed] of initialCounts.entries()) {
    let remToDeduct = needed;
    for (let i = 0; i < exitOrder.length; i++) {
      if (exitOrder[i][0] === color && remainingCapacityPerVehicle[i] > 0) {
        const take = Math.min(remToDeduct, remainingCapacityPerVehicle[i]);
        remainingCapacityPerVehicle[i] -= take;
        remToDeduct -= take;
        if (remToDeduct === 0) break;
      }
    }
  }
}

function computeExitOrderWithBusBelt(
  vehicles: VehicleSpec[],
  busBelt: BusBeltSpec,
  cols: number,
  rows: number
): Array<[VehicleColorKey, number]> {
  let nextId = 1;
  const upperActive = vehicles.map((v) => makeEntityFromSpec(v, nextId++));
  const beltActive = busBelt.buses.map((spec) =>
    makeEntityFromSpec(
      {
        color: spec.color,
        direction: spec.direction,
        capacity: spec.capacity,
        x: busBelt.trackLeftX,
        y: busBelt.y,
        lengthOverrideCells: spec.lengthOverrideCells,
        widthOverrideCells: spec.widthOverrideCells,
        isOnBelt: true,
      },
      nextId++
    )
  );
  const order: Array<[VehicleColorKey, number]> = [];
  let safety = 0;
  while ((upperActive.length > 0 || beltActive.length > 0) && safety < 300) {
    safety++;
    const clearUpperIdx = upperActive.findIndex((v) => checkPath(v, upperActive, cols, rows).isClear);
    if (clearUpperIdx >= 0) {
      const [clearUpper] = upperActive.splice(clearUpperIdx, 1);
      order.push([clearUpper.color, clearUpper.capacity]);
      continue;
    }
    const clearBeltIdx = beltActive.findIndex((b) => {
      let testX = busBelt.trackLeftX + 0.1;
      while (testX <= busBelt.trackRightX - 0.1) {
        if (checkPath({ ...b, x: testX }, upperActive, cols, rows).isClear) {
          return true;
        }
        testX += 0.25;
      }
      return false;
    });
    if (clearBeltIdx >= 0) {
      const [clearBelt] = beltActive.splice(clearBeltIdx, 1);
      order.push([clearBelt.color, clearBelt.capacity]);
      continue;
    }
    const fallback = upperActive.shift() ?? beltActive.shift()!;
    order.push([fallback.color, fallback.capacity]);
  }
  return order;
}

function buildInitialRowsMatchingExitOrder(
  exitOrder: Array<[VehicleColorKey, number]>,
  totalRows = 60
): VehicleColorKey[] {
  const budgetByColor = new Map<VehicleColorKey, number>();
  for (const [color, cap] of exitOrder) {
    budgetByColor.set(color, (budgetByColor.get(color) ?? 0) + Math.floor(cap / 4));
  }
  const pickedRows: VehicleColorKey[] = [];
  for (const [color, cap] of exitOrder) {
    if (pickedRows.length >= totalRows) break;
    const budget = budgetByColor.get(color) ?? 0;
    const want = Math.min(Math.max(1, Math.floor(cap / 4)), budget, totalRows - pickedRows.length);
    for (let i = 0; i < want; i++) pickedRows.push(color);
    budgetByColor.set(color, budget - want);
  }
  return pickedRows;
}

function buildBusBeltPassengerSequence(
  vehicles: VehicleSpec[],
  busBelt: BusBeltSpec,
  cols: number,
  rows: number
): VehicleColorKey[] {
  const exitOrder = computeExitOrderWithBusBelt(vehicles, busBelt, cols, rows);
  const initialRowColors = buildInitialRowsMatchingExitOrder(exitOrder, 62);
  const initialPassengers = initialRowColors.flatMap((color) => [color, color, color, color]);
  const remainingCapacityPerVehicle = exitOrder.map((e) => e[1]);
  deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);
  const remainingPassengers: VehicleColorKey[] = [];
  const windowSize = 4;
  const chunkSize = 16;
  let cursor = 0;
  while (cursor < exitOrder.length) {
    const windowEnd = Math.min(cursor + windowSize, exitOrder.length);
    let anyLeftInWindow = true;
    while (anyLeftInWindow) {
      anyLeftInWindow = false;
      for (let i = cursor; i < windowEnd; i++) {
        const rem = remainingCapacityPerVehicle[i];
        if (rem > 0) {
          anyLeftInWindow = true;
          let chunk = Math.min(chunkSize, rem);
          if (chunk % 4 !== 0 && rem >= 4) {
            chunk = Math.floor(chunk / 4) * 4;
          }
          for (let k = 0; k < chunk; k++) remainingPassengers.push(exitOrder[i][0]);
          remainingCapacityPerVehicle[i] -= chunk;
        }
      }
    }
    cursor = windowEnd;
  }
  return [...initialPassengers, ...remainingPassengers];
}

function buildBalancedRotatedPassengerSequence(
  vehicles: VehicleSpec[],
  cols: number,
  rows: number,
  initialPassengers: VehicleColorKey[],
  tunnels: TunnelSpec[] = []
): VehicleColorKey[] {
  const exitOrder = computeExitOrderWithRotate(vehicles, cols, rows, tunnels);
  const remainingCapacityPerVehicle = exitOrder.map((e) => e[1]);
  deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);
  const remainingPassengers: VehicleColorKey[] = [];
  const windowSize = 4;
  const chunkSize = 16;
  let cursor = 0;
  while (cursor < exitOrder.length) {
    const windowEnd = Math.min(cursor + windowSize, exitOrder.length);
    let anyLeftInWindow = true;
    while (anyLeftInWindow) {
      anyLeftInWindow = false;
      for (let i = cursor; i < windowEnd; i++) {
        const rem = remainingCapacityPerVehicle[i];
        if (rem > 0) {
          anyLeftInWindow = true;
          let chunk = Math.min(chunkSize, rem);
          if (chunk % 4 !== 0 && rem >= 4) {
            chunk = Math.floor(chunk / 4) * 4;
          }
          for (let k = 0; k < chunk; k++) remainingPassengers.push(exitOrder[i][0]);
          remainingCapacityPerVehicle[i] -= chunk;
        }
      }
    }
    cursor = windowEnd;
  }
  return [...initialPassengers, ...remainingPassengers];
}

function computeExitOrderWithRotate(
  vehicles: VehicleSpec[],
  cols: number,
  rows: number,
  tunnels: TunnelSpec[] = []
): Array<[VehicleColorKey, number]> {
  let nextId = 1;
  const initial = vehicles.map((v) => makeEntityFromSpec(v, nextId++));
  const initTunnelStates: TunnelState[] = tunnels.map((t, idx) => ({
    id: 1000 + idx,
    side: t.side,
    row: t.row,
    queue: [...t.queue],
    portalX: t.portalX,
    portalY: t.portalY,
    spawnX: t.spawnX,
    spawnY: t.spawnY,
    spawnDirection: t.spawnDirection ?? (t.side === TunnelSide.LEFT ? Direction.RIGHT : Direction.LEFT),
    spawnAngleDeg: t.spawnAngleDeg,
  }));

  const n = initial.length;
  if (initTunnelStates.length === 0 && n <= 120) {
    const flippedList = initial.map((v) => ({
      ...v,
      direction: oppositeDirection(v.direction),
      customAngleDeg: v.customAngleDeg !== undefined ? (((v.customAngleDeg + 180) % 360) + 360) % 360 : undefined,
    }));
    const visitedFailed = new Set<string>();
    const chosenIndices = new Int32Array(n);

    function dfs(depth: number, mask: bigint, phase: boolean, revealedMask: bigint): boolean {
      if (depth === n) return true;
      const key = mask.toString(36) + (phase ? '1' : '0');
      if (visitedFailed.has(key) || visitedFailed.size > 8000) return false;

      const active: VehicleEntity[] = [];
      const activeOrigIdx: number[] = [];
      for (let idx = 0; idx < n; idx++) {
        if ((mask & (1n << BigInt(idx))) !== 0n) {
          const base = phase && initial[idx].isRotate ? flippedList[idx] : initial[idx];
          active.push(base);
          activeOrigIdx.push(idx);
        }
      }

      let nextRev = revealedMask;
      const clearCandidates: number[] = [];
      for (let aIdx = 0; aIdx < active.length; aIdx++) {
        const v = active[aIdx];
        const origIdx = activeOrigIdx[aIdx];
        const bit = 1n << BigInt(origIdx);
        if (checkPath(v, active, cols, rows).isClear) {
          if ((nextRev & bit) === 0n) {
            nextRev |= bit;
          }
          clearCandidates.push(aIdx);
        }
      }

      clearCandidates.sort((a, b) => (active[a].isRotate ? 0 : 1) - (active[b].isRotate ? 0 : 1));
      for (const aIdx of clearCandidates) {
        const origIdx = activeOrigIdx[aIdx];
        const v = active[aIdx];
        const nextMask = mask & ~(1n << BigInt(origIdx));
        const nextPhase = !v.isRotate ? !phase : phase;
        chosenIndices[depth] = origIdx;
        if (dfs(depth + 1, nextMask, nextPhase, nextRev)) return true;
      }
      visitedFailed.add(key);
      return false;
    }

    let initMask = 0n;
    let initRev = 0n;
    for (let idx = 0; idx < n; idx++) {
      const bit = 1n << BigInt(idx);
      initMask |= bit;
      if (!initial[idx].isMystery) initRev |= bit;
    }
    if (dfs(0, initMask, false, initRev)) {
      return Array.from(chosenIndices, (idx) => [initial[idx].color, initial[idx].capacity]);
    }
  }

  const active = [...initial];
  const tunnelStates = initTunnelStates.map((t) => ({ ...t, queue: [...t.queue] }));
  const order: Array<[VehicleColorKey, number]> = [];
  let safety = 0;
  while ((active.length > 0 || tunnelStates.some((t) => t.queue.length > 0)) && safety < 400) {
    safety++;
    let spawned = false;
    do {
      spawned = false;
      for (let tIdx = 0; tIdx < tunnelStates.length; tIdx++) {
        const t = tunnelStates[tIdx];
        if (t.queue.length === 0) continue;
        const spec = t.queue[0];
        const len = spec.lengthOverrideCells ?? vehicleLengthForCapacity(spec.capacity);
        const sx =
          t.spawnX ??
          (t.side === TunnelSide.LEFT ? len * 0.5 + 0.12 : cols - len * 0.5 - 0.12);
        const sy = t.spawnY ?? t.row + 0.5;
        const cand = makeEntityFromSpec(
          {
            color: spec.color,
            direction: spec.direction,
            capacity: spec.capacity,
            x: sx,
            y: sy,
            customAngleDeg: spec.customAngleDeg ?? t.spawnAngleDeg ?? DIRECTION_META[spec.direction].angleDeg,
            lengthOverrideCells: spec.lengthOverrideCells,
            widthOverrideCells: spec.widthOverrideCells,
          },
          nextId
        );
        const candBox = boxForVehicle(cand);
        if (!active.some((it) => overlaps(candBox, boxForVehicle(it)))) {
          nextId++;
          active.push(cand);
          tunnelStates[tIdx] = { ...t, queue: t.queue.slice(1) };
          spawned = true;
        }
      }
    } while (spawned);
    if (active.length === 0) break;

    for (let i = 0; i < active.length; i++) {
      const v = active[i];
      if (v.isMystery && checkPath(v, active, cols, rows, tunnelStates).isClear) {
        active[i] = { ...v, isMystery: false };
      }
    }

    let clearIdx = active.findIndex((it) => it.isRotate && checkPath(it, active, cols, rows, tunnelStates).isClear);
    if (clearIdx < 0) {
      clearIdx = active.findIndex((it) => !it.isMystery && checkPath(it, active, cols, rows, tunnelStates).isClear);
    }
    if (clearIdx < 0) {
      clearIdx = active.findIndex((it) => checkPath(it, active, cols, rows, tunnelStates).isClear);
    }
    if (clearIdx < 0) clearIdx = 0;

    const [clear] = active.splice(clearIdx, 1);
    order.push([clear.color, clear.capacity]);
    if (!clear.isRotate) {
      for (let i = 0; i < active.length; i++) {
        const v = active[i];
        if (v.isRotate) {
          active[i] = {
            ...v,
            direction: oppositeDirection(v.direction),
            customAngleDeg:
              v.customAngleDeg !== undefined ? (((v.customAngleDeg + 180) % 360) + 360) % 360 : undefined,
          };
        }
      }
    }
  }
  return order;
}

function computeExitOrderWithTunnels(
  vehicles: VehicleSpec[],
  tunnels: TunnelSpec[],
  cols: number,
  rows: number
): Array<[VehicleColorKey, number]> {
  let nextId = 1;
  const active = vehicles.map((v) => makeEntityFromSpec(v, nextId++));
  const tunnelStates: TunnelState[] = tunnels.map((t, idx) => ({
    id: 1000 + idx,
    side: t.side,
    row: t.row,
    queue: [...t.queue],
    portalX: t.portalX,
    portalY: t.portalY,
    spawnX: t.spawnX,
    spawnY: t.spawnY,
    spawnDirection: t.spawnDirection ?? (t.side === TunnelSide.LEFT ? Direction.RIGHT : Direction.LEFT),
    spawnAngleDeg: t.spawnAngleDeg,
  }));
  const order: Array<[VehicleColorKey, number]> = [];
  let safety = 0;
  while ((active.length > 0 || tunnelStates.some((t) => t.queue.length > 0)) && safety < 400) {
    safety++;
    let spawned = false;
    do {
      spawned = false;
      for (let tIdx = 0; tIdx < tunnelStates.length; tIdx++) {
        const t = tunnelStates[tIdx];
        if (t.queue.length === 0) continue;
        const spec = t.queue[0];
        const len = spec.lengthOverrideCells ?? vehicleLengthForCapacity(spec.capacity);
        const sx =
          t.spawnX ??
          (t.side === TunnelSide.LEFT ? len * 0.5 + 0.12 : cols - len * 0.5 - 0.12);
        const sy = t.spawnY ?? t.row + 0.5;
        const cand = makeEntityFromSpec(
          {
            color: spec.color,
            direction: spec.direction,
            capacity: spec.capacity,
            x: sx,
            y: sy,
            lengthOverrideCells: spec.lengthOverrideCells,
            widthOverrideCells: spec.widthOverrideCells,
          },
          nextId
        );
        const candBox = boxForVehicle(cand);
        if (!active.some((it) => overlaps(candBox, boxForVehicle(it)))) {
          nextId++;
          active.push(cand);
          tunnelStates[tIdx] = { ...t, queue: t.queue.slice(1) };
          spawned = true;
        }
      }
    } while (spawned);
    if (active.length === 0) break;
    let clearIdx = active.findIndex((it) => checkPath(it, active, cols, rows, tunnelStates).isClear);
    if (clearIdx < 0) clearIdx = 0;
    const [clear] = active.splice(clearIdx, 1);
    order.push([clear.color, clear.capacity]);
  }
  return order;
}

function computeExitOrder(
  vehicles: VehicleSpec[],
  cols: number,
  rows: number
): Array<[VehicleColorKey, number]> {
  let nextId = 1;
  const active = vehicles.map((v) => makeEntityFromSpec(v, nextId++));
  const order: Array<[VehicleColorKey, number]> = [];
  let safety = 0;
  while (active.length > 0 && safety < 250) {
    safety++;
    let clearIdx = active.findIndex((it) => checkPath(it, active, cols, rows).isClear);
    if (clearIdx < 0) clearIdx = 0;
    const [clear] = active.splice(clearIdx, 1);
    order.push([clear.color, clear.capacity]);
  }
  return order;
}

function buildLevel1DiamondClassic(): LevelDefinition {

    const specs =
      [
        // Top-right UP_LEFT pair (BLUE under tutorial hand + RED) + far-right YELLOW UP_LEFT
        { x: 4.45, y: 1.15, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40 },
        { x: 5.45, y: 1.15, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 40 },
        { x: 7.22, y: 3.65, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40 },
        // Bottom-left DOWN_RIGHT buses
        { x: 0.50, y: 2.95, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40 },
        { x: 1.50, y: 4.95, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 40 },
        { x: 2.50, y: 4.95, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40 },
        // Left-middle DOWN_LEFT pair
        { x: 1.95, y: 2.45, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 1.95, y: 3.45, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        // Center stack (2 UP_RIGHT + 2 DOWN_LEFT)
        { x: 2.95, y: 1.45, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 3.90, y: 2.40, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 3.90, y: 3.40, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 3.90, y: 4.40, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        // Right stack (RED DOWN_LEFT + BLUE UP_RIGHT)
        { x: 5.82, y: 3.20, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 5.82, y: 4.20, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
      ]

    return assembleFromSpecs({ level: 1, cols: 8, rows: 6, vehicles: specs, conveyorSpeed: 40, freeSlots: 4, isTutorial: true, tutorialHint: "Tap the clear bus to pick up matching passengers!", chunkSize: 20 })
  
}

function buildLevel2TrafficJamClassic(): LevelDefinition {

    const specs =
      [
        // Left vertical column (4 buses facing DOWN)
        { x: 0.714, y: 1.062, color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 0.714, y: 2.813, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 0.714, y: 4.725, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 0.667, y: 7.000, color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        // Top horizontal row (4 buses facing RIGHT)
        { x: 2.167, y: 0.625, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16 },
        { x: 3.833, y: 0.625, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 5.964, y: 0.625, color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 8.119, y: 0.625, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16 },
        // Bottom horizontal row (4 buses facing RIGHT)
        { x: 1.048, y: 8.812, color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 3.321, y: 8.812, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 5.536, y: 8.812, color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 7.690, y: 8.812, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        // Right vertical column (3 buses facing UP)
        { x: 9.500, y: 4.562, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 16 },
        { x: 9.429, y: 6.175, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 16 },
        { x: 9.417, y: 8.188, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        // Center spine (White UP, Yellow RIGHT)
        { x: 5.262, y: 3.850, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 5.333, y: 5.062, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        // Upper-left diagonal cluster (4 buses facing DOWN_LEFT)
        { x: 2.202, y: 1.850, color: ('red' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16 },
        { x: 2.143, y: 3.125, color: ('blue' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16 },
        { x: 3.833, y: 2.188, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40 },
        { x: 3.833, y: 3.500, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16 },
        // Mid-left diagonal (Yellow DOWN_LEFT)
        { x: 2.167, y: 4.700, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24 },
        // Lower-left diagonal cluster (5 buses)
        { x: 2.202, y: 6.375, color: ('blue' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16 },
        { x: 3.512, y: 6.188, color: ('green' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24 },
        { x: 2.202, y: 7.562, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16 },
        { x: 3.548, y: 7.425, color: ('brown' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24 },
        { x: 4.857, y: 6.650, color: ('red' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24 },
        // Upper-right diagonal cluster (4 buses)
        { x: 6.488, y: 2.025, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40 },
        { x: 7.976, y: 1.975, color: ('red' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24 },
        { x: 7.917, y: 3.325, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16 },
        { x: 6.571, y: 3.525, color: ('blue' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16 },
        // Lower-right diagonal cluster (5 buses)
        { x: 8.036, y: 4.850, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24 },
        { x: 7.119, y: 6.438, color: ('yellow' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40 },
        { x: 8.238, y: 6.375, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16 },
        { x: 6.429, y: 7.675, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24 },
        { x: 7.833, y: 7.725, color: ('blue' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 16 },
      ]

    return assembleFromSpecs({ level: 2, cols: 10, rows: 10, vehicles: specs, conveyorSpeed: 40, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true })
  
}

function buildLevel3TrafficJamClassic(): LevelDefinition {

    const specs =
      [
        // Topmost single bus
        { x: 5.44, y: 0.86, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 16 },
        // Upper-left horizontal stack
        { x: 3.74, y: 1.66, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 24 },
        { x: 2.18, y: 2.52, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 24 },
        { x: 3.74, y: 2.52, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 24 },
        { x: 2.07, y: 3.38, color: ('cyan' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 3.74, y: 3.38, color: ('orange' as VehicleColorKey), direction: Direction.LEFT, capacity: 24 },
        // Upper-center 4 vertical UP buses
        { x: 5.02, y: 2.48, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40 },
        { x: 5.86, y: 2.48, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40 },
        { x: 6.72, y: 2.12, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 7.56, y: 2.12, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        // Upper-right cluster
        { x: 8.80, y: 1.48, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 8.80, y: 2.34, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 7.14, y: 3.34, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 8.80, y: 3.20, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 10.04, y: 3.74, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        // Mid-left stack + bridge to center
        { x: 1.28, y: 4.26, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 1.28, y: 5.12, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 1.22, y: 5.92, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 24 },
        { x: 2.78, y: 5.92, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 3.98, y: 6.26, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        // Mid-center 5 vertical UP buses
        { x: 2.50, y: 4.64, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 3.34, y: 4.64, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 4.18, y: 4.64, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 16 },
        { x: 5.02, y: 4.30, color: ('purple' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 5.86, y: 4.30, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        // Mid-right cluster
        { x: 7.20, y: 4.22, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 8.84, y: 4.22, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 6.76, y: 5.44, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 8.10, y: 5.10, color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 9.74, y: 5.10, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16 },
        { x: 5.37, y: 5.84, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 9.74, y: 5.96, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16 },
        // Lower-left cluster
        { x: 1.00, y: 7.20, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 1.44, y: 8.76, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 2.24, y: 6.86, color: ('cyan' as VehicleColorKey), direction: Direction.LEFT, capacity: 24 },
        { x: 2.30, y: 8.04, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 3.54, y: 7.72, color: ('purple' as VehicleColorKey), direction: Direction.LEFT, capacity: 24 },
        { x: 3.54, y: 8.58, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 24 },
        { x: 3.43, y: 9.46, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        // Lower-center cluster
        { x: 4.78, y: 7.12, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 4.78, y: 8.84, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 5.64, y: 8.84, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        // Lower-right cluster
        { x: 6.14, y: 6.74, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 7.62, y: 6.40, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 8.48, y: 6.40, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 9.34, y: 7.20, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 6.14, y: 7.62, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 7.80, y: 7.62, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 7.00, y: 8.50, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 6.56, y: 9.72, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 7.42, y: 9.72, color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 8.48, y: 9.24, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 9.34, y: 8.86, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
      ]

    return assembleFromSpecs({ level: 3, cols: 11, rows: 11, vehicles: specs, conveyorSpeed: 40, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true })
  
}

function buildLevel4MysteryTrafficJamClassic(): LevelDefinition {

    const aUPlus = -28
    const aUMinus = 152
    const aVPlus = 62
    const aVMinus = 242

    
      function diagSpec(x: number, y: number, color: VehicleColorKey, angleDeg: number, fallbackDir: Direction, capacity: number, lenCells: number, widCells: number = 0.90, isMystery: boolean = false): VehicleSpec { return ({ x: x, y: y, color: color, direction: fallbackDir, capacity: capacity, customAngleDeg: angleDeg, isMystery: isMystery, lengthOverrideCells: lenCells, widthOverrideCells: widCells }); }

    const specs =
      [
        // Outer Left column (6 vertical UP buses)
        { x: 0.69, y: 1.84, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.70, widthOverrideCells: 0.90 },
        { x: 0.74, y: 3.74, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.90 },
        { x: 0.82, y: 5.56, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.70, widthOverrideCells: 0.90 },
        { x: 0.86, y: 7.38, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.74, widthOverrideCells: 0.90 },
        { x: 0.97, y: 9.46, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.90 },
        { x: 1.02, y: 11.45, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.90 },

        // Outer Top row (4 long 4-window horizontal RIGHT buses)
        { x: 2.58, y: 1.30, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 2.06, widthOverrideCells: 0.92 },
        { x: 5.15, y: 1.28, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 2.06, widthOverrideCells: 0.92 },
        { x: 7.75, y: 1.29, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 2.06, widthOverrideCells: 0.92 },
        { x: 10.45, y: 1.29, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 2.06, widthOverrideCells: 0.92 },

        // Outer Right column (5 vertical DOWN buses)
        { x: 11.32, y: 2.80, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.74, widthOverrideCells: 0.90 },
        { x: 11.28, y: 4.65, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.90 },
        { x: 11.17, y: 6.46, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.74, widthOverrideCells: 0.90 },
        { x: 11.07, y: 8.48, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.96, widthOverrideCells: 0.90 },
        { x: 10.98, y: 10.45, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.90 },

        // Outer Bottom row (4 long 4-window horizontal LEFT buses)
        { x: 2.80, y: 11.92, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 2.06, widthOverrideCells: 0.92 },
        { x: 5.19, y: 11.92, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 2.06, widthOverrideCells: 0.92 },
        { x: 7.69, y: 11.92, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 2.06, widthOverrideCells: 0.92 },
        { x: 10.14, y: 11.92, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 2.06, widthOverrideCells: 0.92 },

        // Inner Upper-Left u-block (2 visible WHITE + 5 Mystery)
        diagSpec(4.62, 2.48, ('white' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 16, 1.36, 0.92, false),
        diagSpec(6.41, 2.55, ('blue' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 24, 1.62, 0.90, true),
        diagSpec(2.71, 3.46, ('white' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 40, 2.02, 0.92, false),
        diagSpec(4.58, 3.50, ('cyan' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 24, 1.62, 0.90, true),
        diagSpec(2.81, 4.47, ('yellow' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 24, 1.62, 0.90, true),
        diagSpec(5.39, 4.41, ('white' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 16, 1.36, 0.90, true),
        diagSpec(3.64, 5.36, ('blue' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 40, 1.98, 0.90, true),

        // Inner Left v-edge (3 Mystery + 1 visible CYAN)
        diagSpec(2.30, 6.37, ('yellow' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 24, 1.62, 0.90, true),
        diagSpec(3.30, 7.94, ('cyan' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 24, 1.62, 0.90, true),
        diagSpec(2.94, 9.12, ('cyan' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 24, 1.62, 0.90, false),
        diagSpec(4.25, 9.50, ('white' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 24, 1.62, 0.90, true),

        // Inner Center 2x4 v-block (8 short 2-window buses)
        diagSpec(3.95, 7.17, ('blue' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 16, 1.36, 0.90, false),
        diagSpec(4.76, 6.65, ('white' as VehicleColorKey), aVPlus, Direction.DOWN_RIGHT, 16, 1.36, 0.90, false),
        diagSpec(5.57, 6.02, ('cyan' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 16, 1.36, 0.90, false),
        diagSpec(6.44, 5.75, ('yellow' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 16, 1.36, 0.90, false),
        diagSpec(4.87, 8.49, ('yellow' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 16, 1.36, 0.90, false),
        diagSpec(5.61, 8.02, ('blue' as VehicleColorKey), aVPlus, Direction.DOWN_RIGHT, 16, 1.36, 0.90, false),
        diagSpec(6.38, 7.45, ('cyan' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 16, 1.36, 0.90, false),
        diagSpec(7.22, 7.04, ('cyan' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 16, 1.36, 0.90, false),

        // Inner Upper-Right & Mid-Right v-columns (4 Mystery + 4 visible)
        diagSpec(6.71, 4.19, ('white' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 24, 1.62, 0.90, true),
        diagSpec(7.58, 3.70, ('blue' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 24, 1.62, 0.90, true),
        diagSpec(8.62, 3.49, ('yellow' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 40, 2.02, 0.90, false),
        diagSpec(7.60, 5.75, ('cyan' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 24, 1.62, 0.90, true),
        diagSpec(8.52, 5.37, ('yellow' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 24, 1.62, 0.90, true),
        diagSpec(9.65, 5.22, ('cyan' as VehicleColorKey), aVMinus, Direction.UP_LEFT, 24, 1.62, 0.90, false),
        diagSpec(8.52, 7.38, ('cyan' as VehicleColorKey), aVPlus, Direction.DOWN_RIGHT, 24, 1.62, 0.90, false),
        diagSpec(9.47, 7.12, ('yellow' as VehicleColorKey), aVPlus, Direction.DOWN_RIGHT, 16, 1.38, 0.90, false),

        // Inner Bottom u-block (4 Mystery + 3 visible)
        diagSpec(5.99, 9.17, ('blue' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 16, 1.36, 0.90, true),
        diagSpec(7.50, 8.39, ('yellow' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 16, 1.36, 0.90, true),
        diagSpec(6.21, 10.38, ('cyan' as VehicleColorKey), aUMinus, Direction.DOWN_LEFT, 40, 1.98, 0.92, false),
        diagSpec(7.84, 9.39, ('cyan' as VehicleColorKey), aUMinus, Direction.DOWN_LEFT, 24, 1.62, 0.90, true),
        diagSpec(9.43, 8.51, ('white' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 24, 1.62, 0.90, true),
        diagSpec(7.52, 10.70, ('blue' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 16, 1.36, 0.92, false),
        diagSpec(9.26, 9.80, ('white' as VehicleColorKey), aUPlus, Direction.UP_RIGHT, 40, 2.00, 0.92, false),
      ]

    return assembleFromSpecs({ level: 4, cols: 12, rows: 13, vehicles: specs, conveyorSpeed: 40, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false })
  
}

function buildLevel5MysteryTrafficJamClassic(): LevelDefinition {

    const specs =
      [
        // Early outer perimeter buses ordered to populate a varied, color-matched initial conveyor stream
        { x: 1.36, y: 9.40, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 40 },
        { x: 3.73, y: 9.74, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40 },
        { x: 2.15, y: 9.48, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 1.14, y: 0.71, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 9.36, y: 0.70, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 0.57, y: 7.94, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 40 },
        { x: 9.99, y: 1.56, color: ('cyan' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 10.43, y: 7.68, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 2.94, y: 9.45, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 7.68, y: 9.54, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 5.31, y: 9.21, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 40 },
        { x: 3.55, y: 1.35, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40 },
        { x: 2.71, y: 1.27, color: ('purple' as VehicleColorKey), direction: Direction.UP, capacity: 16 },
        { x: 9.74, y: 4.04, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24 },
        { x: 9.91, y: 5.66, color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 9.94, y: 4.81, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },

        // Remaining outer perimeter buses (Top-Left, Left, Bottom, Right, Top-Middle)
        { x: 1.14, y: 1.58, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 0.65, y: 3.21, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 40 },
        { x: 1.56, y: 3.19, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40 },
        { x: 1.36, y: 4.65, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 1.35, y: 5.54, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 1.26, y: 6.42, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40 },
        { x: 1.35, y: 7.74, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 0.56, y: 9.67, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 16 },

        { x: 4.52, y: 9.58, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 6.10, y: 9.45, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 40 },
        { x: 6.89, y: 9.27, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 40 },
        { x: 8.46, y: 9.54, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 24 },
        { x: 9.52, y: 9.06, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16 },
        { x: 9.52, y: 9.86, color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16 },
        { x: 10.55, y: 9.50, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 40 },

        { x: 9.64, y: 7.86, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 9.73, y: 2.43, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16 },
        { x: 9.73, y: 3.25, color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16 },
        { x: 9.87, y: 6.47, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40 },
        { x: 8.68, y: 2.10, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 24 },

        { x: 4.39, y: 1.20, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 16 },
        { x: 5.59, y: 1.15, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, customAngleDeg: 180, isMystery: true },
        { x: 7.01, y: 1.22, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 16 },
        { x: 7.83, y: 1.33, color: ('purple' as VehicleColorKey), direction: Direction.UP, capacity: 40 },

        // Inner ring & diagonal ±40° core (18 buses including 8 inner Mystery buses)
        { x: 3.08, y: 3.53, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: 320 },
        { x: 4.72, y: 2.51, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: 320 },
        { x: 6.40, y: 2.45, color: ('cyan' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 220, isMystery: true },
        { x: 8.17, y: 3.52, color: ('purple' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 220 },
        { x: 4.76, y: 3.80, color: ('purple' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: 320 },
        { x: 6.50, y: 3.83, color: ('yellow' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 220 },

        { x: 2.91, y: 5.28, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 8.57, y: 5.14, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24 },
        { x: 5.59, y: 4.64, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, customAngleDeg: 270, isMystery: true },
        { x: 7.28, y: 4.93, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: 320, isMystery: true },
        { x: 5.25, y: 6.24, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 16 },

        { x: 3.50, y: 6.42, color: ('orange' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, customAngleDeg: 180, isMystery: true },
        { x: 7.76, y: 6.40, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, customAngleDeg: 0, isMystery: true },

        { x: 2.58, y: 7.82, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 220 },
        { x: 4.15, y: 7.74, color: ('purple' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: 320, isMystery: true },
        { x: 5.65, y: 7.66, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, customAngleDeg: 90, isMystery: true },
        { x: 7.00, y: 7.58, color: ('yellow' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 220, isMystery: true },
        { x: 8.42, y: 7.94, color: ('red' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: 320 },
      ]

    return assembleFromSpecs({ level: 5, cols: 11, rows: 11, vehicles: specs, conveyorSpeed: 40, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false })
  
}

function buildLevel6MysteryTrafficJamClassic(): LevelDefinition {

    const specs =
      [
        // Early clear & chain-opening outer buses ordered to populate a varied initial conveyor stream
        { x: 12.25, y: 2.83, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 7.37, y: 3.73, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 1.35, y: 5.44, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 138, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 9.05, y: 3.73, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 10.73, y: 3.73, color: ('orange' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 11.59, y: 7.91, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 11.86, y: 1.42, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 2.77, y: 4.54, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 4.36, y: 5.20, color: ('green' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 220, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 4.50, y: 6.91, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: 316, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 3.03, y: 8.02, color: ('blue' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: 318, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 2.13, y: 9.82, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 24, customAngleDeg: 254, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 3.13, y: 11.39, color: ('cyan' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 222, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 7.05, y: 1.28, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 12.81, y: 1.20, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 2.62, y: 13.94, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },

        // Top Ears & Head Horizontal Rows
        { x: 7.97, y: 1.52, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 7.64, y: 2.83, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 9.17, y: 2.83, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 10.72, y: 2.83, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 12.40, y: 3.73, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 7.69, y: 4.64, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 9.96, y: 4.64, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, isMystery: true, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 12.30, y: 4.64, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 7.49, y: 5.49, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 9.17, y: 5.49, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 10.85, y: 5.49, color: ('orange' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 12.53, y: 5.49, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 8.40, y: 6.32, color: ('orange' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 9.87, y: 6.32, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 11.34, y: 6.32, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 8.43, y: 7.15, color: ('orange' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 10.58, y: 7.15, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },

        // Lower Tail Link & Outer Ring around Center
        { x: 4.83, y: 12.12, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, customAngleDeg: 164, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 6.34, y: 11.72, color: ('blue' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 146, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 6.87, y: 7.79, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, customAngleDeg: 194, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 6.25, y: 8.83, color: ('orange' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, customAngleDeg: 194, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 5.90, y: 9.75, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 5.88, y: 10.76, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, customAngleDeg: 166, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 12.11, y: 8.88, color: ('brown' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 12.37, y: 9.73, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 12.23, y: 10.82, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, customAngleDeg: 194, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 12.04, y: 11.82, color: ('green' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 212, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 7.82, y: 12.00, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 9.18, y: 12.00, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 10.45, y: 12.03, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },

        // 7 Inner Center Mystery Buses (all 2-window 16-seat buses facing UP_LEFT 222°)
        { x: 7.82, y: 8.95, color: ('orange' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 222, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 8.88, y: 8.33, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 222, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 10.09, y: 8.21, color: ('cyan' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 222, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 9.07, y: 9.56, color: ('yellow' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 222, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 10.40, y: 9.54, color: ('green' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 222, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 8.67, y: 10.80, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 222, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 10.02, y: 10.77, color: ('brown' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 222, isMystery: true, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },

        // Bottom Left Vertical + Horizontal Stack
        { x: 1.74, y: 13.89, color: ('brown' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 3.47, y: 13.92, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 4.99, y: 13.12, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 4.95, y: 13.95, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 4.69, y: 14.78, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },

        // Bottom Center Diagonal Cluster (148° DOWN_LEFT)
        { x: 7.32, y: 13.19, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 148, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 6.47, y: 14.66, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 148, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 7.08, y: 15.32, color: ('white' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 148, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 8.50, y: 13.71, color: ('brown' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 148, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 8.77, y: 14.54, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 148, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },

        // Bottom Right Horizontal Stack
        { x: 10.57, y: 13.24, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 12.41, y: 13.24, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 10.78, y: 14.09, color: ('orange' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 12.37, y: 14.09, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.82 },
        { x: 10.40, y: 14.99, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 },
        { x: 12.08, y: 14.99, color: ('brown' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
      ]

    return assembleFromSpecs({ level: 6, cols: 14, rows: 16, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false })
  
}

function buildLevel7TrafficJamClassic(): LevelDefinition {

    const specs =
      [
        // Opening outer clear buses ordered to populate a varied, color-matched starting conveyor stream
        { x: 1.88, y: 12.36, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #66
        { x: 2.85, y: 12.34, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #65
        { x: 9.18, y: 11.72, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #56
        { x: 2.21, y: 9.78, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #49
        { x: 1.11, y: 3.15, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #12
        { x: 11.83, y: 2.03, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #6
        { x: 11.25, y: 9.54, color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #48
        { x: 1.91, y: 6.53, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #32
        { x: 1.74, y: 4.68, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #21
        { x: 11.19, y: 10.35, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #52
        { x: 7.39, y: 11.96, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #59
        { x: 1.75, y: 5.60, color: ('purple' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #28

        // Remaining Top & Upper-Half Buses
        { x: 10.03, y: 1.15, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #1
        { x: 2.36, y: 1.30, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 }, // #2
        { x: 4.17, y: 1.32, color: ('purple' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 }, // #3
        { x: 7.93, y: 1.81, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #4
        { x: 6.97, y: 1.82, color: ('purple' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #5
        { x: 5.81, y: 1.90, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 }, // #7
        { x: 10.39, y: 2.09, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 }, // #8
        { x: 3.76, y: 2.30, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #9
        { x: 8.95, y: 2.95, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #10
        { x: 2.04, y: 3.06, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #11
        { x: 10.39, y: 3.08, color: ('cyan' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 }, // #13
        { x: 7.91, y: 3.65, color: ('orange' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #14
        { x: 6.97, y: 3.67, color: ('orange' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #15
        { x: 3.90, y: 3.33, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #16
        { x: 5.86, y: 3.57, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 }, // #17
        { x: 10.36, y: 3.99, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 }, // #18
        { x: 11.69, y: 4.62, color: ('purple' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #19
        { x: 3.96, y: 4.25, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #20
        { x: 8.85, y: 5.06, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 }, // #22
        { x: 5.92, y: 5.31, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #23
        { x: 10.34, y: 4.95, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.32, widthOverrideCells: 0.82 }, // #24
        { x: 4.08, y: 5.18, color: ('brown' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #25
        { x: 6.85, y: 5.74, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #26
        { x: 7.84, y: 5.74, color: ('brown' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #27

        // Middle & Lower-Half Clusters
        { x: 10.24, y: 6.05, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #29
        { x: 4.79, y: 6.64, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #30
        { x: 3.85, y: 6.65, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #31
        { x: 11.59, y: 7.05, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #33
        { x: 8.77, y: 7.12, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #34
        { x: 10.19, y: 6.91, color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #35
        { x: 5.93, y: 7.42, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #36
        { x: 7.38, y: 7.35, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #37
        { x: 2.43, y: 8.17, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #38
        { x: 1.51, y: 8.18, color: ('purple' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #39
        { x: 10.22, y: 7.83, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #40
        { x: 4.13, y: 7.95, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #41
        { x: 7.42, y: 8.21, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #42
        { x: 11.31, y: 8.69, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #43
        { x: 4.23, y: 8.89, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #44
        { x: 8.75, y: 9.48, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #45
        { x: 9.70, y: 9.48, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #46
        { x: 6.68, y: 9.05, color: ('purple' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #47
        { x: 4.44, y: 9.85, color: ('purple' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #50
        { x: 6.70, y: 9.91, color: ('brown' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #51
        { x: 2.21, y: 10.70, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #53
        { x: 4.37, y: 10.71, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #54
        { x: 6.67, y: 10.75, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #55

        // Remaining Bottom Row Vertical Buses
        { x: 8.29, y: 11.69, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #57
        { x: 10.98, y: 11.94, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #58
        { x: 10.09, y: 11.96, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #60
        { x: 4.60, y: 12.05, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #61
        { x: 3.75, y: 12.04, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #62
        { x: 5.53, y: 12.10, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 }, // #63
        { x: 6.40, y: 12.25, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 }, // #64
      ]

    const customSequence = buildLevel7PassengerSequence(specs, 13, 14)

    return assembleFromSpecs({ level: 7, cols: 13, rows: 14, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: true, customPassengerSequence: customSequence })
  
}

function buildLevel7PassengerSequence(vehicles: VehicleSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      // Rows 0..5 (6 rows = 24 seats) Blue at boarding gate (6 o'clock)
      Array.from({ length: 6 }, () => ('blue' as VehicleColorKey) ),
      // Rows 6..10 (5 rows = 20 seats) Red on lower-right curve (4 to 5 o'clock)
      Array.from({ length: 5 }, () => ('red' as VehicleColorKey) ),
      // Rows 11..17 (7 rows = 28 seats) White on upper-right curve (1 to 3 o'clock)
      Array.from({ length: 7 }, () => ('white' as VehicleColorKey) ),
      // Rows 18..23 (6 rows = 24 seats) Red on top crossing bridge (12 to 1 o'clock)
      Array.from({ length: 6 }, () => ('red' as VehicleColorKey) ),
      // Rows 24..28 (5 rows = 20 seats) Brown on top bridge left side (11 to 12 o'clock)
      Array.from({ length: 5 }, () => ('brown' as VehicleColorKey) ),
      // Rows 29..30 (2 rows = 8 seats) Blue on upper-left exit (10 o'clock)
      Array.from({ length: 2 }, () => ('blue' as VehicleColorKey) ),
      // Rows 31..44 (14 rows = 56 seats) Purple along entire left curve (7 to 9 o'clock)
      Array.from({ length: 14 }, () => ('purple' as VehicleColorKey) ),
      // Row 45 (1 row = 4 seats) Blue approaching boarding gate to join Row 0
      Array.from({ length: 1 }, () => ('blue' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 4 }, () => ('brown' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('purple' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('brown' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('blue' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 5 }, () => ('cyan' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('yellow' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrder(vehicles, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    // Deduct initial passengers from matching buses in exit order
    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    // Generate remaining passengers in solvable chunks
    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel8PassengerSequence(vehicles: VehicleSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 14 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 12 }, () => ('green' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 6 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('green' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 6 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('green' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrder(vehicles, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel8TrafficJamClassic(): LevelDefinition {

    const cols = 12
    const rows = 13
    const specs =
      [
        // #1
        { x: 5.54, y: 1.79, color: ('yellow' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 237.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #2
        { x: 6.65, y: 1.84, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 237.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #3
        { x: 7.65, y: 1.73, color: ('orange' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 16, customAngleDeg: -26.5, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #4
        { x: 4.78, y: 2.17, color: ('green' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 237.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #5
        { x: 8.40, y: 2.25, color: ('yellow' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 16, customAngleDeg: -26.5, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #6
        { x: 3.83, y: 2.43, color: ('brown' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40, customAngleDeg: 237.0, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #7
        { x: 9.77, y: 2.57, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -26.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #8
        { x: 1.81, y: 2.77, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 237.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #9
        { x: 7.38, y: 2.78, color: ('yellow' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 16, customAngleDeg: -26.5, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #10
        { x: 3.30, y: 2.96, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 237.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #11
        { x: 5.40, y: 2.98, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 16, customAngleDeg: -26.5, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #12
        { x: 8.18, y: 3.37, color: ('white' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: -26.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #13
        { x: 6.01, y: 3.50, color: ('white' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -26.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #14
        { x: 9.88, y: 3.46, color: ('yellow' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: -26.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #15
        { x: 2.39, y: 3.81, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 153.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #16
        { x: 4.74, y: 3.75, color: ('blue' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 237.0, isMystery: true, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #17
        { x: 3.31, y: 4.20, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 153.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #18
        { x: 6.62, y: 4.17, color: ('blue' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -26.5, isMystery: true, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #19
        { x: 8.61, y: 4.07, color: ('purple' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 153.5, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #20
        { x: 0.98, y: 4.30, color: ('red' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 57.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #21
        { x: 10.14, y: 4.31, color: ('orange' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -26.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #22
        { x: 11.32, y: 4.83, color: ('blue' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 237.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #23
        { x: 1.89, y: 5.05, color: ('blue' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 153.5, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #24
        { x: 4.50, y: 4.86, color: ('blue' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 237.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #25
        { x: 7.07, y: 4.90, color: ('red' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 153.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #26
        { x: 0.66, y: 5.30, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 237.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #27
        { x: 3.17, y: 5.34, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 153.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #28
        { x: 5.71, y: 5.22, color: ('green' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40, customAngleDeg: 237.0, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #29
        { x: 8.24, y: 5.30, color: ('yellow' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -26.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #30
        { x: 10.16, y: 5.37, color: ('brown' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: -26.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #31
        { x: 5.18, y: 5.92, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 237.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #32
        { x: 4.34, y: 6.07, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 237.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #33
        { x: 6.49, y: 6.25, color: ('purple' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 153.5, isMystery: true, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #34
        { x: 8.77, y: 6.14, color: ('cyan' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: -26.5, isMystery: true, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #35
        { x: 3.69, y: 6.51, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24, customAngleDeg: 57.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #36
        { x: 2.55, y: 6.86, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 57.0, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #37
        { x: 7.79, y: 7.00, color: ('brown' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24, customAngleDeg: 57.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #38
        { x: 9.11, y: 6.85, color: ('yellow' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -26.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #39
        { x: 4.66, y: 7.23, color: ('red' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 153.5, isMystery: true, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #40
        { x: 6.98, y: 7.23, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 237.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #41
        { x: 1.93, y: 7.43, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: 237.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #42
        { x: 6.16, y: 7.61, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 57.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #43
        { x: 9.43, y: 7.63, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: -26.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #44
        { x: 3.13, y: 8.01, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 153.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #45
        { x: 4.77, y: 8.04, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 153.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #46
        { x: 8.52, y: 8.19, color: ('brown' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24, customAngleDeg: 57.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #47
        { x: 10.52, y: 8.21, color: ('brown' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 57.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #48
        { x: 7.69, y: 8.42, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: 237.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #49
        { x: 1.82, y: 8.70, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 153.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #50
        { x: 3.29, y: 8.82, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 153.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #51
        { x: 5.14, y: 8.79, color: ('white' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 153.5, isMystery: true, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #52
        { x: 6.83, y: 8.65, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24, customAngleDeg: 57.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #53
        { x: 9.79, y: 8.58, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 57.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #54
        { x: 9.25, y: 9.37, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24, customAngleDeg: 57.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #55
        { x: 1.74, y: 9.62, color: ('white' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 153.5, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #56
        { x: 3.81, y: 9.49, color: ('white' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 153.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #57
        { x: 5.85, y: 9.41, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 153.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #58
        { x: 10.47, y: 9.65, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 57.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #59
        { x: 7.50, y: 9.70, color: ('white' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 57.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #60
        { x: 8.54, y: 9.69, color: ('green' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40, customAngleDeg: 237.0, isMystery: true, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #61
        { x: 2.54, y: 10.10, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 153.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #62
        { x: 4.59, y: 10.03, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 153.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #63
        { x: 6.27, y: 10.11, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 153.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
      ]

    return assembleFromSpecs({ level: 8, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, customPassengerSequence: buildLevel8PassengerSequence(specs, cols, rows) })
  
}

function buildLevel9TrafficJamClassic(): LevelDefinition {

    const cols = 12
    const rows = 14
    const specs =
      [
        // Top-center trio
        { x: 5.17, y: 0.94, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.92, widthOverrideCells: 0.82 },
        { x: 6.24, y: 0.64, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 6.21, y: 2.69, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        // Upper-left stack
        { x: 2.87, y: 1.96, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 2.85, y: 2.94, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 3.25, y: 3.97, color: ('brown' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 3.27, y: 4.97, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        // Center pair
        { x: 5.21, y: 4.76, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.68, widthOverrideCells: 0.82 },
        { x: 6.25, y: 4.76, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.68, widthOverrideCells: 0.82 },
        // Upper-right top row
        { x: 7.53, y: 1.65, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.66, widthOverrideCells: 0.82 },
        { x: 8.57, y: 1.65, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.66, widthOverrideCells: 0.82 },
        { x: 9.77, y: 1.36, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 10.81, y: 1.38, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 },
        // Upper-right inner column
        { x: 8.06, y: 3.00, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 8.10, y: 3.98, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 8.10, y: 4.95, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 8.08, y: 5.91, color: ('cyan' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 8.12, y: 6.82, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        // Upper-right outer column
        { x: 10.31, y: 3.00, color: ('cyan' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 10.35, y: 3.98, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 10.35, y: 4.95, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 10.35, y: 5.91, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 10.37, y: 6.82, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        // Mid-left (including Red 4-row DOWN emerging from Tunnel 1)
        { x: 1.23, y: 7.88, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 3.10, y: 6.24, color: ('brown' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.40, widthOverrideCells: 0.82 },
        { x: 3.18, y: 7.21, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: 1.40, widthOverrideCells: 0.82 },
        { x: 3.27, y: 8.17, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 3.18, y: 9.12, color: ('brown' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        // Mid-center
        { x: 5.52, y: 6.20, color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 5.45, y: 7.21, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 5.28, y: 8.17, color: ('brown' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 5.23, y: 9.12, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        // Lower-left & lower-middle (including Red DOWN emerging from Tunnel 2)
        { x: 1.27, y: 10.39, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 2.71, y: 10.37, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 3.77, y: 10.37, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 1.96, y: 11.79, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 1.98, y: 12.72, color: ('brown' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 4.20, y: 11.79, color: ('brown' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.40, widthOverrideCells: 0.82 },
        { x: 4.20, y: 12.74, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.40, widthOverrideCells: 0.82 },
        { x: 5.84, y: 11.78, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        // Lower-right cluster
        { x: 7.69, y: 8.60, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.68, widthOverrideCells: 0.82 },
        { x: 8.65, y: 8.60, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.68, widthOverrideCells: 0.82 },
        { x: 8.13, y: 9.94, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 8.12, y: 10.87, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.72, widthOverrideCells: 0.82 },
        { x: 9.79, y: 8.54, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 10.83, y: 8.54, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 },
        { x: 9.79, y: 10.47, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, lengthOverrideCells: 1.44, widthOverrideCells: 0.82 },
        { x: 10.83, y: 10.47, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, lengthOverrideCells: 1.44, widthOverrideCells: 0.82 },
      ]

    const tunnels =
      [
        { side: TunnelSide.LEFT, row: 6, queue: [
              { color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
              { color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
            ], portalX: 1.23, portalY: 6.34, spawnX: 1.23, spawnY: 7.88 },
        { side: TunnelSide.RIGHT, row: 10, queue: [
              { color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
              { color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
            ], portalX: 5.84, portalY: 10.23, spawnX: 5.84, spawnY: 11.78 },
      ]

    return assembleFromSpecs({ level: 9, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, tunnels: tunnels, customPassengerSequence: buildLevel9PassengerSequence(specs, tunnels, cols, rows) })
  
}

function buildLevel9PassengerSequence(vehicles: VehicleSpec[], tunnels: TunnelSpec[], cols: number, rows: number): VehicleColorKey[] {

    // Matches the exact initial triangle ring & feeder arms shown in the Level 9 reference image
    const ringRows = [
      Array.from({ length: 3 }, () => ('red' as VehicleColorKey) ),    // 0..2: 6h gate -> bottom-right
      Array.from({ length: 7 }, () => ('blue' as VehicleColorKey) ),   // 3..9: 5h -> 3h junction
      Array.from({ length: 10 }, () => ('green' as VehicleColorKey) ), // 10..19: 2h -> 12h apex -> 11h
      Array.from({ length: 26 }, () => ('red' as VehicleColorKey) ),   // 20..45: 10h -> 9h -> 8h -> 7h -> 6h gate
    ].flat()

    const leftArmRows = [
      Array.from({ length: 6 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 2 }, () => ('brown' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 4 }, () => ('red' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('brown' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 2 }, () => ('yellow' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrderWithTunnels(vehicles, tunnels, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel10TrafficJamClassic(): LevelDefinition {

    const cols = 12
    const rows = 14
    const specs =
      [
        // Top cluster
        { x: 4.44, y: 0.78, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 6.16, y: 0.80, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 7.84, y: 0.76, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 3.15, y: 1.19, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 9.11, y: 1.25, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 4.47, y: 1.86, color: ('orange' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 6.16, y: 1.85, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 7.88, y: 1.86, color: ('orange' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        // Upper-mid 16-seat & 24-seat blocks + tunnel mouth 40-seat buses
        { x: 3.14, y: 2.86, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.18, widthOverrideCells: 0.76 },
        { x: 4.04, y: 2.88, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.18, widthOverrideCells: 0.76 },
        { x: 8.16, y: 2.94, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.18, widthOverrideCells: 0.76 },
        { x: 9.05, y: 2.93, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.18, widthOverrideCells: 0.76 },
        { x: 5.12, y: 3.50, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 6.16, y: 3.52, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 7.22, y: 3.54, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 1.97, y: 4.31, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 10.20, y: 4.28, color: ('brown' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 3.15, y: 4.63, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 4.05, y: 4.64, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 8.19, y: 4.70, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 9.05, y: 4.70, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 5.14, y: 4.97, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 6.17, y: 4.97, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 7.23, y: 4.99, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        // Middle spaced row (6 x 40-seat)
        { x: 1.94, y: 6.73, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 3.59, y: 6.74, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 5.25, y: 6.69, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 6.90, y: 6.69, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 8.56, y: 6.74, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 10.21, y: 6.73, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        // Angled middle-lower row (4 diagonal 40-seat + 1 vertical 40-seat + 1 vertical 24-seat)
        { x: 2.16, y: 8.75, color: ('red' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: 304.5, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 3.75, y: 8.75, color: ('cyan' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: 304.0, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 5.57, y: 8.80, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 8.18, y: 8.75, color: ('orange' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40, customAngleDeg: 235.6, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 9.89, y: 8.75, color: ('cyan' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40, customAngleDeg: 236.5, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 6.94, y: 9.06, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        // Lower horizontal 2-row block + center CYAN 40-seat UP
        { x: 2.29, y: 10.29, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 4.00, y: 10.30, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 5.70, y: 10.30, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 8.22, y: 10.29, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 9.93, y: 10.30, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 6.96, y: 10.86, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
        { x: 2.30, y: 11.11, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 4.01, y: 11.11, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 5.71, y: 11.11, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 8.23, y: 11.07, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        { x: 9.94, y: 11.07, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.62, widthOverrideCells: 0.76 },
        // Bottom fringe (6 x 24-seat)
        { x: 3.11, y: 12.23, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 4.32, y: 12.24, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 5.54, y: 12.20, color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 7.98, y: 12.23, color: ('orange' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 9.19, y: 12.24, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
        { x: 6.76, y: 12.62, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.38, widthOverrideCells: 0.76 },
      ]

    const tunnels =
      [
        { side: TunnelSide.LEFT, row: 2, queue: [
              { color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
              { color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
            ], portalX: 1.97, portalY: 2.92, spawnX: 1.97, spawnY: 4.31 },
        { side: TunnelSide.RIGHT, row: 2, queue: [
              { color: ('brown' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
              { color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.66, widthOverrideCells: 0.76 },
            ], portalX: 10.20, portalY: 2.89, spawnX: 10.20, spawnY: 4.28 },
      ]

    return assembleFromSpecs({ level: 10, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, tunnels: tunnels, customPassengerSequence: buildLevel10PassengerSequence(specs, tunnels, cols, rows) })
  
}

function buildLevel10PassengerSequence(vehicles: VehicleSpec[], tunnels: TunnelSpec[], cols: number, rows: number): VehicleColorKey[] {

    // Matches the exact initial heart-loop ring & feeder arms shown in the Level 10 reference image
    const ringRows = [
      Array.from({ length: 8 }, () => ('red' as VehicleColorKey) ),   // 0..7: 6h gate -> 4h bottom-right curve
      Array.from({ length: 13 }, () => ('cyan' as VehicleColorKey) ), // 8..20: 3h right curve -> 2h lobe -> upper-right dip
      Array.from({ length: 13 }, () => ('red' as VehicleColorKey) ),  // 21..33: 12h dip -> top-left lobe -> 9h junction
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),  // 34..41: 8h -> 7h bottom-left curve
      Array.from({ length: 4 }, () => ('red' as VehicleColorKey) ),   // 42..45: approaching 6h gate
    ].flat()

    const leftArmRows = [
      Array.from({ length: 4 }, () => ('cyan' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('orange' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 9 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 9 }, () => ('cyan' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrderWithTunnels(vehicles, tunnels, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel11GaragesClassic(): LevelDefinition {

    const cols = 12
    const rows = 13
    const specs =
      [
        // Top Horizontal Row (4 x 40-seat LEFT)
        { x: 2.23, y: 0.55, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 4.72, y: 0.55, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 7.21, y: 0.55, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 9.70, y: 0.55, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },

        // Orange Vertical Row (10 x 16-seat UP)
        { x: 1.47, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },
        { x: 2.46, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },
        { x: 3.47, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },
        { x: 4.47, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },
        { x: 5.47, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },
        { x: 6.47, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },
        { x: 7.48, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },
        { x: 8.47, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },
        { x: 9.48, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },
        { x: 10.48, y: 1.79, color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.78 },

        // Left Outer Column (6 x 40-seat)
        { x: 0.64, y: 1.32, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 0.64, y: 3.44, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 0.64, y: 5.54, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 0.64, y: 7.62, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 0.64, y: 9.73, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 0.64, y: 11.84, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },

        // Right Outer Column (6 x 40-seat)
        { x: 11.38, y: 1.27, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 11.38, y: 3.38, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 11.38, y: 5.48, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 11.38, y: 7.56, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 11.38, y: 9.69, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },
        { x: 11.38, y: 11.80, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.80 },

        // Upper-Mid Horizontal Row (4 x RIGHT)
        { x: 2.36, y: 2.99, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.92, widthOverrideCells: 0.82 },
        { x: 4.51, y: 2.99, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 },
        { x: 8.59, y: 2.91, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.80 },
        { x: 10.21, y: 2.91, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.38, widthOverrideCells: 0.80 },

        // Upper Verticals (8)
        { x: 1.80, y: 4.21, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.56, widthOverrideCells: 0.80 },
        { x: 2.72, y: 4.21, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, lengthOverrideCells: 1.36, widthOverrideCells: 0.78 },
        { x: 3.51, y: 4.21, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.36, widthOverrideCells: 0.78 },
        { x: 4.64, y: 4.45, color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.78 },
        { x: 7.26, y: 3.76, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.78 },
        { x: 8.27, y: 4.18, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, lengthOverrideCells: 1.34, widthOverrideCells: 0.76 },
        { x: 9.23, y: 4.18, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: 1.34, widthOverrideCells: 0.76 },
        { x: 10.29, y: 4.16, color: ('red' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.56, widthOverrideCells: 0.80 },

        // Mid-Upper Horizontals (3 x RIGHT)
        { x: 2.91, y: 5.38, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 8.11, y: 5.38, color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 10.22, y: 5.36, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.36, widthOverrideCells: 0.80 },

        // Center 5 Brown Buses (4 emerging from central garages + 1 center-middle)
        { x: 6.02, y: 3.60, color: ('brown' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.62, widthOverrideCells: 0.80 },
        { x: 2.81, y: 6.48, color: ('brown' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 6.02, y: 6.48, color: ('brown' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.58, widthOverrideCells: 0.80 },
        { x: 9.31, y: 6.44, color: ('brown' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 6.02, y: 9.20, color: ('brown' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },

        // Lower-Left Cluster (8)
        { x: 2.65, y: 7.49, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.36, widthOverrideCells: 0.80 },
        { x: 4.42, y: 7.49, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: 1.36, widthOverrideCells: 0.80 },
        { x: 1.94, y: 8.39, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.58, widthOverrideCells: 0.80 },
        { x: 3.54, y: 8.39, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.48, widthOverrideCells: 0.80 },
        { x: 2.24, y: 9.14, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 2.30, y: 9.91, color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 3.81, y: 9.52, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.54, widthOverrideCells: 0.78 },
        { x: 4.74, y: 9.32, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.78 },

        // Lower-Right Cluster (7)
        { x: 7.46, y: 8.31, color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.78 },
        { x: 9.26, y: 7.50, color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.90, widthOverrideCells: 0.82 },
        { x: 8.34, y: 8.70, color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.48, widthOverrideCells: 0.80 },
        { x: 9.45, y: 8.70, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.48, widthOverrideCells: 0.80 },
        { x: 10.43, y: 8.70, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.48, widthOverrideCells: 0.78 },
        { x: 7.82, y: 9.93, color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.88, widthOverrideCells: 0.82 },
        { x: 9.94, y: 9.93, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.82 },

        // Purple Vertical Row (10 x 24-seat DOWN)
        { x: 1.52, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 2.51, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 3.52, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 4.52, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 5.53, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 6.52, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 7.53, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 8.52, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 9.53, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
        { x: 10.51, y: 11.17, color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },

        // Bottom Horizontal Row (4 x 40-seat RIGHT)
        { x: 2.32, y: 12.49, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 4.82, y: 12.49, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 7.30, y: 12.49, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
        { x: 9.78, y: 12.49, color: ('yellow' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.94, widthOverrideCells: 0.82 },
      ]

    const tunnels =
      [
        // Top garage (UP)
        { side: TunnelSide.LEFT, row: 4, queue: [
              { color: ('brown' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: 1.62, widthOverrideCells: 0.80 },
            ], portalX: 6.02, portalY: 4.92, spawnX: 6.02, spawnY: 3.60, spawnDirection: Direction.UP },
        // Left garage (LEFT)
        { side: TunnelSide.LEFT, row: 6, queue: [
              { color: ('brown' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
            ], portalX: 4.22, portalY: 6.48, spawnX: 2.81, spawnY: 6.48, spawnDirection: Direction.LEFT },
        // Right garage (RIGHT)
        { side: TunnelSide.RIGHT, row: 6, queue: [
              { color: ('brown' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
            ], portalX: 7.82, portalY: 6.44, spawnX: 9.31, spawnY: 6.44, spawnDirection: Direction.RIGHT },
        // Bottom garage (DOWN)
        { side: TunnelSide.RIGHT, row: 8, queue: [
              { color: ('brown' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: 1.64, widthOverrideCells: 0.80 },
            ], portalX: 6.02, portalY: 7.86, spawnX: 6.02, spawnY: 9.20, spawnDirection: Direction.DOWN },
      ]

    return assembleFromSpecs({ level: 11, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: tunnels, customPassengerSequence: buildLevel11PassengerSequence(specs, tunnels, cols, rows) })
  
}

function buildLevel11PassengerSequence(vehicles: VehicleSpec[], tunnels: TunnelSpec[], cols: number, rows: number): VehicleColorKey[] {

    // Matches the cream oval ring & side feeder arm colors visible in the Level 11 reference screenshot
    const ringRows = [
      Array.from({ length: 6 }, () => ('brown' as VehicleColorKey) ),   // 0..5: 6h boarding gate -> lower-left
      Array.from({ length: 1 }, () => ('blue' as VehicleColorKey) ),    // 6: blue edge
      Array.from({ length: 10 }, () => ('yellow' as VehicleColorKey) ), // 7..16: bottom-right curve
      Array.from({ length: 9 }, () => ('blue' as VehicleColorKey) ),    // 17..25: right curve -> 3h
      Array.from({ length: 6 }, () => ('orange' as VehicleColorKey) ),  // 26..31: upper-right
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),    // 32..39: top arch (12h)
      Array.from({ length: 6 }, () => ('orange' as VehicleColorKey) ),  // 40..45: upper-left
      Array.from({ length: 6 }, () => ('blue' as VehicleColorKey) ),    // 46..51: left curve -> approaching 6h
    ].flat()

    const leftArmRows = [
      Array.from({ length: 12 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('cyan' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 7 }, () => ('purple' as VehicleColorKey) ),
      Array.from({ length: 5 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('green' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrderWithTunnels(vehicles, tunnels, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel12TrafficJamClassic(): LevelDefinition {

    const cols = 12
    const rows = 13
    const specs =
      [
        // #1
        { x: 8.84, y: 0.86, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 119.6, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #2
        { x: 7.17, y: 0.94, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -58.1, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #3
        { x: 4.17, y: 1.04, color: ('orange' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -120.3, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #4
        { x: 2.75, y: 1.45, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -57.9, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #5
        { x: 5.16, y: 1.49, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 120.2, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #6
        { x: 9.75, y: 1.59, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: -27.2, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #7
        { x: 5.55, y: 2.14, color: ('white' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 119.9, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #8
        { x: 10.52, y: 2.20, color: ('red' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 135.6, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #9
        { x: 7.40, y: 2.33, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, customAngleDeg: 104.3, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #10
        { x: 4.10, y: 2.41, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -135.2, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #11
        { x: 1.99, y: 2.52, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -134.9, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #12
        { x: 8.98, y: 2.63, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 59.6, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #13
        { x: 6.26, y: 2.93, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, customAngleDeg: 104.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #14
        { x: 2.99, y: 2.91, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 24, customAngleDeg: -76.2, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #15
        { x: 4.51, y: 3.51, color: ('white' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, customAngleDeg: -165.3, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #16
        { x: 1.10, y: 3.50, color: ('red' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 135.9, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #17
        { x: 7.73, y: 3.53, color: ('orange' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -27.9, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #18
        { x: 10.70, y: 3.71, color: ('red' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 44.2, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #19
        { x: 1.54, y: 4.10, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 135.2, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #20
        { x: 3.62, y: 4.12, color: ('cyan' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, customAngleDeg: -164.8, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #21
        { x: 10.04, y: 4.30, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 59.6, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #22
        { x: 5.98, y: 4.33, color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, customAngleDeg: 164.6, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #23
        { x: 8.13, y: 4.50, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, customAngleDeg: 103.8, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #24
        { x: 8.79, y: 4.51, color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24, customAngleDeg: -74.4, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #25
        { x: 2.30, y: 4.82, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 149.3, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #26
        { x: 6.78, y: 4.96, color: ('white' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: -27.2, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #27
        { x: 3.85, y: 5.00, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -150.4, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #28
        { x: 5.15, y: 5.17, color: ('cyan' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40, customAngleDeg: -120.6, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #29
        { x: 9.73, y: 5.60, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 60.0, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #30
        { x: 6.92, y: 5.69, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 150.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #31
        { x: 11.09, y: 5.70, color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 16, customAngleDeg: -76.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #32
        { x: 1.42, y: 5.85, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, customAngleDeg: 74.9, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #33
        { x: 8.15, y: 5.90, color: ('green' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 40, customAngleDeg: -28.0, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #34
        { x: 4.07, y: 6.04, color: ('yellow' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -135.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #35
        { x: 2.99, y: 6.04, color: ('cyan' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40, customAngleDeg: -120.6, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #36
        { x: 5.99, y: 6.86, color: ('green' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40, customAngleDeg: -120.3, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #37
        { x: 10.36, y: 6.84, color: ('cyan' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 16, customAngleDeg: -25.9, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #38
        { x: 7.13, y: 6.95, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 59.3, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #39
        { x: 9.06, y: 6.92, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 59.4, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #40
        { x: 5.18, y: 6.98, color: ('cyan' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -120.2, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #41
        { x: 1.95, y: 7.06, color: ('white' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 149.9, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #42
        { x: 4.11, y: 7.23, color: ('orange' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -150.2, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #43
        { x: 8.47, y: 7.46, color: ('white' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 59.5, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #44
        { x: 3.06, y: 7.67, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -119.9, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #45
        { x: 11.42, y: 7.81, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, customAngleDeg: 90.2, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #46
        { x: 10.48, y: 7.94, color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 24, customAngleDeg: -76.3, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #47
        { x: 1.65, y: 8.12, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 150.3, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #48
        { x: 6.20, y: 8.19, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 40, customAngleDeg: -150.2, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #49
        { x: 4.89, y: 8.38, color: ('green' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: -148.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #50
        { x: 7.97, y: 8.34, color: ('white' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24, customAngleDeg: 30.0, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #51
        { x: 9.63, y: 8.42, color: ('orange' as VehicleColorKey), direction: Direction.DOWN, capacity: 40, customAngleDeg: 106.0, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #52
        { x: 3.86, y: 8.76, color: ('cyan' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: -119.2, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #53
        { x: 2.79, y: 8.76, color: ('orange' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -135.2, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #54
        { x: 7.31, y: 9.21, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 149.6, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #55
        { x: 2.04, y: 9.20, color: ('white' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 47.1, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #56
        { x: 10.52, y: 9.31, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 76.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #57
        { x: 6.09, y: 9.28, color: ('cyan' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: -118.9, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #58
        { x: 5.10, y: 9.45, color: ('yellow' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 24, customAngleDeg: -135.5, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #59
        { x: 9.13, y: 9.65, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 29.3, lengthOverrideCells: 1.64, widthOverrideCells: 0.70 },
        // #60
        { x: 3.28, y: 9.81, color: ('red' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 132.6, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #61
        { x: 7.89, y: 10.03, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: -118.2, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #62
        { x: 4.47, y: 10.10, color: ('white' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: -133.8, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #63
        { x: 2.05, y: 10.39, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 31.8, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #64
        { x: 5.70, y: 10.52, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 119.6, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #65
        { x: 6.79, y: 10.52, color: ('red' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 24, customAngleDeg: -42.7, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #66
        { x: 10.70, y: 10.52, color: ('white' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 115.5, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #67
        { x: 8.74, y: 10.75, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 147.5, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #68
        { x: 3.54, y: 10.90, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 149.6, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #69
        { x: 7.54, y: 11.21, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 47.9, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
        // #70
        { x: 9.34, y: 11.31, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 134.3, lengthOverrideCells: 1.42, widthOverrideCells: 0.70 },
        // #71
        { x: 5.03, y: 11.31, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 31.0, lengthOverrideCells: 1.16, widthOverrideCells: 0.70 },
      ]

    return assembleFromSpecs({ level: 12, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, customPassengerSequence: buildLevel12PassengerSequence(specs, cols, rows) })
  
}

function buildLevel12PassengerSequence(vehicles: VehicleSpec[], cols: number, rows: number): VehicleColorKey[] {

    // Matches the cream pointed-eye ring & feeder arm colors visible in the Level 12 reference screenshot
    const ringRows = [
      Array.from({ length: 10 }, () => ('cyan' as VehicleColorKey) ),  // 0..9: 6h boarding gate -> 4h lower-right
      Array.from({ length: 4 }, () => ('white' as VehicleColorKey) ),  // 10..13: 3h-4h right curve
      Array.from({ length: 14 }, () => ('cyan' as VehicleColorKey) ),  // 14..27: 2h -> 12h top arch -> 10h
      Array.from({ length: 4 }, () => ('white' as VehicleColorKey) ),  // 28..31: 9h-10h left edge
      Array.from({ length: 14 }, () => ('green' as VehicleColorKey) ), // 32..45: 8h -> 7h -> approaching 6h
    ].flat()

    const leftArmRows = [
      Array.from({ length: 5 }, () => ('cyan' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 3 }, () => ('white' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 9 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 7 }, () => ('green' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrder(vehicles, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel13TrafficJamClassic(): LevelDefinition {

    const cols = 12
    const rows = 13
    const specs =
      [
        // Top Red Horizontal + V-Chevron (6)
        { x: 2.92, y: 1.45, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, customAngleDeg: 180.0, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 5.25, y: 0.87, color: ('red' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 16, customAngleDeg: -42.0, isMystery: false, lengthOverrideCells: 1.08, widthOverrideCells: 0.66 },
        { x: 4.92, y: 1.77, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: -137.0, isMystery: false, lengthOverrideCells: 1.08, widthOverrideCells: 0.66 },
        { x: 6.80, y: 0.84, color: ('red' as VehicleColorKey), direction: Direction.UP_LEFT, capacity: 16, customAngleDeg: -138.0, isMystery: false, lengthOverrideCells: 1.08, widthOverrideCells: 0.66 },
        { x: 7.07, y: 1.81, color: ('red' as VehicleColorKey), direction: Direction.UP_RIGHT, capacity: 16, customAngleDeg: -42.0, isMystery: false, lengthOverrideCells: 1.08, widthOverrideCells: 0.66 },
        { x: 9.00, y: 1.46, color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, customAngleDeg: 0.0, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },

        // 3 Left Glossy Purple Tunnel Peeking Red (40-seat)
        { x: 3.61, y: 4.63, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, customAngleDeg: 180.0, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 3.64, y: 7.47, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, customAngleDeg: 180.0, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 3.63, y: 10.27, color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, customAngleDeg: 180.0, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },

        // 3 Right Glossy Purple Tunnel Peeking White (40-seat)
        { x: 8.31, y: 3.29, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, customAngleDeg: 0.0, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 8.34, y: 6.10, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, customAngleDeg: 0.0, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 8.35, y: 8.90, color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, customAngleDeg: 0.0, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },

        // 9 Center Spine Mystery '?' Buses (16-seat DOWN)
        { x: 6.00, y: 2.12, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.12, widthOverrideCells: 0.66 },
        { x: 6.00, y: 3.35, color: ('orange' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.12, widthOverrideCells: 0.66 },
        { x: 6.00, y: 4.57, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.12, widthOverrideCells: 0.66 },
        { x: 6.00, y: 5.79, color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.12, widthOverrideCells: 0.66 },
        { x: 6.00, y: 7.02, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.12, widthOverrideCells: 0.66 },
        { x: 6.00, y: 8.26, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.12, widthOverrideCells: 0.66 },
        { x: 6.00, y: 9.46, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.12, widthOverrideCells: 0.66 },
        { x: 6.00, y: 10.69, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.12, widthOverrideCells: 0.66 },
        { x: 6.00, y: 11.91, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 16, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.12, widthOverrideCells: 0.66 },

        // 4 Left-of-Spine Mystery '?' Buses (24-seat DOWN)
        { x: 5.04, y: 3.03, color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },
        { x: 5.04, y: 6.05, color: ('white' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },
        { x: 5.04, y: 8.86, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },
        { x: 5.04, y: 11.45, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },

        // 3 Right-of-Spine Mystery '?' Buses (24-seat DOWN)
        { x: 6.87, y: 4.69, color: ('red' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },
        { x: 6.87, y: 7.50, color: ('blue' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },
        { x: 6.87, y: 10.36, color: ('yellow' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, customAngleDeg: 90.0, isMystery: true, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },

        // Left Wing Diagonals (20 buses, DOWN_LEFT 137.4 deg)
        { x: 1.81, y: 2.54, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 2.88, y: 2.60, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 3.64, y: 2.95, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 3.98, y: 3.60, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.08, widthOverrideCells: 0.66 },
        { x: 1.43, y: 4.01, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 2.17, y: 4.25, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 1.53, y: 5.80, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 2.72, y: 5.70, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 3.58, y: 5.87, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 4.03, y: 6.47, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 16, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.08, widthOverrideCells: 0.66 },
        { x: 2.02, y: 7.17, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 1.70, y: 8.44, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 2.57, y: 8.61, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 3.61, y: 8.69, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 3.98, y: 9.31, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },
        { x: 2.19, y: 9.93, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 1.92, y: 11.24, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 2.86, y: 11.36, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 3.57, y: 11.62, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 40, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 4.02, y: 12.14, color: ('green' as VehicleColorKey), direction: Direction.DOWN_LEFT, capacity: 24, customAngleDeg: 137.4, isMystery: false, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },

        // Right Wing Diagonals (20 buses, DOWN_RIGHT 42.4 deg)
        { x: 8.26, y: 2.24, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },
        { x: 9.71, y: 2.53, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 10.60, y: 2.34, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 9.37, y: 4.33, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 10.24, y: 4.14, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 8.42, y: 4.54, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 7.97, y: 5.05, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 16, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.08, widthOverrideCells: 0.66 },
        { x: 10.01, y: 5.88, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 10.80, y: 5.62, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 10.20, y: 7.07, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 9.27, y: 7.23, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 8.42, y: 7.41, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 7.95, y: 7.89, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },
        { x: 9.85, y: 8.65, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 10.16, y: 9.81, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 9.38, y: 10.02, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 8.26, y: 10.22, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 8.23, y: 11.24, color: ('cyan' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 9.84, y: 11.54, color: ('orange' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 40, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
        { x: 7.58, y: 11.74, color: ('green' as VehicleColorKey), direction: Direction.DOWN_RIGHT, capacity: 24, customAngleDeg: 42.4, isMystery: false, lengthOverrideCells: 1.30, widthOverrideCells: 0.66 },
      ]

    const tunnels =
      [
        // 3 Left Glossy Purple Tunnels (each queued with 2 x 40-seat LEFT)
        { side: TunnelSide.LEFT, row: 4, queue: [
            { color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
            { color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
          ], portalX: 4.86, portalY: 4.63, spawnX: 3.61, spawnY: 4.63, spawnDirection: Direction.LEFT },
        { side: TunnelSide.LEFT, row: 7, queue: [
            { color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
            { color: ('red' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
          ], portalX: 4.86, portalY: 7.47, spawnX: 3.64, spawnY: 7.47, spawnDirection: Direction.LEFT },
        { side: TunnelSide.LEFT, row: 10, queue: [
            { color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
            { color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
          ], portalX: 4.86, portalY: 10.27, spawnX: 3.63, spawnY: 10.27, spawnDirection: Direction.LEFT },
        // 3 Right Glossy Purple Tunnels (each queued with 2 x 40-seat RIGHT)
        { side: TunnelSide.RIGHT, row: 3, queue: [
            { color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
            { color: ('orange' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
          ], portalX: 7.08, portalY: 3.29, spawnX: 8.31, spawnY: 3.29, spawnDirection: Direction.RIGHT },
        { side: TunnelSide.RIGHT, row: 6, queue: [
            { color: ('red' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
            { color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
          ], portalX: 7.08, portalY: 6.10, spawnX: 8.34, spawnY: 6.10, spawnDirection: Direction.RIGHT },
        { side: TunnelSide.RIGHT, row: 9, queue: [
            { color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
            { color: ('green' as VehicleColorKey), direction: Direction.RIGHT, capacity: 40, lengthOverrideCells: 1.46, widthOverrideCells: 0.66 },
          ], portalX: 7.08, portalY: 8.90, spawnX: 8.35, spawnY: 8.90, spawnDirection: Direction.RIGHT },
      ]

    return assembleFromSpecs({ level: 13, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: true, tunnels: tunnels, customPassengerSequence: buildLevel13PassengerSequence(specs, tunnels, cols, rows) })
  
}

function buildLevel13PassengerSequence(vehicles: VehicleSpec[], tunnels: TunnelSpec[], cols: number, rows: number): VehicleColorKey[] {

    // Matches the cream oval ring & side feeder arm colors visible in the Level 13 reference screenshot
    const ringRows = [
      Array.from({ length: 7 }, () => ('blue' as VehicleColorKey) ),    // 0..6: 6h boarding gate -> 4h lower-right
      Array.from({ length: 10 }, () => ('red' as VehicleColorKey) ),    // 7..16: 4h -> 3h -> 2h upper-right
      Array.from({ length: 12 }, () => ('green' as VehicleColorKey) ),  // 17..28: 2h -> 12h top arch -> 10h30
      Array.from({ length: 15 }, () => ('red' as VehicleColorKey) ),    // 29..43: 10h30 -> 9h -> 7h -> approaching 6h
    ].flat()

    const leftArmRows = [
      Array.from({ length: 7 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 9 }, () => ('yellow' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 5 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('red' as VehicleColorKey) ),
      Array.from({ length: 7 }, () => ('cyan' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrderWithTunnels(vehicles, tunnels, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel14TrafficJamClassic(): LevelDefinition {

    const cols = 14
    const rows = 11
    const scale = 23.6
    const x0 = 4.5
    const y0 = 49.0

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.24 : (cap <= 24 ? 1.48 : 1.66))); }

    
      function bus(px: number, py: number, color: VehicleColorKey, dir: Direction, cap: number, isMystery: boolean = false): VehicleSpec { return ({ x: (px - x0) / scale, y: (py - y0) / scale, color: color, direction: dir, capacity: cap, customAngleDeg: DIRECTION_META[dir].angleDeg, isMystery: isMystery, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.72 }); }

    const specs =
      [
        // Group A: Left tunnel emerging purple + top-left vertical pair (3)
        bus(24.0, 104.0, ('purple' as VehicleColorKey), Direction.DOWN, 24),
        bus(70.5, 74.0, ('cyan' as VehicleColorKey), Direction.UP, 24),
        bus(89.0, 74.0, ('green' as VehicleColorKey), Direction.UP, 24),

        // Group B: Top 3 horizontal bands + top-right vertical pair (13)
        bus(129.5, 65.5, ('orange' as VehicleColorKey), Direction.LEFT, 40),
        bus(187.0, 66.0, ('cyan' as VehicleColorKey), Direction.LEFT, 40),
        bus(244.0, 66.5, ('blue' as VehicleColorKey), Direction.LEFT, 40, true),
        bus(304.0, 68.5, ('green' as VehicleColorKey), Direction.LEFT, 40),

        bus(129.5, 83.5, ('white' as VehicleColorKey), Direction.RIGHT, 40),
        bus(187.0, 84.0, ('white' as VehicleColorKey), Direction.RIGHT, 40),
        bus(244.5, 85.5, ('green' as VehicleColorKey), Direction.RIGHT, 40, true),

        bus(120.0, 102.5, ('orange' as VehicleColorKey), Direction.LEFT, 40, true),
        bus(170.0, 101.5, ('purple' as VehicleColorKey), Direction.LEFT, 24, true),
        bus(210.0, 101.5, ('white' as VehicleColorKey), Direction.LEFT, 24),
        bus(253.5, 101.5, ('orange' as VehicleColorKey), Direction.LEFT, 24),
        bus(290.0, 93.5, ('cyan' as VehicleColorKey), Direction.DOWN, 16, true),
        bus(314.0, 94.0, ('white' as VehicleColorKey), Direction.UP, 16),

        // Group C: Upper-mid block (8)
        bus(58.0, 118.0, ('green' as VehicleColorKey), Direction.UP, 24),
        bus(80.0, 117.0, ('white' as VehicleColorKey), Direction.UP, 24),
        bus(138.0, 119.5, ('green' as VehicleColorKey), Direction.RIGHT, 40),
        bus(198.0, 119.5, ('white' as VehicleColorKey), Direction.RIGHT, 24),
        bus(240.0, 120.0, ('white' as VehicleColorKey), Direction.RIGHT, 24),
        bus(283.0, 120.0, ('cyan' as VehicleColorKey), Direction.RIGHT, 24),

        bus(195.5, 138.0, ('cyan' as VehicleColorKey), Direction.RIGHT, 24),
        bus(240.5, 138.0, ('white' as VehicleColorKey), Direction.RIGHT, 24),

        // Spine & Right middle + right tunnel emerging blue (20)
        bus(100.0, 136.0, ('white' as VehicleColorKey), Direction.UP, 40, true),
        bus(122.0, 155.5, ('cyan' as VehicleColorKey), Direction.UP, 40, true),
        bus(144.0, 150.0, ('green' as VehicleColorKey), Direction.UP, 24),
        bus(165.5, 154.0, ('white' as VehicleColorKey), Direction.UP, 40),
        bus(185.5, 172.5, ('white' as VehicleColorKey), Direction.DOWN, 40),
        bus(215.0, 157.5, ('green' as VehicleColorKey), Direction.LEFT, 24),
        bus(270.0, 154.5, ('orange' as VehicleColorKey), Direction.DOWN, 40, true),
        bus(290.0, 151.5, ('orange' as VehicleColorKey), Direction.DOWN, 24),
        bus(320.5, 163.0, ('blue' as VehicleColorKey), Direction.UP, 24),

        bus(67.0, 151.0, ('orange' as VehicleColorKey), Direction.LEFT, 24),
        bus(15.0, 168.0, ('green' as VehicleColorKey), Direction.DOWN, 24),
        bus(37.0, 178.5, ('green' as VehicleColorKey), Direction.DOWN, 16),
        bus(60.5, 178.5, ('white' as VehicleColorKey), Direction.UP, 24),
        bus(79.5, 179.0, ('cyan' as VehicleColorKey), Direction.UP, 24),
        bus(99.5, 180.0, ('green' as VehicleColorKey), Direction.UP, 24),

        bus(206.0, 191.0, ('blue' as VehicleColorKey), Direction.UP, 40, true),
        bus(227.0, 191.0, ('cyan' as VehicleColorKey), Direction.UP, 40),
        bus(250.0, 173.0, ('green' as VehicleColorKey), Direction.DOWN, 40, true),
        bus(270.0, 202.5, ('cyan' as VehicleColorKey), Direction.DOWN, 40),
        bus(290.0, 202.5, ('white' as VehicleColorKey), Direction.DOWN, 40, true),

        // Lower-mid block (10)
        bus(80.5, 205.0, ('white' as VehicleColorKey), Direction.LEFT, 40),
        bus(81.0, 223.5, ('white' as VehicleColorKey), Direction.LEFT, 40),
        bus(121.5, 209.5, ('orange' as VehicleColorKey), Direction.UP, 40),
        bus(143.5, 189.5, ('cyan' as VehicleColorKey), Direction.UP, 40),
        bus(173.0, 206.5, ('green' as VehicleColorKey), Direction.LEFT, 24),
        bus(250.0, 218.0, ('purple' as VehicleColorKey), Direction.DOWN, 24, true),

        bus(16.0, 217.0, ('orange' as VehicleColorKey), Direction.DOWN, 24),
        bus(38.0, 218.0, ('cyan' as VehicleColorKey), Direction.DOWN, 40, true),
        bus(156.5, 225.5, ('green' as VehicleColorKey), Direction.LEFT, 40, true),
        bus(208.5, 226.5, ('green' as VehicleColorKey), Direction.LEFT, 40),

        // Bottom vertical & horizontal clusters (13)
        bus(16.0, 260.5, ('green' as VehicleColorKey), Direction.DOWN, 24),
        bus(37.0, 262.5, ('white' as VehicleColorKey), Direction.DOWN, 24),
        bus(58.5, 258.0, ('cyan' as VehicleColorKey), Direction.UP, 24),
        bus(77.5, 255.5, ('orange' as VehicleColorKey), Direction.UP, 24),
        bus(98.0, 254.5, ('cyan' as VehicleColorKey), Direction.UP, 24),

        bus(127.5, 245.5, ('blue' as VehicleColorKey), Direction.RIGHT, 16, true),
        bus(127.5, 265.0, ('white' as VehicleColorKey), Direction.RIGHT, 16),
        bus(174.5, 245.0, ('orange' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(174.0, 265.0, ('white' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(232.0, 246.0, ('white' as VehicleColorKey), Direction.RIGHT, 40),
        bus(231.0, 266.5, ('green' as VehicleColorKey), Direction.RIGHT, 40),
        bus(270.0, 253.5, ('green' as VehicleColorKey), Direction.DOWN, 40),
        bus(291.0, 253.0, ('blue' as VehicleColorKey), Direction.DOWN, 40, true),

        // Bottom row (5)
        bus(42.5, 292.5, ('green' as VehicleColorKey), Direction.LEFT, 40),
        bus(101.0, 285.5, ('orange' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(158.0, 283.0, ('cyan' as VehicleColorKey), Direction.RIGHT, 40),
        bus(217.5, 285.5, ('green' as VehicleColorKey), Direction.RIGHT, 40),
        bus(273.0, 284.5, ('cyan' as VehicleColorKey), Direction.RIGHT, 40),
      ]

    const tunnels =
      [
        { side: TunnelSide.LEFT, row: 1, queue: [
              { color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('orange' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('green' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('purple' as VehicleColorKey), direction: Direction.DOWN, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
            ], portalX: (24.0 - x0) / scale, portalY: (76.0 - y0) / scale, spawnX: (24.0 - x0) / scale, spawnY: (104.0 - y0) / scale, spawnDirection: Direction.DOWN },
        { side: TunnelSide.RIGHT, row: 6, queue: [
              { color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
            ], portalX: (320.5 - x0) / scale, portalY: (193.0 - y0) / scale, spawnX: (320.5 - x0) / scale, spawnY: (163.0 - y0) / scale, spawnDirection: Direction.UP },
      ]

    return assembleFromSpecs({ level: 14, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: tunnels, customPassengerSequence: buildLevel14PassengerSequence(specs, tunnels, cols, rows) })
  
}

function buildLevel14PassengerSequence(vehicles: VehicleSpec[], tunnels: TunnelSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 8 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('cyan' as VehicleColorKey) ),
      Array.from({ length: 12 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 14 }, () => ('orange' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 8 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 8 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('orange' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrderWithTunnels(vehicles, tunnels, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel15TrafficJamClassic(): LevelDefinition {

    const cols = 14
    const rows = 11

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.24 : (cap <= 24 ? 1.48 : 1.66))); }

    
      function bus(x: number, y: number, color: VehicleColorKey, dir: Direction, cap: number, isMystery: boolean = false): VehicleSpec { return ({ x: x, y: y, color: color, direction: dir, capacity: cap, customAngleDeg: DIRECTION_META[dir].angleDeg, isMystery: isMystery, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.72 }); }

    const specs =
      [
        // Top band (Row A & Row B + top-right tunnel emergent bus)
        bus(1.40, 0.95, ('green' as VehicleColorKey), Direction.LEFT, 40),
        bus(3.28, 0.95, ('white' as VehicleColorKey), Direction.LEFT, 40),
        bus(5.16, 0.95, ('orange' as VehicleColorKey), Direction.LEFT, 40, true),
        bus(7.04, 0.95, ('cyan' as VehicleColorKey), Direction.LEFT, 40),
        bus(8.92, 0.95, ('white' as VehicleColorKey), Direction.LEFT, 40, true),
        bus(11.60, 1.00, ('purple' as VehicleColorKey), Direction.LEFT, 24),

        bus(1.40, 1.85, ('cyan' as VehicleColorKey), Direction.LEFT, 40),
        bus(3.28, 1.85, ('green' as VehicleColorKey), Direction.LEFT, 40, true),
        bus(5.16, 1.85, ('blue' as VehicleColorKey), Direction.LEFT, 40),
        bus(7.04, 1.85, ('orange' as VehicleColorKey), Direction.LEFT, 40),
        bus(8.92, 1.85, ('green' as VehicleColorKey), Direction.LEFT, 40),
        bus(10.75, 1.85, ('white' as VehicleColorKey), Direction.LEFT, 24, true),

        // Left vertical wing (3 staggered columns + horizontal cap)
        bus(0.95, 3.30, ('orange' as VehicleColorKey), Direction.UP, 40),
        bus(0.95, 5.20, ('cyan' as VehicleColorKey), Direction.UP, 40, true),
        bus(0.95, 7.10, ('green' as VehicleColorKey), Direction.UP, 40),

        bus(1.85, 3.30, ('white' as VehicleColorKey), Direction.UP, 40),
        bus(1.85, 5.20, ('purple' as VehicleColorKey), Direction.UP, 40, true),
        bus(1.85, 7.10, ('blue' as VehicleColorKey), Direction.DOWN, 40),

        bus(2.75, 3.25, ('cyan' as VehicleColorKey), Direction.UP, 24),
        bus(2.75, 5.05, ('orange' as VehicleColorKey), Direction.UP, 40),
        bus(2.75, 6.95, ('white' as VehicleColorKey), Direction.UP, 40, true),
        bus(1.45, 8.45, ('green' as VehicleColorKey), Direction.LEFT, 40),

        // Upper-mid pinwheel vault
        bus(4.25, 2.85, ('blue' as VehicleColorKey), Direction.LEFT, 40),
        bus(4.25, 3.72, ('orange' as VehicleColorKey), Direction.LEFT, 40, true),
        bus(6.05, 2.85, ('white' as VehicleColorKey), Direction.RIGHT, 40),
        bus(6.05, 3.72, ('green' as VehicleColorKey), Direction.RIGHT, 40),

        bus(7.55, 3.35, ('cyan' as VehicleColorKey), Direction.UP, 40, true),
        bus(8.45, 3.35, ('orange' as VehicleColorKey), Direction.UP, 40),

        bus(9.95, 2.85, ('green' as VehicleColorKey), Direction.RIGHT, 40),
        bus(9.95, 3.72, ('cyan' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(11.55, 3.10, ('purple' as VehicleColorKey), Direction.UP, 24),

        // Center spine & core horizontal lock
        bus(3.75, 5.25, ('green' as VehicleColorKey), Direction.DOWN, 40, true),
        bus(4.65, 5.25, ('white' as VehicleColorKey), Direction.UP, 40),

        bus(6.15, 4.70, ('orange' as VehicleColorKey), Direction.LEFT, 40),
        bus(6.15, 5.58, ('blue' as VehicleColorKey), Direction.LEFT, 40, true),
        bus(8.05, 4.70, ('white' as VehicleColorKey), Direction.RIGHT, 40),
        bus(8.05, 5.58, ('green' as VehicleColorKey), Direction.RIGHT, 40),

        bus(9.50, 5.25, ('orange' as VehicleColorKey), Direction.UP, 40, true),
        bus(10.40, 5.25, ('cyan' as VehicleColorKey), Direction.DOWN, 40),
        bus(11.65, 4.95, ('white' as VehicleColorKey), Direction.RIGHT, 24),
        bus(11.65, 5.82, ('orange' as VehicleColorKey), Direction.RIGHT, 24, true),

        // Lower-mid interlocking block
        bus(4.25, 6.68, ('white' as VehicleColorKey), Direction.LEFT, 40),
        bus(4.25, 7.56, ('orange' as VehicleColorKey), Direction.LEFT, 40),

        bus(5.70, 7.15, ('cyan' as VehicleColorKey), Direction.DOWN, 40),
        bus(6.60, 7.15, ('green' as VehicleColorKey), Direction.DOWN, 40, true),

        bus(8.10, 6.68, ('cyan' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(8.10, 7.56, ('green' as VehicleColorKey), Direction.RIGHT, 40),
        bus(9.95, 6.68, ('white' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(9.95, 7.56, ('blue' as VehicleColorKey), Direction.RIGHT, 40),
        bus(11.55, 7.15, ('green' as VehicleColorKey), Direction.DOWN, 40),

        // Right outer column
        bus(12.95, 3.25, ('orange' as VehicleColorKey), Direction.DOWN, 40),
        bus(12.95, 5.15, ('cyan' as VehicleColorKey), Direction.DOWN, 40, true),
        bus(12.95, 7.05, ('white' as VehicleColorKey), Direction.DOWN, 40),

        // Lower band + bottom-left tunnel emergent bus
        bus(3.90, 8.55, ('cyan' as VehicleColorKey), Direction.LEFT, 40, true),
        bus(5.80, 8.55, ('orange' as VehicleColorKey), Direction.LEFT, 40),
        bus(7.70, 8.55, ('white' as VehicleColorKey), Direction.LEFT, 40),
        bus(9.60, 8.55, ('green' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(11.50, 8.55, ('orange' as VehicleColorKey), Direction.RIGHT, 40),
        bus(12.95, 9.15, ('green' as VehicleColorKey), Direction.DOWN, 40),

        bus(2.35, 9.85, ('blue' as VehicleColorKey), Direction.RIGHT, 24),
        bus(4.10, 9.85, ('green' as VehicleColorKey), Direction.RIGHT, 40),
        bus(5.98, 9.85, ('cyan' as VehicleColorKey), Direction.RIGHT, 40),
        bus(7.86, 9.85, ('white' as VehicleColorKey), Direction.RIGHT, 40),
        bus(9.74, 9.85, ('orange' as VehicleColorKey), Direction.RIGHT, 40),
        bus(11.48, 9.85, ('purple' as VehicleColorKey), Direction.RIGHT, 24),
      ]

    const tunnels =
      [
        { side: TunnelSide.RIGHT, row: 0, queue: [
              { color: ('purple' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('cyan' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('green' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('orange' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
            ], portalX: 13.05, portalY: 1.00, spawnX: 11.60, spawnY: 1.00, spawnDirection: Direction.LEFT },
        { side: TunnelSide.LEFT, row: 9, queue: [
              { color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('white' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('blue' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
              { color: ('cyan' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.72 },
            ], portalX: 0.95, portalY: 9.85, spawnX: 2.35, spawnY: 9.85, spawnDirection: Direction.RIGHT },
      ]

    return assembleFromSpecs({ level: 15, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: tunnels, customPassengerSequence: buildLevel15PassengerSequence(specs, tunnels, cols, rows) })
  
}

function buildLevel15PassengerSequence(vehicles: VehicleSpec[], tunnels: TunnelSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 10 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 12 }, () => ('cyan' as VehicleColorKey) ),
      Array.from({ length: 12 }, () => ('white' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 8 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('green' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 8 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrderWithTunnels(vehicles, tunnels, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel16TrafficJamClassic(): LevelDefinition {

    const cols = 14
    const rows = 11

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.24 : (cap <= 24 ? 1.32 : 1.66))); }

    
      function bus(x: number, y: number, color: VehicleColorKey, dir: Direction, cap: number, isRotate: boolean = false): VehicleSpec { return ({ x: x, y: y, color: color, direction: dir, capacity: cap, customAngleDeg: DIRECTION_META[dir].angleDeg, isRotate: isRotate, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.68 }); }

     function rowY(row: number): number { return (0.85 + row * 0.82); }

    const specs =
      [
        // Left Wing: 12 staggered horizontal buses (7 rotate, 5 arrow)
        bus(2.65, rowY(0), ('red' as VehicleColorKey), Direction.RIGHT, 40),
        bus(3.55, rowY(1), ('green' as VehicleColorKey), Direction.RIGHT, 40),
        bus(4.95, rowY(2), ('purple' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(3.10, rowY(3), ('yellow' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(4.00, rowY(4), ('blue' as VehicleColorKey), Direction.RIGHT, 40),
        bus(4.95, rowY(5), ('purple' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(4.00, rowY(6), ('yellow' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(3.10, rowY(7), ('purple' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(4.00, rowY(8), ('blue' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(4.95, rowY(9), ('red' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(4.00, rowY(10), ('blue' as VehicleColorKey), Direction.RIGHT, 40),
        bus(3.10, rowY(11), ('green' as VehicleColorKey), Direction.RIGHT, 40),

        // Center Spine & Row 7 horizontal bus (5 buses: 2 rotate vertical, 2 arrow vertical, 1 arrow horizontal)
        bus(7.00, 2.02, ('red' as VehicleColorKey), Direction.UP, 40),
        bus(7.00, 4.16, ('cyan' as VehicleColorKey), Direction.DOWN, 40, true),
        bus(7.00, rowY(6), ('green' as VehicleColorKey), Direction.RIGHT, 40),
        bus(7.00, 7.36, ('purple' as VehicleColorKey), Direction.DOWN, 40, true),
        bus(7.00, 9.35, ('red' as VehicleColorKey), Direction.DOWN, 40),

        // Flanking Left-of-Center & Right-of-Center Vertical Columns (4 pairs = 8 medium 24-seat arrow buses)
        bus(5.95, 1.44, ('red' as VehicleColorKey), Direction.UP, 24),
        bus(8.05, 1.44, ('green' as VehicleColorKey), Direction.UP, 24),
        bus(5.95, 3.72, ('orange' as VehicleColorKey), Direction.UP, 24),
        bus(8.05, 3.72, ('yellow' as VehicleColorKey), Direction.UP, 24),
        bus(5.95, 6.95, ('cyan' as VehicleColorKey), Direction.UP, 24),
        bus(8.05, 6.95, ('blue' as VehicleColorKey), Direction.UP, 24),
        bus(5.95, 9.28, ('cyan' as VehicleColorKey), Direction.UP, 24),
        bus(8.05, 9.28, ('orange' as VehicleColorKey), Direction.UP, 24),

        // Right Wing: 12 staggered horizontal buses (3 rotate, 9 arrow)
        bus(11.35, rowY(0), ('red' as VehicleColorKey), Direction.RIGHT, 40),
        bus(10.65, rowY(1), ('purple' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(9.05, rowY(2), ('green' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(11.00, rowY(3), ('blue' as VehicleColorKey), Direction.RIGHT, 40),
        bus(10.10, rowY(4), ('orange' as VehicleColorKey), Direction.RIGHT, 40, true),
        bus(9.05, rowY(5), ('blue' as VehicleColorKey), Direction.RIGHT, 40),
        bus(10.15, rowY(6), ('orange' as VehicleColorKey), Direction.RIGHT, 40),
        bus(11.05, rowY(7), ('blue' as VehicleColorKey), Direction.RIGHT, 40),
        bus(10.10, rowY(8), ('red' as VehicleColorKey), Direction.RIGHT, 40),
        bus(9.05, rowY(9), ('green' as VehicleColorKey), Direction.RIGHT, 40),
        bus(10.10, rowY(10), ('red' as VehicleColorKey), Direction.RIGHT, 40),
        bus(11.00, rowY(11), ('green' as VehicleColorKey), Direction.RIGHT, 40),
      ]

    return assembleFromSpecs({ level: 16, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: [], customPassengerSequence: buildLevel16PassengerSequence(specs, cols, rows) })
  
}

function buildLevel16PassengerSequence(vehicles: VehicleSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 10 }, () => ('red' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('purple' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 6 }, () => ('red' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('yellow' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 6 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('purple' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('orange' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )

    const exitOrder = computeExitOrderWithRotate(vehicles, cols, rows, [])
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel17TrafficJamClassic(): LevelDefinition {

    const cols = 14
    const rows = 11

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.18 : (cap <= 24 ? 1.46 : 1.76))); }

    function dirForAngle(angleDeg: number): Direction {

      const norm = ((angleDeg % 360) + 360) % 360
      return (norm < 45 || norm >= 315 ? Direction.RIGHT : (norm < 135 ? Direction.DOWN : (norm < 225 ? Direction.LEFT : Direction.UP)))
    
}

    
      function bus(x: number, y: number, color: VehicleColorKey, angleDeg: number, cap: number, isRotate: boolean = false): VehicleSpec { return ({ x: x, y: y, color: color, direction: dirForAngle(angleDeg), capacity: cap, customAngleDeg: ((angleDeg % 360) + 360) % 360, isRotate: isRotate, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.72 }); }

     function ortho(x: number, y: number, color: VehicleColorKey, dir: Direction, cap: number, isRotate: boolean = false): VehicleSpec { return (bus(x, y, color, DIRECTION_META[dir].angleDeg, cap, isRotate)); }

    // Orthogonal local axes (u along 30°, v along 120°) for clean diagonal petal placement
    const c30 = 0.8660254
    const s30 = 0.5
    function tlPetal(u: number, v: number, color: VehicleColorKey, angleDeg: number, cap: number, isRotate: boolean = false): VehicleSpec {

      const ax = 3.96
      const ay = 2.70
      return bus(ax + u * c30 - v * s30, ay + u * s30 + v * c30, color, angleDeg, cap, isRotate)
    
}

    // Mirror TL across x = 7.0
    function trPetal(u: number, v: number, color: VehicleColorKey, mirrorAngleFromTL: number, cap: number, isRotate: boolean = false): VehicleSpec {

      const ax = 3.96
      const ay = 2.70
      const tlx = ax + u * c30 - v * s30
      const tly = ay + u * s30 + v * c30
      return bus(14.0 - tlx, tly, color, mirrorAngleFromTL, cap, isRotate)
    
}

    // Mirror TL across y = 5.22
    function blPetal(u: number, v: number, color: VehicleColorKey, angleDeg: number, cap: number, isRotate: boolean = false): VehicleSpec {

      const ax = 3.96
      const ay = 2.70
      const tlx = ax + u * c30 - v * s30
      const tly = ay + u * s30 + v * c30
      return bus(tlx, 10.44 - tly, color, angleDeg, cap, isRotate)
    
}

    // Point-reflect TL across (7.0, 5.22)
    function brPetal(u: number, v: number, color: VehicleColorKey, angleDeg: number, cap: number, isRotate: boolean = false): VehicleSpec {

      const ax = 3.96
      const ay = 2.70
      const tlx = ax + u * c30 - v * s30
      const tly = ay + u * s30 + v * c30
      return bus(14.0 - tlx, 10.44 - tly, color, angleDeg, cap, isRotate)
    
}

    const specs =
      [
        // Top pair (2x 16-seat UP) & top corner horizontals (2x 40-seat rotate)
        ortho(4.62, 0.58, ('white' as VehicleColorKey), Direction.RIGHT, 40, true),
        ortho(6.50, 0.58, ('orange' as VehicleColorKey), Direction.UP, 16),
        ortho(7.50, 0.58, ('orange' as VehicleColorKey), Direction.UP, 16),
        ortho(9.38, 0.58, ('cyan' as VehicleColorKey), Direction.LEFT, 40, true),

        // Upper horizontal bar (40-seat LEFT)
        ortho(7.00, 1.72, ('yellow' as VehicleColorKey), Direction.LEFT, 40),

        // Center vertical spine (4x 24-seat) + flanking 16-seat GREENS
        ortho(7.00, 2.88, ('red' as VehicleColorKey), Direction.UP, 24),
        ortho(7.00, 4.44, ('purple' as VehicleColorKey), Direction.DOWN, 24, true),
        ortho(7.00, 6.00, ('blue' as VehicleColorKey), Direction.DOWN, 24, true),
        ortho(7.00, 7.56, ('yellow' as VehicleColorKey), Direction.DOWN, 24, true),
        ortho(6.04, 5.22, ('green' as VehicleColorKey), Direction.UP, 16),
        ortho(7.96, 5.22, ('green' as VehicleColorKey), Direction.UP, 16),

        // Lower horizontal bar (40-seat LEFT)
        ortho(7.00, 8.72, ('blue' as VehicleColorKey), Direction.LEFT, 40),

        // Bottom pair (2x 16-seat UP) & bottom corner horizontals (2x 40-seat rotate)
        ortho(4.62, 9.86, ('white' as VehicleColorKey), Direction.RIGHT, 40, true),
        ortho(6.50, 9.86, ('blue' as VehicleColorKey), Direction.UP, 16),
        ortho(7.50, 9.86, ('purple' as VehicleColorKey), Direction.UP, 16),
        ortho(9.38, 9.86, ('cyan' as VehicleColorKey), Direction.LEFT, 40, true),

        // Left rim & inner-left column & left mid horizontal
        ortho(1.62, 3.68, ('cyan' as VehicleColorKey), Direction.DOWN, 24, true),
        ortho(1.80, 5.22, ('orange' as VehicleColorKey), Direction.LEFT, 16),
        ortho(1.62, 6.76, ('white' as VehicleColorKey), Direction.DOWN, 24, true),
        ortho(2.96, 4.60, ('orange' as VehicleColorKey), Direction.DOWN, 24),
        ortho(2.96, 6.20, ('orange' as VehicleColorKey), Direction.DOWN, 16),
        ortho(4.56, 5.56, ('red' as VehicleColorKey), Direction.RIGHT, 16, true),

        // Right mid horizontal & inner-right column & right rim
        ortho(9.44, 5.56, ('purple' as VehicleColorKey), Direction.LEFT, 16, true),
        ortho(11.04, 4.60, ('orange' as VehicleColorKey), Direction.UP, 24),
        ortho(11.04, 6.20, ('yellow' as VehicleColorKey), Direction.UP, 16),
        ortho(12.38, 3.68, ('white' as VehicleColorKey), Direction.DOWN, 24, true),
        ortho(12.20, 5.22, ('orange' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(12.38, 6.76, ('cyan' as VehicleColorKey), Direction.DOWN, 24, true),

        // Top-Left Petal Cluster (5 buses: BROWN rot cap, BROWN rot, PURPLE 210, GREEN 120, YELLOW 300)
        tlPetal(-1.46, -0.15, ('brown' as VehicleColorKey), 120, 16, true),
        tlPetal(-0.22, -0.50, ('brown' as VehicleColorKey), 30, 24, true),
        tlPetal(-0.22, 0.34, ('purple' as VehicleColorKey), 210, 24),
        tlPetal(1.06, 0.02, ('green' as VehicleColorKey), 120, 16),
        tlPetal(1.94, -0.02, ('yellow' as VehicleColorKey), 300, 24),

        // Top-Right Petal Cluster (5 buses: RED 60 cap, ORANGE 330, RED rot 150, WHITE 240, PURPLE 240)
        trPetal(-1.46, -0.15, ('red' as VehicleColorKey), 60, 16),
        trPetal(-0.22, -0.50, ('orange' as VehicleColorKey), 330, 24),
        trPetal(-0.22, 0.34, ('red' as VehicleColorKey), 150, 24, true),
        trPetal(1.06, 0.02, ('white' as VehicleColorKey), 240, 16),
        trPetal(1.94, -0.02, ('purple' as VehicleColorKey), 240, 24),

        // Bottom-Left Petal Cluster (5 buses: RED 60 cap, BLUE 150, RED rot 150, RED 60, PURPLE 240)
        blPetal(-1.46, -0.15, ('red' as VehicleColorKey), 60, 16),
        blPetal(-0.22, -0.50, ('blue' as VehicleColorKey), 150, 24),
        blPetal(-0.22, 0.34, ('red' as VehicleColorKey), 150, 24, true),
        blPetal(1.06, 0.02, ('red' as VehicleColorKey), 60, 16),
        blPetal(1.94, -0.02, ('purple' as VehicleColorKey), 240, 24),

        // Bottom-Right Petal Cluster (5 buses: BROWN rot cap, BROWN rot 30, GREEN 30, GREEN 120, RED 300)
        brPetal(-1.46, -0.15, ('brown' as VehicleColorKey), 120, 16, true),
        brPetal(-0.22, -0.50, ('brown' as VehicleColorKey), 30, 24, true),
        brPetal(-0.22, 0.34, ('green' as VehicleColorKey), 30, 24),
        brPetal(1.06, 0.02, ('green' as VehicleColorKey), 120, 16),
        brPetal(1.94, -0.02, ('red' as VehicleColorKey), 300, 24),
      ]

    return assembleFromSpecs({ level: 17, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: [], customPassengerSequence: buildLevel17PassengerSequence(specs, cols, rows) })
  
}

function buildLevel17PassengerSequence(vehicles: VehicleSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 10 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('red' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('purple' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 6 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('brown' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('green' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 6 }, () => ('red' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('blue' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )
    return buildBalancedRotatedPassengerSequence(vehicles, cols, rows, initialPassengers, [])
  
}

function buildLevel18TrafficJamClassic(): LevelDefinition {

    const cols = 14
    const rows = 11
    const s = 0.70710677
    const cx = 6.95
    const cy = 5.45

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.12 : (cap <= 24 ? 1.41 : 1.66))); }

    function dirForAngle(angleDeg: number): Direction {

      const norm = ((angleDeg % 360) + 360) % 360
      return (norm < 45 || norm >= 315 ? Direction.RIGHT : (norm < 135 ? Direction.DOWN : (norm < 225 ? Direction.LEFT : Direction.UP)))
    
}

    
      function xBus(u: number, v: number, color: VehicleColorKey, angleDeg: number, cap: number, isRotate: boolean = false, isMystery: boolean = false): VehicleSpec { return ({ x: cx + (u - v) * s, y: cy + (u + v) * s, color: color, direction: dirForAngle(angleDeg), capacity: cap, customAngleDeg: ((angleDeg % 360) + 360) % 360, isMystery: isMystery, isRotate: isRotate, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.68 }); }

    const specs =
      [
        // ==== ARM 1: Top-Left (`\` arm along u < 0) — 17 buses + 1 corner CYAN ↗ (18) ====
        // Lane v = +2.26 (bottom-leftmost outer track)
        xBus(-5.15, 2.26, ('orange' as VehicleColorKey), 225, 16),
        xBus(-3.82, 2.26, ('orange' as VehicleColorKey), 225, 24),
        xBus(-2.48, 2.26, ('white' as VehicleColorKey), 225, 16),

        // Lane v = +1.52
        xBus(-5.68, 1.52, ('orange' as VehicleColorKey), 225, 24),
        xBus(-4.08, 1.52, ('yellow' as VehicleColorKey), 225, 40),
        xBus(-2.48, 1.52, ('cyan' as VehicleColorKey), 225, 24),

        // Lane v = +0.78
        xBus(-6.32, 0.78, ('orange' as VehicleColorKey), 225, 24),
        xBus(-4.72, 0.78, ('yellow' as VehicleColorKey), 225, 40, true, false),
        xBus(-3.26, 0.78, ('green' as VehicleColorKey), 225, 16, true, false),
        xBus(-1.80, 0.78, ('purple' as VehicleColorKey), 225, 40, false, true), // BLACK ?

        // Lane v = +0.04
        xBus(-6.22, 0.04, ('brown' as VehicleColorKey), 225, 16),
        xBus(-4.76, 0.04, ('blue' as VehicleColorKey), 225, 40, true, false),
        xBus(-3.02, 0.04, ('white' as VehicleColorKey), 225, 40, true, false),
        xBus(-1.40, 0.04, ('purple' as VehicleColorKey), 225, 24),

        // Lane v = -0.70 (topmost inner track)
        xBus(-5.42, -0.70, ('blue' as VehicleColorKey), 225, 40),
        xBus(-3.68, -0.70, ('blue' as VehicleColorKey), 225, 40, true, false),
        xBus(-1.94, -0.70, ('green' as VehicleColorKey), 225, 40),

        // Top-Center Corner perpendicular bus between TL & TR arms
        xBus(-1.10, -1.52, ('cyan' as VehicleColorKey), 45, 24),

        // ==== ARM 3: Top-Right (`/` arm along v < 0) — 14 buses ====
        // Col u = -1.04
        xBus(-1.04, -2.76, ('green' as VehicleColorKey), 315, 40),
        xBus(-1.04, -4.36, ('blue' as VehicleColorKey), 135, 24, true, false),
        xBus(-1.04, -5.84, ('blue' as VehicleColorKey), 135, 24, true, false),
        xBus(-0.62, -6.96, ('white' as VehicleColorKey), 225, 24),

        // Col u = -0.28
        xBus(-0.28, -2.72, ('yellow' as VehicleColorKey), 315, 24),
        xBus(-0.28, -4.20, ('orange' as VehicleColorKey), 315, 24),
        xBus(-0.28, -5.68, ('blue' as VehicleColorKey), 315, 24),

        // Col u = +0.48
        xBus(0.48, -2.42, ('green' as VehicleColorKey), 135, 24, true, true), // BLACK ⟳
        xBus(0.48, -3.76, ('red' as VehicleColorKey), 135, 16, true, false),
        xBus(0.48, -4.96, ('red' as VehicleColorKey), 315, 16),
        xBus(0.48, -6.16, ('brown' as VehicleColorKey), 135, 16, true, false),

        // Col u = +1.24
        xBus(1.24, -2.14, ('brown' as VehicleColorKey), 315, 24),
        xBus(1.24, -3.74, ('yellow' as VehicleColorKey), 315, 40),
        xBus(1.24, -5.48, ('blue' as VehicleColorKey), 315, 40),

        // ==== ARM 4: Bottom-Left (`/` arm along v > 0) + Bottom-Center Corner (16) ====
        // Col u = -1.24
        xBus(-1.24, 3.55, ('brown' as VehicleColorKey), 135, 40),
        xBus(-1.24, 5.29, ('yellow' as VehicleColorKey), 135, 40),
        xBus(-0.84, 7.66, ('white' as VehicleColorKey), 225, 24),

        // Col u = -0.48
        xBus(-0.48, 2.02, ('yellow' as VehicleColorKey), 135, 24),
        xBus(-0.48, 3.62, ('blue' as VehicleColorKey), 135, 40),
        xBus(-0.48, 5.08, ('green' as VehicleColorKey), 135, 16, true, false),
        xBus(-0.48, 6.46, ('yellow' as VehicleColorKey), 135, 24),

        // Col u = +0.28
        xBus(0.28, 2.02, ('blue' as VehicleColorKey), 135, 24),
        xBus(0.28, 3.50, ('yellow' as VehicleColorKey), 135, 24, true, false),
        xBus(0.28, 4.84, ('white' as VehicleColorKey), 135, 16),
        xBus(0.28, 6.30, ('yellow' as VehicleColorKey), 135, 40),

        // Col u = +1.04
        xBus(1.04, 2.24, ('cyan' as VehicleColorKey), 135, 24, false, true), // BLACK ?
        xBus(1.04, 3.58, ('red' as VehicleColorKey), 135, 16),
        xBus(1.04, 4.78, ('orange' as VehicleColorKey), 135, 16),

        // Bottom-Center Corner perpendicular pair
        xBus(1.24, 0.86, ('orange' as VehicleColorKey), 45, 24),
        xBus(2.38, 1.68, ('cyan' as VehicleColorKey), 225, 24),

        // ==== ARM 2: Bottom-Right (`\` arm along u > 0) — 15 buses ====
        // Innermost stack (u = +2.78)
        xBus(2.78, -0.66, ('orange' as VehicleColorKey), 45, 24, false, true), // BLACK ¿
        xBus(2.78, 0.08, ('purple' as VehicleColorKey), 45, 24),
        xBus(2.78, 0.82, ('cyan' as VehicleColorKey), 45, 24, true, false),

        // Lane v = -1.40
        xBus(3.92, -1.40, ('white' as VehicleColorKey), 45, 40),
        xBus(5.66, -1.40, ('green' as VehicleColorKey), 45, 40),
        xBus(7.40, -1.40, ('orange' as VehicleColorKey), 45, 40),

        // Lane v = -0.66
        xBus(4.42, -0.66, ('red' as VehicleColorKey), 45, 40, true, false),
        xBus(6.16, -0.66, ('blue' as VehicleColorKey), 45, 40, true, false),
        xBus(7.90, -0.66, ('white' as VehicleColorKey), 45, 40),

        // Lane v = +0.08
        xBus(4.42, 0.08, ('orange' as VehicleColorKey), 45, 40, true, false),
        xBus(6.16, 0.08, ('yellow' as VehicleColorKey), 45, 40, true, false),
        xBus(7.90, 0.08, ('yellow' as VehicleColorKey), 45, 40),

        // Lane v = +1.68 (collinear with CYAN ↖)
        xBus(4.08, 1.68, ('red' as VehicleColorKey), 225, 40),
        xBus(5.82, 1.68, ('yellow' as VehicleColorKey), 45, 40),

        // Bottom-Right Outer Tip Cap (perpendicular 135°)
        xBus(7.14, 1.18, ('white' as VehicleColorKey), 135, 24),
      ]

    return assembleFromSpecs({ level: 18, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: [], customPassengerSequence: buildLevel18PassengerSequence(specs, cols, rows) })
  
}

function buildLevel18PassengerSequence(vehicles: VehicleSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 10 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 8 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('brown' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('red' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 8 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('green' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )
    return buildBalancedRotatedPassengerSequence(vehicles, cols, rows, initialPassengers, [])
  
}

function buildLevel19TrafficJamClassic(): LevelDefinition {

    const cols = 14
    const rows = 11
    const s = 0.70710677
    const cx = 6.95
    const cy = 5.20

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.12 : (cap <= 24 ? 1.41 : 1.66))); }

    function dirForAngle(angleDeg: number): Direction {

      const norm = ((angleDeg % 360) + 360) % 360
      return (norm < 45 || norm >= 315 ? Direction.RIGHT : (norm < 135 ? Direction.DOWN : (norm < 225 ? Direction.LEFT : Direction.UP)))
    
}

    
      function ortho(x: number, y: number, color: VehicleColorKey, dir: Direction, cap: number): VehicleSpec { return ({ x: x, y: y, color: color, direction: dir, capacity: cap, customAngleDeg: DIRECTION_META[dir].angleDeg, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.66 }); }

    
      function diag(u: number, v: number, color: VehicleColorKey, angleDeg: number, cap: number): VehicleSpec { return ({ x: cx + (u - v) * s, y: cy + (u + v) * s, color: color, direction: dirForAngle(angleDeg), capacity: cap, customAngleDeg: ((angleDeg % 360) + 360) % 360, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.66 }); }

    const specs =
      [
        // ==== TOP HORIZONTAL RIM (5) ====
        ortho(3.45, 0.48, ('orange' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(3.75, 1.24, ('brown' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(5.65, 0.36, ('green' as VehicleColorKey), Direction.RIGHT, 40),
        ortho(7.85, 0.36, ('green' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(9.95, 0.36, ('red' as VehicleColorKey), Direction.RIGHT, 40),

        // ==== LEFT VERTICAL RIM (5) ====
        ortho(0.85, 2.55, ('yellow' as VehicleColorKey), Direction.UP, 24),
        ortho(1.80, 2.88, ('red' as VehicleColorKey), Direction.UP, 16),
        ortho(0.95, 4.35, ('red' as VehicleColorKey), Direction.UP, 40),
        ortho(1.05, 6.18, ('green' as VehicleColorKey), Direction.UP, 24),
        ortho(1.18, 7.92, ('blue' as VehicleColorKey), Direction.UP, 40),

        // ==== RIGHT VERTICAL RIM (5) ====
        ortho(12.82, 1.35, ('yellow' as VehicleColorKey), Direction.UP, 40),
        ortho(12.82, 2.88, ('red' as VehicleColorKey), Direction.UP, 16),
        ortho(13.18, 5.20, ('yellow' as VehicleColorKey), Direction.UP, 24),
        ortho(13.18, 6.68, ('yellow' as VehicleColorKey), Direction.UP, 16),
        ortho(13.18, 8.22, ('blue' as VehicleColorKey), Direction.UP, 24),

        // ==== BOTTOM HORIZONTAL RIM (5) ====
        ortho(1.85, 9.95, ('yellow' as VehicleColorKey), Direction.LEFT, 24),
        ortho(3.22, 9.95, ('green' as VehicleColorKey), Direction.LEFT, 16),
        ortho(7.05, 10.40, ('green' as VehicleColorKey), Direction.LEFT, 40),
        ortho(8.62, 10.40, ('green' as VehicleColorKey), Direction.LEFT, 16),
        ortho(10.35, 10.40, ('cyan' as VehicleColorKey), Direction.LEFT, 24),

        // ==== 45° DIAGONAL MOSAIC CORE (40 buses on rotated u/v tracks) ====
        // Strip 1: Top-left corner to top-right
        diag(-5.65, 0.45, ('cyan' as VehicleColorKey), 225, 40),
        diag(-3.00, -1.85, ('red' as VehicleColorKey), 315, 40),
        diag(-2.20, -2.90, ('green' as VehicleColorKey), 135, 40),
        diag(-0.42, -4.15, ('white' as VehicleColorKey), 315, 40),
        diag(1.10, -5.35, ('yellow' as VehicleColorKey), 225, 16),

        // Strip 2: Upper-mid band
        diag(-3.35, -0.62, ('red' as VehicleColorKey), 45, 40),
        diag(-2.22, -1.32, ('yellow' as VehicleColorKey), 135, 24),
        diag(-0.85, -2.02, ('red' as VehicleColorKey), 315, 24),
        diag(0.62, -3.18, ('cyan' as VehicleColorKey), 135, 24),
        diag(1.32, -4.32, ('green' as VehicleColorKey), 225, 24),

        // Strip 3: Center-upper band
        diag(-4.15, 1.02, ('blue' as VehicleColorKey), 135, 40),
        diag(-2.90, 0.85, ('blue' as VehicleColorKey), 135, 40),
        diag(-1.35, -0.18, ('green' as VehicleColorKey), 45, 40),
        diag(-0.10, -1.12, ('red' as VehicleColorKey), 315, 24),
        diag(1.62, -2.55, ('blue' as VehicleColorKey), 135, 40),
        diag(2.68, -3.55, ('white' as VehicleColorKey), 315, 40),

        // Strip 4: Center-mid band
        diag(-2.90, 2.58, ('red' as VehicleColorKey), 135, 40),
        diag(-1.52, 1.52, ('orange' as VehicleColorKey), 315, 24),
        diag(-0.78, 1.40, ('blue' as VehicleColorKey), 315, 24),
        diag(0.62, -0.92, ('yellow' as VehicleColorKey), 135, 24),
        diag(1.62, -0.94, ('yellow' as VehicleColorKey), 135, 24),
        diag(3.45, -2.85, ('cyan' as VehicleColorKey), 135, 40),

        // Strip 5: Center-lower band
        diag(-1.70, 3.15, ('purple' as VehicleColorKey), 315, 40),
        diag(0.08, 1.28, ('purple' as VehicleColorKey), 135, 40),
        diag(1.36, 0.32, ('purple' as VehicleColorKey), 45, 40),
        diag(2.85, -0.52, ('blue' as VehicleColorKey), 135, 40),
        diag(3.92, -1.24, ('green' as VehicleColorKey), 135, 24),

        // Strip 6: Lower-mid band
        diag(-0.88, 3.08, ('cyan' as VehicleColorKey), 315, 40),
        diag(2.08, 1.78, ('orange' as VehicleColorKey), 315, 24),
        diag(3.05, 0.62, ('yellow' as VehicleColorKey), 45, 40),
        diag(4.95, -0.18, ('orange' as VehicleColorKey), 45, 40),

        // Strip 7: Bottom band
        diag(-0.88, 4.98, ('yellow' as VehicleColorKey), 225, 16),
        diag(0.08, 4.25, ('red' as VehicleColorKey), 225, 24),
        diag(0.65, 2.85, ('yellow' as VehicleColorKey), 135, 24),
        diag(1.16, 4.45, ('white' as VehicleColorKey), 315, 40),
        diag(2.35, 4.18, ('white' as VehicleColorKey), 135, 40),
        diag(2.74, 2.35, ('red' as VehicleColorKey), 135, 24),
        diag(3.56, 2.02, ('cyan' as VehicleColorKey), 135, 24),
        diag(4.52, 1.42, ('brown' as VehicleColorKey), 45, 16),
        diag(5.22, 0.62, ('green' as VehicleColorKey), 45, 24),
      ]

    return assembleFromSpecs({ level: 19, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: [], customPassengerSequence: buildLevel19PassengerSequence(specs, cols, rows) })
  
}

function buildLevel19PassengerSequence(vehicles: VehicleSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 10 }, () => ('red' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 8 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('red' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('orange' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 8 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('white' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )
    return buildBalancedRotatedPassengerSequence(vehicles, cols, rows, initialPassengers, [])
  
}

function buildLevel20TrafficJamClassic(): LevelDefinition {

    const cols = 14
    const rows = 11

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.14 : (cap <= 24 ? 1.42 : 1.68))); }

    function dirForAngle(angleDeg: number): Direction {

      const norm = ((angleDeg % 360) + 360) % 360
      return (norm < 45 || norm >= 315 ? Direction.RIGHT : (norm < 135 ? Direction.DOWN : (norm < 225 ? Direction.LEFT : Direction.UP)))
    
}

    
      function bus(x: number, y: number, color: VehicleColorKey, angleDeg: number, cap: number, isRotate: boolean = false, isMystery: boolean = false): VehicleSpec { return ({ x: x, y: y, color: color, direction: dirForAngle(angleDeg), capacity: cap, customAngleDeg: ((angleDeg % 360) + 360) % 360, isMystery: isMystery, isRotate: isRotate, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.68 }); }

    
      function ortho(x: number, y: number, color: VehicleColorKey, dir: Direction, cap: number, isRotate: boolean = false, isMystery: boolean = false): VehicleSpec { return (bus(x, y, color, DIRECTION_META[dir].angleDeg, cap, isRotate, isMystery)); }

    const specs =
      [
        // ==== ROW 0: Topmost Horizontal Row (6) ====
        ortho(1.52, 0.50, ('red' as VehicleColorKey), Direction.RIGHT, 40, true, false),
        ortho(3.45, 0.50, ('blue' as VehicleColorKey), Direction.LEFT, 40, false, true), // BLACK ?
        ortho(5.28, 0.50, ('green' as VehicleColorKey), Direction.RIGHT, 16, true, false),
        ortho(7.42, 0.50, ('cyan' as VehicleColorKey), Direction.LEFT, 24, true, true), // BLACK ⟳
        ortho(9.65, 0.50, ('red' as VehicleColorKey), Direction.RIGHT, 40, true, false),
        ortho(11.68, 0.50, ('orange' as VehicleColorKey), Direction.RIGHT, 24),

        // ==== ROW 1: 2nd Horizontal Row + Center UP Flankers (8) ====
        ortho(1.52, 1.30, ('red' as VehicleColorKey), Direction.RIGHT, 40, true, false),
        ortho(3.15, 1.30, ('brown' as VehicleColorKey), Direction.LEFT, 16),
        ortho(4.52, 1.30, ('blue' as VehicleColorKey), Direction.LEFT, 24),
        ortho(6.14, 1.60, ('red' as VehicleColorKey), Direction.UP, 16),
        ortho(7.86, 1.60, ('green' as VehicleColorKey), Direction.UP, 16),
        ortho(9.05, 1.30, ('brown' as VehicleColorKey), Direction.LEFT, 24),
        ortho(10.55, 1.30, ('red' as VehicleColorKey), Direction.LEFT, 24),
        ortho(12.05, 1.30, ('purple' as VehicleColorKey), Direction.LEFT, 24),

        // ==== FAR-LEFT VERTICAL RIM (6) ====
        ortho(0.95, 2.55, ('orange' as VehicleColorKey), Direction.DOWN, 16),
        ortho(0.95, 3.78, ('orange' as VehicleColorKey), Direction.DOWN, 16),
        ortho(0.95, 5.02, ('cyan' as VehicleColorKey), Direction.DOWN, 16),
        ortho(0.95, 6.40, ('orange' as VehicleColorKey), Direction.DOWN, 24),
        ortho(0.95, 7.78, ('green' as VehicleColorKey), Direction.DOWN, 16),
        ortho(0.95, 9.15, ('yellow' as VehicleColorKey), Direction.DOWN, 24),

        // ==== INNER-LEFT VERTICAL PAIR (2) ====
        ortho(1.88, 2.75, ('yellow' as VehicleColorKey), Direction.UP, 24),
        ortho(1.88, 4.45, ('purple' as VehicleColorKey), Direction.UP, 24, false, true), // BLACK ?

        // ==== FAR-RIGHT VERTICAL RIM (6) ====
        ortho(13.05, 2.45, ('green' as VehicleColorKey), Direction.UP, 16),
        ortho(13.05, 3.68, ('green' as VehicleColorKey), Direction.UP, 16),
        ortho(13.05, 5.05, ('orange' as VehicleColorKey), Direction.UP, 24),
        ortho(13.05, 6.55, ('blue' as VehicleColorKey), Direction.DOWN, 24, true, false),
        ortho(13.05, 7.92, ('cyan' as VehicleColorKey), Direction.UP, 16),
        ortho(13.05, 9.25, ('blue' as VehicleColorKey), Direction.UP, 24),

        // ==== INNER-RIGHT VERTICAL PAIR (2) ====
        ortho(12.12, 2.80, ('brown' as VehicleColorKey), Direction.UP, 24),
        ortho(12.12, 4.55, ('yellow' as VehicleColorKey), Direction.UP, 24, false, true), // BLACK ?

        // ==== UPPER-LEFT INNER BLOCK (5) ====
        ortho(3.75, 2.22, ('red' as VehicleColorKey), Direction.LEFT, 40),
        ortho(3.75, 2.98, ('orange' as VehicleColorKey), Direction.RIGHT, 40, false, true), // BLACK ?
        ortho(4.78, 3.74, ('orange' as VehicleColorKey), Direction.RIGHT, 16, true, false),
        bus(3.25, 4.02, ('purple' as VehicleColorKey), 225, 24),
        bus(4.55, 4.85, ('green' as VehicleColorKey), 225, 24, false, true), // BLACK ?

        // ==== UPPER-CENTER ROTATE VERTICALS (2) ====
        ortho(6.14, 3.20, ('red' as VehicleColorKey), Direction.UP, 24, true, false),
        ortho(7.86, 3.20, ('orange' as VehicleColorKey), Direction.UP, 24, true, false),

        // ==== UPPER-RIGHT INNER BLOCK (5) ====
        ortho(10.25, 2.22, ('yellow' as VehicleColorKey), Direction.LEFT, 40),
        ortho(10.25, 2.98, ('white' as VehicleColorKey), Direction.RIGHT, 40, false, true), // BLACK ?
        ortho(9.22, 3.74, ('yellow' as VehicleColorKey), Direction.RIGHT, 16, true, false),
        bus(10.75, 4.02, ('orange' as VehicleColorKey), 315, 24),
        bus(9.45, 4.85, ('red' as VehicleColorKey), 135, 24, false, true), // BLACK ?

        // ==== CENTER EMERGING TUNNEL BUS (1) + HORIZONTAL SHELVES (4) ====
        ortho(7.00, 4.82, ('white' as VehicleColorKey), Direction.UP, 24),
        ortho(3.15, 5.95, ('brown' as VehicleColorKey), Direction.LEFT, 24),
        ortho(4.72, 5.95, ('blue' as VehicleColorKey), Direction.RIGHT, 24, true, false),
        ortho(9.20, 5.95, ('red' as VehicleColorKey), Direction.RIGHT, 24, true, false),
        ortho(10.78, 5.95, ('purple' as VehicleColorKey), Direction.LEFT, 24),

        // ==== LOWER DIAGONAL CHEVRON ROW 1 (ALL 6 ROTATE!) ====
        bus(2.45, 7.05, ('purple' as VehicleColorKey), 45, 24, true, false),
        bus(4.15, 7.05, ('orange' as VehicleColorKey), 135, 24, true, false),
        bus(5.85, 7.05, ('yellow' as VehicleColorKey), 45, 24, true, false),
        bus(7.55, 7.05, ('purple' as VehicleColorKey), 135, 24, true, false),
        bus(9.25, 7.05, ('green' as VehicleColorKey), 45, 24, true, false),
        bus(10.95, 7.05, ('yellow' as VehicleColorKey), 135, 24, true, false),

        // ==== LOWER DIAGONAL CHEVRON ROW 2 (6) ====
        bus(2.45, 8.12, ('blue' as VehicleColorKey), 225, 24, false, true), // BLACK ?
        bus(4.15, 8.12, ('blue' as VehicleColorKey), 135, 24, true, false),
        bus(5.85, 8.12, ('orange' as VehicleColorKey), 225, 24, false, true), // BLACK ?
        bus(7.55, 8.12, ('green' as VehicleColorKey), 315, 24, false, true), // BLACK ?
        bus(9.25, 8.12, ('cyan' as VehicleColorKey), 45, 24, true, false),
        bus(10.95, 8.12, ('purple' as VehicleColorKey), 315, 24, false, true), // BLACK ?

        // ==== BOTTOM INTERLEAVED BORDER ROWS (11) ====
        ortho(2.25, 9.25, ('green' as VehicleColorKey), Direction.RIGHT, 16, false, true), // BLACK ?
        ortho(2.25, 10.05, ('green' as VehicleColorKey), Direction.LEFT, 16),
        ortho(3.45, 9.68, ('green' as VehicleColorKey), Direction.DOWN, 24),
        ortho(5.48, 9.22, ('brown' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(4.78, 10.02, ('yellow' as VehicleColorKey), Direction.RIGHT, 16, true, false),
        ortho(6.08, 10.02, ('orange' as VehicleColorKey), Direction.RIGHT, 16, true, false),
        ortho(7.28, 9.68, ('orange' as VehicleColorKey), Direction.DOWN, 24),
        ortho(8.85, 9.22, ('brown' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(8.85, 10.02, ('blue' as VehicleColorKey), Direction.RIGHT, 16, true, false),
        ortho(11.15, 9.22, ('red' as VehicleColorKey), Direction.RIGHT, 16, false, true), // BLACK ?
        ortho(11.15, 10.02, ('purple' as VehicleColorKey), Direction.LEFT, 16),
      ]

    const tunnels =
      [
        { side: TunnelSide.RIGHT, row: 5, queue: [
              { color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.68 },
              { color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.68 },
              { color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.68 },
              { color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.68 },
            ], portalX: 7.00, portalY: 5.95, spawnX: 7.00, spawnY: 4.82, spawnDirection: Direction.UP },
      ]

    return assembleFromSpecs({ level: 20, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: tunnels, customPassengerSequence: buildLevel20PassengerSequence(specs, tunnels, cols, rows) })
  
}

function buildLevel20PassengerSequence(vehicles: VehicleSpec[], tunnels: TunnelSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 10 }, () => ('red' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('yellow' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 8 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('brown' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 8 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('purple' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('white' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )
    return buildBalancedRotatedPassengerSequence(vehicles, cols, rows, initialPassengers, tunnels)
  
}

function buildLevel21TrafficJamClassic(): LevelDefinition {

    const cols = 11
    const rows = 12

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.22 : (cap <= 24 ? 1.48 : 1.72))); }

    function dirForAngle(angleDeg: number): Direction {

      const norm = ((angleDeg % 360) + 360) % 360
      return (norm < 45 || norm >= 315 ? Direction.RIGHT : (norm < 135 ? Direction.DOWN : (norm < 225 ? Direction.LEFT : Direction.UP)))
    
}

    
      function bus(x: number, y: number, color: VehicleColorKey, angleDeg: number, cap: number): VehicleSpec { return ({ x: x, y: y, color: color, direction: dirForAngle(angleDeg), capacity: cap, customAngleDeg: ((angleDeg % 360) + 360) % 360, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.76 }); }

    
      function ortho(x: number, y: number, color: VehicleColorKey, dir: Direction, cap: number): VehicleSpec { return (bus(x, y, color, DIRECTION_META[dir].angleDeg, cap)); }

    const specs =
      [
        // ==== REGION 1: TOP CREST (4) ====
        bus(2.74, 0.58, ('pink' as VehicleColorKey), 166, 24),
        ortho(4.62, 0.50, ('orange' as VehicleColorKey), Direction.LEFT, 40),
        ortho(6.56, 0.50, ('yellow' as VehicleColorKey), Direction.LEFT, 40),
        bus(8.74, 0.92, ('blue' as VehicleColorKey), 222, 24),

        // ==== REGION 2: UPPER-MID 5 VERTICALS (5) ====
        ortho(3.76, 1.72, ('orange' as VehicleColorKey), Direction.UP, 24),
        ortho(4.58, 1.72, ('yellow' as VehicleColorKey), Direction.UP, 24),
        ortho(5.40, 1.72, ('blue' as VehicleColorKey), Direction.UP, 24),
        ortho(6.22, 1.72, ('brown' as VehicleColorKey), Direction.UP, 24),
        ortho(7.04, 1.72, ('white' as VehicleColorKey), Direction.UP, 24),

        // ==== REGION 3: UPPER-LEFT CURVED SHOULDER (5) ====
        bus(2.38, 1.62, ('blue' as VehicleColorKey), 332, 24),
        bus(1.14, 2.68, ('green' as VehicleColorKey), 306, 24),
        bus(2.44, 2.74, ('white' as VehicleColorKey), 318, 16),
        ortho(1.80, 4.06, ('orange' as VehicleColorKey), Direction.UP, 16),
        bus(0.84, 4.64, ('pink' as VehicleColorKey), 254, 24),

        // ==== REGION 4: UPPER-RIGHT CURVED SHOULDER (4) ====
        bus(8.26, 1.88, ('orange' as VehicleColorKey), 224, 24),
        bus(8.02, 3.00, ('orange' as VehicleColorKey), 224, 16),
        bus(9.48, 2.94, ('brown' as VehicleColorKey), 240, 24),
        bus(10.30, 2.80, ('green' as VehicleColorKey), 242, 24),

        // ==== REGION 5: UPPER-CENTER ROW OF 3 HORIZONTALS (3) ====
        ortho(3.78, 2.94, ('white' as VehicleColorKey), Direction.LEFT, 16),
        ortho(5.14, 2.94, ('blue' as VehicleColorKey), Direction.LEFT, 16),
        ortho(6.50, 2.94, ('green' as VehicleColorKey), Direction.LEFT, 16),

        // ==== REGION 6: MID-LEFT HORIZONTAL BLOCK (4) ====
        ortho(3.04, 3.76, ('white' as VehicleColorKey), Direction.LEFT, 16),
        ortho(2.96, 4.60, ('pink' as VehicleColorKey), Direction.LEFT, 24),
        ortho(2.24, 5.44, ('brown' as VehicleColorKey), Direction.LEFT, 24),
        ortho(3.68, 5.44, ('blue' as VehicleColorKey), Direction.LEFT, 16),

        // ==== REGION 7: CENTER VERTICAL CORE (7) ====
        ortho(4.22, 4.16, ('green' as VehicleColorKey), Direction.UP, 24),
        ortho(5.04, 4.16, ('brown' as VehicleColorKey), Direction.UP, 24),
        ortho(5.86, 4.16, ('brown' as VehicleColorKey), Direction.UP, 24),
        ortho(5.04, 5.74, ('pink' as VehicleColorKey), Direction.UP, 24),
        ortho(5.86, 5.74, ('cyan' as VehicleColorKey), Direction.UP, 24),
        ortho(4.96, 7.32, ('yellow' as VehicleColorKey), Direction.DOWN, 24),
        ortho(5.78, 7.32, ('brown' as VehicleColorKey), Direction.DOWN, 24),

        // ==== REGION 8: MID-RIGHT STACK + COL 2 + FAR-RIGHT VERTICALS (14) ====
        ortho(7.06, 3.76, ('yellow' as VehicleColorKey), Direction.LEFT, 16),
        ortho(7.14, 4.60, ('orange' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(6.98, 5.44, ('orange' as VehicleColorKey), Direction.LEFT, 16),
        ortho(6.98, 6.28, ('yellow' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(6.98, 7.12, ('orange' as VehicleColorKey), Direction.LEFT, 16),

        ortho(8.42, 4.30, ('white' as VehicleColorKey), Direction.UP, 16),
        ortho(8.32, 5.44, ('yellow' as VehicleColorKey), Direction.LEFT, 16),
        ortho(8.32, 6.28, ('white' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(8.32, 7.12, ('purple' as VehicleColorKey), Direction.LEFT, 16),
        ortho(7.86, 7.88, ('blue' as VehicleColorKey), Direction.RIGHT, 24),

        ortho(9.46, 4.56, ('blue' as VehicleColorKey), Direction.UP, 24),
        ortho(10.32, 4.90, ('yellow' as VehicleColorKey), Direction.UP, 24),
        ortho(9.44, 6.26, ('yellow' as VehicleColorKey), Direction.DOWN, 24),
        ortho(10.28, 6.68, ('green' as VehicleColorKey), Direction.UP, 24),

        // ==== REGION 9: LOWER-LEFT & BOTTOM SPIRAL (7) ====
        bus(3.78, 6.74, ('blue' as VehicleColorKey), 148, 16),
        bus(2.16, 7.22, ('brown' as VehicleColorKey), 152, 24),
        bus(1.06, 8.66, ('purple' as VehicleColorKey), 78, 16),
        bus(2.34, 8.42, ('pink' as VehicleColorKey), 220, 16),
        bus(2.40, 9.42, ('cyan' as VehicleColorKey), 210, 16),
        bus(2.14, 10.42, ('brown' as VehicleColorKey), 30, 24),
        ortho(3.50, 8.28, ('cyan' as VehicleColorKey), Direction.DOWN, 24),

        // ==== REGION 10: CENTER-BOTTOM 2x2 HORIZONTALS (4) ====
        ortho(4.74, 8.48, ('white' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(6.08, 8.48, ('cyan' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(4.62, 9.32, ('green' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(6.14, 9.32, ('purple' as VehicleColorKey), Direction.RIGHT, 24),

        // ==== REGION 11: BOTTOM ROW OF 5 VERTICALS (5) ====
        ortho(3.36, 10.52, ('purple' as VehicleColorKey), Direction.DOWN, 24),
        ortho(4.18, 10.52, ('blue' as VehicleColorKey), Direction.DOWN, 24),
        ortho(5.00, 10.52, ('pink' as VehicleColorKey), Direction.DOWN, 24),
        ortho(5.82, 10.52, ('green' as VehicleColorKey), Direction.DOWN, 24),
        ortho(6.64, 10.52, ('pink' as VehicleColorKey), Direction.DOWN, 24),

        // ==== REGION 12: BOTTOM-CENTER 2 HORIZONTALS (2) ====
        ortho(4.12, 11.70, ('purple' as VehicleColorKey), Direction.RIGHT, 40),
        ortho(5.98, 11.70, ('blue' as VehicleColorKey), Direction.RIGHT, 40),

        // ==== REGION 13: BOTTOM-RIGHT FANNED CLUSTER (5) ====
        bus(7.92, 9.04, ('purple' as VehicleColorKey), 330, 24),
        bus(8.22, 9.94, ('cyan' as VehicleColorKey), 150, 24),
        bus(8.28, 10.88, ('green' as VehicleColorKey), 330, 24),
        bus(9.54, 8.58, ('pink' as VehicleColorKey), 128, 24),
        bus(10.08, 9.54, ('pink' as VehicleColorKey), 305, 24),
      ]

    return assembleFromSpecs({ level: 21, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: [], customPassengerSequence: buildLevel21PassengerSequence(specs, cols, rows) })
  
}

function buildLevel21PassengerSequence(vehicles: VehicleSpec[], cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),
      Array.from({ length: 12 }, () => ('orange' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 10 }, () => ('pink' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 8 }, () => ('brown' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('yellow' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('blue' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 8 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('pink' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('purple' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )
    return buildBalancedRotatedPassengerSequence(vehicles, cols, rows, initialPassengers, [])
  
}

function buildLevel22TrafficJamClassic(): LevelDefinition {

    const cols = 10
    const rows = 10

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.18 : (cap <= 24 ? 1.44 : 1.66))); }

    
      function beltLenForCap(cap: number): number { return ((cap <= 16 ? 1.08 : (cap <= 24 ? 1.30 : 1.50))); }

    function dirForAngle(angleDeg: number): Direction {

      const norm = ((angleDeg % 360) + 360) % 360
      return (norm < 45 || norm >= 315 ? Direction.RIGHT : (norm < 135 ? Direction.DOWN : (norm < 225 ? Direction.LEFT : Direction.UP)))
    
}

    
      function bus(x: number, y: number, color: VehicleColorKey, angleDeg: number, cap: number): VehicleSpec { return ({ x: x, y: y, color: color, direction: dirForAngle(angleDeg), capacity: cap, customAngleDeg: ((angleDeg % 360) + 360) % 360, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.74 }); }

    
      function ortho(x: number, y: number, color: VehicleColorKey, dir: Direction, cap: number): VehicleSpec { return (bus(x, y, color, DIRECTION_META[dir].angleDeg, cap)); }

    const specs =
      [
        // ==== TOP ROW (5) ====
        bus(1.78, 0.72, ('white' as VehicleColorKey), 315, 16),
        ortho(3.28, 0.84, ('cyan' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(4.86, 0.84, ('blue' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(6.58, 0.84, ('white' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(8.32, 0.84, ('pink' as VehicleColorKey), Direction.RIGHT, 16),

        // ==== LEFT VERTICAL COLUMN (4) ====
        ortho(1.32, 2.38, ('blue' as VehicleColorKey), Direction.UP, 24),
        ortho(1.32, 3.96, ('pink' as VehicleColorKey), Direction.UP, 24),
        bus(1.42, 5.40, ('white' as VehicleColorKey), 205, 16),
        ortho(2.18, 3.20, ('blue' as VehicleColorKey), Direction.UP, 24),

        // ==== RIGHT VERTICAL + HORIZONTAL STACK (5) ====
        ortho(7.06, 2.16, ('yellow' as VehicleColorKey), Direction.UP, 16),
        ortho(8.40, 1.80, ('purple' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(8.40, 2.70, ('white' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(8.40, 3.60, ('pink' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(8.68, 5.02, ('white' as VehicleColorKey), Direction.UP, 24),

        // ==== CENTER INTERLOCKED DIAGONALS (15) ====
        bus(2.86, 2.18, ('yellow' as VehicleColorKey), 222, 24),
        bus(4.02, 1.98, ('pink' as VehicleColorKey), 222, 16),
        bus(5.06, 2.30, ('pink' as VehicleColorKey), 315, 24),
        bus(5.84, 2.88, ('green' as VehicleColorKey), 315, 24),
        bus(3.56, 3.64, ('cyan' as VehicleColorKey), 222, 16),
        bus(4.42, 3.32, ('blue' as VehicleColorKey), 222, 24),
        bus(6.14, 3.72, ('white' as VehicleColorKey), 315, 16),
        bus(7.04, 3.82, ('purple' as VehicleColorKey), 315, 16),
        bus(2.50, 4.44, ('green' as VehicleColorKey), 138, 24),
        bus(3.16, 5.26, ('pink' as VehicleColorKey), 222, 16),
        bus(4.02, 5.08, ('purple' as VehicleColorKey), 222, 24),
        bus(5.04, 4.66, ('green' as VehicleColorKey), 315, 16),
        bus(6.02, 4.94, ('cyan' as VehicleColorKey), 315, 24),
        bus(6.84, 5.16, ('blue' as VehicleColorKey), 315, 24),
        bus(7.58, 5.46, ('blue' as VehicleColorKey), 315, 16),

        // ==== BOTTOM UPPER-LOT ROW (5) ====
        ortho(1.62, 6.60, ('blue' as VehicleColorKey), Direction.LEFT, 16),
        ortho(3.16, 6.60, ('cyan' as VehicleColorKey), Direction.LEFT, 16),
        ortho(4.70, 6.60, ('white' as VehicleColorKey), Direction.LEFT, 16),
        ortho(6.38, 6.60, ('green' as VehicleColorKey), Direction.LEFT, 24),
        ortho(8.18, 6.60, ('blue' as VehicleColorKey), Direction.LEFT, 24),
      ]

    const beltBuses =
      [
        { color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: beltLenForCap(24), widthOverrideCells: 0.72 },
        { color: ('purple' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: beltLenForCap(24), widthOverrideCells: 0.72 },
        { color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: beltLenForCap(24), widthOverrideCells: 0.72 },
        { color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: beltLenForCap(40), widthOverrideCells: 0.72 },
        { color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: beltLenForCap(24), widthOverrideCells: 0.72 },
        { color: ('pink' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: beltLenForCap(16), widthOverrideCells: 0.72 },
        { color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: beltLenForCap(16), widthOverrideCells: 0.72 },
      ]
    const busBelt =
      { y: 8.15, trackLeftX: 1.68, trackRightX: 8.32, speedCellsPerSec: 0.46, slotPitchCells: 1.08, loopLenCells: 7.80, buses: beltBuses }

    return assembleFromSpecs({ level: 22, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: [], busBelt: busBelt, customPassengerSequence: buildLevel22PassengerSequence(specs, busBelt, cols, rows) })
  
}

function buildLevel22PassengerSequence(vehicles: VehicleSpec[], busBelt: BusBeltSpec, cols: number, rows: number): VehicleColorKey[] {

    const ringRows = [
      Array.from({ length: 10 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 3 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 4 }, () => ('green' as VehicleColorKey) ),
      Array.from({ length: 7 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 5 }, () => ('pink' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),
      Array.from({ length: 5 }, () => ('purple' as VehicleColorKey) ),
    ].flat()

    const leftArmRows = [
      Array.from({ length: 6 }, () => ('white' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('blue' as VehicleColorKey) ),
      Array.from({ length: 6 }, () => ('green' as VehicleColorKey) ),
    ].flat()

    const rightArmRows = [
      Array.from({ length: 8 }, () => ('purple' as VehicleColorKey) ),
      Array.from({ length: 8 }, () => ('cyan' as VehicleColorKey) ),
    ].flat()

    const armRows = ([] as VehicleColorKey[])
    const maxArm = Math.max(leftArmRows.length, rightArmRows.length)
    for (let i = 0; i < maxArm; i++) {
      if (i < leftArmRows.length) armRows.push(leftArmRows[i])
      if (i < rightArmRows.length) armRows.push(rightArmRows[i])
    }

    const initialPassengers = [...ringRows, ...armRows].flatMap((color) => Array.from({ length: 4 }, () => color ) )
    const exitOrder = computeExitOrderWithBusBelt(vehicles, busBelt, cols, rows)
    const remainingCapacityPerVehicle = exitOrder.map((e) => e[1])

    deductInitialCounts(initialPassengers, exitOrder, remainingCapacityPerVehicle);

    const remainingPassengers = ([] as VehicleColorKey[])
    const windowSize = 4
    const chunkSize = 16
    let cursor = 0
    while (cursor < exitOrder.length) {
      const windowEnd = Math.min(cursor + windowSize, exitOrder.length)
      let anyLeftInWindow = true
      while (anyLeftInWindow) {
        anyLeftInWindow = false
        for (let i = cursor; i < windowEnd; i++) {
          const rem = remainingCapacityPerVehicle[i]
          if (rem > 0) {
            anyLeftInWindow = true
            let chunk = Math.min(chunkSize, rem)
            if (chunk % 4 !== 0 && rem >= 4) {
              chunk = Math.floor(chunk / 4) * 4
            }
            for (let _r = 0; _r < chunk; _r++) remainingPassengers.push(exitOrder[i][0]);
            remainingCapacityPerVehicle[i] -= chunk
          }
        }
      }
      cursor = windowEnd
    }

    return [...initialPassengers, ...remainingPassengers]
  
}

function buildLevel23TrafficJamClassic(): LevelDefinition {

    const cols = 10
    const rows = 10

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.16 : (cap <= 24 ? 1.44 : 1.68))); }

    
      function beltLenForCap(cap: number): number { return ((cap <= 16 ? 1.08 : (cap <= 24 ? 1.38 : 1.80))); }

    
      function ortho(x: number, y: number, color: VehicleColorKey, dir: Direction, cap: number): VehicleSpec { return ({ x: x, y: y, color: color, direction: dir, capacity: cap, customAngleDeg: DIRECTION_META[dir].angleDeg, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.72 }); }

    const specs =
      [
        // ==== TOP ROW (4) ====
        ortho(1.86, 0.85, ('pink' as VehicleColorKey), Direction.LEFT, 40),
        ortho(4.26, 0.72, ('blue' as VehicleColorKey), Direction.LEFT, 16),
        ortho(5.60, 0.72, ('white' as VehicleColorKey), Direction.LEFT, 24),
        ortho(8.28, 0.85, ('cyan' as VehicleColorKey), Direction.LEFT, 40),

        // ==== LEFT COLUMN & STACKS (9) ====
        ortho(1.16, 2.48, ('yellow' as VehicleColorKey), Direction.UP, 40),
        ortho(2.26, 1.66, ('green' as VehicleColorKey), Direction.LEFT, 16),
        ortho(2.26, 2.42, ('blue' as VehicleColorKey), Direction.LEFT, 16),
        ortho(2.26, 3.18, ('green' as VehicleColorKey), Direction.LEFT, 16),
        ortho(1.96, 3.98, ('cyan' as VehicleColorKey), Direction.RIGHT, 40),
        ortho(1.42, 4.82, ('orange' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(1.42, 5.64, ('yellow' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(1.42, 6.46, ('pink' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(2.56, 5.62, ('green' as VehicleColorKey), Direction.UP, 24),

        // ==== COL B 5-STACK (5) ====
        ortho(3.26, 0.96, ('pink' as VehicleColorKey), Direction.UP, 16),
        ortho(3.26, 2.18, ('white' as VehicleColorKey), Direction.UP, 16),
        ortho(3.26, 3.40, ('pink' as VehicleColorKey), Direction.UP, 16),
        ortho(3.26, 4.62, ('white' as VehicleColorKey), Direction.UP, 16),
        ortho(3.34, 5.84, ('pink' as VehicleColorKey), Direction.UP, 16),

        // ==== COL C & CENTER (11) ====
        ortho(4.08, 2.38, ('orange' as VehicleColorKey), Direction.UP, 40),
        ortho(4.08, 4.02, ('purple' as VehicleColorKey), Direction.UP, 24),
        ortho(4.42, 5.14, ('white' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(4.42, 5.88, ('green' as VehicleColorKey), Direction.RIGHT, 16),
        ortho(4.74, 6.64, ('yellow' as VehicleColorKey), Direction.RIGHT, 40),
        ortho(5.18, 1.56, ('yellow' as VehicleColorKey), Direction.LEFT, 24),
        ortho(5.18, 2.34, ('white' as VehicleColorKey), Direction.LEFT, 24),
        ortho(6.28, 1.94, ('cyan' as VehicleColorKey), Direction.UP, 24),
        ortho(4.86, 3.52, ('pink' as VehicleColorKey), Direction.UP, 24),
        ortho(6.08, 3.16, ('green' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(5.60, 4.92, ('blue' as VehicleColorKey), Direction.UP, 24),

        // ==== RIGHT HALF (14) ====
        ortho(7.04, 1.84, ('orange' as VehicleColorKey), Direction.UP, 24),
        ortho(7.80, 2.22, ('blue' as VehicleColorKey), Direction.UP, 40),
        ortho(8.84, 1.62, ('purple' as VehicleColorKey), Direction.LEFT, 16),
        ortho(8.84, 2.40, ('pink' as VehicleColorKey), Direction.LEFT, 16),
        ortho(7.00, 3.92, ('orange' as VehicleColorKey), Direction.RIGHT, 40),
        ortho(6.38, 5.20, ('green' as VehicleColorKey), Direction.UP, 40),
        ortho(7.16, 5.20, ('yellow' as VehicleColorKey), Direction.UP, 24),
        ortho(8.26, 3.84, ('yellow' as VehicleColorKey), Direction.UP, 24),
        ortho(9.02, 3.52, ('green' as VehicleColorKey), Direction.UP, 24),
        ortho(8.24, 4.92, ('pink' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(8.24, 5.68, ('cyan' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(9.38, 5.20, ('green' as VehicleColorKey), Direction.UP, 24),
        ortho(7.16, 6.56, ('pink' as VehicleColorKey), Direction.RIGHT, 24),
        ortho(8.58, 6.56, ('purple' as VehicleColorKey), Direction.RIGHT, 16),
      ]

    const beltBuses =
      [
        { color: ('pink' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: beltLenForCap(16), widthOverrideCells: 0.72 },
        { color: ('purple' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: beltLenForCap(40), widthOverrideCells: 0.72 },
        { color: ('yellow' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: beltLenForCap(16), widthOverrideCells: 0.72 },
        { color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: beltLenForCap(16), widthOverrideCells: 0.72 },
        { color: ('pink' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: beltLenForCap(40), widthOverrideCells: 0.72 },
        { color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: beltLenForCap(16), widthOverrideCells: 0.72 },
        { color: ('purple' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: beltLenForCap(40), widthOverrideCells: 0.72 },
        { color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: beltLenForCap(16), widthOverrideCells: 0.72 },
      ]
    const busBelt =
      { y: 8.20, trackLeftX: 1.55, trackRightX: 8.45, speedCellsPerSec: 0.46, slotPitchCells: 1.00, loopLenCells: 8.05, initialOffsetCells: 1.01, buses: beltBuses }

    return assembleFromSpecs({ level: 23, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: [], busBelt: busBelt, customPassengerSequence: buildBusBeltPassengerSequence(specs, busBelt, cols, rows) })
  
}

function buildLevel24TrafficJamClassic(): LevelDefinition {

    const cols = 11
    const rows = 11

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.16 : (cap <= 24 ? 1.44 : 1.68))); }

    
      function beltLenForCap(cap: number): number { return ((cap <= 16 ? 1.08 : (cap <= 24 ? 1.38 : 1.80))); }

    function dirForAngle(angleDeg: number): Direction {

      const norm = ((angleDeg % 360) + 360) % 360
      return (norm < 45 || norm >= 315 ? Direction.RIGHT : (norm < 135 ? Direction.DOWN : (norm < 225 ? Direction.LEFT : Direction.UP)))
    
}

    
      function bus(x: number, y: number, color: VehicleColorKey, angleDeg: number, cap: number): VehicleSpec { return ({ x: x, y: y, color: color, direction: dirForAngle(angleDeg), capacity: cap, customAngleDeg: ((angleDeg % 360) + 360) % 360, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.72 }); }

     function ortho(x: number, y: number, color: VehicleColorKey, dir: Direction, cap: number): VehicleSpec { return (bus(x, y, color, DIRECTION_META[dir].angleDeg, cap)); }

    const specs =
      [
        // ==== TOP ARC & UPPER DIAGONALS (10) ====
        ortho(5.50, 0.98, ('green' as VehicleColorKey), Direction.UP, 24),
        ortho(4.56, 1.36, ('pink' as VehicleColorKey), Direction.UP, 24),
        ortho(3.68, 1.38, ('green' as VehicleColorKey), Direction.UP, 16),
        ortho(6.44, 1.36, ('pink' as VehicleColorKey), Direction.UP, 24),
        ortho(7.32, 1.38, ('green' as VehicleColorKey), Direction.UP, 16),
        ortho(5.50, 2.34, ('pink' as VehicleColorKey), Direction.UP, 16),
        bus(2.48, 1.72, ('blue' as VehicleColorKey), 325, 16),
        bus(1.48, 2.34, ('blue' as VehicleColorKey), 315, 16),
        bus(8.34, 1.66, ('brown' as VehicleColorKey), 208, 16),
        bus(9.52, 2.26, ('brown' as VehicleColorKey), 222, 16),

        // ==== UPPER-INNER HORIZONTAL PAIR (2) ====
        ortho(3.86, 2.66, ('blue' as VehicleColorKey), Direction.LEFT, 24),
        ortho(7.24, 2.66, ('pink' as VehicleColorKey), Direction.RIGHT, 40),

        // ==== MID-UPPER BAND (7) ====
        ortho(1.12, 3.76, ('green' as VehicleColorKey), Direction.UP, 24),
        ortho(2.48, 3.44, ('yellow' as VehicleColorKey), Direction.LEFT, 16),
        ortho(4.06, 3.44, ('pink' as VehicleColorKey), Direction.LEFT, 24),
        ortho(5.50, 3.68, ('blue' as VehicleColorKey), Direction.UP, 24),
        ortho(6.38, 3.66, ('pink' as VehicleColorKey), Direction.UP, 16),
        ortho(7.86, 3.44, ('cyan' as VehicleColorKey), Direction.LEFT, 40),
        ortho(9.88, 3.68, ('purple' as VehicleColorKey), Direction.UP, 24),

        // ==== MIDDLE BAND (9) ====
        ortho(2.10, 4.48, ('orange' as VehicleColorKey), Direction.UP, 16),
        ortho(2.90, 4.52, ('orange' as VehicleColorKey), Direction.UP, 24),
        ortho(4.10, 4.24, ('yellow' as VehicleColorKey), Direction.LEFT, 24),
        ortho(4.10, 4.98, ('yellow' as VehicleColorKey), Direction.LEFT, 16),
        ortho(5.58, 4.84, ('green' as VehicleColorKey), Direction.LEFT, 24),
        ortho(6.98, 4.62, ('cyan' as VehicleColorKey), Direction.LEFT, 16),
        ortho(8.08, 4.52, ('brown' as VehicleColorKey), Direction.UP, 24),
        ortho(8.88, 4.52, ('pink' as VehicleColorKey), Direction.UP, 24),
        bus(9.96, 5.34, ('yellow' as VehicleColorKey), 285, 40),

        // ==== LOWER-MID BAND (7) ====
        bus(0.96, 5.36, ('cyan' as VehicleColorKey), 255, 24),
        ortho(2.42, 5.64, ('pink' as VehicleColorKey), Direction.LEFT, 40),
        ortho(4.12, 5.66, ('orange' as VehicleColorKey), Direction.LEFT, 40),
        ortho(5.30, 5.88, ('blue' as VehicleColorKey), Direction.UP, 16),
        ortho(6.08, 5.88, ('pink' as VehicleColorKey), Direction.UP, 16),
        ortho(7.36, 5.58, ('yellow' as VehicleColorKey), Direction.LEFT, 40),
        ortho(8.82, 5.58, ('cyan' as VehicleColorKey), Direction.RIGHT, 16),

        // ==== BOTTOM ARC & CORNERS (10) ====
        bus(1.36, 7.12, ('purple' as VehicleColorKey), 222, 40),
        bus(2.90, 6.72, ('purple' as VehicleColorKey), 222, 24),
        ortho(3.16, 7.92, ('yellow' as VehicleColorKey), Direction.LEFT, 24),
        ortho(4.36, 6.98, ('cyan' as VehicleColorKey), Direction.UP, 24),
        ortho(5.16, 7.26, ('brown' as VehicleColorKey), Direction.UP, 24),
        ortho(5.96, 7.26, ('blue' as VehicleColorKey), Direction.UP, 24),
        ortho(6.78, 6.98, ('purple' as VehicleColorKey), Direction.UP, 24),
        ortho(7.96, 7.76, ('green' as VehicleColorKey), Direction.RIGHT, 24),
        bus(8.18, 6.60, ('brown' as VehicleColorKey), 325, 24),
        bus(9.58, 7.18, ('orange' as VehicleColorKey), 315, 40),
      ]

    const beltBuses =
      [
        { color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: beltLenForCap(24), widthOverrideCells: 0.72 },
        { color: ('blue' as VehicleColorKey), direction: Direction.UP, capacity: 16, lengthOverrideCells: beltLenForCap(16), widthOverrideCells: 0.72 },
        { color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: beltLenForCap(40), widthOverrideCells: 0.72 },
        { color: ('white' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: beltLenForCap(40), widthOverrideCells: 0.72 },
        { color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: beltLenForCap(24), widthOverrideCells: 0.72 },
        { color: ('orange' as VehicleColorKey), direction: Direction.UP, capacity: 40, lengthOverrideCells: beltLenForCap(40), widthOverrideCells: 0.72 },
        { color: ('green' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: beltLenForCap(24), widthOverrideCells: 0.72 },
        { color: ('cyan' as VehicleColorKey), direction: Direction.UP, capacity: 24, lengthOverrideCells: beltLenForCap(24), widthOverrideCells: 0.72 },
      ]
    const busBelt =
      { y: 9.18, trackLeftX: 1.85, trackRightX: 9.15, speedCellsPerSec: 0.48, slotPitchCells: 1.05, loopLenCells: 8.45, initialOffsetCells: 1.06, buses: beltBuses }

    return assembleFromSpecs({ level: 24, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: [], busBelt: busBelt, customPassengerSequence: buildBusBeltPassengerSequence(specs, busBelt, cols, rows) })
  
}

function buildLevel25TrafficJamClassic(): LevelDefinition {

    const cols = 12
    const rows = 12
    const cx0 = 5.55
    const cy0 = 6.20
    const diag = 0.70710677

     function uvToX(u: number, v: number): number { return (cx0 + (u + v) * diag); }
     function uvToY(u: number, v: number): number { return (cy0 + (v - u) * diag); }

    
      function lenForCap(cap: number): number { return ((cap <= 16 ? 1.16 : (cap <= 24 ? 1.44 : 1.68))); }

    function dirForAngle(angleDeg: number): Direction {

      const norm = ((angleDeg % 360) + 360) % 360
      return (norm < 45 || norm >= 315 ? Direction.RIGHT : (norm < 135 ? Direction.DOWN : (norm < 225 ? Direction.LEFT : Direction.UP)))
    
}

    
      function uvBus(u: number, v: number, color: VehicleColorKey, angleDeg: number, cap: number, isMystery: boolean = false): VehicleSpec { return ({ x: uvToX(u, v), y: uvToY(u, v), color: color, direction: dirForAngle(angleDeg), capacity: cap, customAngleDeg: ((angleDeg % 360) + 360) % 360, isMystery: isMystery, lengthOverrideCells: lenForCap(cap), widthOverrideCells: 0.70 }); }

    const specs =
      [
        // ==== TOP-LEFT WING (14) ====
        uvBus(-1.72, -3.90, ('brown' as VehicleColorKey), 315, 24),
        uvBus(-0.22, -3.90, ('green' as VehicleColorKey), 315, 24),
        uvBus(0.86, -3.40, ('yellow' as VehicleColorKey), 225, 24),
        uvBus(-2.74, -2.56, ('orange' as VehicleColorKey), 225, 40),
        uvBus(-1.76, -2.60, ('pink' as VehicleColorKey), 225, 24),
        uvBus(-0.92, -2.68, ('cyan' as VehicleColorKey), 225, 16, true),
        uvBus(0.44, -2.22, ('yellow' as VehicleColorKey), 315, 24, true),
        uvBus(-2.96, -1.40, ('white' as VehicleColorKey), 135, 24),
        uvBus(-1.66, -1.20, ('blue' as VehicleColorKey), 135, 16),
        uvBus(-0.68, -1.46, ('orange' as VehicleColorKey), 225, 16),
        uvBus(0.20, -1.16, ('blue' as VehicleColorKey), 225, 16),
        uvBus(-3.46, -0.22, ('brown' as VehicleColorKey), 225, 40),
        uvBus(-2.14, -0.22, ('white' as VehicleColorKey), 135, 24),
        uvBus(0.54, -0.16, ('cyan' as VehicleColorKey), 315, 24), // directly ahead of Left Tunnel

        // ==== TOP-RIGHT WING (11) ====
        uvBus(3.52, -3.22, ('white' as VehicleColorKey), 315, 40),
        uvBus(4.74, -2.46, ('green' as VehicleColorKey), 225, 40),
        uvBus(1.98, -2.38, ('yellow' as VehicleColorKey), 315, 24),
        uvBus(3.52, -2.42, ('pink' as VehicleColorKey), 315, 24),
        uvBus(3.52, -1.56, ('orange' as VehicleColorKey), 315, 24),
        uvBus(1.66, -1.28, ('pink' as VehicleColorKey), 225, 16, true),
        uvBus(3.52, -0.82, ('yellow' as VehicleColorKey), 315, 24),
        uvBus(4.74, -0.84, ('brown' as VehicleColorKey), 225, 24),
        uvBus(2.02, -0.06, ('green' as VehicleColorKey), 315, 24, true),
        uvBus(3.52, -0.02, ('green' as VehicleColorKey), 315, 24),
        uvBus(4.70, 0.78, ('white' as VehicleColorKey), 225, 40),

        // ==== LOWER-LEFT & CENTER BRIDGE (9) ====
        uvBus(0.50, 0.64, ('orange' as VehicleColorKey), 315, 24, true),
        uvBus(-0.92, 0.82, ('pink' as VehicleColorKey), 315, 16, true),
        uvBus(-2.60, 0.96, ('pink' as VehicleColorKey), 315, 24),
        uvBus(-2.60, 1.66, ('green' as VehicleColorKey), 315, 24),
        uvBus(-1.14, 2.34, ('pink' as VehicleColorKey), 135, 24),
        uvBus(-3.82, 2.40, ('white' as VehicleColorKey), 225, 40),
        uvBus(-2.58, 2.66, ('green' as VehicleColorKey), 135, 24),
        uvBus(-1.14, 3.04, ('blue' as VehicleColorKey), 135, 24),
        uvBus(-2.68, 3.70, ('brown' as VehicleColorKey), 315, 40),

        // ==== LOWER-RIGHT & AROUND RIGHT TUNNEL (9) ====
        uvBus(1.66, 1.32, ('purple' as VehicleColorKey), 225, 24), // directly ahead of Right Tunnel
        uvBus(0.64, 1.84, ('yellow' as VehicleColorKey), 225, 24, true),
        uvBus(3.66, 1.96, ('white' as VehicleColorKey), 225, 40),
        uvBus(2.76, 3.04, ('cyan' as VehicleColorKey), 225, 40),
        uvBus(-0.02, 3.24, ('orange' as VehicleColorKey), 225, 24),
        uvBus(1.68, 4.30, ('white' as VehicleColorKey), 225, 24), // directly behind Right Tunnel
        uvBus(-1.10, 4.34, ('white' as VehicleColorKey), 225, 24),
        uvBus(-0.02, 4.78, ('white' as VehicleColorKey), 225, 24),
        uvBus(0.48, 5.88, ('cyan' as VehicleColorKey), 315, 40),
      ]

    const tunnels =
      [
        { side: TunnelSide.LEFT, row: 4, queue: [
              { color: ('purple' as VehicleColorKey), direction: Direction.RIGHT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.70, customAngleDeg: 315 },
              { color: ('pink' as VehicleColorKey), direction: Direction.RIGHT, capacity: 16, lengthOverrideCells: lenForCap(16), widthOverrideCells: 0.70, customAngleDeg: 315 },
            ], portalX: uvToX(-0.90, -0.16), portalY: uvToY(-0.90, -0.16), spawnX: uvToX(0.54, -0.16), spawnY: uvToY(0.54, -0.16), spawnDirection: Direction.RIGHT, spawnAngleDeg: 315 },
        { side: TunnelSide.RIGHT, row: 6, queue: [
              { color: ('yellow' as VehicleColorKey), direction: Direction.LEFT, capacity: 24, lengthOverrideCells: lenForCap(24), widthOverrideCells: 0.70, customAngleDeg: 225 },
              { color: ('blue' as VehicleColorKey), direction: Direction.LEFT, capacity: 16, lengthOverrideCells: lenForCap(16), widthOverrideCells: 0.70, customAngleDeg: 225 },
            ], portalX: uvToX(1.66, 2.86), portalY: uvToY(1.66, 2.86), spawnX: uvToX(1.66, 1.32), spawnY: uvToY(1.66, 1.32), spawnDirection: Direction.LEFT, spawnAngleDeg: 225 },
      ]

    const exitOrder = computeExitOrderWithRotate(specs, cols, rows, tunnels)
    const initRowColors = buildInitialRowsMatchingExitOrder(exitOrder, 56)
    const initialPassengers = initRowColors.flatMap((color) => Array.from({ length: 4 }, () => color ) )

    return assembleFromSpecs({ level: 25, cols: cols, rows: rows, vehicles: specs, conveyorSpeed: 42, freeSlots: 4, isTutorial: false, tutorialHint: undefined, isOrthographicLot: true, uprightMysteryGlyph: false, tunnels: tunnels, customPassengerSequence: buildBalancedRotatedPassengerSequence(specs, cols, rows, initialPassengers, tunnels) })
  
}