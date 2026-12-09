import { BusView, LevelDefinition, TrackLoopShape, VehicleColorKey, DIRECTION_META } from './types';
import { trackShapeForLevel } from './conveyorLanePath';
import { bake3dBottleSprite, bake3dBottleTopSprite } from './bottle3d';

export const IsoProjection = {
  UX: 0.80,
  UY: -0.59,
  VX: 0.78,
  VY: 0.60,
  SPRITE_SIZE_PX: 512,
  PX_PER_CELL: 172,
} as const;

export const OrthoProjection = {
  SPRITE_SIZE_PX: 512,
  PX_PER_CELL: 200,
} as const;

interface Palette {
  roofBright: string;
  roofMain: string;
  sideSun: string;
  sideShade: string;
  deepContour: string;
  taillightGlow: string;
  rgbBright: [number, number, number];
  rgbMain: [number, number, number];
  rgbSun: [number, number, number];
  rgbShade: [number, number, number];
  rgbContour: [number, number, number];
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  if (a < 1) return `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${a.toFixed(3)})`;
  return `rgb(${r | 0}, ${g | 0}, ${b | 0})`;
}

function makePal(
  bright: [number, number, number],
  main: [number, number, number],
  sun: [number, number, number],
  shade: [number, number, number],
  contour: [number, number, number],
  tail: [number, number, number]
): Palette {
  return {
    roofBright: rgbStr(...bright),
    roofMain: rgbStr(...main),
    sideSun: rgbStr(...sun),
    sideShade: rgbStr(...shade),
    deepContour: rgbStr(...contour),
    taillightGlow: rgbStr(...tail),
    rgbBright: bright,
    rgbMain: main,
    rgbSun: sun,
    rgbShade: shade,
    rgbContour: contour,
  };
}

function orthoMysteryPalette(): Palette {
  return makePal(
    [102, 108, 122],
    [42, 46, 56],
    [30, 34, 44],
    [18, 20, 28],
    [6, 8, 12],
    [190, 48, 56]
  );
}

function paletteFor(color: VehicleColorKey): Palette {
  switch (color) {
    case 'green':
      return makePal([58, 228, 114], [0, 197, 68], [0, 166, 54], [5, 130, 44], [4, 84, 30], [255, 82, 74]);
    case 'purple':
      return makePal([173, 98, 242], [143, 57, 218], [116, 40, 186], [88, 24, 150], [48, 12, 92], [255, 82, 92]);
    case 'brown':
      return makePal([180, 111, 72], [145, 81, 45], [120, 64, 34], [89, 45, 20], [52, 24, 10], [255, 86, 78]);
    case 'white':
      return makePal([255, 255, 255], [236, 233, 232], [208, 214, 224], [170, 182, 200], [84, 100, 120], [255, 72, 82]);
    case 'cyan':
      return makePal([82, 236, 255], [24, 213, 240], [14, 180, 212], [8, 143, 168], [4, 86, 104], [255, 82, 78]);
    case 'orange':
      return makePal([255, 166, 56], [255, 122, 0], [235, 108, 0], [200, 88, 0], [126, 50, 0], [255, 72, 82]);
    case 'red':
      return makePal([255, 77, 77], [229, 30, 30], [195, 20, 20], [160, 16, 16], [100, 6, 6], [255, 200, 92]);
    case 'pink':
      return makePal([255, 152, 190], [248, 115, 162], [218, 84, 134], [184, 52, 102], [110, 22, 58], [255, 86, 100]);
    case 'blue':
      return makePal([53, 147, 255], [2, 107, 224], [6, 86, 188], [6, 64, 150], [4, 38, 96], [255, 72, 92]);
    case 'yellow':
      return makePal([255, 225, 74], [248, 194, 0], [222, 168, 0], [181, 132, 0], [116, 82, 0], [255, 68, 82]);
  }
}

function lerpRgb(a: [number, number, number], b: [number, number, number], tRaw: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, tRaw));
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function roundRectPath(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, r: number): void {
  const w = x2 - x1;
  const h = y2 - y1;
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.roundRect(x1, y1, w, h, radius);
}

export function parkedBusTierForCapacity(capacity: number): number {
  if (capacity <= 16) return 0;
  if (capacity <= 24) return 1;
  return 2;
}

export function parkedBusHeightForCapacity(capacity: number): number {
  const tier = parkedBusTierForCapacity(capacity);
  if (tier === 0) return 440;
  if (tier === 1) return 525;
  return 610;
}

export function getParkedPickupBedBounds(capacity: number): {
  bedLeftFrac: number;
  bedRightFrac: number;
  bedTopFrac: number;
  bedBottomFrac: number;
} {
  const bmpW = 256;
  const bmpH = parkedBusHeightForCapacity(capacity);
  const bedInnerLeft = 32;
  const bedInnerRight = bmpW - 32;
  const bedInnerTop = 186;
  const bedInnerBottom = bmpH - 26;
  return {
    bedLeftFrac: bedInnerLeft / bmpW,
    bedRightFrac: bedInnerRight / bmpW,
    bedTopFrac: bedInnerTop / bmpH,
    bedBottomFrac: bedInnerBottom / bmpH,
  };
}

interface Vec2 {
  l: number;
  w: number;
}

interface Pt {
  x: number;
  y: number;
}

function buildRoundedRectLoop(halfL: number, halfW: number, radius: number, cornerSteps: number): Vec2[] {
  const r = Math.min(radius, Math.min(halfL * 0.45, halfW * 0.45));
  const innerL = halfL - r;
  const innerW = halfW - r;
  const out: Vec2[] = [];
  const centers: Vec2[] = [
    { l: innerL, w: innerW },
    { l: -innerL, w: innerW },
    { l: -innerL, w: -innerW },
    { l: innerL, w: -innerW },
  ];
  const startAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
  for (let c = 0; c < 4; c++) {
    const center = centers[c];
    const a0 = startAngles[c];
    for (let s = 0; s < cornerSteps; s++) {
      const ang = a0 + (Math.PI * 0.5 * s) / cornerSteps;
      out.push({ l: center.l + r * Math.cos(ang), w: center.w + r * Math.sin(ang) });
    }
  }
  return out;
}

function tracePts(ctx: CanvasRenderingContext2D, pts: Pt[]): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
    else ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function safeLinearGrad(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): CanvasGradient {
  if (Math.abs(x1 - x0) < 0.01 && Math.abs(y1 - y0) < 0.01) {
    return ctx.createLinearGradient(x0, y0, x0 + 1, y0 + 1);
  }
  return ctx.createLinearGradient(x0, y0, x1, y1);
}

function drawSideGlassWindow(
  ctx: CanvasRenderingContext2D,
  lStart: number,
  lEnd: number,
  wPos: number,
  zBot: number,
  zTop: number,
  proj: (l: number, w: number, z: number) => Pt
): void {
  const lMid0 = lStart + (lEnd - lStart) * 0.14;
  const lMid1 = lEnd - (lEnd - lStart) * 0.14;
  const zMidB = zBot + (zTop - zBot) * 0.18;
  const zMidT = zTop - (zTop - zBot) * 0.18;
  const wTop = wPos * 0.978;
  const wBot = wPos * 0.996;

  const p0 = proj(lMid0, wBot, zBot);
  const p1 = proj(lMid1, wBot, zBot);
  const p2 = proj(lEnd, wBot, zMidB);
  const p3 = proj(lEnd, wTop, zMidT);
  const p4 = proj(lMid1, wTop, zTop);
  const p5 = proj(lMid0, wTop, zTop);
  const p6 = proj(lStart, wTop, zMidT);
  const p7 = proj(lStart, wBot, zMidB);
  const q1 = proj(lEnd, wBot, zBot);
  const q2 = proj(lEnd, wTop, zTop);
  const q3 = proj(lStart, wTop, zTop);
  const q4 = proj(lStart, wBot, zBot);

  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.quadraticCurveTo(q1.x, q1.y, p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.quadraticCurveTo(q2.x, q2.y, p4.x, p4.y);
  ctx.lineTo(p5.x, p5.y);
  ctx.quadraticCurveTo(q3.x, q3.y, p6.x, p6.y);
  ctx.lineTo(p7.x, p7.y);
  ctx.quadraticCurveTo(q4.x, q4.y, p0.x, p0.y);
  ctx.closePath();

  const topP = proj((lStart + lEnd) * 0.5, wTop, zTop);
  const botP = proj((lStart + lEnd) * 0.5, wBot, zBot);
  const grad = safeLinearGrad(ctx, topP.x, topP.y, botP.x, botP.y);
  grad.addColorStop(0, 'rgb(14, 24, 46)');
  grad.addColorStop(1, 'rgb(28, 56, 98)');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = 'rgb(14, 22, 38)';
  ctx.lineWidth = 2.0;
  ctx.stroke();

  const glA = proj(lStart + 0.04, wTop * 0.999, zTop - 0.04);
  const glB = proj(lStart + 0.14, wTop * 0.999, zTop - 0.04);
  const glC = proj(lStart + 0.09, wBot * 0.999, zBot + 0.05);
  ctx.beginPath();
  ctx.moveTo((glA.x + glB.x) * 0.5, glA.y);
  ctx.lineTo(glC.x, glC.y);
  ctx.strokeStyle = 'rgba(165, 220, 255, 0.35)';
  ctx.lineWidth = 3.0;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawWheel(
  ctx: CanvasRenderingContext2D,
  wheelL: number,
  wheelW: number,
  fwdX: number,
  fwdY: number,
  pxPerCell: number,
  proj: (l: number, w: number, z: number) => Pt,
  isOrtho: boolean
): void {
  const sgn = wheelW >= 0 ? 1 : -1;
  const archPts: Pt[] = [];
  const archSteps = 12;
  const archRadiusL = 0.138;
  const archCenterZ = isOrtho ? 0.075 : 0.072;
  const archZSpan = isOrtho ? 0.12 : 0.11;
  const archWMult = isOrtho ? 0.985 : 0.995;
  for (let i = 0; i <= archSteps; i++) {
    const theta = (Math.PI * i) / archSteps;
    archPts.push(proj(wheelL - archRadiusL * Math.cos(theta), wheelW * archWMult, archCenterZ + archZSpan * Math.sin(theta)));
  }
  tracePts(ctx, archPts);
  ctx.fillStyle = 'rgb(14, 18, 28)';
  ctx.fill();

  const tireR = isOrtho ? 0.11 : 0.106;
  const tireCenterZ = isOrtho ? 0.09 : 0.086;
  const tireW = wheelW + (isOrtho ? 0.004 : 0.008) * sgn;
  const tirePts: Pt[] = [];
  const tireSteps = isOrtho ? 22 : 24;
  for (let i = 0; i < tireSteps; i++) {
    const theta = (2 * Math.PI * i) / tireSteps;
    tirePts.push(proj(wheelL + tireR * Math.cos(theta), tireW, tireCenterZ + tireR * Math.sin(theta)));
  }
  const wc = proj(wheelL, tireW, tireCenterZ);
  tracePts(ctx, tirePts);
  const radGrad = ctx.createRadialGradient(wc.x - 2.5, wc.y - 3.5, 0.1, wc.x, wc.y, tireR * pxPerCell * 1.1);
  radGrad.addColorStop(0, 'rgb(54, 62, 82)');
  radGrad.addColorStop(1, 'rgb(20, 24, 34)');
  ctx.fillStyle = radGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgb(12, 16, 24)';
  ctx.lineWidth = isOrtho ? 1.6 : 2.0;
  ctx.stroke();

  const hubR = isOrtho ? 0.056 : 0.054;
  const hubW = wheelW + (isOrtho ? 0.006 : 0.012) * sgn;
  const hubPts: Pt[] = [];
  for (let i = 0; i < 16; i++) {
    const theta = (2 * Math.PI * i) / 16;
    hubPts.push(proj(wheelL + hubR * Math.cos(theta), hubW, tireCenterZ + hubR * Math.sin(theta)));
  }
  tracePts(ctx, hubPts);
  const hubGrad = safeLinearGrad(ctx, wc.x - fwdX * 7, wc.y - fwdY * 7 - 7, wc.x + fwdX * 7, wc.y + fwdY * 7 + 7);
  hubGrad.addColorStop(0, 'rgb(225, 234, 248)');
  hubGrad.addColorStop(1, 'rgb(118, 134, 162)');
  ctx.fillStyle = hubGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(wc.x, wc.y, isOrtho ? 2.1 : 2.8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgb(56, 68, 92)';
  ctx.fill();
}

function drawBedArrowOrGlyph(
  ctx: CanvasRenderingContext2D,
  proj: (l: number, w: number, z: number) => Pt,
  lCenter: number,
  scaleL: number,
  scaleW: number,
  zIcon: number,
  isMystery: boolean,
  isRotate: boolean,
  uprightFlip = 1
): void {
  if (isRotate) {
    const radius = Math.max(0.14, Math.min(scaleL * 0.62, scaleW * 0.9));
    const bandHalf = radius * 0.23;
    const headHalf = radius * 0.45;
    const arcOuterR = radius + bandHalf;
    const arcInnerR = radius - bandHalf;
    const tipAdvanceDeg = 28;
    const steps = 14;
    for (const startDeg of [22, 202]) {
      const endDeg = startDeg + 116;
      const tipDeg = endDeg + tipAdvanceDeg;
      const pts: Pt[] = [];
      for (let i = 0; i <= steps; i++) {
        const radA = ((startDeg + ((endDeg - startDeg) * i) / steps) * Math.PI) / 180;
        pts.push(proj(lCenter + Math.cos(radA) * arcOuterR, Math.sin(radA) * arcOuterR, zIcon));
      }
      const endRad = (endDeg * Math.PI) / 180;
      const tipRad = (tipDeg * Math.PI) / 180;
      pts.push(proj(lCenter + Math.cos(endRad) * (radius + headHalf), Math.sin(endRad) * (radius + headHalf), zIcon));
      pts.push(proj(lCenter + Math.cos(tipRad) * radius, Math.sin(tipRad) * radius, zIcon));
      pts.push(proj(lCenter + Math.cos(endRad) * (radius - headHalf), Math.sin(endRad) * (radius - headHalf), zIcon));
      for (let i = steps; i >= 0; i--) {
        const radA = ((startDeg + ((endDeg - startDeg) * i) / steps) * Math.PI) / 180;
        pts.push(proj(lCenter + Math.cos(radA) * arcInnerR, Math.sin(radA) * arcInnerR, zIcon));
      }
      tracePts(ctx, pts.map((pt) => ({ x: pt.x + 1, y: pt.y + 2 })));
      ctx.fillStyle = 'rgba(10, 16, 28, 0.35)';
      ctx.fill();

      tracePts(ctx, pts);
      ctx.strokeStyle = 'rgb(14, 20, 32)';
      ctx.lineWidth = 4.6;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
    return;
  }

  if (isMystery) {
    const pt = (u: number, v: number): Pt => proj(lCenter + u * scaleL * uprightFlip, v * scaleW * uprightFlip, zIcon);
    const hookPts = [
      { l: 0.44, w: -0.54 },
      { l: 0.74, w: -0.32 },
      { l: 0.82, w: 0.04 },
      { l: 0.7, w: 0.42 },
      { l: 0.38, w: 0.56 },
      { l: 0.14, w: 0.38 },
      { l: -0.04, w: 0.04 },
      { l: -0.2, w: -0.02 },
    ].map((p) => pt(p.l, p.w));

    ctx.beginPath();
    hookPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x + 1.4, p.y + 2.4) : ctx.lineTo(p.x + 1.4, p.y + 2.4)));
    ctx.strokeStyle = 'rgba(4, 6, 12, 0.5)';
    ctx.lineWidth = 13.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.beginPath();
    hookPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = 'rgb(10, 12, 18)';
    ctx.lineWidth = 14.5;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 9.5;
    ctx.stroke();

    const dotCenter = pt(-0.6, -0.02);
    ctx.beginPath();
    ctx.arc(dotCenter.x + 1.4, dotCenter.y + 2.4, 6.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(4, 6, 12, 0.5)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(dotCenter.x, dotCenter.y, 7.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgb(10, 12, 18)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(dotCenter.x, dotCenter.y, 5.1, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    return;
  }

  const arrowPts = [
    { l: lCenter - 0.88 * scaleL, w: -0.34 * scaleW },
    { l: lCenter - 0.88 * scaleL, w: 0.34 * scaleW },
    { l: lCenter + 0.14 * scaleL, w: 0.34 * scaleW },
    { l: lCenter + 0.14 * scaleL, w: 0.94 * scaleW },
    { l: lCenter + 0.96 * scaleL, w: 0 },
    { l: lCenter + 0.14 * scaleL, w: -0.94 * scaleW },
    { l: lCenter + 0.14 * scaleL, w: -0.34 * scaleW },
  ].map((v) => proj(v.l, v.w, zIcon));

  tracePts(ctx, arrowPts.map((pt) => ({ x: pt.x + 1.2, y: pt.y + 2.2 })));
  ctx.fillStyle = 'rgba(10, 16, 28, 0.38)';
  ctx.fill();

  tracePts(ctx, arrowPts);
  ctx.strokeStyle = 'rgb(14, 20, 32)';
  ctx.lineWidth = 5.0;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

const parkedCache = new Map<string, HTMLCanvasElement>();
export function getParkedBusCanvas(color: VehicleColorKey, capacity = 16): HTMLCanvasElement {
  const tier = parkedBusTierForCapacity(capacity);
  const key = `pickup_v6_${color}_${tier}`;
  const existing = parkedCache.get(key);
  if (existing) return existing;

  const bmpW = 256;
  const bmpH = parkedBusHeightForCapacity(capacity);
  const [canvas, ctx] = createCanvas(bmpW, bmpH);
  const pal = paletteFor(color);

  const cx = bmpW * 0.5;
  const bodyLeft = 16;
  const bodyRight = bmpW - 16;

  // Front Hood & Cab stay INWARD (at TOP y = 8..160), Open Dala Cargo Bed faces OUTWARD (y = 174..bmpH-8)
  const hoodTop = 8;
  const hoodBottom = 70;
  const wsTop = 64;
  const wsBottom = 98;
  const cabRoofTop = 94;
  const cabRoofBottom = 152;
  const cabBackY = 160;
  const bedOuterTop = 174;
  const bedOuterBottom = bmpH - 8;

  // 1. Soft Pickup silhouette contact shadow
  ctx.save();
  ctx.filter = 'blur(6px)';
  ctx.fillStyle = 'rgba(8, 14, 28, 0.40)';
  roundRectPath(ctx, bodyLeft + 6, hoodTop + 14, bodyRight - 6, cabBackY + 4, 18);
  ctx.fill();
  roundRectPath(ctx, bodyLeft + 2, bedOuterTop + 4, bodyRight + 2, bedOuterBottom + 8, 12);
  ctx.fill();
  ctx.restore();

  // 2. Protruding Pickup 4x4 Tires (Front Hood + Rear Cargo Bed)
  const drawTirePair = (ty1: number, ty2: number, xOutL: number, xInL: number, xInR: number, xOutR: number) => {
    for (const [tx1, tx2] of [
      [xOutL, xInL],
      [xInR, xOutR],
    ]) {
      roundRectPath(ctx, tx1, ty1, tx2, ty2, 7);
      ctx.fillStyle = 'rgb(20, 24, 34)';
      ctx.fill();
      ctx.strokeStyle = 'rgb(8, 10, 16)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = 'rgb(44, 52, 68)';
      roundRectPath(ctx, tx1 + 2, ty1 + 10, tx2 - 2, ty2 - 10, 3);
      ctx.fill();
    }
  };
  const frontWheelTop = hoodTop + 14;
  const rearWheelBottom = bedOuterBottom - Math.min(72, (bedOuterBottom - bedOuterTop) * 0.22);
  const rearWheelTop = rearWheelBottom - 56;
  drawTirePair(frontWheelTop, frontWheelTop + 52, 5, 22, bmpW - 22, bmpW - 5);
  drawTirePair(rearWheelTop, rearWheelBottom, 3, 20, bmpW - 20, bmpW - 3);

  // 3. Cab-to-Bed Waist Pinch & Dark Chassis Gap (separates Front Cab from Rear Cargo Bed)
  roundRectPath(ctx, bodyLeft + 22, cabBackY - 8, bodyRight - 22, bedOuterTop + 8, 6);
  ctx.fillStyle = 'rgb(16, 20, 30)';
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 3;
  ctx.stroke();

  // 4. REAR OPEN CARGO BED ("DALA / ڈالا") — Boxy Truck Bed + Thin Side Rails + Rear Tailgate
  roundRectPath(ctx, bodyLeft, bedOuterTop, bodyRight, bedOuterBottom, 13);
  const bedShellGrad = safeLinearGrad(ctx, bodyLeft, bedOuterTop, bodyRight, bedOuterBottom);
  bedShellGrad.addColorStop(0, pal.roofBright);
  bedShellGrad.addColorStop(0.5, pal.roofMain);
  bedShellGrad.addColorStop(1, pal.sideShade);
  ctx.fillStyle = bedShellGrad;
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Flared rear wheel fenders on outer bed sides
  for (const [fx1, fx2] of [
    [bodyLeft - 5, bodyLeft + 7],
    [bodyRight - 7, bodyRight + 5],
  ]) {
    roundRectPath(ctx, fx1, rearWheelTop - 4, fx2, rearWheelBottom + 4, 5);
    ctx.fillStyle = pal.roofMain;
    ctx.fill();
    ctx.strokeStyle = pal.deepContour;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }

  // Rear Taillights & Tailgate Latch Strip (BOTTOM edge = rear of pickup)
  for (const [tx1, tx2] of [
    [bodyLeft + 10, bodyLeft + 44],
    [bodyRight - 44, bodyRight - 10],
  ]) {
    roundRectPath(ctx, tx1, bedOuterBottom - 12, tx2, bedOuterBottom - 3, 4);
    ctx.fillStyle = pal.taillightGlow;
    ctx.fill();
    ctx.strokeStyle = pal.deepContour;
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  roundRectPath(ctx, cx - 28, bedOuterBottom - 10, cx + 28, bedOuterBottom - 4, 3);
  ctx.fillStyle = 'rgb(28, 36, 52)';
  ctx.fill();

  // Top Bed Side-Rails highlight border + subtle silver tie-down rails
  roundRectPath(ctx, bodyLeft + 5, bedOuterTop + 4, bodyRight - 5, bedOuterBottom - 12, 9);
  ctx.strokeStyle = color === 'white' ? '#E2E8F0' : rgbStr(...lerpRgb(pal.rgbMain, pal.rgbBright, 0.62));
  ctx.lineWidth = 2.6;
  ctx.stroke();

  for (const railX of [bodyLeft + 7, bodyRight - 11]) {
    roundRectPath(ctx, railX, bedOuterTop + 16, railX + 4, bedOuterBottom - 24, 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fill();
  }

  // Deep 3D Recessed Open Cargo Floor inside the Pickup Dala
  const bedInnerLeft = 32;
  const bedInnerRight = bmpW - 32;
  const bedInnerTop = 186;
  const bedInnerBottom = bmpH - 26;
  const bedInnerW = bedInnerRight - bedInnerLeft;
  const bedInnerH = bedInnerBottom - bedInnerTop;

  roundRectPath(ctx, bedInnerLeft, bedInnerTop, bedInnerRight, bedInnerBottom, 8);
  const bedFloorGrad = safeLinearGrad(ctx, bedInnerLeft, bedInnerTop, bedInnerRight, bedInnerBottom);
  bedFloorGrad.addColorStop(0, rgbStr(...lerpRgb(pal.rgbMain, pal.rgbShade, 0.42)));
  bedFloorGrad.addColorStop(0.5, rgbStr(...lerpRgb(pal.rgbMain, pal.rgbShade, 0.28)));
  bedFloorGrad.addColorStop(1, rgbStr(...lerpRgb(pal.rgbShade, pal.rgbContour, 0.34)));
  ctx.fillStyle = bedFloorGrad;
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Inner 3D wall drop-shadows (authentic sunken truck cargo bed depth)
  ctx.save();
  roundRectPath(ctx, bedInnerLeft + 1.5, bedInnerTop + 1.5, bedInnerRight - 1.5, bedInnerBottom - 1.5, 7);
  ctx.clip();

  ctx.fillStyle = rgbStr(...lerpRgb(pal.rgbContour, [10, 14, 24], 0.48), 0.55);
  ctx.fillRect(bedInnerLeft, bedInnerTop, bedInnerW, 11);
  ctx.fillRect(bedInnerLeft, bedInnerTop, 8, bedInnerH);
  ctx.fillRect(bedInnerRight - 8, bedInnerTop, 8, bedInnerH);

  // Ribbed pickup bed-liner grooves
  ctx.strokeStyle = color === 'white' ? 'rgba(60,80,110,0.14)' : 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 3;
  for (let rx = bedInnerLeft + 18; rx < bedInnerRight - 12; rx += 18) {
    ctx.beginPath();
    ctx.moveTo(rx, bedInnerTop + 8);
    ctx.lineTo(rx, bedInnerBottom - 6);
    ctx.stroke();
  }
  ctx.restore();

  // 5. FRONT PICKUP CAB + MIRRORS + SCULPTED TAPERED HOOD AT TOP (INWARD INTO STAND!)
  // Big Pickup Wing Mirrors jutting cleanly out past the cab A-pillars
  const mirrorY = wsTop + 18;
  for (const [mx1, mx2, armX1, armX2] of [
    [2, 20, 16, 26],
    [bmpW - 20, bmpW - 2, bmpW - 26, bmpW - 16],
  ]) {
    roundRectPath(ctx, armX1, mirrorY + 7, armX2, mirrorY + 14, 2);
    ctx.fillStyle = pal.deepContour;
    ctx.fill();
    roundRectPath(ctx, mx1, mirrorY, mx2, mirrorY + 20, 6);
    ctx.fillStyle = pal.roofMain;
    ctx.fill();
    ctx.strokeStyle = pal.deepContour;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Sculpted Front Assembly Silhouette (Tapered Nose at TOP -> Flared Fenders -> Wide Cab Back)
  const lCab = bodyLeft + 2;
  const rCab = bodyRight - 2;
  const lNose = 38;
  const rNose = bmpW - 38;
  const yTop = hoodTop;
  const yFender = hoodBottom - 10;
  const yBot = cabBackY;

  ctx.beginPath();
  ctx.moveTo(lNose + 10, yTop);
  ctx.lineTo(rNose - 10, yTop);
  ctx.quadraticCurveTo(rNose + 4, yTop, rNose + 14, yTop + 6);
  ctx.quadraticCurveTo(rCab - 2, yTop + 18, rCab, yFender);
  ctx.lineTo(rCab, yBot - 14);
  ctx.quadraticCurveTo(rCab, yBot, rCab - 14, yBot);
  ctx.lineTo(lCab + 14, yBot);
  ctx.quadraticCurveTo(lCab, yBot, lCab, yBot - 14);
  ctx.lineTo(lCab, yFender);
  ctx.quadraticCurveTo(lCab + 2, yTop + 18, lNose - 14, yTop + 6);
  ctx.quadraticCurveTo(lNose - 4, yTop, lNose + 10, yTop);
  ctx.closePath();

  const frontGrad = safeLinearGrad(ctx, bodyLeft, hoodTop, bodyRight, cabBackY);
  frontGrad.addColorStop(0, pal.roofBright);
  frontGrad.addColorStop(0.55, pal.roofMain);
  frontGrad.addColorStop(1, pal.sideShade);
  ctx.fillStyle = frontGrad;
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 4.2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Rear Cab Back-Glass Slit (right next to the bed gap)
  roundRectPath(ctx, bodyLeft + 34, cabBackY - 12, bodyRight - 34, cabBackY - 3, 4);
  ctx.fillStyle = 'rgb(16, 28, 54)';
  ctx.fill();

  // Cab Side Door Windows
  ctx.fillStyle = 'rgb(18, 34, 66)';
  roundRectPath(ctx, bodyLeft + 5, wsBottom - 4, bodyLeft + 14, cabRoofBottom - 6, 4);
  ctx.fill();
  roundRectPath(ctx, bodyRight - 14, wsBottom - 4, bodyRight - 5, cabRoofBottom - 6, 4);
  ctx.fill();

  // Raised Cab Roof Panel
  roundRectPath(ctx, bodyLeft + 16, cabRoofTop, bodyRight - 16, cabRoofBottom - 6, 13);
  const cabRoofGrad = safeLinearGrad(ctx, bodyLeft + 16, cabRoofTop, bodyRight - 16, cabRoofBottom - 6);
  cabRoofGrad.addColorStop(0, pal.roofBright);
  cabRoofGrad.addColorStop(0.5, pal.roofMain);
  cabRoofGrad.addColorStop(1, pal.sideSun);
  ctx.fillStyle = cabRoofGrad;
  ctx.fill();
  ctx.strokeStyle = color === 'white' ? '#ffffff' : rgbStr(...lerpRgb(pal.rgbMain, pal.rgbBright, 0.68));
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Wide Curved Pickup Windshield
  roundRectPath(ctx, bodyLeft + 18, wsTop, bodyRight - 18, wsBottom, 12);
  const wsGrad = safeLinearGrad(ctx, bodyLeft + 18, wsTop, bodyRight - 18, wsBottom);
  wsGrad.addColorStop(0, 'rgb(48, 102, 174)');
  wsGrad.addColorStop(1, 'rgb(16, 32, 64)');
  ctx.fillStyle = wsGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgb(14, 22, 38)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Windshield glass reflection highlight
  ctx.beginPath();
  ctx.moveTo(bodyLeft + 38, wsTop + 20);
  ctx.lineTo(bodyLeft + 98, wsTop + 12);
  ctx.strokeStyle = 'rgba(205, 240, 255, 0.50)';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Sculpted Power-Dome Hood Ridges leading forward to tapered Pickup Grille at TOP
  ctx.beginPath();
  ctx.moveTo(54, hoodTop + 14);
  ctx.lineTo(bmpW - 54, hoodTop + 14);
  ctx.lineTo(bodyRight - 36, wsTop - 4);
  ctx.lineTo(bodyLeft + 36, wsTop - 4);
  ctx.closePath();
  const powerDomeGrad = safeLinearGrad(ctx, 54, hoodTop + 14, bmpW - 54, wsTop - 4);
  powerDomeGrad.addColorStop(0, pal.roofBright);
  powerDomeGrad.addColorStop(0.5, pal.roofMain);
  powerDomeGrad.addColorStop(1, pal.sideSun);
  ctx.fillStyle = powerDomeGrad;
  ctx.fill();
  ctx.strokeStyle = color === 'white' ? '#E2E8F0' : rgbStr(...lerpRgb(pal.rgbMain, pal.rgbBright, 0.55), 0.72);
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Bold Tapered Front Grille + Offroad Bumper Guard + Dual Headlights at TOP edge (pointing INWARD!)
  for (const [hlx1, hlx2] of [
    [40, 68],
    [bmpW - 68, bmpW - 40],
  ]) {
    roundRectPath(ctx, hlx1, hoodTop + 4, hlx2, hoodTop + 18, 5);
    ctx.fillStyle = 'rgb(255, 248, 196)';
    ctx.fill();
    ctx.strokeStyle = pal.deepContour;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Front Black/Chrome Pickup Grille & Bumper
  roundRectPath(ctx, cx - 50, hoodTop + 2, cx + 50, hoodTop + 15, 5);
  ctx.fillStyle = 'rgb(28, 36, 54)';
  ctx.fill();
  ctx.strokeStyle = 'rgb(12, 16, 26)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Chrome center bar on front grille
  roundRectPath(ctx, cx - 34, hoodTop + 6, cx + 34, hoodTop + 10, 2);
  ctx.fillStyle = 'rgb(208, 222, 240)';
  ctx.fill();

  parkedCache.set(key, canvas);
  return canvas;
}

const isoCache = new Map<string, HTMLCanvasElement>();
export function getIsoBusCanvas(color: VehicleColorKey, view: BusView): HTMLCanvasElement {
  const key = `pickup_v4_${color}_${view}`;
  const existing = isoCache.get(key);
  if (existing) return existing;

  const size = IsoProjection.SPRITE_SIZE_PX;
  const [canvas, ctx] = createCanvas(size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const pxPerCell = IsoProjection.PX_PER_CELL;

  const [fx, fy, rx, ry] =
    view === BusView.ISO_1
      ? [IsoProjection.UX, IsoProjection.UY, IsoProjection.VX, IsoProjection.VY]
      : view === BusView.ISO_2
      ? [IsoProjection.VX, IsoProjection.VY, -IsoProjection.UX, -IsoProjection.UY]
      : view === BusView.ISO_3
      ? [-IsoProjection.UX, -IsoProjection.UY, -IsoProjection.VX, -IsoProjection.VY]
      : [-IsoProjection.VX, -IsoProjection.VY, IsoProjection.UX, IsoProjection.UY];

  const proj = (l: number, w: number, z: number): Pt => ({
    x: cx + (l * fx + w * rx) * pxPerCell,
    y: cy + (l * fy + w * ry - (z - 0.16) * 0.9) * pxPerCell,
  });

  const pal = paletteFor(color);
  const halfL = 0.86;
  const halfW = 0.345;
  const cornerR = 0.088;
  const cabSplitL = 0.14; // Rear open bed: -0.86 .. +0.14, Front cab: +0.14 .. +0.86
  const cabRoofBackL = 0.14;
  const cabRoofFrontL = 0.52;
  const hoodFrontL = 0.86;
  const zBase = 0.06;
  const zMid = 0.19;
  const zBedWall = 0.33;
  const zBedFloor = 0.22;
  const zCabShoulder = 0.425;
  const zCabRoof = 0.485;
  const bedInnerL0 = -halfL + 0.075;
  const bedInnerL1 = cabSplitL - 0.04;
  const bedInnerW = halfW - 0.065;

  const perimeter = buildRoundedRectLoop(halfL, halfW, cornerR, 7);
  const n = perimeter.length;

  // 1. Soft isometric contact shadow
  ctx.save();
  ctx.filter = 'blur(7px)';
  tracePts(
    ctx,
    perimeter.map((p) => {
      const sp = proj(p.l * 1.06 + 0.02, p.w * 1.08 + 0.02, 0.0);
      return { x: sp.x, y: sp.y + 4 };
    })
  );
  ctx.fillStyle = 'rgba(10, 18, 34, 0.3)';
  ctx.fill();
  ctx.restore();

  // 2. Underbody shadow plate
  tracePts(ctx, perimeter.map((p) => proj(p.l * 0.94, p.w * 0.94, zBase - 0.01)));
  ctx.fillStyle = 'rgb(20, 26, 40)';
  ctx.fill();

  const sideFacesCam = ry > 0;
  const sideSign = sideFacesCam ? 1 : -1;
  const frontFacesCam = fy > 0;

  // Helper to render outer vertical skirt walls of a specified L-subrange
  const drawWallLoop = (filterSide: 'bed_far' | 'bed_near' | 'cab_all') => {
    for (let i = 0; i < n; i++) {
      const a = perimeter[i];
      const b = perimeter[(i + 1) % n];
      const midL = (a.l + b.l) * 0.5;
      const midW = (a.w + b.w) * 0.5;
      const inCab = midL >= cabSplitL;
      if (filterSide === 'cab_all' && !inCab) continue;
      if (filterSide !== 'cab_all' && inCab) continue;

      const outL = b.w - a.w;
      const outW = -(b.l - a.l);
      const outLen = Math.max(1e-4, Math.hypot(outL, outW));
      const nl = outL / outLen;
      const nw = outW / outLen;
      const screenNx = nl * fx + nw * rx;
      const screenNy = nl * fy + nw * ry;
      if (screenNy < -0.26) continue;

      if (filterSide === 'bed_far' && screenNy > 0.05) continue;
      if (filterSide === 'bed_near' && screenNy <= 0.05) continue;

      const sunDot = Math.max(-1, Math.min(1, -screenNx * 0.8 + screenNy * 0.15));
      const wallRgb = lerpRgb(pal.rgbShade, pal.rgbSun, (sunDot + 0.65) / 1.3);
      const lowerRgb = lerpRgb(wallRgb, pal.rgbContour, 0.25);
      const wallCol = rgbStr(...wallRgb);
      const lowerCol = rgbStr(...lowerRgb);

      // Cab steps smoothly from roof down onto sloped hood near +0.58..+0.86
      const zForL = (lVal: number) => {
        if (!inCab) return zBedWall;
        if (lVal <= cabRoofFrontL) return zCabRoof;
        const hoodT = Math.max(0, Math.min(1, (lVal - cabRoofFrontL) / (hoodFrontL - cabRoofFrontL)));
        return zCabRoof - hoodT * (zCabRoof - 0.305);
      };

      const zTopA = inCab ? Math.min(zCabShoulder, zForL(a.l)) : zBedWall;
      const zTopB = inCab ? Math.min(zCabShoulder, zForL(b.l)) : zBedWall;

      const p0Bot = proj(a.l * 0.96, a.w * 0.96, zBase);
      const p1Bot = proj(b.l * 0.96, b.w * 0.96, zBase);
      const p0Mid = proj(a.l, a.w, zMid);
      const p1Mid = proj(b.l, b.w, zMid);
      const p0Top = proj(a.l * 0.985, a.w * 0.985, zTopA);
      const p1Top = proj(b.l * 0.985, b.w * 0.985, zTopB);

      tracePts(ctx, [p0Bot, p1Bot, p1Mid, p0Mid]);
      let g = safeLinearGrad(ctx, p0Mid.x, p0Mid.y, p0Bot.x, p0Bot.y);
      g.addColorStop(0, wallCol);
      g.addColorStop(1, lowerCol);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = lowerCol;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      tracePts(ctx, [p0Mid, p1Mid, p1Top, p0Top]);
      g = safeLinearGrad(ctx, p0Top.x, p0Top.y, p0Mid.x, p0Mid.y);
      g.addColorStop(0, rgbStr(...lerpRgb(wallRgb, pal.rgbMain, 0.35)));
      g.addColorStop(1, wallCol);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = wallCol;
      ctx.stroke();

      if (screenNy > 0.08) {
        ctx.beginPath();
        ctx.moveTo(p0Bot.x, p0Bot.y);
        ctx.lineTo(p1Bot.x, p1Bot.y);
        ctx.strokeStyle = pal.deepContour;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      if (Math.abs(midW) > halfW * 0.72 || Math.abs(midL) > halfL * 0.75) {
        const tint = lerpRgb(wallRgb, pal.rgbBright, 0.32);
        ctx.beginPath();
        ctx.moveTo(p0Mid.x, p0Mid.y);
        ctx.lineTo(p1Mid.x, p1Mid.y);
        ctx.strokeStyle = rgbStr(...tint, 0.45);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  };

  // Helper to render Front Cab (with sloped hood, sloped windshield, cab roof, windows, grille & headlights)
  const drawCab = () => {
    drawWallLoop('cab_all');

    // Cab hood deck (+0.62 .. +0.86)
    const hoodPts = [
      proj(cabRoofFrontL + 0.1, -halfW * 0.92, 0.335),
      proj(cabRoofFrontL + 0.1, halfW * 0.92, 0.335),
      proj(hoodFrontL * 0.94, halfW * 0.85, 0.285),
      proj(hoodFrontL * 0.94, -halfW * 0.85, 0.285),
    ];
    tracePts(ctx, hoodPts);
    const hoodGrad = safeLinearGrad(ctx, hoodPts[0].x, hoodPts[0].y, hoodPts[2].x, hoodPts[2].y);
    hoodGrad.addColorStop(0, pal.roofBright);
    hoodGrad.addColorStop(1, pal.roofMain);
    ctx.fillStyle = hoodGrad;
    ctx.fill();
    ctx.strokeStyle = rgbStr(...lerpRgb(pal.rgbMain, pal.rgbBright, 0.5));
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Sloped front windshield (+0.48..+0.64)
    const wHalf = halfW * 0.79;
    tracePts(ctx, [
      proj(cabRoofFrontL + 0.11, -wHalf * 0.94, 0.335),
      proj(cabRoofFrontL + 0.11, wHalf * 0.94, 0.335),
      proj(cabRoofFrontL - 0.02, wHalf * 0.86, zCabRoof - 0.012),
      proj(cabRoofFrontL - 0.02, -wHalf * 0.86, zCabRoof - 0.012),
    ]);
    const wsTop = proj(cabRoofFrontL, 0, zCabRoof);
    const wsBot = proj(cabRoofFrontL + 0.11, 0, 0.335);
    const wsGrad = safeLinearGrad(ctx, wsTop.x - 14, wsTop.y, wsBot.x + 14, wsBot.y);
    wsGrad.addColorStop(0, 'rgb(16, 28, 54)');
    wsGrad.addColorStop(1, 'rgb(34, 72, 124)');
    ctx.fillStyle = wsGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgb(14, 22, 38)';
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Windshield reflection
    const r1 = proj(cabRoofFrontL + 0.01, -wHalf * 0.42, zCabRoof - 0.03);
    const r2 = proj(cabRoofFrontL + 0.09, -wHalf * 0.12, 0.355);
    ctx.beginPath();
    ctx.moveTo(r1.x, r1.y);
    ctx.lineTo(r2.x, r2.y);
    ctx.strokeStyle = 'rgba(185, 232, 255, 0.38)';
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Cab Roof Top Deck
    const cabRoofPts = [
      proj(cabRoofBackL + 0.02, -halfW * 0.88, zCabRoof),
      proj(cabRoofFrontL - 0.02, -halfW * 0.88, zCabRoof),
      proj(cabRoofFrontL - 0.02, halfW * 0.88, zCabRoof),
      proj(cabRoofBackL + 0.02, halfW * 0.88, zCabRoof),
    ];
    tracePts(ctx, cabRoofPts);
    const rGrad = safeLinearGrad(ctx, cabRoofPts[0].x, cabRoofPts[0].y, cabRoofPts[2].x, cabRoofPts[2].y);
    rGrad.addColorStop(0, pal.roofBright);
    rGrad.addColorStop(0.5, pal.roofMain);
    rGrad.addColorStop(1, rgbStr(...lerpRgb(pal.rgbMain, pal.rgbSun, 0.35)));
    ctx.fillStyle = rGrad;
    ctx.fill();
    ctx.strokeStyle = color === 'white' ? '#ffffff' : rgbStr(...lerpRgb(pal.rgbMain, pal.rgbBright, 0.62));
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Side cab window
    drawSideGlassWindow(ctx, cabRoofBackL + 0.06, cabRoofFrontL - 0.02, sideSign * (halfW - 0.002), 0.31, 0.455, proj);

    // Rear cab back window when viewed from behind
    if (!frontFacesCam) {
      tracePts(ctx, [
        proj(cabRoofBackL - 0.004, -halfW * 0.64, 0.345),
        proj(cabRoofBackL - 0.004, halfW * 0.64, 0.345),
        proj(cabRoofBackL - 0.004, halfW * 0.58, 0.445),
        proj(cabRoofBackL - 0.004, -halfW * 0.58, 0.445),
      ]);
      ctx.fillStyle = 'rgb(20, 34, 62)';
      ctx.fill();
      ctx.strokeStyle = 'rgb(14, 22, 38)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      // Front Grille + Headlights
      tracePts(ctx, [
        proj(halfL * 1.004, -0.115, 0.12),
        proj(halfL * 1.004, 0.115, 0.12),
        proj(halfL * 1.004, 0.105, 0.185),
        proj(halfL * 1.004, -0.105, 0.185),
      ]);
      ctx.fillStyle = rgbStr(...lerpRgb(pal.rgbContour, [28, 36, 52], 0.72));
      ctx.fill();
      for (const sW of [-1, 1]) {
        const hw = sW * halfW * 0.64;
        const pts: Pt[] = [];
        for (let i = 0; i < 12; i++) {
          const t = (2 * Math.PI * i) / 12;
          pts.push(proj(halfL * 0.996, hw + 0.056 * Math.cos(t), 0.16 + 0.036 * Math.sin(t)));
        }
        tracePts(ctx, pts);
        ctx.fillStyle = 'rgb(255, 244, 184)';
        ctx.fill();
        ctx.strokeStyle = pal.deepContour;
        ctx.lineWidth = 1.9;
        ctx.stroke();
      }
    }

    // Side Mirror
    if (frontFacesCam) {
      const ml = 0.55;
      const mw = sideSign * (halfW + 0.044);
      const mz = 0.345;
      const armA = proj(ml - 0.02, mw * 0.88, mz - 0.02);
      const armB = proj(ml, mw, mz);
      ctx.beginPath();
      ctx.moveTo(armA.x, armA.y);
      ctx.lineTo(armB.x, armB.y);
      ctx.strokeStyle = pal.deepContour;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      tracePts(ctx, [
        proj(ml - 0.04, mw - 0.026, mz - 0.05),
        proj(ml + 0.04, mw + 0.026, mz - 0.05),
        proj(ml + 0.04, mw + 0.026, mz + 0.045),
        proj(ml - 0.04, mw - 0.026, mz + 0.045),
      ]);
      ctx.fillStyle = pal.roofMain;
      ctx.fill();
      ctx.strokeStyle = pal.deepContour;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  };

  // Helper to draw Open Cargo Bed interior + arrow + top rail edges
  const drawCargoBed = () => {
    drawWallLoop('bed_far');

    // Inner vertical wall of far bed rail so the bed looks 3D recessed
    const farSideW = -sideSign * bedInnerW;
    tracePts(ctx, [
      proj(bedInnerL0, farSideW, zBedFloor),
      proj(bedInnerL1, farSideW, zBedFloor),
      proj(bedInnerL1, farSideW, zBedWall),
      proj(bedInnerL0, farSideW, zBedWall),
    ]);
    ctx.fillStyle = pal.sideShade;
    ctx.fill();

    // Inner rear tailgate wall if frontFacesCam, or front bed bulkhead if !frontFacesCam
    if (frontFacesCam) {
      tracePts(ctx, [
        proj(bedInnerL0, -bedInnerW, zBedFloor),
        proj(bedInnerL0, bedInnerW, zBedFloor),
        proj(bedInnerL0, bedInnerW, zBedWall),
        proj(bedInnerL0, -bedInnerW, zBedWall),
      ]);
      ctx.fillStyle = pal.sideShade;
      ctx.fill();
    } else {
      tracePts(ctx, [
        proj(bedInnerL1, -bedInnerW, zBedFloor),
        proj(bedInnerL1, bedInnerW, zBedFloor),
        proj(bedInnerL1, bedInnerW, zBedWall),
        proj(bedInnerL1, -bedInnerW, zBedWall),
      ]);
      ctx.fillStyle = pal.sideShade;
      ctx.fill();
    }

    // Recessed Cargo Bed Floor — vivid matching car color (NOT dark gray/black!)
    const bedFloorPts = [
      proj(bedInnerL0, -bedInnerW, zBedFloor),
      proj(bedInnerL1, -bedInnerW, zBedFloor),
      proj(bedInnerL1, bedInnerW, zBedFloor),
      proj(bedInnerL0, bedInnerW, zBedFloor),
    ];
    tracePts(ctx, bedFloorPts);
    const bfGrad = safeLinearGrad(ctx, bedFloorPts[0].x, bedFloorPts[0].y, bedFloorPts[2].x, bedFloorPts[2].y);
    bfGrad.addColorStop(0, rgbStr(...lerpRgb(pal.rgbMain, pal.rgbShade, 0.32)));
    bfGrad.addColorStop(1, rgbStr(...lerpRgb(pal.rgbShade, pal.rgbContour, 0.26)));
    ctx.fillStyle = bfGrad;
    ctx.fill();

    // Subtle cargo floor ribs
    ctx.strokeStyle = color === 'white' ? 'rgba(60,80,110,0.12)' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.6;
    for (let rw = -0.18; rw <= 0.18; rw += 0.09) {
      const ra = proj(bedInnerL0 + 0.04, rw, zBedFloor + 0.002);
      const rb = proj(bedInnerL1 - 0.04, rw, zBedFloor + 0.002);
      ctx.beginPath();
      ctx.moveTo(ra.x, ra.y);
      ctx.lineTo(rb.x, rb.y);
      ctx.stroke();
    }

    // Crisp White Directional Arrow painted in the open pickup bed
    drawBedArrowOrGlyph(ctx, proj, (bedInnerL0 + bedInnerL1) * 0.5 - 0.02, 0.36, 0.19, zBedFloor + 0.012, false, false, 1);

    // Near outer bed wall + painted bed top rail cap
    drawWallLoop('bed_near');

    // Bed Rail Top Rim (Left, Right, Tailgate)
    const railInner = bedInnerW;
    const railOuter = halfW * 0.985;
    for (const sW of [-1, 1]) {
      tracePts(ctx, [
        proj(-halfL * 0.96, sW * railInner, zBedWall),
        proj(cabSplitL, sW * railInner, zBedWall),
        proj(cabSplitL, sW * railOuter, zBedWall),
        proj(-halfL * 0.96, sW * railOuter, zBedWall),
      ]);
      ctx.fillStyle = sW === sideSign ? pal.roofBright : pal.roofMain;
      ctx.fill();
      ctx.strokeStyle = pal.deepContour;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    // Tailgate top rim
    tracePts(ctx, [
      proj(-halfL * 0.975, -railOuter, zBedWall),
      proj(bedInnerL0, -railInner, zBedWall),
      proj(bedInnerL0, railInner, zBedWall),
      proj(-halfL * 0.975, railOuter, zBedWall),
    ]);
    ctx.fillStyle = pal.roofMain;
    ctx.fill();
    ctx.strokeStyle = pal.deepContour;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (!frontFacesCam) {
      for (const sW of [-1, 1]) {
        const tw = sW * halfW * 0.66;
        tracePts(ctx, [
          proj(-halfL * 0.996, tw - 0.052, 0.125),
          proj(-halfL * 0.996, tw + 0.052, 0.125),
          proj(-halfL * 0.996, tw + 0.046, 0.19),
          proj(-halfL * 0.996, tw - 0.046, 0.19),
        ]);
        ctx.fillStyle = pal.taillightGlow;
        ctx.fill();
        ctx.strokeStyle = pal.deepContour;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    }
  };

  // True 3D Depth Order: Whichever section is farther from the camera renders first!
  if (frontFacesCam) {
    // Cab (+L) is closer to camera than Bed (-L): Bed first -> Cab -> Wheels
    drawCargoBed();
    drawCab();
  } else {
    // Bed (-L) is closer to camera than Cab (+L): Cab first -> Bed -> Wheels
    drawCab();
    drawCargoBed();
  }

  for (const wl of [-0.52, 0.54]) {
    drawWheel(ctx, wl, sideSign * (halfW + 0.006), fx, fy, pxPerCell, proj, false);
  }

  isoCache.set(key, canvas);
  return canvas;
}

const orthoCache = new Map<string, HTMLCanvasElement>();
export function getOrthoBusCanvas(
  color: VehicleColorKey,
  angleDeg: number,
  lengthInCells: number,
  widthInCells = 0.84,
  isMystery = false,
  uprightMysteryGlyph = true,
  isRotate = false
): HTMLCanvasElement {
  const normAngle = ((angleDeg % 360) + 360) % 360;
  const qAngle = (Math.round(normAngle / 15) * 15) % 360;
  const qLen = Math.round(lengthInCells * 100);
  const qWid = Math.round(widthInCells * 100);
  const colorKey = isMystery && isRotate
    ? 'MYSTERY_ROT'
    : isMystery
    ? uprightMysteryGlyph
      ? 'MYSTERY_UP'
      : 'MYSTERY_LOCAL'
    : isRotate
    ? `${color}_ROT`
    : color;
  const key = `pickup_v4_${colorKey}_${qAngle}_${qLen}_${qWid}`;
  const existing = orthoCache.get(key);
  if (existing) return existing;

  const size = OrthoProjection.SPRITE_SIZE_PX;
  const [canvas, ctx] = createCanvas(size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const pxPerCell = OrthoProjection.PX_PER_CELL;
  const rad = (qAngle * Math.PI) / 180;
  const fx = Math.cos(rad);
  const fy = Math.sin(rad);
  const rx = -fy;
  const ry = fx;

  const proj = (l: number, w: number, z: number): Pt => ({
    x: cx + (l * fx + w * rx) * pxPerCell,
    y: cy + (l * fy + w * ry) * 0.94 * pxPerCell - (z - 0.22) * 0.45 * pxPerCell,
  });

  const pal = isMystery ? orthoMysteryPalette() : paletteFor(color);
  const halfL = Math.max(0.45, Math.min(1.15, (qLen / 100) * 0.47));
  const halfW = Math.max(0.32, Math.min(0.52, (qWid / 100) * 0.46));
  const cornerR = Math.max(0.11, Math.min(0.16, halfW * 0.34));
  // Proportional front Cab length (~0.48 cells) so Small(16), Medium(24), Large(40) keep natural cabs while open bed grows!
  const cabLen = Math.min(halfL * 0.9, 0.5);
  const cabSplitL = halfL - cabLen;
  const cabRoofFrontL = halfL - 0.19;
  const zBase = 0.055;
  const zMid = 0.19;
  const zBedWall = 0.385;
  const zBedFloor = 0.265;
  const zCabShoulder = 0.48;
  const zCabRoof = 0.58;
  const bedInnerL0 = -halfL + 0.075;
  const bedInnerL1 = cabSplitL - 0.035;
  const bedInnerW = halfW - 0.07;

  const perimeter = buildRoundedRectLoop(halfL, halfW, cornerR, 7);
  const n = perimeter.length;

  // 1. Contact shadow
  ctx.save();
  ctx.filter = 'blur(6px)';
  tracePts(
    ctx,
    perimeter.map((p) => {
      const sp = proj(p.l * 1.04, p.w * 1.04, 0.0);
      return { x: sp.x, y: sp.y + 4 };
    })
  );
  ctx.fillStyle = 'rgba(10, 16, 30, 0.34)';
  ctx.fill();
  ctx.restore();

  // 2. Underbody shadow plate
  tracePts(ctx, perimeter.map((p) => proj(p.l * 0.94, p.w * 0.94, zBase - 0.008)));
  ctx.fillStyle = 'rgb(20, 25, 38)';
  ctx.fill();

  const sideFacesCam = ry >= 0;
  const sideSign = sideFacesCam ? 1 : -1;
  const frontFacesCam = fy > 0.18;
  const rearFacesCam = fy < -0.18;

  // 3. Outer body walls & bevels
  const drawWallSection = (isCabPart: boolean, sideFilter: 'far' | 'near' | 'all') => {
    for (let i = 0; i < n; i++) {
      const a = perimeter[i];
      const b = perimeter[(i + 1) % n];
      const midL = (a.l + b.l) * 0.5;
      const inCab = midL >= cabSplitL;
      if (isCabPart !== inCab) continue;

      const outL = b.w - a.w;
      const outW = -(b.l - a.l);
      const outLen = Math.max(1e-4, Math.hypot(outL, outW));
      const nl = outL / outLen;
      const nw = outW / outLen;
      const screenNx = nl * fx + nw * rx;
      const screenNy = nl * fy + nw * ry;
      if (screenNy < -0.22) continue;

      if (sideFilter === 'far' && screenNy > 0.06) continue;
      if (sideFilter === 'near' && screenNy <= 0.06) continue;

      const sunDot = Math.max(-1, Math.min(1, -screenNx * 0.45 + screenNy * 0.25));
      const wallRgb = lerpRgb(pal.rgbShade, pal.rgbSun, (sunDot + 0.65) / 1.35);
      const lowerRgb = lerpRgb(wallRgb, pal.rgbContour, 0.22);
      const wallCol = rgbStr(...wallRgb);
      const lowerCol = rgbStr(...lowerRgb);

      const zTopForL = (lv: number) => {
        if (!inCab) return zBedWall;
        if (lv <= cabRoofFrontL) return zCabShoulder;
        const hoodT = Math.max(0, Math.min(1, (lv - cabRoofFrontL) / (halfL - cabRoofFrontL)));
        return zCabShoulder - hoodT * (zCabShoulder - 0.35);
      };

      const p0Bot = proj(a.l * 0.96, a.w * 0.96, zBase);
      const p1Bot = proj(b.l * 0.96, b.w * 0.96, zBase);
      const p0Mid = proj(a.l, a.w, zMid);
      const p1Mid = proj(b.l, b.w, zMid);
      const p0Top = proj(a.l * 0.978, a.w * 0.978, zTopForL(a.l));
      const p1Top = proj(b.l * 0.978, b.w * 0.978, zTopForL(b.l));

      tracePts(ctx, [p0Bot, p1Bot, p1Mid, p0Mid]);
      let g = safeLinearGrad(ctx, p0Mid.x, p0Mid.y, p0Bot.x, p0Bot.y);
      g.addColorStop(0, wallCol);
      g.addColorStop(1, lowerCol);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = lowerCol;
      ctx.lineWidth = 1.85;
      ctx.stroke();

      tracePts(ctx, [p0Mid, p1Mid, p1Top, p0Top]);
      g = safeLinearGrad(ctx, p0Top.x, p0Top.y, p0Mid.x, p0Mid.y);
      g.addColorStop(0, rgbStr(...lerpRgb(wallRgb, pal.rgbMain, 0.35)));
      g.addColorStop(1, wallCol);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = wallCol;
      ctx.stroke();

      if (screenNy > 0.08) {
        ctx.beginPath();
        ctx.moveTo(p0Bot.x, p0Bot.y);
        ctx.lineTo(p1Bot.x, p1Bot.y);
        ctx.strokeStyle = pal.deepContour;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
  };

  const drawOrthoBed = () => {
    drawWallSection(false, 'far');

    // Recessed Open Cargo Bed Floor — exact car color (mystery keeps dark charcoal)
    const floorPts = [
      proj(bedInnerL0, -bedInnerW, zBedFloor),
      proj(bedInnerL1, -bedInnerW, zBedFloor),
      proj(bedInnerL1, bedInnerW, zBedFloor),
      proj(bedInnerL0, bedInnerW, zBedFloor),
    ];
    tracePts(ctx, floorPts);
    const bfGrad = safeLinearGrad(ctx, floorPts[0].x, floorPts[0].y, floorPts[2].x, floorPts[2].y);
    if (isMystery) {
      bfGrad.addColorStop(0, rgbStr(...lerpRgb(pal.rgbContour, [32, 38, 52], 0.55)));
      bfGrad.addColorStop(1, rgbStr(...lerpRgb(pal.rgbContour, [18, 22, 32], 0.65)));
    } else {
      bfGrad.addColorStop(0, rgbStr(...lerpRgb(pal.rgbMain, pal.rgbShade, 0.32)));
      bfGrad.addColorStop(1, rgbStr(...lerpRgb(pal.rgbShade, pal.rgbContour, 0.26)));
    }
    ctx.fillStyle = bfGrad;
    ctx.fill();

    // Ribbed metallic cargo floor lines
    ctx.strokeStyle = color === 'white' && !isMystery ? 'rgba(60,80,110,0.12)' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    for (let rw = -bedInnerW * 0.65; rw <= bedInnerW * 0.65; rw += bedInnerW * 0.32) {
      const ra = proj(bedInnerL0 + 0.04, rw, zBedFloor + 0.002);
      const rb = proj(bedInnerL1 - 0.04, rw, zBedFloor + 0.002);
      ctx.beginPath();
      ctx.moveTo(ra.x, ra.y);
      ctx.lineTo(rb.x, rb.y);
      ctx.stroke();
    }

    drawWallSection(false, 'near');

    // Top painted bed side-rails & rear tailgate rail
    const railOuter = halfW * 0.96;
    for (const sW of [-1, 1]) {
      tracePts(ctx, [
        proj(-halfL * 0.95, sW * bedInnerW, zBedWall),
        proj(cabSplitL, sW * bedInnerW, zBedWall),
        proj(cabSplitL, sW * railOuter, zBedWall),
        proj(-halfL * 0.95, sW * railOuter, zBedWall),
      ]);
      ctx.fillStyle = pal.roofMain;
      ctx.fill();
      ctx.strokeStyle = color === 'white' ? '#ffffff' : rgbStr(...lerpRgb(pal.rgbMain, pal.rgbBright, 0.58));
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    tracePts(ctx, [
      proj(-halfL * 0.96, -railOuter, zBedWall),
      proj(bedInnerL0, -bedInnerW, zBedWall),
      proj(bedInnerL0, bedInnerW, zBedWall),
      proj(-halfL * 0.96, railOuter, zBedWall),
    ]);
    ctx.fillStyle = pal.roofMain;
    ctx.fill();
    ctx.stroke();

    if (rearFacesCam) {
      for (const sW of [-1, 1]) {
        const tw = sW * halfW * 0.64;
        tracePts(ctx, [
          proj(-halfL * 0.992, tw - 0.056, 0.135),
          proj(-halfL * 0.992, tw + 0.056, 0.135),
          proj(-halfL * 0.992, tw + 0.05, 0.2),
          proj(-halfL * 0.992, tw - 0.05, 0.2),
        ]);
        ctx.fillStyle = pal.taillightGlow;
        ctx.fill();
        ctx.strokeStyle = pal.deepContour;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Crisp White Arrow / Rotate / Mystery Glyph in the open bed
    const bedCenterL = (bedInnerL0 + bedInnerL1) * 0.5;
    const bedSpanL = Math.max(0.45, bedInnerL1 - bedInnerL0);
    const arrowScaleL = Math.min(0.4, bedSpanL * 0.44);
    const arrowScaleW = Math.min(0.24, bedInnerW * 0.72);
    const flip = uprightMysteryGlyph && (fx < -0.02 || (Math.abs(fx) <= 0.02 && fy > 0)) ? -1 : 1;
    drawBedArrowOrGlyph(ctx, proj, bedCenterL, arrowScaleL, arrowScaleW, zBedFloor + 0.014, isMystery, isRotate, flip);
  };

  const drawOrthoCab = () => {
    drawWallSection(true, 'all');

    // Front Hood deck
    const hoodPts = [
      proj(cabRoofFrontL + 0.04, -halfW * 0.9, 0.37),
      proj(cabRoofFrontL + 0.04, halfW * 0.9, 0.37),
      proj(halfL * 0.93, halfW * 0.84, 0.34),
      proj(halfL * 0.93, -halfW * 0.84, 0.34),
    ];
    tracePts(ctx, hoodPts);
    const hGrad = safeLinearGrad(ctx, hoodPts[0].x, hoodPts[0].y, hoodPts[2].x, hoodPts[2].y);
    hGrad.addColorStop(0, pal.roofBright);
    hGrad.addColorStop(1, pal.roofMain);
    ctx.fillStyle = hGrad;
    ctx.fill();
    ctx.strokeStyle = rgbStr(...lerpRgb(pal.rgbMain, pal.rgbBright, 0.55));
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Front Windshield
    const wHalf = halfW * 0.78;
    tracePts(ctx, [
      proj(cabRoofFrontL + 0.07, -wHalf * 0.92, 0.37),
      proj(cabRoofFrontL + 0.07, wHalf * 0.92, 0.37),
      proj(cabRoofFrontL - 0.04, wHalf * 0.84, zCabRoof - 0.01),
      proj(cabRoofFrontL - 0.04, -wHalf * 0.84, zCabRoof - 0.01),
    ]);
    const wsGrad = safeLinearGrad(
      ctx,
      proj(cabRoofFrontL, 0, zCabRoof).x,
      proj(cabRoofFrontL, 0, zCabRoof).y,
      proj(cabRoofFrontL + 0.07, 0, 0.37).x,
      proj(cabRoofFrontL + 0.07, 0, 0.37).y
    );
    wsGrad.addColorStop(0, 'rgb(20, 36, 66)');
    wsGrad.addColorStop(1, 'rgb(42, 84, 144)');
    ctx.fillStyle = wsGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgb(14, 22, 38)';
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // Cab Roof Deck
    const cabRoofPts = [
      proj(cabSplitL + 0.02, -halfW * 0.855, zCabRoof),
      proj(cabRoofFrontL - 0.04, -halfW * 0.855, zCabRoof),
      proj(cabRoofFrontL - 0.04, halfW * 0.855, zCabRoof),
      proj(cabSplitL + 0.02, halfW * 0.855, zCabRoof),
    ];
    tracePts(ctx, cabRoofPts);
    const crGrad = safeLinearGrad(ctx, cabRoofPts[0].x, cabRoofPts[0].y, cabRoofPts[2].x, cabRoofPts[2].y);
    crGrad.addColorStop(0, pal.roofBright);
    crGrad.addColorStop(0.45, pal.roofMain);
    crGrad.addColorStop(1, rgbStr(...lerpRgb(pal.rgbMain, pal.rgbSun, 0.35)));
    ctx.fillStyle = crGrad;
    ctx.fill();
    ctx.strokeStyle = isMystery
      ? rgbStr(...lerpRgb(pal.rgbBright, [255, 255, 255], 0.2))
      : color === 'white'
      ? '#ffffff'
      : rgbStr(...lerpRgb(pal.rgbMain, pal.rgbBright, 0.62));
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // Side cab glass
    if (Math.abs(ry) > 0.2) {
      drawSideGlassWindow(ctx, cabSplitL + 0.05, cabRoofFrontL - 0.02, sideSign * (halfW - 0.002), 0.32, 0.49, proj);
    }

    // Rear cab back window when facing away
    if (!frontFacesCam) {
      tracePts(ctx, [
        proj(cabSplitL - 0.005, -halfW * 0.6, 0.4),
        proj(cabSplitL - 0.005, halfW * 0.6, 0.4),
        proj(cabSplitL - 0.005, halfW * 0.56, 0.53),
        proj(cabSplitL - 0.005, -halfW * 0.56, 0.53),
      ]);
      ctx.fillStyle = 'rgb(22, 38, 68)';
      ctx.fill();
      ctx.strokeStyle = 'rgb(14, 22, 38)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      for (const sW of [-1, 1]) {
        const hw = sW * halfW * 0.62;
        const pts: Pt[] = [];
        for (let i = 0; i < 12; i++) {
          const t = (2 * Math.PI * i) / 12;
          pts.push(proj(halfL * 0.992, hw + 0.056 * Math.cos(t), 0.165 + 0.036 * Math.sin(t)));
        }
        tracePts(ctx, pts);
        ctx.fillStyle = 'rgb(255, 244, 184)';
        ctx.fill();
        ctx.strokeStyle = pal.deepContour;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  };

  if (frontFacesCam) {
    drawOrthoBed();
    drawOrthoCab();
  } else {
    drawOrthoCab();
    drawOrthoBed();
  }

  if (Math.abs(ry) > 0.2) {
    const wheelOffsetL = Math.max(0.28, Math.min(0.6, halfL * 0.58));
    for (const wl of [-wheelOffsetL, wheelOffsetL]) {
      drawWheel(ctx, wl, sideSign * (halfW - 0.014), fx, fy, pxPerCell, proj, true);
    }
  }

  orthoCache.set(key, canvas);
  return canvas;
}

// ---------- 3D GLB-style Solid Single-Color Soda Bottles (no white label or mismatched cap) ----------

export function getBottleSpriteCanvas(color: VehicleColorKey): HTMLCanvasElement {
  return bake3dBottleSprite(color);
}

export function getBottleTopCanvas(color: VehicleColorKey): HTMLCanvasElement {
  return bake3dBottleTopSprite(color);
}

// ---------- Home Screen Blue Pickup Dala side-profile canvas ----------
let homeBluePickupCache: HTMLCanvasElement | null = null;
export function getHomeBluePickupCanvas(): HTMLCanvasElement {
  if (homeBluePickupCache) return homeBluePickupCache;
  const w = 640;
  const h = 340;
  const [canvas, ctx] = createCanvas(w, h);
  const pal = paletteFor('blue');

  // Facing LEFT cleanly on the home street (front headlights at left, open pickup bed at right!)
  // Rear Open Bed Box (right half: x = 252 .. 604)
  roundRectPath(ctx, 250, 128, 602, 248, 22);
  const bedSideGrad = safeLinearGrad(ctx, 250, 128, 250, 248);
  bedSideGrad.addColorStop(0, pal.roofBright);
  bedSideGrad.addColorStop(0.45, pal.roofMain);
  bedSideGrad.addColorStop(1, pal.sideShade);
  ctx.fillStyle = bedSideGrad;
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 6;
  ctx.stroke();

  // Inner dark open-bed rim visible at top of pickup bed (x = 262 .. 592, y = 112 .. 134)
  ctx.fillStyle = 'rgb(24, 34, 54)';
  roundRectPath(ctx, 260, 114, 592, 136, 10);
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Bright top rail highlight on cargo bed
  ctx.fillStyle = pal.roofBright;
  roundRectPath(ctx, 252, 125, 600, 138, 7);
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Chrome rear bumper & taillight
  roundRectPath(ctx, 594, 152, 610, 194, 6);
  ctx.fillStyle = pal.taillightGlow;
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 4;
  ctx.stroke();

  roundRectPath(ctx, 586, 224, 622, 248, 10);
  ctx.fillStyle = '#CBD5E1';
  ctx.fill();
  ctx.stroke();

  // Front Cab & Hood (left half: x = 36 .. 258)
  ctx.beginPath();
  ctx.moveTo(42, 244);
  ctx.lineTo(38, 168);
  ctx.quadraticCurveTo(42, 134, 104, 126);
  ctx.lineTo(138, 64);
  ctx.quadraticCurveTo(148, 48, 174, 48);
  ctx.lineTo(246, 48);
  ctx.quadraticCurveTo(260, 48, 260, 68);
  ctx.lineTo(260, 248);
  ctx.closePath();
  const cabGrad = safeLinearGrad(ctx, 40, 48, 40, 248);
  cabGrad.addColorStop(0, pal.roofBright);
  cabGrad.addColorStop(0.5, pal.roofMain);
  cabGrad.addColorStop(1, pal.sideShade);
  ctx.fillStyle = cabGrad;
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Cab side window + windshield edge
  ctx.beginPath();
  ctx.moveTo(126, 124);
  ctx.lineTo(152, 70);
  ctx.quadraticCurveTo(156, 62, 170, 62);
  ctx.lineTo(234, 62);
  ctx.quadraticCurveTo(244, 62, 244, 74);
  ctx.lineTo(244, 124);
  ctx.closePath();
  const winGrad = safeLinearGrad(ctx, 130, 62, 240, 124);
  winGrad.addColorStop(0, 'rgb(20, 42, 82)');
  winGrad.addColorStop(1, 'rgb(44, 96, 166)');
  ctx.fillStyle = winGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgb(14, 22, 38)';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Window sky reflection
  ctx.strokeStyle = 'rgba(195,235,255,0.45)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(162, 74);
  ctx.lineTo(146, 112);
  ctx.stroke();

  // Door line + chrome door handle
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(124, 134);
  ctx.lineTo(124, 232);
  ctx.stroke();
  roundRectPath(ctx, 208, 146, 234, 158, 5);
  ctx.fillStyle = '#E2E8F0';
  ctx.fill();
  ctx.stroke();

  // Front Headlight + Front Bumper
  roundRectPath(ctx, 36, 154, 62, 184, 8);
  ctx.fillStyle = 'rgb(255, 246, 188)';
  ctx.fill();
  ctx.strokeStyle = pal.deepContour;
  ctx.lineWidth = 4;
  ctx.stroke();

  roundRectPath(ctx, 22, 222, 64, 248, 10);
  ctx.fillStyle = '#CBD5E1';
  ctx.fill();
  ctx.stroke();

  // Side mirror
  roundRectPath(ctx, 126, 106, 152, 130, 7);
  ctx.fillStyle = pal.roofMain;
  ctx.fill();
  ctx.stroke();

  // Crisp glossy highlight strip along body shoulder
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(64, 142);
  ctx.lineTo(582, 142);
  ctx.stroke();

  // Two rugged Pickup Tires + Alloy Rims
  for (const wx of [126, 476]) {
    const wy = 252;
    // Wheel well arch
    ctx.fillStyle = 'rgb(16, 20, 32)';
    ctx.beginPath();
    ctx.arc(wx, wy, 56, Math.PI, 0);
    ctx.closePath();
    ctx.fill();

    // Tire
    const tireG = ctx.createRadialGradient(wx - 8, wy - 10, 6, wx, wy, 48);
    tireG.addColorStop(0, 'rgb(64, 74, 96)');
    tireG.addColorStop(1, 'rgb(20, 24, 34)');
    ctx.fillStyle = tireG;
    ctx.beginPath();
    ctx.arc(wx, wy, 47, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgb(10, 14, 22)';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Alloy rim
    const rimG = safeLinearGrad(ctx, wx - 24, wy - 24, wx + 24, wy + 24);
    rimG.addColorStop(0, '#F1F5F9');
    rimG.addColorStop(1, '#64748B');
    ctx.fillStyle = rimG;
    ctx.beginPath();
    ctx.arc(wx, wy, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgb(30, 41, 59)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Center hubcap
    ctx.fillStyle = pal.roofMain;
    ctx.beginPath();
    ctx.arc(wx, wy, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  homeBluePickupCache = canvas;
  return canvas;
}

const imageCache = new Map<string, HTMLImageElement>();
const imagePromises = new Map<string, Promise<HTMLImageElement | null>>();
let onAssetLoadedCallback: (() => void) | null = null;

export function setOnAssetLoaded(cb: (() => void) | null): void {
  onAssetLoadedCallback = cb;
}

export function getLoadedImage(url: string): HTMLImageElement | null {
  const img = imageCache.get(url);
  if (img && img.complete && img.naturalWidth > 0) return img;
  if (!imagePromises.has(url)) {
    const p = new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => {
        imageCache.set(url, el);
        onAssetLoadedCallback?.();
        resolve(el);
      };
      el.onerror = () => resolve(null);
      el.src = url;
    });
    imagePromises.set(url, p);
  }
  return null;
}

export function getBusHeadCanvas(color: VehicleColorKey): HTMLCanvasElement | null {
  return getBottleTopCanvas(color);
}

export function playBackgroundUrlForLevel(levelNumber: number, shape: TrackLoopShape): string {
  if (levelNumber >= 21) return '/drawable/game_play_bg_level21.jpg';
  if (
    shape === TrackLoopShape.LEVEL11_CREAM_OVAL ||
    shape === TrackLoopShape.LEVEL12_CREAM_EYE ||
    shape === TrackLoopShape.LEVEL13_CREAM_BOOT ||
    shape === TrackLoopShape.LEVEL14_CREAM_TRIANGLE
  ) {
    return '/drawable/game_play_bg_level11.png';
  }
  return '/drawable/game_play_bg_clean.png';
}

export function roadUrlForTrackShape(shape: TrackLoopShape): string {
  switch (shape) {
    case TrackLoopShape.LEVEL1_OVAL:
    case TrackLoopShape.LEVEL2_BLUEGREY_OVAL:
      return '/drawable/game_road_loop_level1_2_bluegrey.png';
    case TrackLoopShape.LEVEL2_ROUNDED_OVAL:
      return '/drawable/game_rounded_road_loop_level2.png';
    case TrackLoopShape.LEVEL4_HEART_LOOP:
      return '/drawable/game_road_loop_level4.png';
    case TrackLoopShape.LEVEL5_BOOT_LOOP:
      return '/drawable/game_road_loop_level5.png';
    case TrackLoopShape.LEVEL6_7_HEART_LOOP:
      return '/drawable/game_road_loop_level6_7_heart.png';
    case TrackLoopShape.LEVEL8_TRIANGLE_LOOP:
      return '/drawable/game_road_loop_level8.png';
    case TrackLoopShape.LEVEL11_CREAM_OVAL:
      return '/drawable/game_road_loop_level11.png';
    case TrackLoopShape.LEVEL12_CREAM_EYE:
      return '/drawable/game_road_loop_level12.png';
    case TrackLoopShape.LEVEL13_CREAM_BOOT:
      return '/drawable/game_road_loop_level13.png';
    case TrackLoopShape.LEVEL14_CREAM_TRIANGLE:
      return '/drawable/game_road_loop_level14.png';
    case TrackLoopShape.LEVEL25_CREAM_SMILE:
      return '/drawable/game_road_loop_level25.png';
  }
}

export function homeBackgroundUrlForLevel(levelNumber: number): string {
  if (levelNumber >= 11 && levelNumber <= 20) return '/drawable/home_play_fg_level11_winter.jpg';
  if (levelNumber >= 21) return '/drawable/home_play_fg_level21.jpg';
  return '/drawable/home_play_fg.png';
}

export function prewarmHomeAssets(): void {
  const urls = [
    '/assets/no_ads_anim_sheet.png',
    '/drawable/home_standing_guitarist.png',
    '/drawable/home_play_fg.png',
    '/drawable/home_play_fg_level11_winter.jpg',
    '/drawable/home_play_fg_level21.jpg',
  ];
  for (const u of urls) getLoadedImage(u);
  getHomeBluePickupCanvas();
  getBottleSpriteCanvas('pink');
}

export function prewarmLevelAssets(def: LevelDefinition): void {
  const shape = trackShapeForLevel(def.levelNumber);
  getLoadedImage(playBackgroundUrlForLevel(def.levelNumber, shape));
  getLoadedImage(roadUrlForTrackShape(shape));
  getLoadedImage('/assets/bus_exhaust_puff_sheet.png');
  getLoadedImage('/assets/vip_helicopter_body.png');
  getLoadedImage('/assets/vip_helicopter_rotor_sheet.png');
  getLoadedImage('/drawable/ic_tutorial_hand.png');

  if ((def.tunnels && def.tunnels.length > 0) || def.levelNumber >= 9) {
    getLoadedImage('/drawable/img_tunnel_portal_purple.png');
    getLoadedImage('/drawable/img_tunnel_portal_purple_frame.png');
    getLoadedImage('/drawable/img_tunnel_glossy_purple_back.png');
    getLoadedImage('/drawable/img_tunnel_glossy_purple_frame.png');
  }

  const usedColors = new Set<VehicleColorKey>();
  for (const c of def.passengerSequence) usedColors.add(c);
  for (const v of def.vehicles) {
    usedColors.add(v.color);
    getParkedBusCanvas(v.color, v.capacity);
  }
  if (def.tunnels) {
    for (const t of def.tunnels) {
      for (const q of t.queue) {
        usedColors.add(q.color);
        getParkedBusCanvas(q.color, q.capacity);
      }
    }
  }
  if (def.busBelt) {
    for (const b of def.busBelt.buses) {
      usedColors.add(b.color);
      getParkedBusCanvas(b.color, b.capacity);
    }
  }

  for (const c of usedColors) {
    getBottleSpriteCanvas(c);
    getBottleTopCanvas(c);
    if (!def.isOrthographicLot) {
      getIsoBusCanvas(c, BusView.ISO_1);
      getIsoBusCanvas(c, BusView.ISO_2);
      getIsoBusCanvas(c, BusView.ISO_3);
      getIsoBusCanvas(c, BusView.ISO_4);
    }
  }

  if (def.isOrthographicLot) {
    for (const v of def.vehicles) {
      const ang = v.customAngleDeg ?? DIRECTION_META[v.direction].angleDeg;
      const len = v.lengthOverrideCells ?? (v.capacity <= 16 ? 1.24 : v.capacity <= 24 ? 1.5 : 1.72);
      const wid = v.widthOverrideCells ?? 0.84;
      getOrthoBusCanvas(v.color, ang, len, wid, v.isMystery ?? false, def.uprightMysteryGlyph ?? true, v.isRotate ?? false);
    }
  }
}
