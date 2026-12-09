import {
  Direction,
  DIRECTION_META,
  VehicleEntity,
  getEffectiveDx,
  getEffectiveDy,
  getLengthInCells,
} from './types';

export const IsoProjection = {
  UX: 0.8,
  UY: -0.59,
  VX: 0.78,
  VY: 0.6,
  SPRITE_SIZE_PX: 512,
  PX_PER_CELL: 172,
};

export const OrthoProjection = {
  SPRITE_SIZE_PX: 512,
  PX_PER_CELL: 200,
};

export const EXIT_SLOT_CENTERS_X_NORM = [
  0.128, // Slot 0 (VIP)
  0.237, // Slot 1
  0.336, // Slot 2
  0.435, // Slot 3
  0.534, // Slot 4
  0.634, // Slot 5 (+ locked)
  0.736, // Slot 6 (+ locked)
  0.84,  // Slot 7 (+ locked)
];

export const EXIT_SLOT_CARD_CENTER_Y_NORM = 0.3633;
export const EXIT_SLOT_CARD_TILT_DEG = -16.7;

export const EXIT_SLOT_CENTERS_X_NORM_WINTER = [
  0.1468, // Slot 0 (VIP)
  0.245,  // Slot 1
  0.3413, // Slot 2
  0.4365, // Slot 3
  0.5337, // Slot 4
  0.63,   // Slot 5 (+ locked)
  0.7262, // Slot 6 (+ locked)
  0.8204, // Slot 7 (+ locked)
];

export const EXIT_SLOT_CARD_CENTER_Y_NORM_WINTER = 0.3924;
export const EXIT_SLOT_CARD_TILT_DEG_WINTER = -15.0;

export interface Point2D {
  x: number;
  y: number;
}

export interface ExitPathSample {
  pos: Point2D;
  angleDeg: number;
  distPx: number;
  totalLenPx: number;
}

export class ExitPathData {
  constructor(
    public readonly points: Point2D[],
    public readonly cumDist: number[],
    public readonly totalLenPx: number,
    public readonly cellPx: number,
    public readonly density: number,
    public readonly exitStraightEndDistPx: number,
    public readonly approachStartDistPx: number,
    public readonly entryLaneY: number,
    public readonly slotTargetCenter: Point2D,
    public readonly slotDrawW: number,
    public readonly slotDrawH: number,
    public readonly slotTiltDeg: number,
    public readonly usesLeftRoad: boolean,
    public readonly usesRightRoad: boolean,
    public readonly sideRoadMergeDistPx: number,
    public readonly exitPtY: number,
    public readonly initialAngleDeg: number
  ) {}

  sampleAtFraction(fraction: number): ExitPathSample {
    const targetDist = Math.max(0, Math.min(1, fraction)) * this.totalLenPx;
    return this.sampleAtDist(targetDist);
  }

  sampleAtDist(targetDistRaw: number): ExitPathSample {
    if (this.points.length <= 1 || this.totalLenPx <= 0.001) {
      return {
        pos: this.points[0] ?? { x: 0, y: 0 },
        angleDeg: this.initialAngleDeg,
        distPx: 0,
        totalLenPx: this.totalLenPx,
      };
    }
    const targetDist = Math.max(0, Math.min(this.totalLenPx, targetDistRaw));
    const pos = this.positionAtDist(targetDist);
    const win = Math.max(0.5, Math.min(this.totalLenPx * 0.25, 4.5 * this.density));
    const dBehind = Math.max(0, targetDist - win);
    const dAhead = Math.min(this.totalLenPx, targetDist + win);
    let angleDeg = this.initialAngleDeg;
    if (dAhead - dBehind > 0.05) {
      const pBehind = this.positionAtDist(dBehind);
      const pAhead = this.positionAtDist(dAhead);
      angleDeg = (Math.atan2(pAhead.y - pBehind.y, pAhead.x - pBehind.x) * 180) / Math.PI;
    }
    return { pos, angleDeg, distPx: targetDist, totalLenPx: this.totalLenPx };
  }

  private positionAtDist(dist: number): Point2D {
    if (dist <= 0) return this.points[0];
    if (dist >= this.totalLenPx) return this.points[this.points.length - 1];
    let lo = 0;
    let hi = this.cumDist.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (this.cumDist[mid] <= dist) lo = mid;
      else hi = mid - 1;
    }
    const segStart = this.cumDist[lo];
    const segEnd = this.cumDist[lo + 1];
    const segLen = Math.max(1e-4, segEnd - segStart);
    const localT = Math.max(0, Math.min(1, (dist - segStart) / segLen));
    const a = this.points[lo];
    const b = this.points[lo + 1];
    return { x: a.x + (b.x - a.x) * localT, y: a.y + (b.y - a.y) * localT };
  }
}

export function exitEase(rawProgress: number): number {
  const t = Math.max(0, Math.min(1, rawProgress));
  const a = 0.1;
  const b = 0.24;
  const vc = 1 / (1 - 0.5 * (a + b));
  if (t <= a) return 0.5 * vc * ((t * t) / a);
  if (t <= 1 - b) return 0.5 * vc * a + vc * (t - a);
  const u = (1 - t) / b;
  return 1 - 0.5 * vc * b * u * u;
}

const exitPathCache = new Map<string, ExitPathData>();

export function buildBusExitPath(params: {
  canvasW: number;
  canvasH: number;
  density: number;
  gridCols: number;
  gridRows: number;
  isOrthographicLot: boolean;
  vehicle: VehicleEntity;
  useWinterSlotLayout?: boolean;
  isExpandedWinterLot?: boolean;
}): ExitPathData {
  const {
    canvasW,
    canvasH,
    density,
    gridCols,
    gridRows,
    isOrthographicLot,
    vehicle,
    useWinterSlotLayout = false,
    isExpandedWinterLot = false,
  } = params;

  const effDx = isOrthographicLot ? getEffectiveDx(vehicle) : 0;
  const effDy = isOrthographicLot ? getEffectiveDy(vehicle) : 0;
  const dirOrd = isOrthographicLot ? -1 : DIRECTION_META[vehicle.direction].ordinal;
  const lenCells = getLengthInCells(vehicle);

  const key = [
    Math.round(canvasW),
    Math.round(canvasH),
    density.toFixed(2),
    gridCols,
    gridRows,
    isOrthographicLot ? 1 : 0,
    useWinterSlotLayout ? 1 : 0,
    isExpandedWinterLot ? 1 : 0,
    vehicle.startX.toFixed(3),
    vehicle.startY.toFixed(3),
    vehicle.slotIndex,
    effDx.toFixed(4),
    effDy.toFixed(4),
    dirOrd,
    vehicle.capacity,
    lenCells.toFixed(3),
  ].join('|');

  const cached = exitPathCache.get(key);
  if (cached) return cached;

  const safeW = Math.max(100, canvasW);
  const safeH = Math.max(100, canvasH);
  const lotTop = safeH * (useWinterSlotLayout ? 0.448 : 0.452);
  const lotH = safeH * (useWinterSlotLayout ? 0.465 : 0.455);

  let cellPx: number;
  let startPt: Point2D;

  if (isOrthographicLot) {
    const spanX = Math.max(4, gridCols);
    const spanY = Math.max(4, gridRows);
    let fillW = 0.8;
    if (gridCols === 14 && gridRows === 16) fillW = 0.91;
    else if (gridCols === 14 && gridRows === 11 && isExpandedWinterLot) fillW = 0.87;
    else if (gridCols === 14 && gridRows === 11 && useWinterSlotLayout) fillW = 0.77;
    else if (gridCols === 13 && gridRows === 14) fillW = 0.91;
    else if (gridCols === 12 && gridRows === 14) fillW = 0.91;
    else if (gridCols === 12 && gridRows === 13 && useWinterSlotLayout) fillW = 0.855;
    else if (gridCols === 12 && gridRows === 13) fillW = 0.86;
    else if (gridCols === 12 && gridRows === 12) fillW = 0.94;
    else if (gridCols === 11 && gridRows === 12) fillW = 0.89;
    else if (gridCols === 11 && gridRows === 11) fillW = 0.9;
    else if (gridCols === 10 && gridRows === 10) fillW = 0.9;

    let fillH = 0.84;
    if (gridCols === 14 && gridRows === 16) fillH = 0.965;
    else if (gridCols === 14 && gridRows === 11 && isExpandedWinterLot) fillH = 0.85;
    else if (gridCols === 14 && gridRows === 11 && useWinterSlotLayout) fillH = 0.72;
    else if (gridCols === 13 && gridRows === 14) fillH = 0.975;
    else if (gridCols === 12 && gridRows === 14) fillH = 0.975;
    else if (gridCols === 12 && gridRows === 13 && useWinterSlotLayout) fillH = 0.91;
    else if (gridCols === 12 && gridRows === 13) fillH = 0.88;
    else if (gridCols === 12 && gridRows === 12) fillH = 0.92;
    else if (gridCols === 11 && gridRows === 12) fillH = 0.88;
    else if (gridCols === 11 && gridRows === 11) fillH = 0.9;
    else if (gridCols === 10 && gridRows === 10) fillH = 0.89;

    const cellByW = (safeW * fillW) / spanX;
    const cellByH = (lotH * fillH) / spanY;
    cellPx = Math.max(14 * density, Math.min(44 * density, Math.min(cellByW, cellByH)));

    let centerXFrac = 0.495;
    if (gridCols === 14 && gridRows === 16) centerXFrac = 0.493;
    else if (gridCols === 14 && gridRows === 11 && useWinterSlotLayout) centerXFrac = 0.498;
    else if (gridCols === 12 && gridRows === 13 && useWinterSlotLayout) centerXFrac = 0.5;
    else if (gridCols === 12 && gridRows === 12) centerXFrac = 0.5;
    else if (gridCols === 11 && gridRows === 12) centerXFrac = 0.5;
    else if (gridCols === 11 && gridRows === 11) centerXFrac = 0.5;
    else if (gridCols === 10 && gridRows === 10) centerXFrac = 0.5;

    let centerYFrac = 0.515;
    if (gridCols === 14 && gridRows === 16) centerYFrac = 0.484;
    else if (gridCols === 14 && gridRows === 11 && isExpandedWinterLot) centerYFrac = 0.46;
    else if (gridCols === 14 && gridRows === 11 && useWinterSlotLayout) centerYFrac = 0.428;
    else if (gridCols === 13 && gridRows === 14) centerYFrac = 0.478;
    else if (gridCols === 12 && gridRows === 14) centerYFrac = 0.495;
    else if (gridCols === 12 && gridRows === 13 && useWinterSlotLayout) centerYFrac = 0.48;
    else if (gridCols === 12 && gridRows === 12) centerYFrac = 0.515;
    else if (gridCols === 11 && gridRows === 12) centerYFrac = 0.46;
    else if (gridCols === 11 && gridRows === 11) centerYFrac = 0.47;
    else if (gridCols === 10 && gridRows === 10) centerYFrac = 0.47;

    const centerX = safeW * centerXFrac;
    const centerY = lotTop + lotH * centerYFrac;
    const du = vehicle.startX - gridCols * 0.5;
    const dv = vehicle.startY - gridRows * 0.5;
    startPt = { x: centerX + du * cellPx, y: centerY + dv * cellPx };
  } else {
    const spanX = Math.max(3.5, gridCols * IsoProjection.UX + gridRows * IsoProjection.VX);
    const spanY = Math.max(3.5, gridCols * Math.abs(IsoProjection.UY) + gridRows * IsoProjection.VY);
    const cellByW = (safeW * 0.88) / spanX;
    const cellByH = (lotH * 0.9) / spanY;
    cellPx = Math.max(18 * density, Math.min(44 * density, Math.min(cellByW, cellByH)));
    const centerX = safeW * 0.49;
    const centerY = lotTop + lotH * 0.49;
    const du = vehicle.startX - gridCols * 0.5;
    const dv = vehicle.startY - gridRows * 0.5;
    startPt = {
      x: centerX + (du * IsoProjection.UX + dv * IsoProjection.VX) * cellPx,
      y: centerY + (du * IsoProjection.UY + dv * IsoProjection.VY) * cellPx,
    };
  }

  const activeSlotCenters = useWinterSlotLayout
    ? EXIT_SLOT_CENTERS_X_NORM_WINTER
    : EXIT_SLOT_CENTERS_X_NORM;
  const slotCx =
    (vehicle.slotIndex >= 0 && vehicle.slotIndex < activeSlotCenters.length
      ? activeSlotCenters[vehicle.slotIndex]
      : 0.1313 + vehicle.slotIndex * 0.104) * safeW;

  const cardW = safeW * 0.076;
  const cardH = safeH * 0.0725;
  const borderInset = Math.max(cardW * 0.056, 1.8 * density);
  const innerW = Math.max(1, cardW - borderInset * 2);
  const innerH = Math.max(1, cardH - borderInset * 2);
  const targetHeightFrac = vehicle.capacity <= 16 ? 0.76 : vehicle.capacity <= 24 ? 0.88 : 1.0;
  const slotDrawW = Math.max(1, innerW * 0.96);
  const slotDrawH = Math.max(1, innerH * targetHeightFrac);
  const topMargin =
    vehicle.capacity <= 16 ? innerH * 0.015 : vehicle.capacity <= 24 ? innerH * 0.008 : 0;
  const targetLocalY = -innerH * 0.5 + topMargin + slotDrawH * 0.5;
  const activeTiltDeg = useWinterSlotLayout
    ? EXIT_SLOT_CARD_TILT_DEG_WINTER
    : EXIT_SLOT_CARD_TILT_DEG;
  const tiltRad = (activeTiltDeg * Math.PI) / 180;
  const slotCardCy =
    (useWinterSlotLayout ? EXIT_SLOT_CARD_CENTER_Y_NORM_WINTER : EXIT_SLOT_CARD_CENTER_Y_NORM) *
    safeH;
  const slotTarget: Point2D = {
    x: slotCx - targetLocalY * Math.sin(tiltRad),
    y: slotCardCy + targetLocalY * Math.cos(tiltRad),
  };

  const isLevel14CompactWinter =
    isOrthographicLot && gridCols === 14 && gridRows === 11 && useWinterSlotLayout && !isExpandedWinterLot;
  const isLevel25DiagLot =
    isOrthographicLot && gridCols === 12 && gridRows === 12 && useWinterSlotLayout;

  const entryLaneY = safeH * (useWinterSlotLayout ? 0.442 : 0.448);
  let leftRoadX = safeW * 0.078;
  if (isLevel14CompactWinter) leftRoadX = safeW * 0.086;
  else if (isLevel25DiagLot) leftRoadX = safeW * 0.04;
  else if (useWinterSlotLayout) leftRoadX = safeW * 0.056;
  else if (isOrthographicLot && gridCols >= 13) leftRoadX = safeW * 0.062;

  let rightRoadX = safeW * 0.922;
  if (isLevel14CompactWinter) rightRoadX = safeW * 0.916;
  else if (isLevel25DiagLot) rightRoadX = safeW * 0.96;
  else if (useWinterSlotLayout) rightRoadX = safeW * 0.944;
  else if (isOrthographicLot && gridCols >= 13) rightRoadX = safeW * 0.938;

  let botRoadY = safeH * 0.892;
  if (isLevel14CompactWinter) botRoadY = safeH * 0.836;
  else if (isLevel25DiagLot) botRoadY = safeH * 0.916;
  else if (useWinterSlotLayout) botRoadY = safeH * 0.894;
  else if (isOrthographicLot && gridCols >= 13) botRoadY = safeH * 0.912;

  const cornerRadiusPx = (18 / 360) * safeW;

  let sdx: number;
  let sdy: number;
  if (isOrthographicLot) {
    sdx = getEffectiveDx(vehicle);
    sdy = getEffectiveDy(vehicle);
  } else {
    switch (vehicle.direction) {
      case Direction.RIGHT:
      case Direction.UP_RIGHT:
        sdx = IsoProjection.UX;
        sdy = IsoProjection.UY;
        break;
      case Direction.LEFT:
      case Direction.DOWN_LEFT:
        sdx = -IsoProjection.UX;
        sdy = -IsoProjection.UY;
        break;
      case Direction.DOWN:
      case Direction.DOWN_RIGHT:
        sdx = IsoProjection.VX;
        sdy = IsoProjection.VY;
        break;
      default:
        sdx = -IsoProjection.VX;
        sdy = -IsoProjection.VY;
        break;
    }
  }
  const sLen = Math.max(0.001, Math.hypot(sdx, sdy));
  const ux = sdx / sLen;
  const uy = sdy / sLen;
  const initialAngleDeg = (Math.atan2(uy, ux) * 180) / Math.PI;

  let tX = Number.MAX_VALUE;
  if (ux < -0.01) {
    const val = (leftRoadX - startPt.x) / ux;
    if (val > 1 * density) tX = val;
  } else if (ux > 0.01) {
    const val = (rightRoadX - startPt.x) / ux;
    if (val > 1 * density) tX = val;
  }

  let tY = Number.MAX_VALUE;
  if (uy < -0.01) {
    const val = (entryLaneY - startPt.y) / uy;
    if (val > 1 * density) tY = val;
  } else if (uy > 0.01) {
    const val = (botRoadY - startPt.y) / uy;
    if (val > 1 * density) tY = val;
  }

  const minHit = Math.min(tX, tY);
  const hitT = minHit === Number.MAX_VALUE ? cellPx * 0.45 : minHit;
  const exitPt: Point2D = { x: startPt.x + ux * hitT, y: startPt.y + uy * hitT };
  const upDist = Math.max(4 * density, entryLaneY - slotTarget.y);
  const bayEntryX = Math.max(leftRoadX, Math.min(rightRoadX, slotTarget.x - Math.tan(tiltRad) * upDist));

  let usesLeftRoad = false;
  let usesRightRoad = false;
  const rawWaypoints: Point2D[] = [startPt, exitPt];

  if (exitPt.y > entryLaneY + 4 * density) {
    let sideX: number;
    if (ux < -0.15) sideX = leftRoadX;
    else if (ux > 0.15) sideX = rightRoadX;
    else sideX = Math.abs(exitPt.x - leftRoadX) <= Math.abs(exitPt.x - rightRoadX) ? leftRoadX : rightRoadX;

    usesLeftRoad = Math.abs(sideX - leftRoadX) < 1;
    usesRightRoad = Math.abs(sideX - rightRoadX) < 1;
    if (Math.abs(exitPt.x - sideX) > 4 * density) {
      rawWaypoints.push({ x: sideX, y: exitPt.y });
    }
    rawWaypoints.push({ x: sideX, y: entryLaneY });
    if (Math.abs(bayEntryX - sideX) > 10 * density) {
      rawWaypoints.push({ x: bayEntryX, y: entryLaneY });
    }
  } else {
    const clampedX = Math.max(leftRoadX, Math.min(rightRoadX, exitPt.x));
    if (Math.abs(exitPt.y - entryLaneY) > 4 * density) {
      rawWaypoints.push({ x: clampedX, y: entryLaneY });
    }
    if (Math.abs(bayEntryX - clampedX) > 8 * density) {
      rawWaypoints.push({ x: bayEntryX, y: entryLaneY });
    }
  }
  rawWaypoints.push(slotTarget);

  const waypoints = cleanExitWaypoints(rawWaypoints, 3 * density);
  const curvedPoints = roundExitCorners(waypoints, cornerRadiusPx, 24);
  const cumDist = new Array<number>(curvedPoints.length).fill(0);
  let acc = 0;
  for (let i = 1; i < curvedPoints.length; i++) {
    acc += Math.hypot(curvedPoints[i].x - curvedPoints[i - 1].x, curvedPoints[i].y - curvedPoints[i - 1].y);
    cumDist[i] = acc;
  }
  const totalLenPx = Math.max(1, acc);

  const firstSegLen =
    waypoints.length >= 2
      ? Math.hypot(waypoints[1].x - waypoints[0].x, waypoints[1].y - waypoints[0].y)
      : totalLenPx;
  let firstCut = 0;
  if (waypoints.length >= 3) {
    const d2 = Math.hypot(waypoints[2].x - waypoints[1].x, waypoints[2].y - waypoints[1].y);
    firstCut = Math.min(cornerRadiusPx, firstSegLen * 0.45, d2 * 0.45);
  }
  const exitStraightEndDistPx = Math.max(0, Math.min(totalLenPx, firstSegLen - firstCut));

  const lastSegLen =
    waypoints.length >= 2
      ? Math.hypot(
          waypoints[waypoints.length - 1].x - waypoints[waypoints.length - 2].x,
          waypoints[waypoints.length - 1].y - waypoints[waypoints.length - 2].y
        )
      : totalLenPx;
  let lastCut = 0;
  if (waypoints.length >= 3) {
    const n = waypoints.length;
    const prevLen = Math.hypot(waypoints[n - 2].x - waypoints[n - 3].x, waypoints[n - 2].y - waypoints[n - 3].y);
    lastCut = Math.min(cornerRadiusPx, lastSegLen * 0.45, prevLen * 0.45);
  }
  const approachStartDistPx = Math.max(0, Math.min(totalLenPx, totalLenPx - (lastSegLen + lastCut * 0.35)));
  const busHalfLenPx = lenCells * cellPx * 0.46;
  const sideRoadMergeDistPx = Math.max(0, firstSegLen - busHalfLenPx - 6 * density);

  const result = new ExitPathData(
    curvedPoints,
    cumDist,
    totalLenPx,
    cellPx,
    density,
    exitStraightEndDistPx,
    approachStartDistPx,
    entryLaneY,
    slotTarget,
    slotDrawW,
    slotDrawH,
    activeTiltDeg,
    usesLeftRoad,
    usesRightRoad,
    sideRoadMergeDistPx,
    exitPt.y,
    initialAngleDeg
  );

  if (exitPathCache.size > 64) {
    const firstKey = exitPathCache.keys().next().value;
    if (firstKey !== undefined) exitPathCache.delete(firstKey);
  }
  exitPathCache.set(key, result);
  return result;
}

function cleanExitWaypoints(points: Point2D[], minSegPx: number): Point2D[] {
  if (points.length <= 2) return points;
  const dedup: Point2D[] = [];
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (dedup.length === 0) {
      dedup.push(pt);
    } else if (i === points.length - 1) {
      const dist = Math.hypot(pt.x - dedup[dedup.length - 1].x, pt.y - dedup[dedup.length - 1].y);
      if (dist <= minSegPx && dedup.length > 1) {
        dedup[dedup.length - 1] = pt;
      } else if (dist > 0.5) {
        dedup.push(pt);
      }
    } else if (Math.hypot(pt.x - dedup[dedup.length - 1].x, pt.y - dedup[dedup.length - 1].y) > minSegPx) {
      dedup.push(pt);
    }
  }
  if (dedup.length <= 2) return dedup;
  const simplified: Point2D[] = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = simplified[simplified.length - 1];
    const b = dedup[i];
    const c = dedup[i + 1];
    const cross = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    const lenProd = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y);
    if (lenProd > 0.01 && cross / lenProd > 0.015) {
      simplified.push(b);
    }
  }
  simplified.push(dedup[dedup.length - 1]);
  return simplified;
}

function roundExitCorners(points: Point2D[], radiusPx: number, arcSteps = 24): Point2D[] {
  if (points.length <= 2) return points;
  const out: Point2D[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    if (d1 < 1.5 || d2 < 1.5) {
      out.push(curr);
      continue;
    }
    const cut = Math.min(radiusPx, d1 * 0.45, d2 * 0.45);
    const pIn = {
      x: curr.x - ((curr.x - prev.x) / d1) * cut,
      y: curr.y - ((curr.y - prev.y) / d1) * cut,
    };
    const pOut = {
      x: curr.x + ((next.x - curr.x) / d2) * cut,
      y: curr.y + ((next.y - curr.y) / d2) * cut,
    };
    for (let s = 0; s <= arcSteps; s++) {
      const t = s / arcSteps;
      const inv = 1 - t;
      out.push({
        x: inv * inv * pIn.x + 2 * inv * t * curr.x + t * t * pOut.x,
        y: inv * inv * pIn.y + 2 * inv * t * curr.y + t * t * pOut.y,
      });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export function busCapsuleSurfaceGap(
  posA: Point2D,
  angleDegA: number,
  lenCellsA: number,
  widCellsA: number,
  posB: Point2D,
  angleDegB: number,
  lenCellsB: number,
  widCellsB: number,
  cellPx: number
): number {
  const rA = widCellsA * cellPx * 0.39;
  const halfSpineA = Math.max(0.5, lenCellsA * cellPx * 0.46 - rA);
  const radA = (angleDegA * Math.PI) / 180;
  const dxA = Math.cos(radA) * halfSpineA;
  const dyA = Math.sin(radA) * halfSpineA;
  const a0 = { x: posA.x - dxA, y: posA.y - dyA };
  const a1 = { x: posA.x + dxA, y: posA.y + dyA };

  const rB = widCellsB * cellPx * 0.39;
  const halfSpineB = Math.max(0.5, lenCellsB * cellPx * 0.46 - rB);
  const radB = (angleDegB * Math.PI) / 180;
  const dxB = Math.cos(radB) * halfSpineB;
  const dyB = Math.sin(radB) * halfSpineB;
  const b0 = { x: posB.x - dxB, y: posB.y - dyB };
  const b1 = { x: posB.x + dxB, y: posB.y + dyB };

  return segmentToSegmentDistance(a0, a1, b0, b1) - (rA + rB);
}

function segmentToSegmentDistance(p1: Point2D, q1: Point2D, p2: Point2D, q2: Point2D): number {
  const d1x = q1.x - p1.x;
  const d1y = q1.y - p1.y;
  const d2x = q2.x - p2.x;
  const d2y = q2.y - p2.y;
  const rx = p1.x - p2.x;
  const ry = p1.y - p2.y;
  const a = d1x * d1x + d1y * d1y;
  const e = d2x * d2x + d2y * d2y;
  const f = d2x * rx + d2y * ry;
  let s: number;
  let t: number;

  if (a <= 1e-6 && e <= 1e-6) {
    return Math.hypot(rx, ry);
  } else if (a <= 1e-6) {
    s = 0;
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = d1x * rx + d1y * ry;
    if (e <= 1e-6) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1x * d2x + d1y * d2y;
      const denom = a * e - b * b;
      let sTmp = denom !== 0 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
      let tTmp = (b * sTmp + f) / e;
      if (tTmp < 0) {
        tTmp = 0;
        sTmp = Math.max(0, Math.min(1, -c / a));
      } else if (tTmp > 1) {
        tTmp = 1;
        sTmp = Math.max(0, Math.min(1, (b - c) / a));
      }
      s = sTmp;
      t = tTmp;
    }
  }
  const cx = p1.x + d1x * s - (p2.x + d2x * t);
  const cy = p1.y + d1y * s - (p2.y + d2y * t);
  return Math.hypot(cx, cy);
}
