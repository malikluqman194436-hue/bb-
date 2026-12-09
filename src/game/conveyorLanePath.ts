import { ConveyorSegment, TrackLoopShape } from './types';

export function trackShapeForLevel(levelNumber: number): TrackLoopShape {
  if (levelNumber <= 1) return TrackLoopShape.LEVEL1_OVAL;
  if (levelNumber === 2) return TrackLoopShape.LEVEL2_BLUEGREY_OVAL;
  if (levelNumber === 4 || levelNumber === 10) return TrackLoopShape.LEVEL4_HEART_LOOP;
  if (levelNumber === 5) return TrackLoopShape.LEVEL5_BOOT_LOOP;
  if (levelNumber === 6 || levelNumber === 7) return TrackLoopShape.LEVEL6_7_HEART_LOOP;
  if (levelNumber === 8 || levelNumber === 9) return TrackLoopShape.LEVEL8_TRIANGLE_LOOP;
  if (levelNumber === 11) return TrackLoopShape.LEVEL11_CREAM_OVAL;
  if (levelNumber === 12 || levelNumber === 22) return TrackLoopShape.LEVEL12_CREAM_EYE;
  if (levelNumber === 13) return TrackLoopShape.LEVEL13_CREAM_BOOT;
  if (levelNumber >= 25 && levelNumber <= 30) return TrackLoopShape.LEVEL25_CREAM_SMILE;
  if (levelNumber >= 14) return TrackLoopShape.LEVEL14_CREAM_TRIANGLE;
  return TrackLoopShape.LEVEL2_ROUNDED_OVAL;
}

export interface LaneSample {
  x: number;
  y: number;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
}

interface ArcPoint {
  dist: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
}

type PairNum = number[];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function catmullRom(p0: PairNum, p1: PairNum, p2: PairNum, p3: PairNum, t: number): PairNum {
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
  return [x, y];
}

function toArcLength(raw: PairNum[], closed: boolean): ArcPoint[] {
  const n = raw.length;
  const out: ArcPoint[] = [];
  const uniqueCount = closed && n > 1 ? n - 1 : n;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      acc += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]);
    }
    const prevIdx =
      closed && uniqueCount > 1
        ? ((i % uniqueCount) - 1 + uniqueCount) % uniqueCount
        : Math.max(0, i - 1);
    const nextIdx =
      closed && uniqueCount > 1
        ? ((i % uniqueCount) + 1) % uniqueCount
        : Math.min(n - 1, i + 1);
    const dx = raw[nextIdx][0] - raw[prevIdx][0];
    const dy = raw[nextIdx][1] - raw[prevIdx][1];
    const len = Math.max(0.0001, Math.hypot(dx, dy));
    out.push({ dist: acc, x: raw[i][0], y: raw[i][1], tx: dx / len, ty: dy / len });
  }
  return out;
}

function buildClosedCatmullRom(control: PairNum[], stepsPerSeg: number): ArcPoint[] {
  const n = control.length;
  const raw: PairNum[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    for (let s = 0; s < stepsPerSeg; s++) {
      raw.push(catmullRom(p0, p1, p2, p3, s / stepsPerSeg));
    }
  }
  raw.push(raw[0]);
  return toArcLength(raw, true);
}

function buildOpenCatmullRom(
  control: PairNum[],
  stepsPerSeg: number,
  endLookAhead?: PairNum
): ArcPoint[] {
  const n = control.length;
  const raw: PairNum[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = i === 0 ? control[0] : control[i - 1];
    const p1 = control[i];
    const p2 = control[i + 1];
    const p3 = i + 2 < n ? control[i + 2] : (endLookAhead ?? control[n - 1]);
    for (let s = 0; s < stepsPerSeg; s++) {
      raw.push(catmullRom(p0, p1, p2, p3, s / stepsPerSeg));
    }
  }
  raw.push(control[n - 1]);
  return toArcLength(raw, false);
}

export class LaneGeometry {
  readonly widthDp: number;
  readonly heightDp: number;
  readonly passengerSizeScale: number;
  readonly trackShape: TrackLoopShape;
  private readonly sizeScale: number;
  private readonly spriteScaleBase: number;
  readonly safeHalfRoadWidthDp: number;
  readonly passengerSpriteWidthDp: number;
  readonly passengerSpriteHeightDp: number;
  readonly colStepDp: number;
  readonly passengerSlotWidthDp: number;
  readonly passengerWidthDp: number;
  readonly rowSpacingDp: number;
  readonly armHoldStopOffsetDp: number;

  private readonly ringPoints: ArcPoint[];
  private readonly leftArmPoints: ArcPoint[];
  private readonly rightArmPoints: ArcPoint[];
  readonly ringLenDp: number;
  readonly leftArmLenDp: number;
  readonly rightArmLenDp: number;
  readonly leftEntryRingDistDp: number;
  readonly rightEntryRingDistDp: number;
  readonly boardingGateCenterDp: number;
  readonly boardingGateHalfWindowDp: number;
  readonly boardingStartDp: number;
  readonly boardingEndDp: number;

  constructor(
    widthDp: number,
    heightDp: number,
    passengerSizeScale = 1.0,
    trackShape: TrackLoopShape = TrackLoopShape.LEVEL1_OVAL
  ) {
    this.widthDp = widthDp;
    this.heightDp = heightDp;
    this.passengerSizeScale = passengerSizeScale;
    this.trackShape = trackShape;
    this.sizeScale = clamp(passengerSizeScale, 0.65, 1.5);
    this.spriteScaleBase = Math.max(0.65, Math.min(1.5, Math.min(widthDp / 360, heightDp / 760)));

    switch (trackShape) {
      case TrackLoopShape.LEVEL25_CREAM_SMILE:
      case TrackLoopShape.LEVEL14_CREAM_TRIANGLE:
      case TrackLoopShape.LEVEL13_CREAM_BOOT:
      case TrackLoopShape.LEVEL12_CREAM_EYE:
        this.safeHalfRoadWidthDp = Math.max(14.5, Math.min(widthDp * 0.056, heightDp * 0.02));
        break;
      case TrackLoopShape.LEVEL11_CREAM_OVAL:
        this.safeHalfRoadWidthDp = Math.max(15.2, Math.min(widthDp * 0.06, heightDp * 0.02));
        break;
      case TrackLoopShape.LEVEL8_TRIANGLE_LOOP:
        this.safeHalfRoadWidthDp = Math.max(15.2, Math.min(widthDp * 0.064, heightDp * 0.021));
        break;
      case TrackLoopShape.LEVEL6_7_HEART_LOOP:
        this.safeHalfRoadWidthDp = Math.max(15.2, Math.min(widthDp * 0.062, heightDp * 0.0205));
        break;
      case TrackLoopShape.LEVEL5_BOOT_LOOP:
        this.safeHalfRoadWidthDp = Math.max(15.2, Math.min(widthDp * 0.059, heightDp * 0.0205));
        break;
      case TrackLoopShape.LEVEL4_HEART_LOOP:
        this.safeHalfRoadWidthDp = Math.max(15.2, Math.min(widthDp * 0.064, heightDp * 0.0208));
        break;
      case TrackLoopShape.LEVEL2_BLUEGREY_OVAL:
      case TrackLoopShape.LEVEL1_OVAL:
        this.safeHalfRoadWidthDp = Math.max(15.2, Math.min(widthDp * 0.0631, heightDp * 0.0213));
        break;
      case TrackLoopShape.LEVEL2_ROUNDED_OVAL:
        this.safeHalfRoadWidthDp = Math.max(15.2, Math.min(widthDp * 0.065, heightDp * 0.0207));
        break;
    }

    this.passengerSpriteWidthDp =
      Math.max(10.8, Math.min(widthDp * 0.04, heightDp * 0.017)) *
      (trackShape === TrackLoopShape.LEVEL1_OVAL ? 0.95 : 0.92) *
      this.sizeScale;
    this.passengerSpriteHeightDp = this.passengerSpriteWidthDp * (92 / 80);
    this.colStepDp = this.passengerSpriteWidthDp * 0.58;
    this.passengerSlotWidthDp = this.colStepDp;
    this.passengerWidthDp = this.passengerSpriteWidthDp * 0.78;

    switch (trackShape) {
      case TrackLoopShape.LEVEL25_CREAM_SMILE:
      case TrackLoopShape.LEVEL14_CREAM_TRIANGLE:
      case TrackLoopShape.LEVEL13_CREAM_BOOT:
      case TrackLoopShape.LEVEL12_CREAM_EYE:
        this.armHoldStopOffsetDp = 0.058 * widthDp + this.passengerSpriteWidthDp * 0.5;
        break;
      case TrackLoopShape.LEVEL11_CREAM_OVAL:
      case TrackLoopShape.LEVEL5_BOOT_LOOP:
        this.armHoldStopOffsetDp = 0.075 * widthDp + this.passengerSpriteWidthDp * 0.5;
        break;
      case TrackLoopShape.LEVEL8_TRIANGLE_LOOP:
      case TrackLoopShape.LEVEL4_HEART_LOOP:
        this.armHoldStopOffsetDp = 0.066 * widthDp + this.passengerSpriteWidthDp * 0.55;
        break;
      case TrackLoopShape.LEVEL6_7_HEART_LOOP:
      case TrackLoopShape.LEVEL2_BLUEGREY_OVAL:
        this.armHoldStopOffsetDp = 0.072 * widthDp + this.passengerSpriteWidthDp * 0.5;
        break;
      case TrackLoopShape.LEVEL2_ROUNDED_OVAL:
        this.armHoldStopOffsetDp = 0.07 * widthDp + this.passengerSpriteWidthDp * 0.55;
        break;
      case TrackLoopShape.LEVEL1_OVAL:
        this.armHoldStopOffsetDp = 0.072 * widthDp + this.passengerSpriteWidthDp * 0.45;
        break;
    }

    const pt = (nx: number, ny: number): PairNum => [nx * widthDp, ny * heightDp];
    const wrapRing = (d: number): number => {
      const len = ringLenDp;
      if (len <= 0.001) return 0;
      let m = d % len;
      if (m < 0) m += len;
      return m;
    };
    const spriteScaleBase = this.spriteScaleBase;

    let ringPoints!: ArcPoint[];
    let leftArmPoints!: ArcPoint[];
    let rightArmPoints!: ArcPoint[];
    let ringLenDp!: number;
    let leftArmLenDp!: number;
    let rightArmLenDp!: number;
    let leftEntryRingDistDp!: number;
    let rightEntryRingDistDp!: number;
    let boardingGateCenterDp!: number;
    let boardingGateHalfWindowDp!: number;
    let boardingStartDp!: number;
    let boardingEndDp!: number;
    let rowSpacingDp!: number;

    if (trackShape === TrackLoopShape.LEVEL25_CREAM_SMILE) {
      // Exact cream-bordered U/smile-shaped loop & outer feeder arms extracted from game_road_loop_level25.png scaled into top 0.355 box (CLOCKWISE)
      const rH = 0.355
      const ringControl = [
        pt(0.2075, 0.5250 * rH), // 0: left vertical top, below junction
        pt(0.2160, 0.4800 * rH), // 1: left arm T-junction
        pt(0.2360, 0.4485 * rH), // 2: climbing left hump
        pt(0.2700, 0.4360 * rH), // 3: left hump peak
        pt(0.3045, 0.4480 * rH), // 4: descending left hump
        pt(0.3365, 0.5120 * rH), // 5: inner left bend
        pt(0.3875, 0.5554 * rH), // 6: top dip left
        pt(0.4440, 0.5562 * rH), // 7: top dip mid-left
        pt(0.5000, 0.5563 * rH), // 8: 12 o'clock top dip center
        pt(0.5560, 0.5562 * rH), // 9: top dip mid-right
        pt(0.6125, 0.5554 * rH), // 10: top dip right
        pt(0.6635, 0.5280 * rH), // 11: inner right bend
        pt(0.6985, 0.4500 * rH), // 12: climbing right hump
        pt(0.7330, 0.4360 * rH), // 13: right hump peak
        pt(0.7660, 0.4480 * rH), // 14: descending right hump
        pt(0.7935, 0.4850 * rH), // 15: right arm T-junction
        pt(0.7985, 0.5200 * rH), // 16: right vertical top, below junction
        pt(0.7970, 0.5960 * rH), // 17: right vertical mid-upper
        pt(0.7880, 0.6780 * rH), // 18: right vertical mid
        pt(0.7735, 0.7580 * rH), // 19: right vertical lower
        pt(0.7460, 0.8340 * rH), // 20: bottom-right bend
        pt(0.6885, 0.8800 * rH), // 21: bottom-right lead-in
        pt(0.6185, 0.8928 * rH), // 22: bottom-right straight
        pt(0.5590, 0.8952 * rH), // 23: bottom-right gate approach
        pt(0.5000, 0.8955 * rH), // 24: 6 o'clock boarding gate center
        pt(0.4410, 0.8952 * rH), // 25: bottom-left gate approach
        pt(0.3815, 0.8928 * rH), // 26: bottom-left straight
        pt(0.3285, 0.8810 * rH), // 27: bottom-left lead-in
        pt(0.2635, 0.8380 * rH), // 28: bottom-left bend
        pt(0.2345, 0.7685 * rH), // 29: left vertical lower
        pt(0.2205, 0.6890 * rH), // 30: left vertical mid
        pt(0.2105, 0.6080 * rH), // 31: left vertical mid-upper
      ]
      const stepsPerSeg = 12
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(10.6 * spriteScaleBase, ringLenDp / 46)

      const leftEntryIdx = 1 * stepsPerSeg
      const rightEntryIdx = 15 * stepsPerSeg
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[24 * stepsPerSeg].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 0.88, 11.0 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(0.0020, 0.0000 * rH),
        pt(0.0010, 0.0727 * rH),
        pt(0.0006, 0.1570 * rH),
        pt(0.0010, 0.2391 * rH),
        pt(0.0082, 0.3186 * rH),
        pt(0.0318, 0.3976 * rH),
        pt(0.0815, 0.4562 * rH),
        pt(0.1463, 0.4864 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(0.9990, 0.0000 * rH),
        pt(0.9990, 0.0750 * rH),
        pt(0.9994, 0.1570 * rH),
        pt(0.9990, 0.2390 * rH),
        pt(0.9977, 0.3030 * rH),
        pt(0.9817, 0.3760 * rH),
        pt(0.9396, 0.4400 * rH),
        pt(0.8767, 0.4777 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL14_CREAM_TRIANGLE) {
      // Exact cream-bordered triangular-dome loop & feeder arms extracted from game_road_loop_level14.png scaled into top 0.355 box (CLOCKWISE)
      const rH = 0.355
      const ringControl = [
        pt(0.2505, 0.7302 * rH), // 0: 9 o'clock left arm junction
        pt(0.2769, 0.6566 * rH), // 1: 10 o'clock upper-left curve
        pt(0.3124, 0.5880 * rH), // 2: left slope lower
        pt(0.3574, 0.5230 * rH), // 3: left slope mid
        pt(0.4098, 0.4676 * rH), // 4: left slope upper
        pt(0.4560, 0.4360 * rH), // 5: top-left apex lead
        pt(0.5000, 0.4220 * rH), // 6: 12 o'clock top apex
        pt(0.5478, 0.4385 * rH), // 7: top-right apex descent
        pt(0.6071, 0.4833 * rH), // 8: right slope upper
        pt(0.6556, 0.5406 * rH), // 9: right slope mid
        pt(0.6977, 0.6068 * rH), // 10: right slope lower
        pt(0.7316, 0.6781 * rH), // 11: 2 o'clock upper-right curve (right arm joins shortly after)
        pt(0.7533, 0.7547 * rH), // 12: 3 o'clock lower-right curve
        pt(0.7336, 0.8299 * rH), // 13: 4 o'clock bottom-right bend
        pt(0.6716, 0.8724 * rH), // 14: 5 o'clock bottom-right lead-in
        pt(0.6015, 0.8917 * rH), // 15: bottom-right gate approach
        pt(0.5000, 0.8985 * rH), // 16: 6 o'clock boarding gate center
        pt(0.3805, 0.8880 * rH), // 17: bottom-left gate approach
        pt(0.3102, 0.8641 * rH), // 18: 7 o'clock bottom-left bend
        pt(0.2551, 0.8128 * rH), // 19: 8 o'clock lower-left curve
      ]
      const stepsPerSeg = 16
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(10.6 * spriteScaleBase, ringLenDp / 37)

      const leftEntryIdx = 2
      const rightEntryIdx = 11 * stepsPerSeg + 8
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[16 * stepsPerSeg].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 0.88, 11.0 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(0.0223, 0.0000 * rH),
        pt(0.0182, 0.0424 * rH),
        pt(0.0108, 0.1221 * rH),
        pt(0.0062, 0.2018 * rH),
        pt(0.0061, 0.2821 * rH),
        pt(0.0099, 0.3622 * rH),
        pt(0.0191, 0.4405 * rH),
        pt(0.0355, 0.5194 * rH),
        pt(0.0630, 0.5943 * rH),
        pt(0.1086, 0.6542 * rH),
        pt(0.1758, 0.6896 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(0.9660, 0.0000 * rH),
        pt(0.9681, 0.0168 * rH),
        pt(0.9745, 0.0957 * rH),
        pt(0.9785, 0.1755 * rH),
        pt(0.9795, 0.2556 * rH),
        pt(0.9765, 0.3353 * rH),
        pt(0.9690, 0.4146 * rH),
        pt(0.9555, 0.4944 * rH),
        pt(0.9323, 0.5732 * rH),
        pt(0.8937, 0.6389 * rH),
        pt(0.8322, 0.6808 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL13_CREAM_BOOT) {
      // Exact cream-bordered winding boot loop & feeder arms extracted from game_road_loop_level13.png scaled into top 0.358 box (CLOCKWISE)
      const rH = 0.358
      const ringControl = [
        pt(0.2542, 0.5135 * rH), // 0: 9 o'clock left arm junction
        pt(0.2612, 0.4389 * rH), // 1: upper-left corner rise
        pt(0.3076, 0.3869 * rH), // 2: top-left arch
        pt(0.3714, 0.3685 * rH), // 3: top straight left
        pt(0.4380, 0.3663 * rH), // 4: top straight mid
        pt(0.5048, 0.3786 * rH), // 5: top-right curve entry
        pt(0.5569, 0.4260 * rH), // 6: upper-right bend
        pt(0.5658, 0.4948 * rH), // 7: neck upper vertical
        pt(0.5742, 0.5681 * rH), // 8: neck lower vertical
        pt(0.6169, 0.6248 * rH), // 9: inner bend into lobe
        pt(0.6802, 0.6560 * rH), // 10: lobe top slope
        pt(0.7371, 0.6990 * rH), // 11: lobe upper-right corner
        pt(0.7561, 0.7704 * rH), // 12: lobe far-right
        pt(0.7344, 0.8374 * rH), // 13: lobe lower-right corner
        pt(0.6779, 0.8723 * rH), // 14: bottom straight right
        pt(0.6123, 0.8819 * rH), // 15: bottom straight mid-right
        pt(0.5444, 0.8853 * rH), // 16: bottom straight right of gate
        pt(0.4761, 0.8863 * rH), // 17: 6 o'clock bottom center (boarding gate)
        pt(0.4080, 0.8862 * rH), // 18: bottom straight left of gate
        pt(0.3406, 0.8782 * rH), // 19: bottom straight left
        pt(0.2767, 0.8256 * rH), // 20: bottom-left corner
        pt(0.2575, 0.7388 * rH), // 21: left vertical lower
        pt(0.2553, 0.6650 * rH), // 22: left vertical mid
        pt(0.2546, 0.5891 * rH), // 23: left vertical upper
      ]
      const stepsPerSeg = 12
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(9.4 * spriteScaleBase, ringLenDp / 44)

      const leftEntryIdx = 2
      const rightEntryIdx = 6 * stepsPerSeg + 6
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[16 * stepsPerSeg + 10].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 1.05, 11.5 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(0.0169, 0.0000 * rH),
        pt(0.0158, 0.0717 * rH),
        pt(0.0155, 0.1469 * rH),
        pt(0.0167, 0.2229 * rH),
        pt(0.0211, 0.2976 * rH),
        pt(0.0307, 0.3706 * rH),
        pt(0.0507, 0.4379 * rH),
        pt(0.0931, 0.4934 * rH),
        pt(0.1568, 0.5161 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(0.8585, 0.0000 * rH),
        pt(0.8583, 0.0435 * rH),
        pt(0.8574, 0.1194 * rH),
        pt(0.8537, 0.1960 * rH),
        pt(0.8467, 0.2718 * rH),
        pt(0.8313, 0.3459 * rH),
        pt(0.7955, 0.4087 * rH),
        pt(0.7410, 0.4444 * rH),
        pt(0.6776, 0.4609 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL12_CREAM_EYE) {
      // Exact cream-rimmed pointed-eye loop & symmetrical curved arms extracted from game_road_loop_level12.png scaled into top 0.3607 box (CLOCKWISE)
      const rH = 0.3607
      const ringControl = [
        pt(0.2535, 0.6780 * rH), // 0: 9 o'clock left curve mid
        pt(0.2685, 0.6100 * rH), // 1: 10 o'clock upper-left curve
        pt(0.3120, 0.5580 * rH), // 2: top-left arm junction
        pt(0.3735, 0.5218 * rH), // 3: top-left arch
        pt(0.4350, 0.4840 * rH), // 4: top-left peak approach
        pt(0.5000, 0.4641 * rH), // 5: 12 o'clock top center tip
        pt(0.5650, 0.4840 * rH), // 6: top-right peak descent
        pt(0.6262, 0.5223 * rH), // 7: top-right arch
        pt(0.6880, 0.5580 * rH), // 8: top-right arm junction
        pt(0.7315, 0.6100 * rH), // 9: 2 o'clock upper-right curve
        pt(0.7455, 0.6780 * rH), // 10: 3 o'clock right curve mid
        pt(0.7190, 0.7520 * rH), // 11: 4 o'clock lower-right curve
        pt(0.6500, 0.8220 * rH), // 12: bottom-right slope
        pt(0.5720, 0.8730 * rH), // 13: bottom-right gate approach
        pt(0.5000, 0.8953 * rH), // 14: 6 o'clock bottom tip (boarding gate)
        pt(0.4280, 0.8730 * rH), // 15: bottom-left gate approach
        pt(0.3500, 0.8220 * rH), // 16: bottom-left slope
        pt(0.2810, 0.7520 * rH), // 17: 8 o'clock lower-left curve
      ]
      const stepsPerSeg = 16
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(9.4 * spriteScaleBase, ringLenDp / 46)

      const leftEntryIdx = 2 * stepsPerSeg
      const rightEntryIdx = 8 * stepsPerSeg
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[14 * stepsPerSeg].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 1.05, 11.5 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(0.2475, 0.0000 * rH),
        pt(0.2287, 0.0500 * rH),
        pt(0.2093, 0.1000 * rH),
        pt(0.1870, 0.1600 * rH),
        pt(0.1667, 0.2200 * rH),
        pt(0.1488, 0.2800 * rH),
        pt(0.1364, 0.3400 * rH),
        pt(0.1364, 0.4000 * rH),
        pt(0.1498, 0.4400 * rH),
        pt(0.1756, 0.4800 * rH),
        pt(0.2320, 0.5280 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(0.7525, 0.0000 * rH),
        pt(0.7693, 0.0500 * rH),
        pt(0.7886, 0.1000 * rH),
        pt(0.8102, 0.1600 * rH),
        pt(0.8307, 0.2200 * rH),
        pt(0.8494, 0.2800 * rH),
        pt(0.8602, 0.3400 * rH),
        pt(0.8602, 0.4000 * rH),
        pt(0.8477, 0.4400 * rH),
        pt(0.8219, 0.4800 * rH),
        pt(0.7680, 0.5280 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL11_CREAM_OVAL) {
      // Exact straight-front rounded-rectangle loop & feeder arms from game_road_loop_level11.png scaled into top 0.3607 box (CLOCKWISE)
      const rH = 0.3607
      const ringControl = [
        pt(0.2855, 0.7200 * rH), // 0: 9 o'clock left vertical lower-mid
        pt(0.2862, 0.6540 * rH), // 1: left arm T-junction
        pt(0.2940, 0.5980 * rH), // 2: 10 o'clock top-left corner curve
        pt(0.3420, 0.5780 * rH), // 3: top-left straight entry
        pt(0.4200, 0.5772 * rH), // 4: top-left straight
        pt(0.5000, 0.5774 * rH), // 5: 12 o'clock top center
        pt(0.5800, 0.5772 * rH), // 6: top-right straight
        pt(0.6580, 0.5780 * rH), // 7: top-right straight exit
        pt(0.7060, 0.5980 * rH), // 8: 2 o'clock top-right corner curve
        pt(0.7140, 0.6540 * rH), // 9: right arm T-junction
        pt(0.7145, 0.7200 * rH), // 10: 3 o'clock right vertical lower-mid
        pt(0.7100, 0.7880 * rH), // 11: 4 o'clock lower-right vertical
        pt(0.6840, 0.8460 * rH), // 12: 4:30 bottom-right corner
        pt(0.6300, 0.8730 * rH), // 13: 5 o'clock bottom-right lead
        pt(0.5650, 0.8790 * rH), // 14: bottom-right gate approach
        pt(0.5000, 0.8795 * rH), // 15: 6 o'clock boarding gate center
        pt(0.4350, 0.8790 * rH), // 16: bottom-left gate approach
        pt(0.3700, 0.8730 * rH), // 17: 7 o'clock bottom-left lead
        pt(0.3160, 0.8460 * rH), // 18: 7:30 bottom-left corner
        pt(0.2905, 0.7880 * rH), // 19: 8 o'clock lower-left vertical
      ]
      const stepsPerSeg = 16
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(9.6 * spriteScaleBase, ringLenDp / 44)

      const leftEntryIdx = 1 * stepsPerSeg
      const rightEntryIdx = 9 * stepsPerSeg
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[15 * stepsPerSeg].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 1.05, 11.5 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(0.1045, 0.0000 * rH),
        pt(0.0905, 0.1000 * rH),
        pt(0.0784, 0.2000 * rH),
        pt(0.0700, 0.3000 * rH),
        pt(0.0672, 0.4000 * rH),
        pt(0.0777, 0.5000 * rH),
        pt(0.1010, 0.5780 * rH),
        pt(0.1410, 0.6285 * rH),
        pt(0.2041, 0.6542 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(0.8935, 0.0000 * rH),
        pt(0.9095, 0.1000 * rH),
        pt(0.9223, 0.2000 * rH),
        pt(0.9307, 0.3000 * rH),
        pt(0.9332, 0.4000 * rH),
        pt(0.9248, 0.5000 * rH),
        pt(0.8990, 0.5800 * rH),
        pt(0.8540, 0.6310 * rH),
        pt(0.7943, 0.6545 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL8_TRIANGLE_LOOP) {
      // Exact rounded-triangle loop & wide outer feeder arms extracted from game_road_loop_level8.png scaled into top 0.326 box (CLOCKWISE)
      const rH = 0.326
      const ringControl = [
        pt(0.2506, 0.7300 * rH), // 0: 9 o'clock left arm junction
        pt(0.2768, 0.6569 * rH), // 1: 10 o'clock upper-left curve
        pt(0.3125, 0.5881 * rH), // 2: left slope lower
        pt(0.3573, 0.5230 * rH), // 3: left slope mid
        pt(0.4094, 0.4678 * rH), // 4: left slope upper
        pt(0.4560, 0.4360 * rH), // 5: top-left apex lead
        pt(0.5000, 0.4240 * rH), // 6: 12 o'clock top apex
        pt(0.5475, 0.4384 * rH), // 7: top-right apex descent
        pt(0.6072, 0.4833 * rH), // 8: right slope upper
        pt(0.6557, 0.5408 * rH), // 9: right slope mid
        pt(0.6978, 0.6071 * rH), // 10: right slope lower
        pt(0.7316, 0.6778 * rH), // 11: 2 o'clock upper-right curve
        pt(0.7510, 0.7360 * rH), // 12: 3 o'clock right arm junction
        pt(0.7450, 0.7940 * rH), // 13: 4 o'clock lower-right curve
        pt(0.7120, 0.8480 * rH), // 14: bottom-right bend
        pt(0.6520, 0.8800 * rH), // 15: bottom-right lead-in
        pt(0.5760, 0.8950 * rH), // 16: bottom-right gate approach
        pt(0.5000, 0.8970 * rH), // 17: 6 o'clock boarding gate
        pt(0.4240, 0.8950 * rH), // 18: bottom-left gate approach
        pt(0.3480, 0.8780 * rH), // 19: bottom-left bend
        pt(0.2850, 0.8440 * rH), // 20: 8 o'clock lower-left curve
        pt(0.2540, 0.7940 * rH), // 21: lower-left lead-up
      ]
      const stepsPerSeg = 16
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(9.4 * spriteScaleBase, ringLenDp / 46)

      const leftEntryIdx = 0
      const rightEntryIdx = 12 * stepsPerSeg
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[17 * stepsPerSeg].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 1.05, 11.5 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(0.0223, 0.0000 * rH),
        pt(0.0183, 0.0425 * rH),
        pt(0.0108, 0.1219 * rH),
        pt(0.0063, 0.2019 * rH),
        pt(0.0060, 0.2822 * rH),
        pt(0.0098, 0.3616 * rH),
        pt(0.0192, 0.4410 * rH),
        pt(0.0355, 0.5192 * rH),
        pt(0.0629, 0.5942 * rH),
        pt(0.1082, 0.6539 * rH),
        pt(0.1755, 0.6895 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(0.9660, 0.0000 * rH),
        pt(0.9680, 0.0165 * rH),
        pt(0.9744, 0.0955 * rH),
        pt(0.9784, 0.1755 * rH),
        pt(0.9793, 0.2557 * rH),
        pt(0.9764, 0.3353 * rH),
        pt(0.9690, 0.4152 * rH),
        pt(0.9553, 0.4950 * rH),
        pt(0.9322, 0.5729 * rH),
        pt(0.8935, 0.6391 * rH),
        pt(0.8324, 0.6807 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL6_7_HEART_LOOP) {
      // Exact blue-grey bordered heart-center loop & feeder arms extracted from game_road_loop_level6_7_heart.png scaled into top 0.320 box (CLOCKWISE)
      const rH = 0.320
      const ringControl = [
        pt(0.2810, 0.6615 * rH), // 0: 9 o'clock left vertical
        pt(0.2916, 0.5780 * rH), // 1: 9:30 left arm junction
        pt(0.3120, 0.5210 * rH), // 2: 10 o'clock upper-left rise
        pt(0.3452, 0.4765 * rH), // 3: 10:30 top-left curve
        pt(0.3820, 0.4525 * rH), // 4: 10:45 left lobe shoulder
        pt(0.4250, 0.4405 * rH), // 5: 11:10 left heart lobe peak
        pt(0.4650, 0.4480 * rH), // 6: 11:30 inner cleft descent
        pt(0.5000, 0.4700 * rH), // 7: 12 o'clock center heart cleft
        pt(0.5350, 0.4480 * rH), // 8: 12:30 inner cleft climb
        pt(0.5750, 0.4405 * rH), // 9: 12:50 right heart lobe peak
        pt(0.6180, 0.4525 * rH), // 10: 1:15 right lobe shoulder
        pt(0.6548, 0.4765 * rH), // 11: 1:30 top-right curve
        pt(0.6880, 0.5210 * rH), // 12: 2 o'clock upper-right descent
        pt(0.7084, 0.5780 * rH), // 13: 2:30 right arm junction
        pt(0.7190, 0.6615 * rH), // 14: 3 o'clock right vertical
        pt(0.7110, 0.7344 * rH), // 15: 3:30
        pt(0.6831, 0.7978 * rH), // 16: 4 o'clock
        pt(0.6418, 0.8446 * rH), // 17: 4:30
        pt(0.5942, 0.8725 * rH), // 18: 5 o'clock
        pt(0.5464, 0.8872 * rH), // 19: 5:30
        pt(0.4994, 0.8918 * rH), // 20: 6 o'clock (boarding gate)
        pt(0.4524, 0.8872 * rH), // 21: 6:30
        pt(0.4046, 0.8725 * rH), // 22: 7 o'clock
        pt(0.3570, 0.8446 * rH), // 23: 7:30
        pt(0.3152, 0.7982 * rH), // 24: 8 o'clock
        pt(0.2878, 0.7344 * rH), // 25: 8:30
      ]
      const stepsPerSeg = 12
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(9.4 * spriteScaleBase, ringLenDp / 45)

      const leftEntryIdx = 1 * stepsPerSeg
      const rightEntryIdx = 13 * stepsPerSeg
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[20 * stepsPerSeg].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 1.05, 11.5 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(-0.0080, 0.0000 * rH),
        pt(-0.0065, 0.1000 * rH),
        pt(-0.0020, 0.2000 * rH),
        pt( 0.0065, 0.2950 * rH),
        pt( 0.0203, 0.3726 * rH),
        pt( 0.0420, 0.4345 * rH),
        pt( 0.0713, 0.4913 * rH),
        pt( 0.1120, 0.5380 * rH),
        pt( 0.1600, 0.5647 * rH),
        pt( 0.2120, 0.5800 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(1.0080, 0.0000 * rH),
        pt(1.0065, 0.1000 * rH),
        pt(1.0020, 0.2000 * rH),
        pt(0.9935, 0.2950 * rH),
        pt(0.9797, 0.3726 * rH),
        pt(0.9580, 0.4345 * rH),
        pt(0.9287, 0.4913 * rH),
        pt(0.8880, 0.5380 * rH),
        pt(0.8400, 0.5647 * rH),
        pt(0.7880, 0.5800 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL5_BOOT_LOOP) {
      // Exact straight-front rounded-rectangle loop & feeder arms from game_road_loop_level5.png scaled into top 0.326 box (CLOCKWISE)
      const rH = 0.326
      const ringControl = [
        pt(0.2855, 0.7200 * rH), // 0: 9 o'clock left vertical lower-mid
        pt(0.2862, 0.6540 * rH), // 1: left arm T-junction
        pt(0.2940, 0.5980 * rH), // 2: 10 o'clock top-left corner curve
        pt(0.3420, 0.5780 * rH), // 3: top-left straight entry
        pt(0.4200, 0.5772 * rH), // 4: top-left straight
        pt(0.5000, 0.5774 * rH), // 5: 12 o'clock top center
        pt(0.5800, 0.5772 * rH), // 6: top-right straight
        pt(0.6580, 0.5780 * rH), // 7: top-right straight exit
        pt(0.7060, 0.5980 * rH), // 8: 2 o'clock top-right corner curve
        pt(0.7140, 0.6540 * rH), // 9: right arm T-junction
        pt(0.7145, 0.7200 * rH), // 10: 3 o'clock right vertical lower-mid
        pt(0.7100, 0.7880 * rH), // 11: 4 o'clock lower-right vertical
        pt(0.6840, 0.8460 * rH), // 12: 4:30 bottom-right corner
        pt(0.6300, 0.8730 * rH), // 13: 5 o'clock bottom-right lead
        pt(0.5650, 0.8790 * rH), // 14: bottom-right gate approach
        pt(0.5000, 0.8795 * rH), // 15: 6 o'clock boarding gate center
        pt(0.4350, 0.8790 * rH), // 16: bottom-left gate approach
        pt(0.3700, 0.8730 * rH), // 17: 7 o'clock bottom-left lead
        pt(0.3160, 0.8460 * rH), // 18: 7:30 bottom-left corner
        pt(0.2905, 0.7880 * rH), // 19: 8 o'clock lower-left vertical
      ]
      const stepsPerSeg = 16
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(9.4 * spriteScaleBase, ringLenDp / 44)

      const leftEntryIdx = 1 * stepsPerSeg
      const rightEntryIdx = 9 * stepsPerSeg
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[15 * stepsPerSeg].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 1.05, 11.5 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(0.1045, 0.0000 * rH),
        pt(0.0905, 0.1000 * rH),
        pt(0.0784, 0.2000 * rH),
        pt(0.0700, 0.3000 * rH),
        pt(0.0672, 0.4000 * rH),
        pt(0.0777, 0.5000 * rH),
        pt(0.1010, 0.5780 * rH),
        pt(0.1410, 0.6285 * rH),
        pt(0.2041, 0.6542 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(0.8935, 0.0000 * rH),
        pt(0.9095, 0.1000 * rH),
        pt(0.9223, 0.2000 * rH),
        pt(0.9307, 0.3000 * rH),
        pt(0.9332, 0.4000 * rH),
        pt(0.9248, 0.5000 * rH),
        pt(0.8990, 0.5800 * rH),
        pt(0.8540, 0.6310 * rH),
        pt(0.7943, 0.6545 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL4_HEART_LOOP) {
      // Exact heart/M-shaped loop & arms extracted from game_road_loop_level4.png scaled into top 0.324 box (CLOCKWISE)
      const rH = 0.324
      const ringControl = [
        pt(0.2785, 0.7000 * rH), // 0: 9 o'clock left curve mid
        pt(0.2980, 0.5950 * rH), // 1: 10 o'clock upper-left rise
        pt(0.3600, 0.5270 * rH), // 2: top-left lobe peak
        pt(0.4250, 0.5650 * rH), // 3: top-left inner descent
        pt(0.5000, 0.6034 * rH), // 4: 12 o'clock center dip
        pt(0.5750, 0.5650 * rH), // 5: top-right inner ascent
        pt(0.6400, 0.5270 * rH), // 6: top-right lobe peak
        pt(0.7020, 0.5950 * rH), // 7: 2 o'clock upper-right descent
        pt(0.7215, 0.7000 * rH), // 8: 3 o'clock right curve mid
        pt(0.7050, 0.8050 * rH), // 9: 4 o'clock lower-right curve
        pt(0.6450, 0.8760 * rH), // 10: bottom-right corner
        pt(0.5750, 0.9000 * rH), // 11: bottom straight right
        pt(0.5000, 0.9025 * rH), // 12: 6 o'clock bottom center (boarding gate)
        pt(0.4250, 0.9000 * rH), // 13: bottom straight left
        pt(0.3550, 0.8760 * rH), // 14: bottom-left corner
        pt(0.2950, 0.8050 * rH), // 15: 8 o'clock lower-left curve
      ]
      const stepsPerSeg = 16
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(9.4 * spriteScaleBase, ringLenDp / 46)

      const leftEntryIdx = 2
      const rightEntryIdx = 8 * stepsPerSeg - 2
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[12 * stepsPerSeg].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 1.05, 11.5 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(0.1073, 0.000 * rH),
        pt(0.0894, 0.120 * rH),
        pt(0.0747, 0.240 * rH),
        pt(0.0674, 0.360 * rH),
        pt(0.0723, 0.480 * rH),
        pt(0.0840, 0.560 * rH),
        pt(0.1180, 0.620 * rH),
        pt(0.1600, 0.655 * rH),
        pt(0.2050, 0.672 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(0.8927, 0.000 * rH),
        pt(0.9106, 0.120 * rH),
        pt(0.9253, 0.240 * rH),
        pt(0.9326, 0.360 * rH),
        pt(0.9277, 0.480 * rH),
        pt(0.9160, 0.560 * rH),
        pt(0.8820, 0.620 * rH),
        pt(0.8400, 0.655 * rH),
        pt(0.7950, 0.672 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL2_BLUEGREY_OVAL || trackShape === TrackLoopShape.LEVEL1_OVAL) {
      // Exact blue-grey bordered oval loop & feeder arms extracted from game_road_loop_level1_2_bluegrey.png scaled into top 0.320 box (CLOCKWISE)
      const rH = 0.320
      const ringControl = [
        pt(0.2815, 0.6615 * rH), // 0: 9 o'clock
        pt(0.2882, 0.5855 * rH), // 1: 9:30 left arm junction
        pt(0.3107, 0.5214 * rH), // 2: 10 o'clock
        pt(0.3504, 0.4700 * rH), // 3: 10:30
        pt(0.3980, 0.4357 * rH), // 4: 11 o'clock
        pt(0.4483, 0.4164 * rH), // 5: 11:30
        pt(0.4994, 0.4105 * rH), // 6: 12 o'clock
        pt(0.5505, 0.4161 * rH), // 7: 12:30
        pt(0.6010, 0.4353 * rH), // 8: 1 o'clock
        pt(0.6488, 0.4695 * rH), // 9: 1:30
        pt(0.6886, 0.5211 * rH), // 10: 2 o'clock
        pt(0.7110, 0.5855 * rH), // 11: 2:30 right arm junction
        pt(0.7195, 0.6615 * rH), // 12: 3 o'clock
        pt(0.7110, 0.7344 * rH), // 13: 3:30
        pt(0.6831, 0.7978 * rH), // 14: 4 o'clock
        pt(0.6418, 0.8446 * rH), // 15: 4:30
        pt(0.5942, 0.8725 * rH), // 16: 5 o'clock
        pt(0.5464, 0.8872 * rH), // 17: 5:30
        pt(0.4994, 0.8918 * rH), // 18: 6 o'clock (boarding gate)
        pt(0.4524, 0.8872 * rH), // 19: 6:30
        pt(0.4046, 0.8725 * rH), // 20: 7 o'clock
        pt(0.3570, 0.8446 * rH), // 21: 7:30
        pt(0.3152, 0.7982 * rH), // 22: 8 o'clock
        pt(0.2878, 0.7344 * rH), // 23: 8:30
      ]
      const stepsPerSeg = 12
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = (trackShape === TrackLoopShape.LEVEL1_OVAL) ? (10.1 * spriteScaleBase) : (Math.max(9.4 * spriteScaleBase, ringLenDp / 45))

      const leftEntryIdx = 1 * stepsPerSeg
      const rightEntryIdx = 11 * stepsPerSeg
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[18 * stepsPerSeg].dist
      boardingGateHalfWindowDp = (trackShape === TrackLoopShape.LEVEL1_OVAL) ? (rowSpacingDp * 0.95) : (Math.max(rowSpacingDp * 1.05, 11.5 * spriteScaleBase))
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      const leftArmControl = [
        pt(-0.0080, 0.0000 * rH),
        pt(-0.0065, 0.1000 * rH),
        pt(-0.0020, 0.2000 * rH),
        pt( 0.0065, 0.2950 * rH),
        pt( 0.0203, 0.3726 * rH),
        pt( 0.0420, 0.4345 * rH),
        pt( 0.0713, 0.4913 * rH),
        pt( 0.1120, 0.5380 * rH),
        pt( 0.1600, 0.5647 * rH),
        pt( 0.2120, 0.5835 * rH),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(1.0080, 0.0000 * rH),
        pt(1.0065, 0.1000 * rH),
        pt(1.0020, 0.2000 * rH),
        pt(0.9935, 0.2950 * rH),
        pt(0.9797, 0.3726 * rH),
        pt(0.9580, 0.4345 * rH),
        pt(0.9287, 0.4913 * rH),
        pt(0.8880, 0.5380 * rH),
        pt(0.8400, 0.5647 * rH),
        pt(0.7880, 0.5835 * rH),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else if (trackShape === TrackLoopShape.LEVEL2_ROUNDED_OVAL) {
      // Exact rounded-oval center track extracted from game_rounded_road_loop_level2.png (CLOCKWISE)
      const ringControl = [
        pt(0.2165, 0.2350), // 0: 9 o'clock left curve mid
        pt(0.2470, 0.2042), // 1: top-left corner
        pt(0.3100, 0.1930), // 2: top-left lead-in
        pt(0.4100, 0.1876), // 3: top straight left
        pt(0.5000, 0.1868), // 4: top center
        pt(0.5900, 0.1876), // 5: top straight right
        pt(0.6900, 0.1930), // 6: top-right lead-out
        pt(0.7530, 0.2042), // 7: top-right corner
        pt(0.7835, 0.2350), // 8: 3 o'clock right curve mid
        pt(0.7530, 0.2645), // 9: bottom-right corner
        pt(0.6900, 0.2775), // 10: bottom-right lead-in
        pt(0.5900, 0.2836), // 11: bottom straight right
        pt(0.5000, 0.2844), // 12: bottom center (boarding gate)
        pt(0.4100, 0.2836), // 13: bottom straight left
        pt(0.3100, 0.2775), // 14: bottom-left lead-in
        pt(0.2470, 0.2645), // 15: bottom-left corner
      ]
      const stepsPerSeg = 16
      ringPoints = buildClosedCatmullRom(ringControl, stepsPerSeg)
      ringLenDp = ringPoints.at(-1)!.dist
      rowSpacingDp = Math.max(9.4 * spriteScaleBase, ringLenDp / 46)

      const leftEntryIdx = 5
      const rightEntryIdx = 7 * stepsPerSeg + 11
      leftEntryRingDistDp = ringPoints[leftEntryIdx].dist
      rightEntryRingDistDp = ringPoints[rightEntryIdx].dist
      boardingGateCenterDp = ringPoints[12 * stepsPerSeg].dist
      boardingGateHalfWindowDp = Math.max(rowSpacingDp * 1.05, 11.5 * spriteScaleBase)
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)

      const leftJoinPt = ringPoints[leftEntryIdx]
      const leftJoinLookAhead = ringPoints[Math.min(leftEntryIdx + 6, ringPoints.length - 1)]
      // Exact dark-asphalt centerlines measured from game_rounded_road_loop_level2.png
      const leftArmControl = [
        pt( 0.005, 0.000),
        pt(-0.008, 0.065),
        pt(-0.012, 0.130),
        pt( 0.014, 0.174),
        pt( 0.042, 0.1945),
        pt( 0.065, 0.2008),
        pt( 0.095, 0.2090),
        pt( 0.125, 0.2148),
        pt( 0.155, 0.2192),
        pt( 0.188, 0.2230),
        [leftJoinPt.x, leftJoinPt.y],
      ]
      leftArmPoints =
        buildOpenCatmullRom(
          leftArmControl,
          20,
          [leftJoinLookAhead.x, leftJoinLookAhead.y]
        )
      leftArmLenDp = leftArmPoints.at(-1)!.dist

      const rightJoinPt = ringPoints[rightEntryIdx]
      const rightJoinLookAhead = ringPoints[Math.min(rightEntryIdx + 6, ringPoints.length - 1)]
      const rightArmControl = [
        pt(0.995, 0.000),
        pt(1.008, 0.065),
        pt(1.012, 0.130),
        pt(0.986, 0.174),
        pt(0.958, 0.1945),
        pt(0.935, 0.2008),
        pt(0.905, 0.2090),
        pt(0.875, 0.2148),
        pt(0.845, 0.2192),
        pt(0.812, 0.2230),
        [rightJoinPt.x, rightJoinPt.y],
      ]
      rightArmPoints =
        buildOpenCatmullRom(
          rightArmControl,
          20,
          [rightJoinLookAhead.x, rightJoinLookAhead.y]
        )
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    } else {
      // Fallback
      rowSpacingDp = 10.1 * spriteScaleBase
      const ringControl = [
        pt(0.2783, 0.6615 * 0.320),
        pt(0.4994, 0.4111 * 0.320),
        pt(0.7216, 0.6615 * 0.320),
        pt(0.4994, 0.8918 * 0.320),
      ]
      ringPoints = buildClosedCatmullRom(ringControl, 24)
      ringLenDp = ringPoints.at(-1)!.dist
      leftEntryRingDistDp = ringPoints[8].dist
      rightEntryRingDistDp = ringPoints[48].dist
      boardingGateCenterDp = ringPoints[72].dist
      boardingGateHalfWindowDp = rowSpacingDp * 0.95
      boardingStartDp = wrapRing(boardingGateCenterDp - boardingGateHalfWindowDp)
      boardingEndDp = wrapRing(boardingGateCenterDp + boardingGateHalfWindowDp)
      leftArmPoints = buildOpenCatmullRom([pt(0.0, 0.0), [ringPoints[8].x, ringPoints[8].y]], 12)
      rightArmPoints = buildOpenCatmullRom([pt(1.0, 0.0), [ringPoints[48].x, ringPoints[48].y]], 12)
      leftArmLenDp = leftArmPoints.at(-1)!.dist
      rightArmLenDp = rightArmPoints.at(-1)!.dist
    }
 

    this.ringPoints = ringPoints;
    this.leftArmPoints = leftArmPoints;
    this.rightArmPoints = rightArmPoints;
    this.ringLenDp = ringLenDp;
    this.leftArmLenDp = leftArmLenDp;
    this.rightArmLenDp = rightArmLenDp;
    this.leftEntryRingDistDp = leftEntryRingDistDp;
    this.rightEntryRingDistDp = rightEntryRingDistDp;
    this.boardingGateCenterDp = boardingGateCenterDp;
    this.boardingGateHalfWindowDp = boardingGateHalfWindowDp;
    this.boardingStartDp = boardingStartDp;
    this.boardingEndDp = boardingEndDp;
    this.rowSpacingDp = rowSpacingDp;
  }

  signedGateOffsetDp(segment: ConveyorSegment, distDp: number): number | null {
    if (segment !== ConveyorSegment.RING || this.ringLenDp <= 0.001) return null;
    const wrapped = this.wrapRing(distDp);
    let delta = wrapped - this.boardingGateCenterDp;
    const halfRing = this.ringLenDp * 0.5;
    if (delta > halfRing) delta -= this.ringLenDp;
    if (delta < -halfRing) delta += this.ringLenDp;
    return Math.abs(delta) <= this.boardingGateHalfWindowDp ? delta : null;
  }

  isInBoardingZone(segment: ConveyorSegment, distDp: number): boolean {
    return this.signedGateOffsetDp(segment, distDp) !== null;
  }

  wrapRing(distDp: number): number {
    if (this.ringLenDp <= 0.001) return 0;
    let m = distDp % this.ringLenDp;
    if (m < 0) m += this.ringLenDp;
    return m;
  }

  forwardRingDistance(fromDp: number, toDp: number): number {
    const a = this.wrapRing(fromDp);
    const b = this.wrapRing(toDp);
    const d = b - a;
    return d >= 0 ? d : d + this.ringLenDp;
  }

  private localAsphaltHalfWidthDp(segment: ConveyorSegment, s: LaneSample, distDp = 0): number {
    const trackShape = this.trackShape;
    const widthDp = this.widthDp;
    const heightDp = this.heightDp;
    const leftArmLenDp = this.leftArmLenDp;
    const rightArmLenDp = this.rightArmLenDp;
    const armHoldStopOffsetDp = this.armHoldStopOffsetDp;
    if (trackShape === TrackLoopShape.LEVEL25_CREAM_SMILE) {
      const ringVerticalHalf = 0.0237 * heightDp
      const ringHorizontalHalf = 0.0607 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0237 * heightDp
      const armHorizontalHalf = 0.0580 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL14_CREAM_TRIANGLE) {
      const ringVerticalHalf = 0.0232 * heightDp
      const ringHorizontalHalf = 0.0615 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0232 * heightDp
      const armHorizontalHalf = 0.0600 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL13_CREAM_BOOT) {
      const ringVerticalHalf = 0.0228 * heightDp
      const ringHorizontalHalf = 0.0615 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0228 * heightDp
      const armHorizontalHalf = 0.0615 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL12_CREAM_EYE) {
      const ringVerticalHalf = 0.0226 * heightDp
      const ringHorizontalHalf = 0.0615 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0226 * heightDp
      const armHorizontalHalf = 0.0630 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL11_CREAM_OVAL) {
      const ringVerticalHalf = (s.y < 0.72 * 0.3607 * heightDp) ? (0.0220 * heightDp) : (0.0235 * heightDp)
      const ringHorizontalHalf = 0.0565 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0229 * heightDp
      const armHorizontalHalf = 0.0565 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL8_TRIANGLE_LOOP) {
      const ringVerticalHalf = 0.0211 * heightDp
      const ringHorizontalHalf = 0.0618 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0216 * heightDp
      const armHorizontalHalf = 0.0634 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL6_7_HEART_LOOP) {
      const ringVerticalHalf = 0.0213 * heightDp
      const ringHorizontalHalf = 0.0631 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0221 * heightDp
      const armHorizontalHalf = 0.0596 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL5_BOOT_LOOP) {
      const ringVerticalHalf = (s.y < 0.72 * 0.326 * heightDp) ? (0.0199 * heightDp) : (0.0213 * heightDp)
      const ringHorizontalHalf = 0.0565 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0207 * heightDp
      const armHorizontalHalf = 0.0565 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL4_HEART_LOOP) {
      const ringVerticalHalf = 0.0210 * heightDp
      const ringHorizontalHalf = 0.0640 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0214 * heightDp
      const armHorizontalHalf = 0.0620 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL2_BLUEGREY_OVAL || trackShape === TrackLoopShape.LEVEL1_OVAL) {
      const ringVerticalHalf = 0.0213 * heightDp
      const ringHorizontalHalf = 0.0631 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0221 * heightDp
      const armHorizontalHalf = 0.0596 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }
    if (trackShape === TrackLoopShape.LEVEL2_ROUNDED_OVAL) {
      const ringVerticalHalf = 0.0206 * heightDp
      const ringHorizontalHalf = 0.0650 * widthDp
      if (segment === ConveyorSegment.RING) {
        return s.nx * s.nx * ringHorizontalHalf + s.ny * s.ny * ringVerticalHalf
      }
      const armLen = (segment === ConveyorSegment.LEFT_ARM) ? (leftArmLenDp) : (rightArmLenDp)
      const blendStart = Math.max(armLen - armHoldStopOffsetDp, 0)
      const joinBlend = (distDp > blendStart && armHoldStopOffsetDp > 0.01) ? (
          clamp(((distDp - blendStart) / armHoldStopOffsetDp), 0, 1)
        ) : (
          0
        )
      const armVerticalHalf = 0.0226 * heightDp
      const armHorizontalHalf = 0.0560 * widthDp
      const verticalHalf = armVerticalHalf + (ringVerticalHalf - armVerticalHalf) * joinBlend
      const horizontalHalf = armHorizontalHalf + (ringHorizontalHalf - armHorizontalHalf) * joinBlend
      return s.nx * s.nx * horizontalHalf + s.ny * s.ny * verticalHalf
    }

    return 0.0213 * heightDp * (s.ny * s.ny) + 0.0631 * widthDp * (s.nx * s.nx);
  }

  sample(segment: ConveyorSegment, distDp: number): LaneSample {
    switch (segment) {
      case ConveyorSegment.RING:
        return this.samplePolyline(this.ringPoints, this.wrapRing(distDp));
      case ConveyorSegment.LEFT_ARM:
        return this.sampleArmWithJoinBlend(this.leftArmPoints, distDp, this.leftEntryRingDistDp);
      case ConveyorSegment.RIGHT_ARM:
        return this.sampleArmWithJoinBlend(this.rightArmPoints, distDp, this.rightEntryRingDistDp);
    }
  }

  passengerCoords(
    segment: ConveyorSegment,
    distDp: number,
    colInRow: number,
    widthScale = 1.0,
    heightScale = 1.0
  ): { sample: LaneSample; x: number; y: number } {
    const s = this.sample(segment, distDp);
    const localHalf = this.localAsphaltHalfWidthDp(segment, s, distDp);
    const effectiveWidthScale = clamp(widthScale, 0.65, 1.65);
    const effectiveHeightScale = clamp(heightScale, 0.65, 1.65);
    const effectiveW = this.passengerSpriteWidthDp * effectiveWidthScale;
    const botHeightFactor = Math.min(1.0, effectiveHeightScale);
    const topHeightFactor =
      effectiveHeightScale > 1.0 ? 1.0 + (effectiveHeightScale - 1.0) * 0.25 : effectiveHeightScale;
    const effectiveTopH = this.passengerSpriteHeightDp * topHeightFactor;
    const effectiveBotH = this.passengerSpriteHeightDp * botHeightFactor;
    const isFullPlumpTrack = this.trackShape === TrackLoopShape.LEVEL1_OVAL;
    const curbMargin = (isFullPlumpTrack ? 0.58 : 1.1) * this.spriteScaleBase;
    const horizHalf = effectiveW * (isFullPlumpTrack ? 0.37 : 0.34);
    const topVertHalf = effectiveTopH * (isFullPlumpTrack ? 0.398 : 0.52);
    const botVertHalf = effectiveBotH * (isFullPlumpTrack ? 0.448 : 0.43);
    const posVertHalf = s.ny >= 0 ? botVertHalf : topVertHalf;
    const negVertHalf = s.ny >= 0 ? topVertHalf : botVertHalf;
    const extentPos = Math.hypot(horizHalf * Math.abs(s.nx), posVertHalf * Math.abs(s.ny));
    const extentNeg = Math.hypot(horizHalf * Math.abs(s.nx), negVertHalf * Math.abs(s.ny));
    const maxPosOffset = Math.max(3.0 * this.spriteScaleBase, localHalf - curbMargin - extentPos);
    const minNegOffset = -Math.max(3.0 * this.spriteScaleBase, localHalf - curbMargin - extentNeg);
    const spanOffset = Math.max(0, maxPosOffset - minNegOffset);
    const centerBias = (maxPosOffset + minNegOffset) * 0.5;
    const maxHeadTouchStep = effectiveW * 0.66;
    const localColStep = Math.min(maxHeadTouchStep, spanOffset / 3.0);
    const offset = centerBias + (colInRow - 1.5) * localColStep;
    return {
      sample: s,
      x: s.x + s.nx * offset,
      y: s.y + s.ny * offset,
    };
  }

  private sampleArmWithJoinBlend(pts: ArcPoint[], distDp: number, entryRingDistDp: number): LaneSample {
    const raw = this.sampleOpenArm(pts, distDp);
    const armLen = pts[pts.length - 1].dist;
    const blendSpan = Math.max(1, this.armHoldStopOffsetDp * 0.55);
    const blendStart = Math.max(0, armLen - blendSpan);
    if (distDp <= blendStart) return raw;
    const t = clamp((distDp - blendStart) / blendSpan, 0, 1);
    const smooth = t * t * (3 - 2 * t);
    const ringEntry = this.samplePolyline(this.ringPoints, this.wrapRing(entryRingDistDp));
    const bx = raw.tx + (ringEntry.tx - raw.tx) * smooth;
    const by = raw.ty + (ringEntry.ty - raw.ty) * smooth;
    const bLen = Math.max(0.0001, Math.hypot(bx, by));
    const tx = bx / bLen;
    const ty = by / bLen;
    return { x: raw.x, y: raw.y, tx, ty, nx: -ty, ny: tx };
  }

  private sampleOpenArm(pts: ArcPoint[], distDp: number): LaneSample {
    if (distDp <= 0) {
      const s0 = this.samplePolyline(pts, 0);
      return {
        x: s0.x + s0.tx * distDp,
        y: s0.y + s0.ty * distDp,
        tx: s0.tx,
        ty: s0.ty,
        nx: s0.nx,
        ny: s0.ny,
      };
    }
    return this.samplePolyline(pts, Math.min(distDp, pts[pts.length - 1].dist));
  }

  private samplePolyline(pts: ArcPoint[], targetDist: number): LaneSample {
    const n = pts.length;
    if (n < 2) return { x: 0, y: 0, tx: 1, ty: 0, nx: 0, ny: 1 };
    let lo = 0;
    let hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (pts[mid].dist <= targetDist) lo = mid;
      else hi = mid - 1;
    }
    const p0 = pts[lo];
    const p1 = pts[Math.min(n - 1, lo + 1)];
    const segLen = Math.max(0.0001, p1.dist - p0.dist);
    const frac = clamp((targetDist - p0.dist) / segLen, 0, 1);
    const x = p0.x + (p1.x - p0.x) * frac;
    const y = p0.y + (p1.y - p0.y) * frac;
    const bx = p0.tx + (p1.tx - p0.tx) * frac;
    const by = p0.ty + (p1.ty - p0.ty) * frac;
    const len = Math.max(0.0001, Math.hypot(bx, by));
    const tx = bx / len;
    const ty = by / len;
    return { x, y, tx, ty, nx: -ty, ny: tx };
  }
}
