import React, { useEffect, useRef } from 'react';
import {
  BusBeltState,
  BusView,
  ConveyorSegment,
  Direction,
  DIRECTION_META,
  GameOutcome,
  GameUiState,
  SlotKind,
  TrackLoopShape,
  TunnelSide,
  TunnelState,
  VEHICLE_COLORS,
  VehicleColorKey,
  VehicleEntity,
  VehicleStage,
  VipHeliPhase,
  getCurrentVisualAngleDeg,
  getEffectiveAngleDeg,
  getEffectiveDx,
  getEffectiveDy,
  getLengthInCells,
  getWidthInCells,
} from '../game/types';

function busViewForDirection(dir: Direction): BusView {
  switch (dir) {
    case Direction.RIGHT:
    case Direction.UP_RIGHT:
      return BusView.ISO_1;
    case Direction.DOWN:
    case Direction.DOWN_RIGHT:
      return BusView.ISO_2;
    case Direction.LEFT:
    case Direction.DOWN_LEFT:
      return BusView.ISO_3;
    case Direction.UP:
    case Direction.UP_LEFT:
      return BusView.ISO_4;
  }
}

function getTunnelEffectiveSpawnAngleDeg(t: TunnelState): number {
  return t.spawnAngleDeg ?? DIRECTION_META[t.spawnDirection].angleDeg;
}
import {
  EXIT_SLOT_CARD_CENTER_Y_NORM_WINTER,
  EXIT_SLOT_CARD_TILT_DEG_WINTER,
  EXIT_SLOT_CENTERS_X_NORM,
  EXIT_SLOT_CENTERS_X_NORM_WINTER,
  IsoProjection,
  OrthoProjection,
  buildBusExitPath,
  exitEase,
} from '../game/busExitPath';
import { trackShapeForLevel } from '../game/conveyorLanePath';
import {
  getBottleSpriteCanvas,
  getBusHeadCanvas,
  getIsoBusCanvas,
  getLoadedImage,
  getOrthoBusCanvas,
  getParkedBusCanvas,
  getParkedPickupBedBounds,
  playBackgroundUrlForLevel,
  roadUrlForTrackShape,
  setOnAssetLoaded,
} from '../game/busSprites';
import { gameEngine } from '../game/engine';

const SLOT_CENTER_Y_NORM = 0.3545;
const SLOT_CARD_CENTER_Y_NORM = 0.3633;
const SLOT_CARD_TILT_DEG = -16.7;
const SLOT_TILT_DEG = -17.0;
const COLOR_SHUFFLE_FLASH_DURATION = 0.52;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 8 ? clean.slice(2) : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHexColor(aHex: string, bHex: string, t: number, alpha = 1): string {
  const [r1, g1, b1] = parseHexRgb(aHex);
  const [r2, g2, b2] = parseHexRgb(bHex);
  const r = Math.round(lerpNum(r1, r2, t));
  const g = Math.round(lerpNum(g1, g2, t));
  const b = Math.round(lerpNum(b1, b2, t));
  return alpha >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
}

function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
}

function slotCenterXNorm(index: number, useWinter: boolean): number {
  const arr = useWinter ? EXIT_SLOT_CENTERS_X_NORM_WINTER : EXIT_SLOT_CENTERS_X_NORM;
  if (index >= 0 && index < arr.length) return arr[index];
  return 0.1313 + index * 0.104;
}

function slotCardCenterYNorm(useWinter: boolean): number {
  return useWinter ? EXIT_SLOT_CARD_CENTER_Y_NORM_WINTER : SLOT_CARD_CENTER_Y_NORM;
}

function slotCenterYNorm(useWinter: boolean): number {
  return useWinter ? EXIT_SLOT_CARD_CENTER_Y_NORM_WINTER - 0.0088 : SLOT_CENTER_Y_NORM;
}

function slotCardTiltDeg(useWinter: boolean): number {
  return useWinter ? EXIT_SLOT_CARD_TILT_DEG_WINTER : SLOT_CARD_TILT_DEG;
}

function roadBoxHeightFraction(shape: TrackLoopShape): number {
  switch (shape) {
    case TrackLoopShape.LEVEL1_OVAL:
    case TrackLoopShape.LEVEL2_BLUEGREY_OVAL:
    case TrackLoopShape.LEVEL2_ROUNDED_OVAL:
      return 0.32;
    case TrackLoopShape.LEVEL4_HEART_LOOP:
      return 0.324;
    case TrackLoopShape.LEVEL5_BOOT_LOOP:
      return 0.326;
    case TrackLoopShape.LEVEL6_7_HEART_LOOP:
      return 0.32;
    case TrackLoopShape.LEVEL8_TRIANGLE_LOOP:
      return 0.326;
    case TrackLoopShape.LEVEL11_CREAM_OVAL:
    case TrackLoopShape.LEVEL12_CREAM_EYE:
      return 0.3607;
    case TrackLoopShape.LEVEL13_CREAM_BOOT:
      return 0.358;
    case TrackLoopShape.LEVEL14_CREAM_TRIANGLE:
    case TrackLoopShape.LEVEL25_CREAM_SMILE:
      return 0.355;
  }
}

interface Pt {
  x: number;
  y: number;
}

const ROAD_DASH_SPLINES: Record<TrackLoopShape, Array<[number, number]>> = {
  [TrackLoopShape.LEVEL1_OVAL]: [
    [0.2815, 0.6615], [0.2882, 0.5855], [0.3107, 0.5214], [0.3504, 0.47],
    [0.398, 0.4357], [0.4483, 0.4164], [0.4994, 0.4105], [0.5505, 0.4161],
    [0.601, 0.4353], [0.6488, 0.4695], [0.6886, 0.5211], [0.711, 0.5855],
    [0.7195, 0.6615], [0.711, 0.7344], [0.6831, 0.7978], [0.6418, 0.8446],
    [0.5942, 0.8725], [0.5464, 0.8872], [0.4994, 0.8918], [0.4524, 0.8872],
    [0.4046, 0.8725], [0.357, 0.8446], [0.3152, 0.7982], [0.2878, 0.7344],
  ],
  [TrackLoopShape.LEVEL2_BLUEGREY_OVAL]: [
    [0.2815, 0.6615], [0.2882, 0.5855], [0.3107, 0.5214], [0.3504, 0.47],
    [0.398, 0.4357], [0.4483, 0.4164], [0.4994, 0.4105], [0.5505, 0.4161],
    [0.601, 0.4353], [0.6488, 0.4695], [0.6886, 0.5211], [0.711, 0.5855],
    [0.7195, 0.6615], [0.711, 0.7344], [0.6831, 0.7978], [0.6418, 0.8446],
    [0.5942, 0.8725], [0.5464, 0.8872], [0.4994, 0.8918], [0.4524, 0.8872],
    [0.4046, 0.8725], [0.357, 0.8446], [0.3152, 0.7982], [0.2878, 0.7344],
  ],
  [TrackLoopShape.LEVEL2_ROUNDED_OVAL]: [
    [0.2165, 0.235 / 0.32], [0.247, 0.2042 / 0.32], [0.31, 0.193 / 0.32], [0.41, 0.1876 / 0.32],
    [0.5, 0.1868 / 0.32], [0.59, 0.1876 / 0.32], [0.69, 0.193 / 0.32], [0.753, 0.2042 / 0.32],
    [0.7835, 0.235 / 0.32], [0.753, 0.2645 / 0.32], [0.69, 0.2762 / 0.32], [0.59, 0.2816 / 0.32],
    [0.5, 0.2822 / 0.32], [0.41, 0.2816 / 0.32], [0.31, 0.2762 / 0.32], [0.247, 0.2645 / 0.32],
  ],
  [TrackLoopShape.LEVEL4_HEART_LOOP]: [
    [0.2785, 0.7], [0.298, 0.595], [0.36, 0.527], [0.425, 0.565],
    [0.5, 0.6034], [0.575, 0.565], [0.64, 0.527], [0.702, 0.595],
    [0.7215, 0.7], [0.705, 0.805], [0.645, 0.876], [0.575, 0.9],
    [0.5, 0.9025], [0.425, 0.9], [0.355, 0.876], [0.295, 0.805],
  ],
  [TrackLoopShape.LEVEL5_BOOT_LOOP]: [
    [0.2855, 0.72], [0.2862, 0.654], [0.294, 0.598], [0.342, 0.578],
    [0.42, 0.5772], [0.5, 0.5774], [0.58, 0.5772], [0.658, 0.578],
    [0.706, 0.598], [0.714, 0.654], [0.7145, 0.72], [0.71, 0.788],
    [0.684, 0.846], [0.63, 0.873], [0.565, 0.879], [0.5, 0.8795],
    [0.435, 0.879], [0.37, 0.873], [0.316, 0.846], [0.2905, 0.788],
  ],
  [TrackLoopShape.LEVEL6_7_HEART_LOOP]: [
    [0.281, 0.6615], [0.2916, 0.578], [0.312, 0.521], [0.3452, 0.4765],
    [0.382, 0.4525], [0.425, 0.4405], [0.465, 0.448], [0.5, 0.47],
    [0.535, 0.448], [0.575, 0.4405], [0.618, 0.4525], [0.6548, 0.4765],
    [0.688, 0.521], [0.7084, 0.578], [0.719, 0.6615], [0.711, 0.7344],
    [0.6831, 0.7978], [0.6418, 0.8446], [0.5942, 0.8725], [0.5464, 0.8872],
    [0.4994, 0.8918], [0.4524, 0.8872], [0.4046, 0.8725], [0.357, 0.8446],
    [0.3152, 0.7982], [0.2878, 0.7344],
  ],
  [TrackLoopShape.LEVEL8_TRIANGLE_LOOP]: [
    [0.2506, 0.73], [0.2768, 0.6569], [0.3125, 0.5881], [0.3573, 0.523],
    [0.4094, 0.4678], [0.456, 0.436], [0.5, 0.424], [0.5475, 0.4384],
    [0.6072, 0.4833], [0.6557, 0.5408], [0.6978, 0.6071], [0.7316, 0.6778],
    [0.751, 0.736], [0.745, 0.794], [0.712, 0.848], [0.652, 0.88],
    [0.576, 0.895], [0.5, 0.897], [0.424, 0.895], [0.348, 0.878],
    [0.285, 0.844], [0.254, 0.794],
  ],
  [TrackLoopShape.LEVEL11_CREAM_OVAL]: [
    [0.2855, 0.72], [0.2862, 0.654], [0.294, 0.598], [0.342, 0.578],
    [0.42, 0.5772], [0.5, 0.5774], [0.58, 0.5772], [0.658, 0.578],
    [0.706, 0.598], [0.714, 0.654], [0.7145, 0.72], [0.71, 0.788],
    [0.684, 0.846], [0.63, 0.873], [0.565, 0.879], [0.5, 0.8795],
    [0.435, 0.879], [0.37, 0.873], [0.316, 0.846], [0.2905, 0.788],
  ],
  [TrackLoopShape.LEVEL12_CREAM_EYE]: [
    [0.2535, 0.678], [0.2685, 0.61], [0.312, 0.558], [0.3735, 0.5218],
    [0.435, 0.484], [0.5, 0.4641], [0.565, 0.484], [0.6262, 0.5223],
    [0.688, 0.558], [0.7315, 0.61], [0.7455, 0.678], [0.719, 0.752],
    [0.65, 0.822], [0.572, 0.873], [0.5, 0.8953], [0.428, 0.873],
    [0.35, 0.822], [0.281, 0.752],
  ],
  [TrackLoopShape.LEVEL13_CREAM_BOOT]: [
    [0.2542, 0.5135], [0.2612, 0.4389], [0.3076, 0.3869], [0.3714, 0.3685],
    [0.438, 0.3663], [0.5048, 0.3786], [0.5569, 0.426], [0.5658, 0.4948],
    [0.5742, 0.5681], [0.6169, 0.6248], [0.6802, 0.656], [0.7371, 0.699],
    [0.7561, 0.7704], [0.7344, 0.8374], [0.6779, 0.8723], [0.6123, 0.8819],
    [0.5444, 0.8853], [0.4761, 0.8863], [0.408, 0.8862], [0.3406, 0.8782],
    [0.2767, 0.8256], [0.2575, 0.7388], [0.2553, 0.665], [0.2546, 0.5891],
  ],
  [TrackLoopShape.LEVEL14_CREAM_TRIANGLE]: [
    [0.2505, 0.7302], [0.2769, 0.6566], [0.3124, 0.588], [0.3574, 0.523],
    [0.4098, 0.4676], [0.456, 0.436], [0.5, 0.422], [0.5478, 0.4385],
    [0.6071, 0.4833], [0.6556, 0.5406], [0.6977, 0.6068], [0.7316, 0.6781],
    [0.7533, 0.7547], [0.7336, 0.8299], [0.6716, 0.8724], [0.6015, 0.8917],
    [0.5, 0.8985], [0.3805, 0.888], [0.3102, 0.8641], [0.2551, 0.8128],
  ],
  [TrackLoopShape.LEVEL25_CREAM_SMILE]: [
    [0.2075, 0.525], [0.216, 0.48], [0.236, 0.4485], [0.27, 0.436],
    [0.3045, 0.448], [0.3365, 0.512], [0.3875, 0.5554], [0.444, 0.5562],
    [0.5, 0.5563], [0.556, 0.5562], [0.6125, 0.5554], [0.6635, 0.528],
    [0.6985, 0.45], [0.733, 0.436], [0.766, 0.448], [0.7935, 0.485],
    [0.7985, 0.52], [0.797, 0.596], [0.788, 0.678], [0.7735, 0.758],
    [0.746, 0.834], [0.6885, 0.88], [0.6185, 0.8928], [0.559, 0.8952],
    [0.5, 0.8955], [0.441, 0.8952], [0.3815, 0.8928], [0.3285, 0.881],
    [0.2635, 0.838], [0.2345, 0.7685], [0.2205, 0.689], [0.2105, 0.608],
  ],
};

function buildRoadRingSamples(ctrl: Array<[number, number]>, w: number, h: number): { pts: Pt[]; totalLen: number } {
  const n = ctrl.length;
  const pts: Pt[] = [];
  const subSteps = 10;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % n];
    const p3 = ctrl[(i + 2) % n];
    for (let s = 0; s < subSteps; s++) {
      const t = s / subSteps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push({ x: x * w, y: y * h });
    }
  }
  let totalLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    totalLen += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { pts, totalLen };
}

interface LotMetrics {
  cellPx: number;
  gapPx: number;
  centerX: number;
  centerY: number;
  gridCols: number;
  gridRows: number;
  isOrthographic: boolean;
}

function computeLotMetrics(
  w: number,
  lotH: number,
  gridCols: number,
  gridRows: number,
  isOrthographic: boolean,
  useWinterSlotLayout: boolean,
  isExpandedWinterLot: boolean
): LotMetrics {
  if (isOrthographic) {
    const spanX = Math.max(4, gridCols);
    const spanY = Math.max(4, gridRows);
    let fillW = 0.8;
    if (gridCols === 14 && gridRows === 16) fillW = 0.91;
    else if (gridCols === 14 && gridRows === 11 && isExpandedWinterLot) fillW = 0.87;
    else if (gridCols === 14 && gridRows === 11 && useWinterSlotLayout) fillW = 0.77;
    else if (gridCols === 13 && gridRows === 14) fillW = 0.91;
    else if (gridCols === 12 && gridRows === 14) fillW = 0.88;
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
    else if (gridCols === 12 && gridRows === 14) fillH = 0.94;
    else if (gridCols === 12 && gridRows === 13 && useWinterSlotLayout) fillH = 0.91;
    else if (gridCols === 12 && gridRows === 13) fillH = 0.88;
    else if (gridCols === 12 && gridRows === 12) fillH = 0.92;
    else if (gridCols === 11 && gridRows === 12) fillH = 0.88;
    else if (gridCols === 11 && gridRows === 11) fillH = 0.9;
    else if (gridCols === 10 && gridRows === 10) fillH = 0.89;

    const cellPx = clamp(Math.min((w * fillW) / spanX, (lotH * fillH) / spanY), 14, 44);
    const gapPx = clamp(cellPx * 0.14, 2.5, 5.5);

    let centerXFrac = 0.495;
    if (gridCols === 14 && gridRows === 16) centerXFrac = 0.493;
    else if (gridCols === 14 && gridRows === 11 && useWinterSlotLayout) centerXFrac = 0.498;
    else if (
      (gridCols === 12 && gridRows === 13 && useWinterSlotLayout) ||
      (gridCols === 12 && gridRows === 12) ||
      (gridCols === 11 && gridRows === 12) ||
      (gridCols === 11 && gridRows === 11) ||
      (gridCols === 10 && gridRows === 10)
    ) {
      centerXFrac = 0.5;
    }

    let centerYFrac = 0.515;
    if (gridCols === 14 && gridRows === 16) centerYFrac = 0.484;
    else if (gridCols === 14 && gridRows === 11 && isExpandedWinterLot) centerYFrac = 0.46;
    else if (gridCols === 14 && gridRows === 11 && useWinterSlotLayout) centerYFrac = 0.428;
    else if (gridCols === 13 && gridRows === 14) centerYFrac = 0.478;
    else if (gridCols === 12 && gridRows === 14) centerYFrac = 0.485;
    else if (gridCols === 12 && gridRows === 13 && useWinterSlotLayout) centerYFrac = 0.48;
    else if (gridCols === 12 && gridRows === 12) centerYFrac = 0.515;
    else if (gridCols === 11 && gridRows === 12) centerYFrac = 0.46;
    else if (gridCols === 11 && gridRows === 11) centerYFrac = 0.47;
    else if (gridCols === 10 && gridRows === 10) centerYFrac = 0.47;

    return {
      cellPx,
      gapPx,
      centerX: w * centerXFrac,
      centerY: lotH * centerYFrac,
      gridCols,
      gridRows,
      isOrthographic: true,
    };
  }

  const spanX = Math.max(3.5, gridCols * IsoProjection.UX + gridRows * IsoProjection.VX);
  const spanY = Math.max(3.5, gridCols * Math.abs(IsoProjection.UY) + gridRows * IsoProjection.VY);
  const cellPx = clamp(Math.min((w * 0.88) / spanX, (lotH * 0.9) / spanY), 18, 44);
  const gapPx = clamp(cellPx * 0.14, 3.5, 6);
  return {
    cellPx,
    gapPx,
    centerX: w * 0.49,
    centerY: lotH * 0.49,
    gridCols,
    gridRows,
    isOrthographic: false,
  };
}

function isoToScreen(m: LotMetrics, gx: number, gy: number): Pt {
  const du = gx - m.gridCols * 0.5;
  const dv = gy - m.gridRows * 0.5;
  if (m.isOrthographic) {
    return { x: m.centerX + du * m.cellPx, y: m.centerY + dv * m.cellPx };
  }
  return {
    x: m.centerX + (du * IsoProjection.UX + dv * IsoProjection.VX) * m.cellPx,
    y: m.centerY + (du * IsoProjection.UY + dv * IsoProjection.VY) * m.cellPx,
  };
}

function screenToIso(m: LotMetrics, sx: number, sy: number): [number, number] {
  const cell = Math.max(1, m.cellPx);
  const rx = (sx - m.centerX) / cell;
  const ry = (sy - m.centerY) / cell;
  if (m.isOrthographic) {
    return [rx + m.gridCols * 0.5, ry + m.gridRows * 0.5];
  }
  const detRaw = IsoProjection.UX * IsoProjection.VY - IsoProjection.UY * IsoProjection.VX;
  const det = Math.abs(detRaw) > 1e-4 ? detRaw : 1;
  const du = (rx * IsoProjection.VY - ry * IsoProjection.VX) / det;
  const dv = (IsoProjection.UX * ry - IsoProjection.UY * rx) / det;
  return [du + m.gridCols * 0.5, dv + m.gridRows * 0.5];
}

function isoScreenDirection(dir: Direction): [number, number] {
  switch (dir) {
    case Direction.RIGHT:
    case Direction.UP_RIGHT:
      return [IsoProjection.UX, IsoProjection.UY];
    case Direction.DOWN:
    case Direction.DOWN_RIGHT:
      return [IsoProjection.VX, IsoProjection.VY];
    case Direction.LEFT:
    case Direction.DOWN_LEFT:
      return [-IsoProjection.UX, -IsoProjection.UY];
    case Direction.UP:
    case Direction.UP_LEFT:
    default:
      return [-IsoProjection.VX, -IsoProjection.VY];
  }
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rad);
}

function smoothCornerPolyline(points: Pt[], radiusPx: number, arcSteps = 6): Pt[] {
  if (points.length <= 2) return points;
  const out: Pt[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    if (d1 < 2 || d2 < 2) {
      out.push(curr);
      continue;
    }
    const cut = Math.min(radiusPx, d1 * 0.45, d2 * 0.45);
    const pInX = curr.x - ((curr.x - prev.x) / d1) * cut;
    const pInY = curr.y - ((curr.y - prev.y) / d1) * cut;
    const pOutX = curr.x + ((next.x - curr.x) / d2) * cut;
    const pOutY = curr.y + ((next.y - curr.y) / d2) * cut;
    for (let s = 0; s <= arcSteps; s++) {
      const t = s / arcSteps;
      const inv = 1 - t;
      out.push({
        x: inv * inv * pInX + 2 * inv * t * curr.x + t * t * pOutX,
        y: inv * inv * pInY + 2 * inv * t * curr.y + t * t * pOutY,
      });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function samplePolyline(points: Pt[], fraction: number): { pos: Pt; angleDeg: number; distPx: number; totalLenPx: number } {
  if (points.length <= 1) return { pos: points[0] ?? { x: 0, y: 0 }, angleDeg: -90, distPx: 0, totalLenPx: 0 };
  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const d = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segLens.push(d);
    totalLen += d;
  }
  if (totalLen <= 0.001) return { pos: points[points.length - 1], angleDeg: -90, distPx: 0, totalLenPx: 0 };
  const targetDist = clamp(fraction, 0, 1) * totalLen;
  let acc = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const seg = segLens[i];
    if (acc + seg >= targetDist || i === points.length - 2) {
      const localT = seg > 0.001 ? clamp((targetDist - acc) / seg, 0, 1) : 1;
      const pos = {
        x: points[i].x + (points[i + 1].x - points[i].x) * localT,
        y: points[i].y + (points[i + 1].y - points[i].y) * localT,
      };
      const angleDeg = (Math.atan2(points[i + 1].y - points[i].y, points[i + 1].x - points[i].x) * 180) / Math.PI;
      return { pos, angleDeg, distPx: targetDist, totalLenPx: totalLen };
    }
    acc += seg;
  }
  return { pos: points[points.length - 1], angleDeg: -90, distPx: totalLen, totalLenPx: totalLen };
}

function computeParkedSlotBusLayout(
  w: number,
  h: number,
  slotIndex: number,
  capacity: number,
  arriveScale: number,
  useWinter: boolean
): { centerX: number; centerY: number; drawW: number; drawH: number; tiltDeg: number } {
  const cardW = w * 0.076;
  const cardH = h * 0.0725;
  const borderInset = Math.max(cardW * 0.056, 1.8);
  const innerW = Math.max(1, cardW - borderInset * 2);
  const innerH = Math.max(1, cardH - borderInset * 2);
  const targetHeightFrac = capacity <= 16 ? 0.76 : capacity <= 24 ? 0.88 : 1.0;
  const drawW = Math.max(1, innerW * 0.96 * arriveScale);
  const drawH = Math.max(1, innerH * targetHeightFrac * arriveScale);
  const topMargin = capacity <= 16 ? innerH * 0.015 : capacity <= 24 ? innerH * 0.008 : 0;
  const targetLocalY = -innerH * 0.5 + topMargin + drawH * 0.5;
  const tiltDeg = slotCardTiltDeg(useWinter);
  const tiltRad = (tiltDeg * Math.PI) / 180;
  const slotCx = slotCenterXNorm(slotIndex, useWinter) * w;
  const slotCardCy = slotCardCenterYNorm(useWinter) * h;
  return {
    centerX: slotCx - targetLocalY * Math.sin(tiltRad),
    centerY: slotCardCy + targetLocalY * Math.cos(tiltRad),
    drawW,
    drawH,
    tiltDeg,
  };
}

interface GameCanvasProps {
  uiState: GameUiState;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({ uiState }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const dashCacheRef = useRef<{ w: number; h: number; shape: TrackLoopShape | null; pts: Pt[]; totalLen: number }>({
    w: -1,
    h: -1,
    shape: null,
    pts: [],
    totalLen: 0,
  });
  const dashOffsetRef = useRef(0);
  const lastDrawTimeRef = useRef(performance.now());
  const redrawFlagRef = useRef(0);

  useEffect(() => {
    setOnAssetLoaded(() => {
      redrawFlagRef.current += 1;
    });
    return () => setOnAssetLoaded(null);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, entry.contentRect.width);
        const h = Math.max(100, entry.contentRect.height);
        gameEngine.updateLaneViewport(w, h);
      }
    });
    ro.observe(canvas);
    gameEngine.updateLaneViewport(canvas.clientWidth || 411, canvas.clientHeight || 880);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const now = performance.now();
    const dt = clamp((now - lastDrawTimeRef.current) / 1000, 0, 0.05);
    lastDrawTimeRef.current = now;
    if (uiState.outcome === GameOutcome.PLAYING) {
      dashOffsetRef.current = (dashOffsetRef.current + dt * (uiState.isSpeedBoosted ? 120 : 40)) % 10000;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = canvas.clientWidth || 411;
    const h = canvas.clientHeight || 880;
    const targetPxW = Math.round(w * dpr);
    const targetPxH = Math.round(h * dpr);
    if (canvas.width !== targetPxW || canvas.height !== targetPxH) {
      canvas.width = targetPxW;
      canvas.height = targetPxH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderPlayfield(ctx, w, h, uiState, dashOffsetRef.current, now / 1000, dashCacheRef.current);
    ctx.restore();
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    pointerDownRef.current = { x, y, time: performance.now() };
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (pointerDownRef.current) {
        gameEngine.setSpeedBoosted(true);
      }
    }, 150);
  };

  const cancelPointerHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pointerDownRef.current = null;
    gameEngine.setSpeedBoosted(false);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const start = pointerDownRef.current;
    cancelPointerHold();
    if (!start) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const moved = Math.hypot(x - start.x, y - start.y);
    const elapsed = performance.now() - start.time;
    if (moved > 18 || elapsed > 420) return;

    const state = gameEngine.uiState;
    if (state.outcome !== GameOutcome.PLAYING) return;
    const w = rect.width;
    const h = rect.height;
    const isWinter = state.levelNumber >= 11;
    const isExpandedWinter = state.levelNumber >= 17;

    // 1. Check Waiting Slots row taps
    const bayW = Math.max(w * 0.095, 34);
    const bayH = Math.max(h * 0.09, 64);
    const slotY = slotCenterYNorm(isWinter) * h;
    for (const slot of state.slots) {
      const slotX = slotCenterXNorm(slot.index, isWinter) * w;
      if (Math.abs(x - slotX) <= bayW * 0.5 && Math.abs(y - slotY) <= bayH * 0.5) {
        if (!slot.unlocked && slot.kind !== SlotKind.VIP) {
          gameEngine.onSlotTapped(slot.index);
          return;
        }
      }
    }

    // 2. Map to Parking Lot coordinates
    const lotTop = h * (isWinter ? 0.448 : 0.452);
    const lotH = h * (isWinter ? 0.465 : 0.455);
    const m = computeLotMetrics(
      w,
      lotH,
      state.gridCols,
      state.gridRows,
      state.isOrthographicLot,
      isWinter,
      isExpandedWinter
    );
    const [gx, gy] = screenToIso(m, x, y - lotTop);
    gameEngine.onLotTap(gx, gy);
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={cancelPointerHold}
      onPointerLeave={cancelPointerHold}
      className="absolute inset-0 w-full h-full touch-none select-none cursor-pointer"
    />
  );
};

function renderPlayfield(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: GameUiState,
  dashOffsetDp: number,
  timeSec: number,
  dashCache: { w: number; h: number; shape: TrackLoopShape | null; pts: Pt[]; totalLen: number }
): void {
  const trackShape = trackShapeForLevel(state.levelNumber);
  const isWinter = state.levelNumber >= 11;
  const isExpandedWinter = state.levelNumber >= 17;

  // Layer 1: Full-bleed background
  ctx.fillStyle = '#00B8FF';
  ctx.fillRect(0, 0, w, h);
  const bgImg = getLoadedImage(playBackgroundUrlForLevel(state.levelNumber, trackShape));
  if (bgImg) {
    ctx.drawImage(bgImg, 0, 0, w, h);
  }

  // Layer 2: Road loop & entry arms + animated road belt dashes
  const roadH = h * roadBoxHeightFraction(trackShape);
  const roadImg = getLoadedImage(roadUrlForTrackShape(trackShape));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, roadH);
  ctx.clip();
  if (roadImg) {
    ctx.drawImage(roadImg, 0, 0, w, roadH);
  }
  drawAnimatedRoadBeltDashes(ctx, w, roadH, trackShape, dashOffsetDp, dashCache);
  ctx.restore();

  // Layer 3: Conveyor Passengers Y-sorted
  drawConveyorPassengers(ctx, w, h, state, trackShape);

  // Layer 4: Waiting Slots Row (erased unlocked '+' cards, '+' badges, OPEN VIP badge, parked buses & seat pills)
  drawWaitingSlotsRow(ctx, w, h, state, isWinter);

  // Layer 5: Middle Parking Lot
  const lotTop = h * (isWinter ? 0.448 : 0.452);
  const lotH = h * (isWinter ? 0.465 : 0.455);
  ctx.save();
  ctx.translate(0, lotTop);
  drawParkingLotCanvas(ctx, w, lotH, state, isWinter, isExpandedWinter, timeSec);
  ctx.restore();

  // Layer 6: Full-screen Effects Overlay (departing, driving to slot, jumping passengers, particles, floating text, VIP helicopter)
  drawPlayfieldEffectsOverlay(ctx, w, h, state, isWinter, isExpandedWinter);
}

function drawAnimatedRoadBeltDashes(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  trackShape: TrackLoopShape,
  dashOffsetDp: number,
  cache: { w: number; h: number; shape: TrackLoopShape | null; pts: Pt[]; totalLen: number }
): void {
  if (cache.w !== w || cache.h !== h || cache.shape !== trackShape) {
    const built = buildRoadRingSamples(ROAD_DASH_SPLINES[trackShape], w, h);
    cache.w = w;
    cache.h = h;
    cache.shape = trackShape;
    cache.pts = built.pts;
    cache.totalLen = built.totalLen;
  }
  if (cache.pts.length < 3 || cache.totalLen <= 1) return;

  const periodCount = Math.max(16, Math.round(cache.totalLen / 22));
  const exactPeriod = cache.totalLen / periodCount;
  const dashLen = exactPeriod * 0.44;
  const gapLen = Math.max(1, exactPeriod - dashLen);
  const phase = -(dashOffsetDp % exactPeriod);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cache.pts[0].x, cache.pts[0].y);
  for (let i = 1; i < cache.pts.length; i++) {
    ctx.lineTo(cache.pts[i].x, cache.pts[i].y);
  }
  ctx.closePath();

  let maskStyle: string | CanvasGradient = '#40526C';
  let dashStyle = 'rgba(244,246,250,0.92)';
  switch (trackShape) {
    case TrackLoopShape.LEVEL25_CREAM_SMILE:
      maskStyle = '#4E5768';
      dashStyle = 'rgba(216,224,242,0.88)';
      break;
    case TrackLoopShape.LEVEL14_CREAM_TRIANGLE:
      maskStyle = '#414E67';
      dashStyle = 'rgba(216,224,242,0.88)';
      break;
    case TrackLoopShape.LEVEL13_CREAM_BOOT:
      maskStyle = '#41516B';
      dashStyle = 'rgba(216,224,242,0.88)';
      break;
    case TrackLoopShape.LEVEL12_CREAM_EYE:
      maskStyle = '#495062';
      dashStyle = 'rgba(216,224,242,0.88)';
      break;
    case TrackLoopShape.LEVEL11_CREAM_OVAL:
    case TrackLoopShape.LEVEL5_BOOT_LOOP:
      maskStyle = '#40526C';
      dashStyle = 'rgba(244,246,250,0.92)';
      break;
    case TrackLoopShape.LEVEL8_TRIANGLE_LOOP:
      maskStyle = '#464D65';
      dashStyle = 'rgba(216,224,242,0.88)';
      break;
    case TrackLoopShape.LEVEL4_HEART_LOOP:
      maskStyle = '#474F63';
      dashStyle = 'rgba(216,224,242,0.88)';
      break;
    case TrackLoopShape.LEVEL6_7_HEART_LOOP:
    case TrackLoopShape.LEVEL1_OVAL:
    case TrackLoopShape.LEVEL2_BLUEGREY_OVAL:
      maskStyle = '#4B5667';
      dashStyle = 'rgba(221,227,232,0.94)';
      break;
    case TrackLoopShape.LEVEL2_ROUNDED_OVAL: {
      const grad = ctx.createLinearGradient(0, h * 0.56, 0, h * 0.9);
      grad.addColorStop(0, '#374768');
      grad.addColorStop(0.5, '#334263');
      grad.addColorStop(1, '#2F3D5E');
      maskStyle = grad;
      dashStyle = 'rgba(126,139,179,0.94)';
      break;
    }
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = maskStyle;
  ctx.stroke();

  ctx.setLineDash([dashLen, gapLen]);
  ctx.lineDashOffset = phase;
  ctx.lineWidth = 3;
  ctx.strokeStyle = dashStyle;
  ctx.stroke();
  ctx.restore();
}

function drawPassengerAsset(
  ctx: CanvasRenderingContext2D,
  color: VehicleColorKey,
  cx: number,
  cy: number,
  laneColumnWidthPx: number,
  opts: {
    alpha?: number;
    bounceScaleY?: number;
    uniformScale?: number;
    leanDeg?: number;
    facingAngleRad?: number;
    beatPhase?: number;
    isWalking?: boolean;
    isHopping?: boolean;
    hopProgress?: number;
    headScale?: number;
    widthScale?: number;
    heightScale?: number;
  } = {}
): void {
  const {
    alpha = 1,
    bounceScaleY = 1,
    uniformScale = 1,
    leanDeg = 0,
    beatPhase = 0,
    isWalking = true,
    isHopping = false,
    hopProgress = 0,
    headScale = 1,
    widthScale = 1,
    heightScale = 1,
  } = opts;

  const baseW = laneColumnWidthPx * uniformScale * widthScale;
  const effHeadScale = clamp(headScale, 0.75, 1.55);
  const heightAspect = clamp(heightScale / Math.max(0.5, widthScale), 0.75, 1.35);
  const hopArc = isHopping ? Math.sin(clamp(hopProgress, 0, 1) * Math.PI) : 0;
  const hopZoom = isHopping ? 1 + hopArc * 0.16 : 1;

  // Match exact 4-per-row passenger visual footprint so 4 bottles sit neatly side-by-side without crowding
  const bottleVisW = baseW * 0.9 * hopZoom * (0.86 + 0.14 * effHeadScale);
  const drawW = bottleVisW / 0.575;
  const drawH = drawW * (256 / 160) * heightAspect;
  const groundY = cy + drawH * 0.27;

  const walkBobY = isWalking && !isHopping ? -Math.abs(Math.sin(beatPhase * Math.PI * 2)) * (drawH * 0.045) : 0;
  const idleBobY = !isWalking && !isHopping ? -Math.sin(beatPhase * 1.4) * (drawH * 0.018) : 0;

  const shadowW = bottleVisW * 1.18;
  const shadowH = bottleVisW * 0.52;
  const shadowScale = clamp(1 - hopArc * 0.44, 0.45, 1);
  const shadowAlpha = clamp(1 - hopArc * 0.42, 0.2, 1);

  ctx.save();
  ctx.fillStyle = `rgba(15,23,42,${0.28 * alpha * shadowAlpha})`;
  ctx.beginPath();
  ctx.ellipse(cx, groundY, shadowW * 0.5 * shadowScale, shadowH * 0.5 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  const bottleCanvas = getBottleSpriteCanvas(color);
  ctx.globalAlpha = alpha;
  if (leanDeg !== 0 || bounceScaleY !== 1) {
    ctx.translate(cx, groundY);
    if (leanDeg !== 0) ctx.rotate((leanDeg * Math.PI) / 180);
    if (bounceScaleY !== 1) ctx.scale(1, bounceScaleY);
    ctx.translate(-cx, -groundY);
  }

  // Anchor bottle base (y=240/256 inside canvas) cleanly on groundY
  const bottomY = groundY + walkBobY + idleBobY;
  const topY = bottomY - drawH * (240 / 256);
  ctx.drawImage(bottleCanvas, cx - drawW * 0.5, topY, drawW, drawH);
  ctx.restore();
}

function drawConveyorPassengers(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: GameUiState,
  trackShape: TrackLoopShape
): void {
  const geom = gameEngine.laneGeometry;
  if (geom.widthDp <= 1 || geom.heightDp <= 1) return;

  const pxPerDpX = w / geom.widthDp;
  const pxPerDpY = h / geom.heightDp;
  const offscreenCullDist = -geom.rowSpacingDp * 1.6;
  const roadTopCullY = trackShape === TrackLoopShape.LEVEL2_ROUNDED_OVAL ? h * 0.04 : 0;
  const minVisX = -geom.widthDp * 0.08;
  const maxVisX = geom.widthDp * 1.08;
  const minVisY = roadTopCullY / pxPerDpY - geom.rowSpacingDp * 0.8;
  const maxVisY = geom.heightDp * 0.36;

  interface RenderItem {
    p: GameUiState['passengers'][number];
    x: number;
    y: number;
    scale: number;
    tx: number;
    ty: number;
  }

  const items: RenderItem[] = [];
  for (const p of state.passengers) {
    if (p.segment !== ConveyorSegment.RING && p.distDp < offscreenCullDist) continue;
    const coord = geom.passengerCoords(p.segment, p.distDp, p.colInRow, state.passengerWidthScale, state.passengerHeightScale);
    if (coord.y < minVisY || coord.y > maxVisY) continue;
    if (coord.x < minVisX || coord.x > maxVisX) continue;
    items.push({
      p,
      x: coord.x,
      y: coord.y,
      scale: 1,
      tx: coord.sample.tx,
      ty: coord.sample.ty,
    });
  }

  items.sort((a, b) => a.y - b.y || a.p.colInRow - b.p.colInRow || a.p.id - b.p.id);
  const spriteBaseWidthPx = geom.passengerSpriteWidthDp * pxPerDpX;

  for (const item of items) {
    const p = item.p;
    const beat = state.conveyorOffsetPx * 0.068 + (p.rowGroupId % 2) * 0.5;
    const facingRad = Math.atan2(item.ty, item.tx);
    const walkLeanDeg = p.isWalking ? Math.sin(beat * Math.PI * 2 + p.colInRow * 0.6) * 2.8 : 0;
    drawPassengerAsset(ctx, p.color, item.x * pxPerDpX, item.y * pxPerDpY, spriteBaseWidthPx, {
      uniformScale: item.scale,
      leanDeg: walkLeanDeg,
      facingAngleRad: facingRad,
      beatPhase: beat,
      isWalking: p.isWalking,
      headScale: state.passengerHeadScale,
      widthScale: state.passengerWidthScale,
      heightScale: state.passengerHeightScale,
    });
  }
}

function drawOpenTopBusBody(
  ctx: CanvasRenderingContext2D,
  vehicle: VehicleEntity,
  drawW: number,
  drawH: number,
  inFlightTowardRoof = 0,
  alpha = 1
): void {
  const sprite = getParkedBusCanvas(vehicle.color, vehicle.capacity);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(sprite, -drawW * 0.5, -drawH * 0.5, drawW, drawH);

  // Pickup Dala cargo bed is ALWAYS open — align bottle slots strictly inside the Dala interior
  const bounds = getParkedPickupBedBounds(vehicle.capacity);
  const fullLeft = -drawW * 0.5 + drawW * bounds.bedLeftFrac;
  const fullRight = -drawW * 0.5 + drawW * bounds.bedRightFrac;
  const fullTop = -drawH * 0.5 + drawH * bounds.bedTopFrac;
  const fullBottom = -drawH * 0.5 + drawH * bounds.bedBottomFrac;
  const fullOpenW = Math.max(4, fullRight - fullLeft);
  const fullOpenH = Math.max(4, fullBottom - fullTop);

  const open = clamp(vehicle.roofOpenProgress, 0, 1);
  if (open <= 0.05) {
    ctx.restore();
    return;
  }

  const remainingToLand = Math.max(0, vehicle.capacity - vehicle.boardedCount);
  const effectiveRemaining = Math.max(0, vehicle.capacity - vehicle.reservedCount);
  const visibleBottles =
    inFlightTowardRoof > 0
      ? clamp(vehicle.capacity - effectiveRemaining - inFlightTowardRoof, 0, vehicle.capacity)
      : clamp(vehicle.capacity - remainingToLand, 0, vehicle.capacity);

  const pal = VEHICLE_COLORS[vehicle.color];

  // Fade in molded crate pockets & upright 3D bottles cleanly inside the open Dala bed (NO opaque bus-roof tray!)
  ctx.save();
  ctx.globalAlpha = alpha * clamp(open * 1.15, 0, 1);

  const seatCols = 4;
  const rows = Math.max(1, Math.ceil(vehicle.capacity / seatCols));
  const padX = fullOpenW * 0.05;
  const padY = fullOpenH * 0.04;
  const colPitch = Math.max(3, fullOpenW - padX * 2) / seatCols;
  const rowPitch = Math.max(3, fullOpenH - padY * 2) / rows;
  const slotR = Math.max(1.8, Math.min(colPitch, rowPitch) * 0.41);
  const bottleDrawW = Math.max(2, slotR * 2.22);
  const bottleDrawH = Math.max(2, slotR * 2.48);
  const bottleTopCanvas = getBusHeadCanvas(vehicle.color);

  ctx.beginPath();
  ctx.rect(fullLeft + 0.5, fullTop + 0.5, fullOpenW - 1, fullOpenH - 1);
  ctx.clip();

  const gridStartX = fullLeft + padX + colPitch * 0.5;
  const gridStartY = fullTop + padY + rowPitch * 0.5;
  let seatIdx = 0;

  for (let r = 0; r < rows; r++) {
    const sy = gridStartY + r * rowPitch;
    const seatsInRow = r === rows - 1 && vehicle.capacity % seatCols !== 0 ? vehicle.capacity % seatCols : seatCols;
    const rowStartX =
      seatsInRow < seatCols ? fullLeft + (fullOpenW - (seatsInRow - 1) * colPitch) * 0.5 : gridStartX;

    for (let c = 0; c < seatsInRow; c++) {
      if (seatIdx >= vehicle.capacity) break;
      const sx = rowStartX + c * colPitch;
      if (seatIdx >= visibleBottles) {
        // Empty subtle crate pocket ring directly on the open truck bed floor
        ctx.fillStyle = mixHexColor(pal.roofMain, pal.shade, 0.72);
        ctx.beginPath();
        ctx.arc(sx, sy, slotR * 0.88, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = hexWithAlpha(pal.roofLight, 0.28);
        ctx.lineWidth = Math.max(0.6, slotR * 0.13);
        ctx.stroke();
      } else if (bottleTopCanvas) {
        ctx.drawImage(
          bottleTopCanvas,
          sx - bottleDrawW * 0.5,
          sy - bottleDrawH * 0.52,
          bottleDrawW,
          bottleDrawH
        );
      }
      seatIdx++;
    }
  }
  ctx.restore();
  ctx.restore();
}

function drawWaitingSlotsRow(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: GameUiState,
  useWinter: boolean
): void {
  const slots = state.slots;
  const activeCardCy = slotCardCenterYNorm(useWinter) * h;
  const activeSlotCy = slotCenterYNorm(useWinter) * h;
  const tiltDeg = slotCardTiltDeg(useWinter);
  const tiltRad = (tiltDeg * Math.PI) / 180;
  const anyUnlockedLocked = slots.some((s) => s.kind === SlotKind.LOCKED && s.unlocked);

  if (anyUnlockedLocked) {
    const cardW = useWinter ? w * 0.075 : w * 0.076;
    const cardH = useWinter ? h * 0.0596 : h * 0.0725;
    const borderInset = useWinter ? Math.max(cardW * 0.058, 1.7) : Math.max(cardW * 0.056, 1.8);
    const innerW = Math.max(1, cardW - borderInset * 2);
    const innerH = Math.max(1, cardH - borderInset * 2);

    // Pass 1: erase baked '+' cards on unlocked slots 5..7
    if (useWinter) {
      for (const slot of slots) {
        if (slot.kind !== SlotKind.LOCKED || !slot.unlocked) continue;
        const scx = slotCenterXNorm(slot.index, true) * w;
        ctx.save();
        ctx.translate(scx, activeCardCy);
        ctx.rotate(tiltRad);
        const eraseW = cardW * 1.28;
        const eraseH = cardH * 1.18;
        const g = ctx.createLinearGradient(0, -eraseH * 0.5, 0, eraseH * 0.5);
        g.addColorStop(0, '#AAC2DA');
        g.addColorStop(1, '#AFC4DF');
        ctx.fillStyle = g;
        roundRectPath(ctx, -eraseW * 0.5, -eraseH * 0.5, eraseW, eraseH, cardW * 0.24);
        ctx.fill();
        ctx.restore();
      }
    } else {
      ctx.save();
      ctx.scale(w / 941, h / 1672);
      ctx.beginPath();
      ctx.rect(0, 539.5, 941, 160.5);
      ctx.clip();
      const coverW = 941 * 0.0995;
      const coverH = 1672 * 0.0795;
      const bakedCy = 1672 * 0.3622;
      for (const slot of slots) {
        if (slot.kind !== SlotKind.LOCKED || !slot.unlocked) continue;
        const bakedCx = slot.index === 5 ? 941 * 0.635 : slot.index === 6 ? 941 * 0.7391 : slot.index === 7 ? 941 * 0.8438 : -1;
        if (bakedCx < 0) continue;
        ctx.save();
        ctx.translate(bakedCx, bakedCy);
        ctx.rotate((-17.2 * Math.PI) / 180);
        const g = ctx.createLinearGradient(0, -coverH * 0.5, 0, coverH * 0.5);
        g.addColorStop(0, '#8A9BBD');
        g.addColorStop(0.5, '#8B9CBD');
        g.addColorStop(1, '#8D9DBF');
        ctx.fillStyle = g;
        roundRectPath(ctx, -coverW * 0.5, -coverH * 0.5, coverW, coverH, coverW * 0.18);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Pass 2: draw stand replicas identical to slots 1..4
    for (const slot of slots) {
      if (slot.kind !== SlotKind.LOCKED || !slot.unlocked) continue;
      const scx = slotCenterXNorm(slot.index, useWinter) * w;
      ctx.save();
      ctx.translate(scx, activeCardCy);
      ctx.rotate(tiltRad);
      if (useWinter) {
        ctx.fillStyle = '#5A678D';
        roundRectPath(ctx, -cardW * 0.5 - 0.5, -cardH * 0.5 - 0.3, cardW + 1.1, cardH + 1.2, cardW * 0.23);
        ctx.fill();
        ctx.fillStyle = '#C6D4F5';
        roundRectPath(ctx, -cardW * 0.5, -cardH * 0.5, cardW, cardH, cardW * 0.22);
        ctx.fill();
        const lipW = Math.max(1, cardW - borderInset * 1.25);
        const lipH = Math.max(1, cardH - borderInset * 1.25);
        ctx.fillStyle = '#E8EFFC';
        roundRectPath(ctx, -lipW * 0.5, -lipH * 0.5, lipW, lipH, lipW * 0.21);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        roundRectPath(ctx, -lipW * 0.45, -lipH * 0.46, lipW * 0.9, lipH * 0.9, lipW * 0.18);
        ctx.fill();
      } else {
        ctx.fillStyle = '#566B9B';
        roundRectPath(ctx, -cardW * 0.5 - 0.6, -cardH * 0.5 - 0.6, cardW + 1.4, cardH + 2, cardW * 0.24);
        ctx.fill();
        ctx.fillStyle = '#F6FAFF';
        roundRectPath(ctx, -cardW * 0.5, -cardH * 0.5, cardW, cardH, cardW * 0.23);
        ctx.fill();
        const g = ctx.createLinearGradient(0, -innerH * 0.5, 0, innerH * 0.5);
        g.addColorStop(0, '#152C8E');
        g.addColorStop(0.5, '#152B8A');
        g.addColorStop(1, '#142784');
        ctx.fillStyle = g;
        roundRectPath(ctx, -innerW * 0.5, -innerH * 0.5, innerW, innerH, innerW * 0.19);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Pass 3: Parked buses + locked badges + OPEN badge + counter pills
  const bayW = Math.max(34, w * 0.095);
  const bayH = Math.max(64, h * 0.09);

  for (const slot of slots) {
    const cx = slotCenterXNorm(slot.index, useWinter) * w;
    const occupant =
      slot.occupantVehicleId !== undefined
        ? state.vehicles.find((v) => v.id === slot.occupantVehicleId && v.stage === VehicleStage.PARKED)
        : undefined;

    if (occupant) {
      const layout = computeParkedSlotBusLayout(
        w,
        h,
        slot.index,
        occupant.capacity,
        occupant.squashFactor,
        useWinter
      );
      let inFlight = 0;
      for (const j of state.jumpingPassengers) {
        if (j.targetVehicleId === occupant.id) inFlight++;
      }
      ctx.save();
      ctx.translate(layout.centerX, layout.centerY);
      ctx.rotate((layout.tiltDeg * Math.PI) / 180);
      drawOpenTopBusBody(ctx, occupant, layout.drawW, layout.drawH, inFlight, 1);
      ctx.restore();

      // Seat counter pill below parked bus
      const rem = Math.max(0, occupant.capacity - occupant.boardedCount);
      const pillW = w * 0.088;
      const pillH = Math.max(13, pillW * (19 / 60));
      const cardH = h * 0.0725;
      const bottomCx = cx - cardH * 0.5 * Math.sin(tiltRad);
      const bottomY = activeCardCy + cardH * 0.5 * Math.cos(tiltRad) + 2;
      drawSeatCounterPill(ctx, String(rem), occupant.color, bottomCx - pillW * 0.5, bottomY, pillW, pillH);
    } else if (slot.kind === SlotKind.LOCKED && !slot.unlocked && slot.index >= 1 && slot.index <= 4) {
      ctx.save();
      ctx.translate(cx, activeSlotCy);
      ctx.rotate((SLOT_TILT_DEG * Math.PI) / 180);
      ctx.fillStyle = 'rgba(36,45,70,0.8)';
      roundRectPath(ctx, -bayW * 0.42, -bayH * 0.42, bayW * 0.84, bayH * 0.84, 6);
      ctx.fill();
      const plusR = Math.min(bayW, bayH) * 0.19;
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-plusR, 0);
      ctx.lineTo(plusR, 0);
      ctx.moveTo(0, -plusR);
      ctx.lineTo(0, plusR);
      ctx.stroke();
      ctx.restore();
    } else if (slot.kind === SlotKind.VIP && slot.unlocked) {
      ctx.save();
      ctx.fillStyle = '#58C419';
      roundRectPath(ctx, cx - 18, activeSlotCy - 8, 36, 16, 6);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 8px Fredoka, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OPEN', cx, activeSlotCy + 0.5);
      ctx.restore();
    }
  }
}

function drawSeatCounterPill(
  ctx: CanvasRenderingContext2D,
  countText: string,
  color: VehicleColorKey,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const pillColor = VEHICLE_COLORS[color].fill;
  ctx.save();
  ctx.fillStyle = pillColor;
  roundRectPath(ctx, x, y, w, h, h * 0.28);
  ctx.fill();

  const fontSize = Math.max(8, h * 0.72);
  ctx.font = `900 ${fontSize}px Fredoka, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#0A0D12';
  ctx.lineWidth = Math.max(2.5, fontSize * 0.24);
  ctx.strokeText(countText, x + w * 0.5, y + h * 0.54, w * 0.84);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(countText, x + w * 0.5, y + h * 0.54, w * 0.84);
  ctx.restore();
}

function drawParkingLotCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  lotH: number,
  state: GameUiState,
  useWinter: boolean,
  isExpandedWinter: boolean,
  timeSec: number
): void {
  const m = computeLotMetrics(
    w,
    lotH,
    state.gridCols,
    state.gridRows,
    state.isOrthographicLot,
    useWinter,
    isExpandedWinter
  );
  const cellPx = m.cellPx;
  const spawningByTunnel = new Map<number, VehicleEntity>();
  const lotVehicles: VehicleEntity[] = [];

  for (const v of state.vehicles) {
    if (v.stage === VehicleStage.SPAWNING_FROM_TUNNEL) {
      if (v.sourceTunnelId !== undefined) spawningByTunnel.set(v.sourceTunnelId, v);
      lotVehicles.push(v);
    } else if (
      v.stage === VehicleStage.INTRO_SLIDING ||
      v.stage === VehicleStage.IN_LOT ||
      v.stage === VehicleStage.SHUFFLING
    ) {
      lotVehicles.push(v);
    }
  }

  const visibleIndoor: TunnelState[] = [];
  const indoorById = new Map<number, TunnelState>();
  let usesDirectionalGarages = false;
  for (const t of state.tunnels) {
    if (t.portalX !== undefined && t.portalY !== undefined && (t.queue.length > 0 || spawningByTunnel.has(t.id))) {
      visibleIndoor.push(t);
      indoorById.set(t.id, t);
      if (t.spawnAngleDeg !== undefined || t.spawnDirection !== 'DOWN') {
        usesDirectionalGarages = true;
      }
    }
  }

  const purpleBackImg = getLoadedImage('/drawable/img_tunnel_portal_purple.png');
  const purpleFrameImg = getLoadedImage('/drawable/img_tunnel_portal_purple_frame.png');
  const glossyBackImg = getLoadedImage('/drawable/img_tunnel_glossy_purple_back.png');
  const glossyFrameImg = getLoadedImage('/drawable/img_tunnel_glossy_purple_frame.png');
  const useGlossyPurpleGarages = state.levelNumber >= 21 && state.levelNumber <= 24;

  // Layer 1: Side-edge tunnels & indoor tunnel backs
  for (const t of state.tunnels) {
    if (t.portalX === undefined || t.portalY === undefined) {
      const tGx = t.side === TunnelSide.LEFT ? -0.45 : state.gridCols + 0.45;
      const tGy = t.row + 0.5;
      const tPos = isoToScreen(m, tGx, tGy);
      drawEdgeTunnelPortal(ctx, t, tPos, cellPx);
    } else if (visibleIndoor.some((vt) => vt.id === t.id)) {
      const spawner = spawningByTunnel.get(t.id);
      const fadeAlpha =
        t.queue.length === 0 && spawner ? clamp((1 - spawner.animProgress) / 0.28, 0, 1) : 1;
      const tPos = isoToScreen(m, t.portalX, t.portalY);
      if (usesDirectionalGarages) {
        if (useGlossyPurpleGarages && glossyBackImg) {
          drawGlossyPurpleTunnelImage(
            ctx,
            glossyBackImg,
            t.spawnDirection,
            t.spawnAngleDeg,
            tPos,
            cellPx,
            fadeAlpha
          );
        } else {
          drawDirectionalIndoorGarageBack(ctx, t.spawnDirection, t.spawnAngleDeg, tPos, cellPx, fadeAlpha);
        }
      } else if (purpleBackImg) {
        const aspectH = purpleBackImg.naturalHeight / Math.max(1, purpleBackImg.naturalWidth);
        const portalW = cellPx * 1.66;
        const portalH = portalW * aspectH;
        ctx.save();
        ctx.globalAlpha = fadeAlpha;
        ctx.drawImage(purpleBackImg, tPos.x - portalW * 0.5, tPos.y - portalH * 0.5, portalW, portalH);
        ctx.restore();
      }
    }
  }

  // Layer 1b: Bus Conveyor Belt track behind belt buses
  if (state.busBelt) {
    const leftPos = isoToScreen(m, state.busBelt.trackLeftX, state.busBelt.y);
    const rightPos = isoToScreen(m, state.busBelt.trackRightX, state.busBelt.y);
    drawBusConveyorBeltTrack(ctx, state.busBelt, leftPos.x, rightPos.x, leftPos.y, cellPx);
  }

  // Layer 2: Sort & render lot vehicles back-to-front
  lotVehicles.sort((a, b) => {
    if (state.isOrthographicLot) {
      return a.y - b.y || a.x - b.x || a.id - b.id;
    }
    return a.x + a.y - (b.x + b.y) || a.id - b.id;
  });

  let tutorialCenter: Pt | null = null;
  for (const v of lotVehicles) {
    if (v.isOnBelt && state.busBelt) {
      if (v.x < state.busBelt.trackLeftX - 0.72 || v.x > state.busBelt.trackRightX + 0.72) continue;
    }
    const shakeJitter =
      v.shakePhase > 0 && !v.isHitWobble && v.bumpDurationSec < 0.27
        ? Math.sin(v.shakePhase * 28) * 3 * v.shakePhase
        : 0;
    const [sdx, sdy] = state.isOrthographicLot
      ? [getEffectiveDx(v), getEffectiveDy(v)]
      : isoScreenDirection(v.direction);
    const moveDx =
      v.bumpDirX !== 0 || v.bumpDirY !== 0
        ? v.bumpDirX
        : state.isOrthographicLot
        ? getEffectiveDx(v)
        : DIRECTION_META[v.direction].dx;
    const moveDy =
      v.bumpDirX !== 0 || v.bumpDirY !== 0
        ? v.bumpDirY
        : state.isOrthographicLot
        ? getEffectiveDy(v)
        : DIRECTION_META[v.direction].dy;
    const bx = v.x + moveDx * v.bumpOffset;
    const by = v.y + moveDy * v.bumpOffset;
    const basePos = isoToScreen(m, bx, by);
    const cx = basePos.x - sdy * shakeJitter;
    const liftPx = v.shuffleLiftOffset * cellPx;
    const cy = basePos.y + sdx * shakeJitter - liftPx;

    if (v.stage === VehicleStage.SHUFFLING && v.shuffleLiftOffset > 0.005) {
      const liftFrac = clamp(v.shuffleLiftOffset / 0.44, 0, 1);
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${0.24 * liftFrac})`;
      ctx.beginPath();
      ctx.ellipse(basePos.x, basePos.y + 3, cellPx * 0.56, cellPx * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const srcTunnel = v.stage === VehicleStage.SPAWNING_FROM_TUNNEL && v.sourceTunnelId ? indoorById.get(v.sourceTunnelId) : undefined;
    const isRotating = v.rotateAnimFromAngleDeg !== undefined && v.rotateAnimDuration > 0;
    const rotateScaleMul = isRotating ? 1 + 0.065 * Math.sin(clamp(v.rotateAnimElapsed / v.rotateAnimDuration, 0, 1) * Math.PI) : 1;
    const visualAngle = v.shuffleRenderAngleDeg !== undefined || isRotating ? getCurrentVisualAngleDeg(v) : undefined;

    ctx.save();
    if (srcTunnel && srcTunnel.portalX !== undefined && srcTunnel.portalY !== undefined) {
      const tc = isoToScreen(m, srcTunnel.portalX, srcTunnel.portalY);
      ctx.beginPath();
      if (srcTunnel.spawnAngleDeg !== undefined) {
        const angRad = (getTunnelEffectiveSpawnAngleDeg(srcTunnel) * Math.PI) / 180;
        const fx = Math.cos(angRad);
        const fy = Math.sin(angRad);
        const px = -fy;
        const py = fx;
        const span = Math.max(w, lotH) * 1.6;
        const bxClip = tc.x - fx * cellPx * 0.34;
        const byClip = tc.y - fy * cellPx * 0.34;
        ctx.moveTo(bxClip - px * span, byClip - py * span);
        ctx.lineTo(bxClip + px * span, byClip + py * span);
        ctx.lineTo(bxClip + px * span + fx * span, byClip + py * span + fy * span);
        ctx.lineTo(bxClip - px * span + fx * span, byClip - py * span + fy * span);
        ctx.closePath();
      } else {
        switch (srcTunnel.spawnDirection) {
          case 'UP':
            ctx.rect(0, 0, w, clamp(tc.y + cellPx * 0.36, 0, lotH));
            break;
          case 'DOWN':
            ctx.rect(0, clamp(tc.y - cellPx * 0.36, 0, lotH), w, lotH);
            break;
          case 'LEFT':
            ctx.rect(0, 0, clamp(tc.x + cellPx * 0.36, 0, w), lotH);
            break;
          default:
            ctx.rect(clamp(tc.x - cellPx * 0.36, 0, w), 0, w, lotH);
            break;
        }
      }
      ctx.clip();
    }

    if (state.isOrthographicLot) {
      drawOrthoLotBus(ctx, v, { x: cx, y: cy }, cellPx, {
        angleOverrideDeg: visualAngle,
        scaleMul: rotateScaleMul,
        uprightMysteryGlyph: state.uprightMysteryGlyph,
      });
    } else {
      drawIsoLotBus(ctx, v, { x: cx, y: cy }, cellPx, visualAngle);
    }
    ctx.restore();

    if (state.isTutorial && state.tutorialVehicleId === v.id) {
      tutorialCenter = { x: cx, y: cy };
    }
  }

  // Layer 2b: Belt tunnel hoods & LEDs
  if (state.busBelt) {
    const leftPos = isoToScreen(m, state.busBelt.trackLeftX, state.busBelt.y);
    const rightPos = isoToScreen(m, state.busBelt.trackRightX, state.busBelt.y);
    drawBusConveyorBeltHoods(ctx, leftPos.x, rightPos.x, leftPos.y, cellPx);
  }

  // Layer 3: Indoor tunnel foreground shells + count badges
  for (const t of visibleIndoor) {
    if (t.portalX === undefined || t.portalY === undefined) continue;
    const spawner = spawningByTunnel.get(t.id);
    const fadeAlpha = t.queue.length === 0 && spawner ? clamp((1 - spawner.animProgress) / 0.28, 0, 1) : 1;
    const tPos = isoToScreen(m, t.portalX, t.portalY);
    if (usesDirectionalGarages) {
      if (useGlossyPurpleGarages && glossyFrameImg) {
        drawGlossyPurpleDirectionalTunnelShell(ctx, t, glossyFrameImg, tPos, cellPx, fadeAlpha);
      } else {
        drawDirectionalIndoorGarageShell(ctx, t, tPos, cellPx, fadeAlpha);
      }
    } else if (purpleFrameImg) {
      drawIndoorPurpleTunnelShell(ctx, t, purpleFrameImg, tPos, cellPx, fadeAlpha);
    }
  }

  // Layer 4: Tutorial Hand
  if (tutorialCenter) {
    const handBob = 0.5 - 0.5 * Math.cos((timeSec / 0.65) * Math.PI);
    const r = cellPx * (0.36 + 0.1 * handBob);
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${0.22 - 0.12 * handBob})`;
    ctx.beginPath();
    ctx.arc(tutorialCenter.x, tutorialCenter.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.55 - 0.3 * handBob})`;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const handImg = getLoadedImage('/drawable/ic_tutorial_hand.png');
    if (handImg) {
      const handW = Math.max(62, cellPx * 1.48);
      const handH = handW * (handImg.naturalHeight / Math.max(1, handImg.naturalWidth));
      const hoverX = 7 - 6 * handBob + cellPx * 0.06;
      const hoverY = -3 + 7 * handBob + cellPx * 0.06;
      const pressScale = 1.04 - 0.12 * handBob;
      const pressTilt = ((3 - 6 * handBob) * Math.PI) / 180;
      ctx.translate(tutorialCenter.x + hoverX, tutorialCenter.y + hoverY);
      ctx.rotate(pressTilt);
      ctx.scale(pressScale, pressScale);
      ctx.drawImage(handImg, -handW * 0.08, -handH * 0.08, handW, handH);
    }
    ctx.restore();
  }
}

function drawIsoLotBus(
  ctx: CanvasRenderingContext2D,
  v: VehicleEntity,
  center: Pt,
  cellPx: number,
  angleOverrideDeg?: number
): void {
  const isShuffle = v.colorShuffleFlashTimer > 0;
  const shuffleP = isShuffle ? clamp(1 - v.colorShuffleFlashTimer / COLOR_SHUFFLE_FLASH_DURATION, 0, 1) : 0;
  const shuffleEase = shuffleP * shuffleP * (3 - 2 * shuffleP);
  const shuffleSpinDeg = isShuffle ? shuffleEase * 360 : 0;
  const shuffleScaleMul = isShuffle ? 1 + 0.14 * Math.sin(shuffleP * Math.PI) : 1;
  const displayColor = isShuffle && shuffleP < 0.5 ? v.colorShufflePrevColor ?? v.color : v.color;

  let dir: Direction = v.direction;
  let residualDeg = 0;
  if (angleOverrideDeg !== undefined) {
    const norm = ((angleOverrideDeg % 360) + 360) % 360;
    let qCenter = 0;
    if (norm >= 315 || norm < 45) {
      dir = Direction.RIGHT;
      qCenter = 0;
    } else if (norm < 135) {
      dir = Direction.DOWN;
      qCenter = 90;
    } else if (norm < 225) {
      dir = Direction.LEFT;
      qCenter = 180;
    } else {
      dir = Direction.UP;
      qCenter = 270;
    }
    residualDeg = (((norm - qCenter + 540) % 360) - 180) * 0.55;
  }

  const sprite = getIsoBusCanvas(displayColor, busViewForDirection(dir));
  const drawSize = cellPx * (IsoProjection.SPRITE_SIZE_PX / IsoProjection.PX_PER_CELL) * v.squashFactor * shuffleScaleMul;
  const totalRotDeg = residualDeg + v.hitWobbleTiltDeg + shuffleSpinDeg;

  ctx.save();
  ctx.translate(center.x, center.y);
  if (totalRotDeg !== 0) ctx.rotate((totalRotDeg * Math.PI) / 180);
  ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
  ctx.restore();

  if (v.flashRedTimer > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,70,85,0.42)';
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, cellPx * 0.72, cellPx * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawOrthoLotBus(
  ctx: CanvasRenderingContext2D,
  v: VehicleEntity,
  center: Pt,
  cellPx: number,
  opts: {
    angleOverrideDeg?: number;
    lengthOverrideCells?: number;
    widthOverrideCells?: number;
    scaleMul?: number;
    alpha?: number;
    uprightMysteryGlyph?: boolean;
  } = {}
): void {
  const {
    angleOverrideDeg,
    lengthOverrideCells,
    widthOverrideCells,
    scaleMul = 1,
    alpha = 1,
    uprightMysteryGlyph = true,
  } = opts;

  const isShuffle = v.colorShuffleFlashTimer > 0;
  const shuffleP = isShuffle ? clamp(1 - v.colorShuffleFlashTimer / COLOR_SHUFFLE_FLASH_DURATION, 0, 1) : 0;
  const shuffleEase = shuffleP * shuffleP * (3 - 2 * shuffleP);
  const shuffleSpinDeg = isShuffle ? shuffleEase * 360 : 0;
  const shuffleScaleMul = isShuffle ? 1 + 0.14 * Math.sin(shuffleP * Math.PI) : 1;
  const displayColor = isShuffle && shuffleP < 0.5 ? v.colorShufflePrevColor ?? v.color : v.color;

  const renderAngle = (angleOverrideDeg ?? getEffectiveAngleDeg(v)) + shuffleSpinDeg;
  const normAngle = ((renderAngle % 360) + 360) % 360;
  const qAngle = (Math.round(normAngle / 15) * 15) % 360;
  const residualDeg = ((normAngle - qAngle + 540) % 360) - 180;
  const lenCells = lengthOverrideCells ?? getLengthInCells(v);
  const widCells = widthOverrideCells ?? getWidthInCells(v);
  const sprite = getOrthoBusCanvas(displayColor, qAngle, lenCells, widCells, v.isMystery, uprightMysteryGlyph, v.isRotate);

  const drawSize =
    cellPx * (OrthoProjection.SPRITE_SIZE_PX / OrthoProjection.PX_PER_CELL) * v.squashFactor * scaleMul * shuffleScaleMul;
  const totalRotDeg = residualDeg + v.hitWobbleTiltDeg;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(center.x, center.y);
  if (totalRotDeg !== 0) ctx.rotate((totalRotDeg * Math.PI) / 180);
  ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
  ctx.restore();

  if (v.flashRedTimer > 0) {
    const fw = lenCells * cellPx * 0.94;
    const fh = widCells * cellPx * 0.94;
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate((renderAngle * Math.PI) / 180);
    ctx.fillStyle = 'rgba(255,70,85,0.45)';
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, -fw * 0.5, -fh * 0.5, fw, fh, fh * 0.25);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawEdgeTunnelPortal(ctx: CanvasRenderingContext2D, t: TunnelState, center: Pt, cellSize: number): void {
  const portalW = 24;
  const portalH = cellSize * 0.92;
  const px = center.x - portalW * 0.5;
  const py = center.y - portalH * 0.5;
  const closed = t.queue.length === 0;

  ctx.save();
  ctx.fillStyle = closed ? '#7D8899' : '#B35334';
  roundRectPath(ctx, px, py, portalW, portalH, 8);
  ctx.fill();
  ctx.strokeStyle = '#182436';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.fillStyle = closed ? '#5D6675' : '#1A202C';
  roundRectPath(ctx, px + 4, py + 5, portalW - 8, portalH - 10, 5);
  ctx.fill();

  const bcx = px + portalW * 0.5;
  const bcy = py - 2;
  ctx.fillStyle = closed ? '#9AA5B4' : '#FF4655';
  ctx.beginPath();
  ctx.arc(bcx, bcy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 11px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(t.queue.length), bcx, bcy + 0.5);
  ctx.restore();
}

function glossyPurpleRotationDeg(dir: Direction, spawnAngleDeg?: number): number {
  if (spawnAngleDeg !== undefined) return spawnAngleDeg - 90;
  switch (dir) {
    case 'LEFT':
      return 90;
    case 'RIGHT':
      return -90;
    case 'UP':
      return 180;
    default:
      return 0;
  }
}

function drawGlossyPurpleTunnelImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dir: Direction,
  spawnAngleDeg: number | undefined,
  center: Pt,
  cellSize: number,
  fadeAlpha: number
): void {
  const aspectH = img.naturalHeight / Math.max(1, img.naturalWidth);
  const portalW = cellSize * (spawnAngleDeg !== undefined ? 1.32 : 1.38);
  const portalH = portalW * aspectH;
  ctx.save();
  ctx.globalAlpha = fadeAlpha;
  ctx.translate(center.x, center.y);
  ctx.rotate((glossyPurpleRotationDeg(dir, spawnAngleDeg) * Math.PI) / 180);
  ctx.drawImage(img, -portalW * 0.5, -portalH * 0.5, portalW, portalH);
  ctx.restore();
}

function drawTunnelCountBadge(
  ctx: CanvasRenderingContext2D,
  count: number,
  bcx: number,
  bcy: number,
  cellSize: number,
  fadeAlpha: number,
  outerColor = '#FFFFFF',
  innerColor = '#DD5B35'
): void {
  const badgeSize = cellSize * 0.46;
  const outerSize = badgeSize + 3.2;
  ctx.save();
  ctx.globalAlpha = fadeAlpha;
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  roundRectPath(ctx, bcx - outerSize * 0.5 + 1, bcy - outerSize * 0.5 + 1.5, outerSize, outerSize, outerSize * 0.22);
  ctx.fill();

  ctx.fillStyle = outerColor;
  roundRectPath(ctx, bcx - outerSize * 0.5, bcy - outerSize * 0.5, outerSize, outerSize, outerSize * 0.22);
  ctx.fill();

  ctx.fillStyle = innerColor;
  roundRectPath(ctx, bcx - badgeSize * 0.5, bcy - badgeSize * 0.5, badgeSize, badgeSize, badgeSize * 0.2);
  ctx.fill();

  const fontSize = clamp(cellSize * 0.29, 10, 16);
  ctx.font = `bold ${fontSize}px Fredoka, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#182436';
  ctx.fillText(String(count), bcx + 0.8, bcy + 0.8);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(String(count), bcx, bcy);
  ctx.restore();
}

function drawGlossyPurpleDirectionalTunnelShell(
  ctx: CanvasRenderingContext2D,
  t: TunnelState,
  frameImg: HTMLImageElement,
  center: Pt,
  cellSize: number,
  fadeAlpha: number
): void {
  drawGlossyPurpleTunnelImage(ctx, frameImg, t.spawnDirection, t.spawnAngleDeg, center, cellSize, fadeAlpha);
  if (t.queue.length === 0) return;
  const aspectH = frameImg.naturalHeight / Math.max(1, frameImg.naturalWidth);
  const portalW = cellSize * (t.spawnAngleDeg !== undefined ? 1.32 : 1.38);
  const portalH = portalW * aspectH;
  let bcx = center.x - portalW * 0.36;
  let bcy = center.y - portalH * 0.38;
  if (t.spawnAngleDeg !== undefined) {
    bcx = center.x + portalW * 0.3;
    bcy = center.y - portalH * 0.3;
  } else if (t.spawnDirection === 'LEFT') {
    bcx = center.x - portalH * 0.24;
    bcy = center.y - portalW * 0.48;
  } else if (t.spawnDirection === 'RIGHT') {
    bcx = center.x - portalH * 0.12;
    bcy = center.y;
  } else if (t.spawnDirection === 'UP') {
    bcx = center.x + portalW * 0.36;
    bcy = center.y - portalH * 0.38;
  }
  drawTunnelCountBadge(ctx, t.queue.length, bcx, bcy, cellSize, fadeAlpha, '#8C42E8', '#E05D38');
}

function drawIndoorPurpleTunnelShell(
  ctx: CanvasRenderingContext2D,
  t: TunnelState,
  frameImg: HTMLImageElement,
  center: Pt,
  cellSize: number,
  fadeAlpha: number
): void {
  const aspectH = frameImg.naturalHeight / Math.max(1, frameImg.naturalWidth);
  const portalW = cellSize * 1.66;
  const portalH = portalW * aspectH;
  const left = center.x - portalW * 0.5;
  const top = center.y - portalH * 0.5;
  ctx.save();
  ctx.globalAlpha = fadeAlpha;
  ctx.drawImage(frameImg, left, top, portalW, portalH);
  ctx.restore();
  if (t.queue.length === 0) return;
  drawTunnelCountBadge(ctx, t.queue.length, left + cellSize * 0.1, top + cellSize * 0.15, cellSize, fadeAlpha, '#8C42E8', '#E05D38');
}

function drawDirectionalIndoorGarageBack(
  ctx: CanvasRenderingContext2D,
  dir: Direction,
  spawnAngleDeg: number | undefined,
  center: Pt,
  cellSize: number,
  fadeAlpha: number
): void {
  ctx.save();
  ctx.globalAlpha = fadeAlpha;
  if (spawnAngleDeg !== undefined) {
    const domeL = cellSize * 1.18;
    const domeW = cellSize * 1.0;
    ctx.translate(center.x, center.y);
    ctx.rotate((spawnAngleDeg * Math.PI) / 180);
    ctx.fillStyle = 'rgba(30,41,66,0.25)';
    roundRectPath(ctx, -domeL * 0.5, -domeW * 0.5 + 2.5, domeL, domeW, domeW * 0.42);
    ctx.fill();
    const cavW = domeL * 0.58;
    const cavH = domeW * 0.78;
    ctx.fillStyle = '#12192A';
    roundRectPath(ctx, -cavW * 0.14, -cavH * 0.5, cavW, cavH, cavH * 0.34);
    ctx.fill();
    ctx.restore();
    return;
  }
  const isHoriz = dir === 'LEFT' || dir === 'RIGHT';
  const domeW = cellSize * (isHoriz ? 1.32 : 1.38);
  const domeH = cellSize * (isHoriz ? 1.34 : 1.24);
  const left = center.x - domeW * 0.5;
  const top = center.y - domeH * 0.5;
  ctx.fillStyle = 'rgba(31,42,68,0.24)';
  roundRectPath(ctx, left - 1, top + 2.5, domeW + 2, domeH + 2, domeW * 0.22);
  ctx.fill();
  ctx.fillStyle = '#101521';
  roundRectPath(ctx, left + domeW * 0.12, top + domeH * 0.12, domeW * 0.76, domeH * 0.76, cellSize * 0.18);
  ctx.fill();
  ctx.restore();
}

function drawDirectionalIndoorGarageShell(
  ctx: CanvasRenderingContext2D,
  t: TunnelState,
  center: Pt,
  cellSize: number,
  fadeAlpha: number
): void {
  ctx.save();
  ctx.globalAlpha = fadeAlpha;
  const dir = t.spawnDirection;
  if (t.spawnAngleDeg !== undefined) {
    const ang = getTunnelEffectiveSpawnAngleDeg(t);
    const domeL = cellSize * 1.18;
    const domeW = cellSize * 1.0;
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate((ang * Math.PI) / 180);
    const backX = -domeL * 0.5;
    const topY = -domeW * 0.5;
    const grad = ctx.createLinearGradient(backX, topY, backX + domeL * 0.96, topY + domeW);
    grad.addColorStop(0, '#F6F9FF');
    grad.addColorStop(0.35, '#D3DDF7');
    grad.addColorStop(0.75, '#A7B7E5');
    grad.addColorStop(1, '#7D90C8');
    ctx.fillStyle = grad;
    roundRectPath(ctx, backX, topY, domeL * 0.96, domeW, domeW * 0.42);
    ctx.fill();
    ctx.strokeStyle = 'rgba(100,118,170,0.72)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.fillStyle = '#151E32';
    roundRectPath(ctx, domeL * 0.16, -(domeW * 0.39), domeL * 0.34, domeW * 0.78, domeL * 0.14);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    roundRectPath(ctx, backX + domeL * 0.1, topY + domeW * 0.14, domeL * 0.52, domeW * 0.24, domeW * 0.12);
    ctx.fill();
    ctx.restore();

    if (t.queue.length > 0) {
      drawTunnelCountBadge(ctx, t.queue.length, center.x + cellSize * 0.4, center.y - cellSize * 0.35, cellSize, fadeAlpha);
    }
    ctx.restore();
    return;
  }

  const isHoriz = dir === 'LEFT' || dir === 'RIGHT';
  const domeW = cellSize * (isHoriz ? 1.32 : 1.38);
  const domeH = cellSize * (isHoriz ? 1.34 : 1.24);
  const left = center.x - domeW * 0.5;
  const top = center.y - domeH * 0.5;
  const isLavender = dir === 'RIGHT' || dir === 'DOWN';
  const highlightCol = isLavender ? '#DCE2FA' : '#F8FAFF';
  const midCol = isLavender ? '#A7B0DF' : '#D5E0F7';
  const shadowCol = isLavender ? '#7B84BA' : '#9AAAD8';
  const rimCol = isLavender ? '#5A6398' : '#6E7DAE';

  const grad = ctx.createLinearGradient(0, top, 0, top + domeH);
  grad.addColorStop(0, highlightCol);
  grad.addColorStop(0.55, midCol);
  grad.addColorStop(1, shadowCol);
  ctx.fillStyle = grad;
  roundRectPath(ctx, left, top, domeW, domeH * 0.96, domeW * 0.24);
  ctx.fill();
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#101521';
  if (dir === 'UP') {
    roundRectPath(ctx, left + domeW * 0.14, top - cellSize * 0.04, domeW * 0.72, domeH * 0.34, cellSize * 0.16);
  } else if (dir === 'DOWN') {
    roundRectPath(ctx, center.x - domeW * 0.34, top + domeH * 0.44, domeW * 0.68, domeH * 0.56, domeW * 0.22);
  } else if (dir === 'LEFT') {
    roundRectPath(ctx, left - cellSize * 0.04, center.y - domeH * 0.35, domeW * 0.42, domeH * 0.7, domeW * 0.16);
  } else {
    roundRectPath(ctx, left + domeW * 0.62, center.y - domeH * 0.35, domeW * 0.42, domeH * 0.7, domeW * 0.16);
  }
  ctx.fill();

  if (t.queue.length > 0) {
    const bcx = dir === 'LEFT' ? center.x - domeW * 0.38 : dir === 'RIGHT' ? center.x + domeW * 0.38 : center.x + domeW * 0.34;
    const bcy = dir === 'UP' ? top - cellSize * 0.04 : top + domeH * 0.12;
    drawTunnelCountBadge(ctx, t.queue.length, bcx, bcy, cellSize, fadeAlpha);
  }
  ctx.restore();
}

function drawBusConveyorBeltTrack(
  ctx: CanvasRenderingContext2D,
  belt: BusBeltState,
  leftEdgeX: number,
  rightEdgeX: number,
  centerY: number,
  cellSize: number
): void {
  const hoodW = cellSize * 1.16;
  const padOut = cellSize * 0.42;
  const fullLeft = leftEdgeX - hoodW - padOut;
  const fullRight = rightEdgeX + hoodW + padOut;
  const trackSpanW = Math.max(cellSize, rightEdgeX - leftEdgeX);
  const trackInnerH = cellSize * 1.38;
  const railH = cellSize * 0.16;
  const outerTrackH = trackInnerH + railH * 2;
  const pedestalH = cellSize * 2.12;
  const pedestalRadius = cellSize * 0.56;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  roundRectPath(ctx, fullLeft, centerY - pedestalH * 0.5 + 4, fullRight - fullLeft, pedestalH + 2, pedestalRadius);
  ctx.fill();

  const pedW = hoodW + padOut + cellSize * 0.14;
  const pedTop = centerY - pedestalH * 0.5;
  for (const pedX of [fullLeft, rightEdgeX - cellSize * 0.14]) {
    const g = ctx.createLinearGradient(0, pedTop, 0, pedTop + pedestalH);
    g.addColorStop(0, '#42CAFF');
    g.addColorStop(0.5, '#148DF8');
    g.addColorStop(1, '#0059C9');
    ctx.fillStyle = g;
    roundRectPath(ctx, pedX, pedTop, pedW, pedestalH, pedestalRadius);
    ctx.fill();
    ctx.fillStyle = 'rgba(139,229,255,0.85)';
    roundRectPath(ctx, pedX + 2, pedTop + 2, pedW - 4, pedestalH * 0.45, pedestalRadius);
    ctx.fill();
    ctx.strokeStyle = '#0A3A7A';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, pedX, pedTop, pedW, pedestalH, pedestalRadius);
    ctx.stroke();
  }

  const frameTop = centerY - outerTrackH * 0.5;
  const frameGrad = ctx.createLinearGradient(0, frameTop, 0, frameTop + outerTrackH);
  frameGrad.addColorStop(0, '#D5DFED');
  frameGrad.addColorStop(0.5, '#9FB2CA');
  frameGrad.addColorStop(1, '#7589A4');
  ctx.fillStyle = frameGrad;
  ctx.fillRect(leftEdgeX - cellSize * 0.08, frameTop, trackSpanW + cellSize * 0.16, outerTrackH);

  const innerTop = centerY - trackInnerH * 0.5;
  ctx.beginPath();
  ctx.rect(leftEdgeX - cellSize * 0.04, innerTop, trackSpanW + cellSize * 0.08, trackInnerH);
  ctx.clip();

  const innerGrad = ctx.createLinearGradient(0, innerTop, 0, innerTop + trackInnerH);
  innerGrad.addColorStop(0, '#3E4D68');
  innerGrad.addColorStop(0.5, '#5D7090');
  innerGrad.addColorStop(1, '#4B5C78');
  ctx.fillStyle = innerGrad;
  ctx.fillRect(leftEdgeX - cellSize * 0.05, innerTop, trackSpanW + cellSize * 0.1, trackInnerH);

  const stepPx = Math.max(cellSize * 0.8, belt.slotPitchCells * cellSize);
  const shiftPx = (((belt.phaseCells * cellSize) % stepPx) + stepPx) % stepPx;
  const chevH = trackInnerH * 0.3;
  const chevW = stepPx * 0.24;
  ctx.strokeStyle = 'rgba(46,60,86,0.58)';
  ctx.lineWidth = Math.max(3, cellSize * 0.1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let xCur = leftEdgeX - stepPx * 1.5 + shiftPx; xCur < rightEdgeX + stepPx * 1.5; xCur += stepPx) {
    const cx = xCur + stepPx * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - chevW * 0.55, centerY - chevH);
    ctx.lineTo(cx + chevW * 0.45, centerY);
    ctx.lineTo(cx - chevW * 0.55, centerY + chevH);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBusConveyorBeltHoods(
  ctx: CanvasRenderingContext2D,
  leftEdgeX: number,
  rightEdgeX: number,
  centerY: number,
  cellSize: number
): void {
  const hoodW = cellSize * 1.16;
  const hoodH = cellSize * 1.66;
  const hoodTop = centerY - hoodH * 0.5;

  for (const isLeft of [true, false]) {
    const hoodLeft = isLeft ? leftEdgeX - hoodW : rightEdgeX;
    const mouthX = isLeft ? leftEdgeX : rightEdgeX;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    roundRectPath(ctx, hoodLeft, hoodTop + 3, hoodW, hoodH, cellSize * 0.16);
    ctx.fill();

    const g = ctx.createLinearGradient(0, hoodTop, 0, hoodTop + hoodH);
    g.addColorStop(0, '#E9EFF8');
    g.addColorStop(0.25, '#FFFFFF');
    g.addColorStop(0.55, '#F3F6FB');
    g.addColorStop(0.8, '#D5DFEC');
    g.addColorStop(1, '#AAB9CE');
    ctx.fillStyle = g;
    roundRectPath(ctx, hoodLeft, hoodTop, hoodW, hoodH, cellSize * 0.16);
    ctx.fill();

    ctx.strokeStyle = '#7B8CA5';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    roundRectPath(ctx, hoodLeft + cellSize * 0.12, hoodTop + hoodH * 0.16, hoodW - cellSize * 0.24, hoodH * 0.18, hoodH * 0.09);
    ctx.fill();

    // Status LED control box
    const ctrlW = cellSize * 0.72;
    const ctrlH = cellSize * 0.34;
    const ctrlLeft = isLeft ? mouthX - ctrlW * 0.92 : mouthX - ctrlW * 0.08;
    const ctrlTop = hoodTop + hoodH - ctrlH * 0.32;
    ctx.fillStyle = '#536178';
    roundRectPath(ctx, ctrlLeft, ctrlTop, ctrlW, ctrlH, cellSize * 0.09);
    ctx.fill();
    ctx.strokeStyle = '#28303E';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    const ledY = ctrlTop + ctrlH * 0.56;
    const ledR = cellSize * 0.072;
    const leds: Array<[number, string]> = [
      [ctrlLeft + ctrlW * 0.3, isLeft ? '#FF3D4E' : '#3EEA60'],
      [ctrlLeft + ctrlW * 0.7, isLeft ? '#3EEA60' : '#FF3D4E'],
    ];
    for (const [lx, col] of leds) {
      ctx.fillStyle = '#1D2430';
      ctx.beginPath();
      ctx.arc(lx, ledY, ledR * 1.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(lx, ledY, ledR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawPlayfieldEffectsOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: GameUiState,
  useWinter: boolean,
  isExpandedWinter: boolean
): void {
  const drivingBusPosById = new Map<number, Pt>();

  for (const v of state.vehicles) {
    if (v.stage === VehicleStage.DEPARTING_FULL && v.slotIndex >= 0) {
      const p = clamp(v.animProgress, 0, 1);
      const slotLayout = computeParkedSlotBusLayout(w, h, v.slotIndex, v.capacity, 1, useWinter);
      const startPt = { x: slotLayout.centerX, y: slotLayout.centerY };
      const exitLaneY = h * 0.43;
      const downDy = Math.max(18, exitLaneY - slotLayout.centerY);
      const tiltRad = (slotLayout.tiltDeg * Math.PI) / 180;
      const straightOutDx = -Math.sin(tiltRad) * (downDy / Math.cos(tiltRad));
      const cornerPt = { x: slotLayout.centerX + straightOutDx, y: exitLaneY };
      const endPt = { x: w * 1.32, y: exitLaneY };
      const seg1Len = Math.hypot(cornerPt.x - startPt.x, cornerPt.y - startPt.y);
      const cutRadius = Math.max(2, Math.min(16, seg1Len * 0.34, (endPt.x - cornerPt.x) * 0.45));
      const pullLen = Math.max(1, seg1Len - cutRadius);
      const departCurve = smoothCornerPolyline([startPt, cornerPt, endPt], cutRadius, 12);
      const totalLen = Math.max(1, samplePolyline(departCurve, 1).totalLenPx);
      const pullFrac = clamp(pullLen / totalLen, 0.04, 0.8);
      const pathFrac =
        p <= 0.28
          ? pullFrac * ((p / 0.28) * (1.2 - 0.2 * (p / 0.28)))
          : pullFrac + (1 - pullFrac) * (0.2 * ((p - 0.28) / 0.72) + 0.8 * Math.pow((p - 0.28) / 0.72, 2));
      const sampled = samplePolyline(departCurve, pathFrac);
      // Parked pickup faces INWARD (front at TOP = -90° local).
      // Reverse smoothly out of bay while swinging clockwise toward driving RIGHT (+90° rotDeg).
      const turnStartFrac = pullFrac * 0.45;
      const turnEndFrac = Math.min(0.95, pullFrac + 0.14);
      const turnRaw = clamp((pathFrac - turnStartFrac) / Math.max(0.01, turnEndFrac - turnStartFrac), 0, 1);
      const turnEase = turnRaw * turnRaw * (3 - 2 * turnRaw);
      const rotDeg = slotLayout.tiltDeg + (sampled.angleDeg + 90 - slotLayout.tiltDeg) * turnEase;

      if (p > 0.14) {
        const puffT = clamp((p - 0.14) / 0.86, 0, 1);
        const puffImg = getLoadedImage('/assets/bus_exhaust_puff_sheet.png');
        // Front faces (rotDeg - 90), so rear tailgate exhaust faces opposite!
        const frontRad = ((rotDeg - 90) * Math.PI) / 180;
        const fwdX = Math.cos(frontRad);
        const fwdY = Math.sin(frontRad);
        for (let sIdx = 0; sIdx <= 3; sIdx++) {
          const trailLag = slotLayout.drawH * 0.52 + sIdx * 10 + puffT * 14;
          const puffAlpha = clamp((1 - sIdx * 0.22) * (1 - puffT * 0.62) * 0.8, 0, 1);
          const puffX = sampled.pos.x - fwdX * trailLag;
          const puffY = sampled.pos.y - fwdY * trailLag + ((sIdx % 2) * 3 - 1.5);
          if (puffImg) {
            const frame = clamp(sIdx * 2 + Math.round(puffT * 5), 0, 8);
            const fw = puffImg.naturalWidth / 9;
            const fh = puffImg.naturalHeight;
            const size = (12 + sIdx * 3.5) * (0.78 + 0.35 * puffT);
            ctx.save();
            ctx.globalAlpha = puffAlpha;
            ctx.drawImage(puffImg, frame * fw, 0, fw, fh, puffX - size * 0.5, puffY - size * 0.5, size, size);
            ctx.restore();
          } else {
            ctx.save();
            ctx.fillStyle = `rgba(242,246,251,${puffAlpha})`;
            ctx.beginPath();
            ctx.arc(puffX, puffY, (5 + sIdx * 1.6) * (0.7 + 0.38 * puffT), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      ctx.save();
      ctx.translate(sampled.pos.x, sampled.pos.y);
      ctx.rotate((rotDeg * Math.PI) / 180);
      drawOpenTopBusBody(
        ctx,
        { ...v, roofOpenProgress: 1, boardedCount: v.capacity, reservedCount: v.capacity },
        slotLayout.drawW,
        slotLayout.drawH,
        0,
        1
      );
      ctx.restore();
      continue;
    }

    if (v.stage !== VehicleStage.DRIVING_TO_SLOT || v.slotIndex < 0) continue;

    const exitPath = buildBusExitPath({
      canvasW: w,
      canvasH: h,
      density: 1,
      gridCols: state.gridCols,
      gridRows: state.gridRows,
      isOrthographicLot: state.isOrthographicLot,
      vehicle: v,
      useWinterSlotLayout: useWinter,
      isExpandedWinterLot: isExpandedWinter,
    });
    const rawP = clamp(v.animProgress, 0, 1);
    const sampled = exitPath.sampleAtFraction(exitEase(rawP));
    drivingBusPosById.set(v.id, sampled.pos);

    const driveLenCells = state.isOrthographicLot ? getLengthInCells(v) : 1.72;
    const driveWidCells = state.isOrthographicLot ? getWidthInCells(v) : 0.74;
    const busBodyHalfLen = driveLenCells * exitPath.cellPx * 0.42;
    const trailTipDist = Math.max(0, sampled.distPx - busBodyHalfLen);
    const arriveFade = 1 - clamp((rawP - 0.8) / 0.2, 0, 1);
    drawTimedDotTrail(ctx, exitPath.points, trailTipDist, 76, 7.5, 2.0, 0.36 * arriveFade);

    const approachSpan = Math.max(1, exitPath.totalLenPx - exitPath.approachStartDistPx);
    const approachT = clamp((sampled.distPx - exitPath.approachStartDistPx) / approachSpan, 0, 1);
    const lotBodyW = Math.max(1, driveWidCells * 0.92 * exitPath.cellPx);
    const lotBodyH = Math.max(1, driveLenCells * 0.94 * exitPath.cellPx);
    const targetRatio = ((exitPath.slotDrawW / lotBodyW) + (exitPath.slotDrawH / lotBodyH)) * 0.5;
    const driveScaleMul = 1 + (targetRatio - 1) * approachT;

    const morphT = clamp((approachT - 0.46) / 0.54, 0, 1);
    const driveAlpha = 1 - morphT;
    const parkedAlpha = morphT;

    if (driveAlpha > 0.01) {
      if (state.isOrthographicLot) {
        drawOrthoLotBus(ctx, v, sampled.pos, exitPath.cellPx, {
          angleOverrideDeg: sampled.angleDeg,
          scaleMul: driveScaleMul,
          alpha: driveAlpha,
          uprightMysteryGlyph: state.uprightMysteryGlyph,
        });
      } else {
        const blendStart = Math.max(0, exitPath.exitStraightEndDistPx - 8);
        const blendEnd = Math.min(exitPath.totalLenPx, exitPath.exitStraightEndDistPx + 24);
        const isoToOrthoT = clamp((sampled.distPx - blendStart) / Math.max(1, blendEnd - blendStart), 0, 1);
        if (isoToOrthoT < 0.999) {
          const isoSprite = getIsoBusCanvas(v.color, busViewForDirection(v.direction));
          const driveDrawSize =
            exitPath.cellPx * (IsoProjection.SPRITE_SIZE_PX / IsoProjection.PX_PER_CELL) * driveScaleMul;
          const deltaDeg = (((sampled.angleDeg - exitPath.initialAngleDeg + 540) % 360) - 180) * 0.65;
          ctx.save();
          ctx.globalAlpha = (1 - isoToOrthoT) * driveAlpha;
          ctx.translate(sampled.pos.x, sampled.pos.y);
          if (Math.abs(deltaDeg) > 0.05) ctx.rotate((deltaDeg * Math.PI) / 180);
          ctx.drawImage(isoSprite, -driveDrawSize * 0.5, -driveDrawSize * 0.5, driveDrawSize, driveDrawSize);
          ctx.restore();
        }
        if (isoToOrthoT > 0.001) {
          drawOrthoLotBus(ctx, v, sampled.pos, exitPath.cellPx, {
            angleOverrideDeg: sampled.angleDeg,
            lengthOverrideCells: driveLenCells,
            widthOverrideCells: driveWidCells,
            scaleMul: driveScaleMul,
            alpha: isoToOrthoT * driveAlpha,
          });
        }
      }
    }

    if (parkedAlpha > 0.01) {
      const settleScale = 0.94 + 0.06 * morphT;
      let inFlight = 0;
      for (const j of state.jumpingPassengers) {
        if (j.targetVehicleId === v.id) inFlight++;
      }
      ctx.save();
      ctx.translate(sampled.pos.x, sampled.pos.y);
      ctx.rotate((exitPath.slotTiltDeg * Math.PI) / 180);
      drawOpenTopBusBody(ctx, v, exitPath.slotDrawW * settleScale, exitPath.slotDrawH * settleScale, inFlight, parkedAlpha);
      ctx.restore();
    }
  }

  // Jumping passengers
  const jumpColWidth = w * 0.0445 * clamp(state.passengerSizeScale, 0.65, 1.5);
  const slotTiltDeg = slotCardTiltDeg(useWinter);
  for (const jump of state.jumpingPassengers) {
    const p = clamp(jump.progress, 0, 1);
    const horizT = p * p * (3 - 2 * p);
    const sx = jump.startNormX * w;
    const sy = jump.startNormY * h;
    const targetBus = state.vehicles.find((v) => v.id === jump.targetVehicleId);
    const targetCap = targetBus?.capacity ?? 16;
    const targetSlotLayout = computeParkedSlotBusLayout(w, h, jump.targetSlotIndex, targetCap, 1, useWinter);
    const targetBedBounds = getParkedPickupBedBounds(targetCap);
    const bedLocalOffsetY =
      ((targetBedBounds.bedTopFrac + targetBedBounds.bedBottomFrac) * 0.5 - 0.5) * targetSlotLayout.drawH;
    const targetTiltRad = (targetSlotLayout.tiltDeg * Math.PI) / 180;
    const settledEx = targetSlotLayout.centerX - bedLocalOffsetY * Math.sin(targetTiltRad);
    const settledEy = targetSlotLayout.centerY + bedLocalOffsetY * Math.cos(targetTiltRad);
    const movingPos = drivingBusPosById.get(jump.targetVehicleId);
    const ex = movingPos ? movingPos.x + (settledEx - movingPos.x) * horizT : settledEx;
    const ey = movingPos ? movingPos.y + (settledEy - movingPos.y) * horizT : settledEy;

    const arcY = Math.sin(p * Math.PI) * h * 0.08;
    const fwdCurveX = Math.sin(p * Math.PI) * (ex - sx) * 0.045;
    const sitT = clamp((p - 0.52) / 0.48, 0, 1);
    const sitEase = sitT * sitT * (3 - 2 * sitT);
    const sitLeftX = -targetSlotLayout.drawW * 0.075 * sitEase;
    const sitDropY = targetSlotLayout.drawH * 0.09 * sitEase;
    const curX = sx + (ex - sx) * horizT + fwdCurveX + sitLeftX;
    const curY = sy + (ey - sy) * p - arcY + sitDropY;
    const scaleIn = clamp(1 - p * 0.34, 0.54, 1.05);
    const sitSquashY = 1 - 0.22 * sitEase;
    const jumpAngleRad = Math.atan2(ey - sy, ex - sx);
    const tiltLandDeg = slotTiltDeg * (p * p) - 13.5 * sitEase;

    ctx.save();
    ctx.translate(curX, curY);
    ctx.rotate((tiltLandDeg * Math.PI) / 180);
    ctx.translate(-curX, -curY);
    drawPassengerAsset(ctx, jump.color, curX, curY, jumpColWidth, {
      alpha: clamp(1 - Math.max(0, p - 0.88) / 0.12, 0, 1),
      bounceScaleY: sitSquashY,
      uniformScale: scaleIn,
      facingAngleRad: jumpAngleRad,
      beatPhase: p * 1.5,
      isWalking: p < 0.68,
      isHopping: p < 0.68,
      hopProgress: p,
      headScale: state.passengerHeadScale,
      widthScale: state.passengerWidthScale,
      heightScale: state.passengerHeightScale,
    });
    ctx.restore();
  }

  // Particles
  const smokeSheet = getLoadedImage('/assets/bus_exhaust_puff_sheet.png');
  for (const pt of state.particles) {
    if ((pt.delaySec ?? 0) > 0) continue;
    const alpha = clamp(pt.life / pt.maxLife, 0, 1);
    const age = clamp(1 - alpha, 0, 1);
    const px = pt.x * w;
    const py = pt.y * h;

    if (pt.isStarburstFlash) {
      const coreAlpha = clamp(1 - age, 0, 1);
      const coreR = Math.max(1, 7.5 * (1 - age * 0.45));
      ctx.save();
      ctx.fillStyle = `rgba(255,255,255,${coreAlpha * 0.55})`;
      ctx.beginPath();
      ctx.arc(px, py, coreR * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${coreAlpha})`;
      ctx.beginPath();
      ctx.arc(px, py, coreR * 0.72, 0, Math.PI * 2);
      ctx.fill();

      const innerStart = 1.5 + age * 5;
      const rayExtend = 0.28 + 0.72 * (1 - (1 - age) * (1 - age));
      const baseRad = ((pt.rotationDeg ?? 0) * Math.PI) / 180;
      ctx.strokeStyle = `rgba(255,255,255,${coreAlpha})`;
      ctx.lineWidth = Math.max(0.75, 1.9 * coreAlpha);
      ctx.lineCap = 'round';
      for (let i = 0; i < 10; i++) {
        const ang = baseRad + (i / 10) * Math.PI * 2;
        const outerR = pt.sizeDp * (i % 2 === 0 ? 1 : 0.62) * rayExtend;
        if (outerR > innerStart) {
          ctx.beginPath();
          ctx.moveTo(px + Math.cos(ang) * innerStart, py + Math.sin(ang) * innerStart);
          ctx.lineTo(px + Math.cos(ang) * outerR, py + Math.sin(ang) * outerR);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (pt.isExpandingRing) {
      const easeOut = 1 - (1 - age) * (1 - age);
      const r = 3.5 + (pt.sizeDp - 3.5) * easeOut;
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${clamp(alpha * alpha * 0.5, 0, 0.5)})`;
      ctx.lineWidth = Math.max(1, 3.8 * (0.35 + 0.65 * alpha));
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (pt.isTwinkleSparkle) {
      const twinkleScale = clamp(Math.sin(age * Math.PI), 0, 1);
      const r = pt.sizeDp * (0.25 + 0.85 * twinkleScale);
      const sparkAlpha = clamp(twinkleScale * 1.15, 0, 0.92);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(((pt.rotationDeg ?? 0) * Math.PI) / 180);
      ctx.fillStyle = hexWithAlpha(pt.color, sparkAlpha * 0.34);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hexWithAlpha(pt.color, sparkAlpha);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(0, 0, r, 0);
      ctx.quadraticCurveTo(0, 0, 0, r);
      ctx.quadraticCurveTo(0, 0, -r, 0);
      ctx.quadraticCurveTo(0, 0, 0, -r);
      ctx.fill();
      ctx.restore();
    } else if (pt.isYellowStar) {
      const pop = age < 0.22 ? 0.35 + 0.8 * (age / 0.22) : age < 0.36 ? 1.15 - 0.15 * ((age - 0.22) / 0.14) : 1;
      const outerR = pt.sizeDp * pop;
      const innerR = outerR * 0.44;
      const rot = (((pt.rotationDeg ?? 0) + age * 24) * Math.PI) / 180;
      const starAlpha = clamp(age < 0.55 ? 1 : (1 - age) / 0.45, 0, 1);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.fillStyle = hexWithAlpha(pt.color, starAlpha);
      ctx.strokeStyle = `rgba(176,101,0,${starAlpha * 0.72})`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 - Math.PI / 2;
        const rad = i % 2 === 0 ? outerR : innerR;
        if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (pt.isSmokePuff && smokeSheet) {
      const frame = clamp(Math.floor(age * 9), 0, 8);
      const fw = smokeSheet.naturalWidth / 9;
      const fh = smokeSheet.naturalHeight;
      const size = pt.sizeDp * (0.75 + age * 0.45) * 2.1;
      ctx.save();
      ctx.globalAlpha = clamp(alpha * 0.88, 0, 1);
      ctx.drawImage(smokeSheet, frame * fw, 0, fw, fh, px - size * 0.5, py - size * 0.5, size, size);
      ctx.restore();
    } else if (pt.isTrailDot) {
      ctx.save();
      ctx.fillStyle = hexWithAlpha(pt.color, clamp(alpha * alpha * 0.38, 0, 0.38));
      ctx.beginPath();
      ctx.arc(px, py, pt.sizeDp * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = hexWithAlpha(pt.color, alpha);
      if (pt.isConfetti) {
        ctx.fillRect(px - pt.sizeDp * 0.5, py - pt.sizeDp * 0.3, pt.sizeDp, pt.sizeDp * 0.6);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, pt.sizeDp * (0.6 + 0.5 * (1 - alpha)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Floating texts
  for (const ft of state.floatingTexts) {
    const a = clamp(ft.life / ft.maxLife, 0, 1);
    const fx = ft.x * w;
    const fy = ft.y * h;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = 'bold 17px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#182436';
    ctx.lineWidth = 4;
    ctx.strokeText(ft.text, fx, fy);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, fx, fy);
    ctx.restore();
  }

  // VIP Helicopter
  drawVipHelicopterOverlay(ctx, w, h, state, useWinter, isExpandedWinter);
}

function drawTimedDotTrail(
  ctx: CanvasRenderingContext2D,
  points: Pt[],
  currentDistPx: number,
  windowPx: number,
  dotSpacingPx: number,
  dotRadiusPx: number,
  maxAlpha: number
): void {
  if (points.length < 2 || currentDistPx < dotSpacingPx || maxAlpha <= 0.01) return;
  const minKeep = Math.max(0, currentDistPx - windowPx);
  let walked = 0;
  let nextSample = dotSpacingPx * 0.5;
  ctx.save();
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg <= 0.01) continue;
    while (nextSample <= walked + seg && nextSample <= currentDistPx) {
      if (nextSample >= minKeep) {
        const localT = clamp((nextSample - walked) / seg, 0, 1);
        const freshness = clamp((nextSample - minKeep) / Math.max(1, windowPx), 0, 1);
        const alpha = clamp(freshness * freshness * maxAlpha, 0, maxAlpha);
        const rad = dotRadiusPx * (0.45 + 0.55 * freshness);
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.beginPath();
        ctx.arc(a.x + (b.x - a.x) * localT, a.y + (b.y - a.y) * localT, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      nextSample += dotSpacingPx;
    }
    walked += seg;
    if (walked > currentDistPx) break;
  }
  ctx.restore();
}

function drawVipHelicopterOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: GameUiState,
  useWinter: boolean,
  isExpandedWinter: boolean
): void {
  const heli = state.vipHelicopter;
  if (!heli) return;

  const lotTop = h * (useWinter ? 0.448 : 0.452);
  const lotH = h * (useWinter ? 0.465 : 0.455);
  const m = computeLotMetrics(w, lotH, state.gridCols, state.gridRows, state.isOrthographicLot, useWinter, isExpandedWinter);
  const startRaw = isoToScreen(m, heli.busStartX, heli.busStartY);
  const startPos = { x: startRaw.x, y: startRaw.y + lotTop };
  const airliftBus = state.vehicles.find((v) => v.id === heli.targetVehicleId);
  const slotLayout = computeParkedSlotBusLayout(w, h, heli.targetSlotIndex, airliftBus?.capacity ?? 16, 1, useWinter);
  const destPos = { x: slotLayout.centerX, y: slotLayout.centerY };

  const heliBody = getLoadedImage('/assets/vip_helicopter_body.png');
  const rotorSheet = getLoadedImage('/assets/vip_helicopter_rotor_sheet.png');
  const heliAspect = heliBody ? heliBody.naturalHeight / Math.max(1, heliBody.naturalWidth) : 0.65;
  const heliW = clamp(w * 0.255, 86, 128);
  const heliH = heliW * heliAspect;
  const hoverCablePx = Math.max(30, m.cellPx * 1.18);
  const carryCablePx = Math.max(36, m.cellPx * 1.38);
  const liftHeightPx = Math.max(14, m.cellPx * 0.56);

  const rawBusDeg = airliftBus
    ? state.isOrthographicLot
      ? getEffectiveAngleDeg(airliftBus)
      : (() => {
          const [sdx, sdy] = isoScreenDirection(airliftBus.direction);
          return (Math.atan2(sdy, sdx) * 180) / Math.PI;
        })()
    : 0;
  const wrappedBusDeg = (((rawBusDeg % 360) + 540) % 360) - 180;
  const busFlyLeft = Math.abs(wrappedBusDeg) > 90;
  const busAlignedTilt = busFlyLeft ? ((wrappedBusDeg + 360) % 360) - 180 : wrappedBusDeg;

  let busPos: Pt | null = null;
  let busScaleLift = 1;
  let busCarryFrac = 0;
  let cableAttachFrac = 0;
  let heliPos: Pt = startPos;
  let bodyTiltDeg = busAlignedTilt;
  let heliScale = 1;
  let heliAlpha = 1;

  if (heli.phase === VipHeliPhase.APPROACHING_BUS) {
    const t = clamp(heli.phaseProgress, 0, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    const startY = startPos.y - hoverCablePx - heliH * 0.28 - 90;
    const endY = startPos.y - hoverCablePx - heliH * 0.28;
    heliPos = { x: startPos.x, y: startY + (endY - startY) * eased };
    heliScale = 1.28 - 0.28 * eased;
    heliAlpha = clamp(t / 0.22, 0, 1);
    busPos = startPos;
  } else if (heli.phase === VipHeliPhase.HOVER_GRABBING) {
    const t = clamp(heli.phaseProgress, 0, 1);
    const lifted = t * t * liftHeightPx;
    busPos = { x: startPos.x, y: startPos.y - lifted };
    busScaleLift = 1 + 0.08 * t;
    cableAttachFrac = clamp(t / 0.45, 0, 1);
    heliPos = { x: startPos.x, y: startPos.y - hoverCablePx - heliH * 0.28 - lifted * 0.55 + Math.sin(t * Math.PI * 2) * 2.5 };
  } else if (heli.phase === VipHeliPhase.CARRYING_TO_VIP) {
    const t = clamp(heli.phaseProgress, 0, 1);
    const eased = t * t * (3 - 2 * t);
    const arcLift = Math.sin(t * Math.PI) * 34;
    const syLift = startPos.y - liftHeightPx;
    busPos = { x: startPos.x + (destPos.x - startPos.x) * eased, y: syLift + (destPos.y - syLift) * eased - arcLift };
    busScaleLift = 1.08 - 0.06 * eased;
    busCarryFrac = eased;
    const curCable = carryCablePx * (1 - eased * 0.55);
    heliPos = { x: busPos.x, y: busPos.y - curCable - heliH * 0.24 };
    cableAttachFrac = 1 - clamp((t - 0.86) / 0.14, 0, 1);
    const targetCarryTilt = busFlyLeft ? 0 : slotLayout.tiltDeg;
    bodyTiltDeg = busAlignedTilt + (targetCarryTilt - busAlignedTilt) * eased;
  } else {
    const t = clamp(heli.phaseProgress, 0, 1);
    const eased = t * t;
    const exitStartY = destPos.y - carryCablePx * 0.45 - heliH * 0.24;
    const exitEndY = -heliH * 1.15;
    heliPos = { x: destPos.x, y: exitStartY + (exitEndY - exitStartY) * eased };
    heliScale = 1 + 0.16 * eased;
    heliAlpha = clamp(1 - Math.max(0, t - 0.65) / 0.35, 0, 1);
    bodyTiltDeg = busFlyLeft ? 0 : slotLayout.tiltDeg;
  }

  // Ground shadow
  const groundCenter = busPos
    ? { x: startPos.x + (destPos.x - startPos.x) * busCarryFrac, y: startPos.y + (destPos.y - startPos.y) * busCarryFrac + 14 }
    : { x: heliPos.x, y: heliPos.y + heliH * 1.1 };
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  ctx.beginPath();
  ctx.ellipse(groundCenter.x, groundCenter.y, heliW * 0.28, heliH * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Carried bus
  if (airliftBus && busPos && airliftBus.stage === VehicleStage.VIP_AIRLIFT) {
    const swayDeg =
      heli.phase === VipHeliPhase.CARRYING_TO_VIP || heli.phase === VipHeliPhase.HOVER_GRABBING
        ? Math.sin(heli.rotorTimerSec * 7.5) * 2.5 * (1 - busCarryFrac)
        : 0;
    const morphT = clamp((busCarryFrac - 0.55) / 0.45, 0, 1);
    const lotAlpha = 1 - morphT;
    const parkedAlpha = morphT;
    if (lotAlpha > 0.01) {
      if (state.isOrthographicLot) {
        const lotBodyW = Math.max(1, getWidthInCells(airliftBus) * 0.92 * m.cellPx);
        const lotBodyH = Math.max(1, getLengthInCells(airliftBus) * 0.94 * m.cellPx);
        const targetRatio = ((slotLayout.drawW / lotBodyW) + (slotLayout.drawH / lotBodyH)) * 0.5;
        drawOrthoLotBus(ctx, airliftBus, busPos, m.cellPx, {
          angleOverrideDeg: getEffectiveAngleDeg(airliftBus) + swayDeg,
          scaleMul: busScaleLift + (targetRatio - busScaleLift) * busCarryFrac,
          alpha: lotAlpha,
          uprightMysteryGlyph: state.uprightMysteryGlyph,
        });
      } else {
        const isoSprite = getIsoBusCanvas(airliftBus.color, busViewForDirection(airliftBus.direction));
        const baseDrawSize = m.cellPx * (IsoProjection.SPRITE_SIZE_PX / IsoProjection.PX_PER_CELL) * busScaleLift;
        const targetSize = Math.max(slotLayout.drawW, slotLayout.drawH) * 1.45;
        const size = baseDrawSize + (targetSize - baseDrawSize) * busCarryFrac;
        ctx.save();
        ctx.globalAlpha = lotAlpha;
        ctx.translate(busPos.x, busPos.y);
        ctx.rotate((swayDeg * Math.PI) / 180);
        ctx.drawImage(isoSprite, -size * 0.5, -size * 0.5, size, size);
        ctx.restore();
      }
    }
    if (parkedAlpha > 0.01) {
      ctx.save();
      ctx.translate(busPos.x, busPos.y);
      ctx.rotate((slotLayout.tiltDeg * Math.PI) / 180);
      drawOpenTopBusBody(ctx, airliftBus, slotLayout.drawW, slotLayout.drawH, 0, parkedAlpha);
      ctx.restore();
    }
  }

  // Hoist cable
  if (cableAttachFrac > 0.01 && busPos) {
    const cableEndY = busPos.y - 4;
    const curEndY = heliPos.y + (cableEndY - heliPos.y) * cableAttachFrac;
    ctx.save();
    ctx.strokeStyle = `rgba(30,41,59,${0.9 * cableAttachFrac})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(heliPos.x, heliPos.y);
    ctx.lineTo(busPos.x, curEndY);
    ctx.stroke();
    ctx.fillStyle = `rgba(255,212,56,${cableAttachFrac})`;
    ctx.beginPath();
    ctx.arc(busPos.x, curEndY, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Helicopter body + rotor blades
  ctx.save();
  ctx.globalAlpha = heliAlpha;
  ctx.translate(heliPos.x, heliPos.y);
  ctx.scale(heliScale, heliScale);
  ctx.rotate((bodyTiltDeg * Math.PI) / 180);
  if (heliBody) {
    ctx.save();
    if (busFlyLeft) ctx.scale(-1, 1);
    ctx.drawImage(heliBody, -heliW * 0.5, -heliH * 0.5, heliW, heliH);
    ctx.restore();
  }
  if (rotorSheet) {
    const cw = rotorSheet.naturalWidth / 4;
    const ch = rotorSheet.naturalHeight / 3;
    const mastX = (busFlyLeft ? -0.025 : 0.025) * heliW;
    const mastY = (0.104 - 0.5) * heliH;
    const rotorSize = heliW * 1.54;
    const spinDeg = (heli.rotorTimerSec * 560) % 360;
    const blurCol = Math.floor(heli.rotorTimerSec * 20) % 4;
    const bladeCol = Math.floor(heli.rotorTimerSec * 16) % 3;

    ctx.save();
    ctx.translate(mastX, mastY);
    ctx.scale(1, 0.4);
    ctx.rotate((spinDeg * Math.PI) / 180);
    ctx.globalAlpha = 0.36 * heliAlpha;
    ctx.drawImage(rotorSheet, blurCol * cw, 2 * ch, cw, ch, -rotorSize * 0.5, -rotorSize * 0.5, rotorSize, rotorSize);
    ctx.globalAlpha = 0.96 * heliAlpha;
    ctx.drawImage(rotorSheet, bladeCol * cw, ch, cw, ch, -rotorSize * 0.5, -rotorSize * 0.5, rotorSize, rotorSize);
    ctx.restore();

    ctx.fillStyle = '#E2E8F0';
    ctx.strokeStyle = '#1E3A8A';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(mastX, mastY, Math.max(2, heliW * 0.034), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
