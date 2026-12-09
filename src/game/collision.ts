import {
  Direction,
  DIRECTION_META,
  TunnelState,
  VehicleEntity,
  VehicleStage,
  getEffectiveAngleDeg,
  getEffectiveDx,
  getEffectiveDy,
  getLengthInCells,
  getWidthInCells,
} from './types';

export interface OrientedBox {
  cx: number;
  cy: number;
  halfL: number;
  halfW: number;
  cosA: number;
  sinA: number;
}

export interface SweepResult {
  isClear: boolean;
  blockerId: number | null;
  freeDistance: number;
}

function boxFor(
  cx: number,
  cy: number,
  lengthInCells: number,
  widthInCells: number,
  angleDeg: number,
  shrinkMargin = 0.04,
  shrinkWidthMargin = 0.13
): OrientedBox {
  const angle = (angleDeg * Math.PI) / 180;
  return {
    cx,
    cy,
    halfL: Math.max(0.15, lengthInCells * 0.5 - shrinkMargin),
    halfW: Math.max(0.15, widthInCells * 0.5 - shrinkWidthMargin),
    cosA: Math.cos(angle),
    sinA: Math.sin(angle),
  };
}

export function boxForVehicle(
  v: VehicleEntity,
  cx: number = v.x,
  cy: number = v.y
): OrientedBox {
  return boxFor(
    cx,
    cy,
    getLengthInCells(v),
    getWidthInCells(v),
    getEffectiveAngleDeg(v)
  );
}

export function boxesOverlapCoords(
  ax: number,
  ay: number,
  aHalfL: number,
  aHalfW: number,
  aCosA: number,
  aSinA: number,
  b: OrientedBox
): boolean {
  const rA = aHalfL + aHalfW;
  const rB = b.halfL + b.halfW;
  const dx = b.cx - ax;
  const dy = b.cy - ay;
  if (dx * dx + dy * dy > (rA + rB) * (rA + rB)) return false;

  const uAx = aCosA;
  const uAy = aSinA;
  const vAx = -aSinA;
  const vAy = aCosA;
  const uBx = b.cosA;
  const uBy = b.sinA;
  const vBx = -b.sinA;
  const vBy = b.cosA;

  const ruu = Math.abs(uAx * uBx + uAy * uBy);
  const ruv = Math.abs(uAx * vBx + uAy * vBy);
  const rvu = Math.abs(vAx * uBx + vAx * 0 + vAy * uBy);
  const rvv = Math.abs(vAx * vBx + vAy * vBy);

  if (Math.abs(dx * uAx + dy * uAy) >= aHalfL + b.halfL * ruu + b.halfW * ruv) return false;
  if (Math.abs(dx * vAx + dy * vAy) >= aHalfW + b.halfL * rvu + b.halfW * rvv) return false;
  if (Math.abs(dx * uBx + dy * uBy) >= b.halfL + aHalfL * ruu + aHalfW * rvu) return false;
  if (Math.abs(dx * vBx + dy * vBy) >= b.halfW + aHalfL * ruv + aHalfW * rvv) return false;

  return true;
}

export function overlaps(a: OrientedBox, b: OrientedBox): boolean {
  return boxesOverlapCoords(a.cx, a.cy, a.halfL, a.halfW, a.cosA, a.sinA, b);
}

export function checkPath(
  vehicle: VehicleEntity,
  othersInLot: VehicleEntity[],
  gridCols: number,
  gridRows: number,
  tunnels: TunnelState[] = []
): SweepResult {
  const step = 0.08;
  const lenCells = getLengthInCells(vehicle);
  const widCells = getWidthInCells(vehicle);
  const maxDist = Math.max(gridCols, gridRows) + lenCells + 2.0;
  let dist = step;
  let lastClearDist = 0;

  const angle = (getEffectiveAngleDeg(vehicle) * Math.PI) / 180;
  const vCosA = Math.cos(angle);
  const vSinA = Math.sin(angle);
  const vHalfL = Math.max(0.15, lenCells * 0.5 - 0.04);
  const vHalfW = Math.max(0.15, widCells * 0.5 - 0.13);
  const vDx = getEffectiveDx(vehicle);
  const vDy = getEffectiveDy(vehicle);

  const otherBoxes: OrientedBox[] = [];
  const otherIds: number[] = [];
  for (let i = 0; i < othersInLot.length; i++) {
    const other = othersInLot[i];
    if (other.id === vehicle.id) continue;
    otherBoxes.push(boxForVehicle(other));
    otherIds.push(other.id);
  }

  const activeIndoorTunnelBoxes: OrientedBox[] = [];
  for (const t of tunnels) {
    if (t.portalX !== undefined && t.portalY !== undefined && t.queue.length > 0) {
      const tAngle = t.spawnAngleDeg ?? DIRECTION_META[t.spawnDirection].angleDeg;
      activeIndoorTunnelBoxes.push(boxFor(t.portalX, t.portalY, 1.0, 0.92, tAngle, 0.04, 0.04));
    }
  }

  while (dist <= maxDist) {
    const nx = vehicle.x + vDx * dist;
    const ny = vehicle.y + vDy * dist;

    for (let i = 0; i < otherBoxes.length; i++) {
      const otherBox = otherBoxes[i];
      if (boxesOverlapCoords(nx, ny, vHalfL, vHalfW, vCosA, vSinA, otherBox)) {
        let lo = lastClearDist;
        let hi = dist;
        for (let iter = 0; iter < 6; iter++) {
          const mid = (lo + hi) * 0.5;
          if (
            boxesOverlapCoords(
              vehicle.x + vDx * mid,
              vehicle.y + vDy * mid,
              vHalfL,
              vHalfW,
              vCosA,
              vSinA,
              otherBox
            )
          ) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        return { isClear: false, blockerId: otherIds[i], freeDistance: lo };
      }
    }

    for (let i = 0; i < activeIndoorTunnelBoxes.length; i++) {
      const tBox = activeIndoorTunnelBoxes[i];
      const fwdDot = (tBox.cx - vehicle.x) * vDx + (tBox.cy - vehicle.y) * vDy;
      if (fwdDot <= 0 && boxesOverlapCoords(vehicle.x, vehicle.y, vHalfL, vHalfW, vCosA, vSinA, tBox)) {
        continue;
      }
      if (boxesOverlapCoords(nx, ny, vHalfL, vHalfW, vCosA, vSinA, tBox)) {
        let lo = lastClearDist;
        let hi = dist;
        for (let iter = 0; iter < 6; iter++) {
          const mid = (lo + hi) * 0.5;
          if (
            boxesOverlapCoords(
              vehicle.x + vDx * mid,
              vehicle.y + vDy * mid,
              vHalfL,
              vHalfW,
              vCosA,
              vSinA,
              tBox
            )
          ) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        return { isClear: false, blockerId: null, freeDistance: lo };
      }
    }

    const outX = nx < -lenCells * 0.6 || nx > gridCols + lenCells * 0.6;
    const outY = ny < -lenCells * 0.6 || ny > gridRows + lenCells * 0.6;
    if (outX || outY) {
      return { isClear: true, blockerId: null, freeDistance: dist };
    }

    lastClearDist = dist;
    dist += step;
  }

  return { isClear: true, blockerId: null, freeDistance: maxDist };
}

export function firstUnblockedVehicleId(
  lotVehicles: VehicleEntity[],
  gridCols: number,
  gridRows: number
): number | null {
  for (const v of lotVehicles) {
    if (
      (v.stage === VehicleStage.IN_LOT || v.stage === VehicleStage.INTRO_SLIDING) &&
      checkPath(v, lotVehicles, gridCols, gridRows).isClear
    ) {
      return v.id;
    }
  }
  return null;
}

export function pointHitsVehicle(
  px: number,
  py: number,
  v: VehicleEntity,
  extraPadding = 0.08
): boolean {
  const dx = px - v.x;
  const dy = py - v.y;
  const rad = (-getEffectiveAngleDeg(v) * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const localX = dx * cosA - dy * sinA;
  const localY = dx * sinA + dy * cosA;
  return (
    Math.abs(localX) <= getLengthInCells(v) * 0.5 + extraPadding &&
    Math.abs(localY) <= getWidthInCells(v) * 0.5 + extraPadding
  );
}

export function canClearAll(
  lotVehicles: VehicleEntity[],
  gridCols: number,
  gridRows: number
): boolean {
  const n = lotVehicles.length;
  if (n === 0) return true;
  if (n > 30) return true; // Keep fast for large levels

  const blockersMask = new Int32Array(n);
  const boxes = lotVehicles.map((v) => boxForVehicle(v));
  for (let i = 0; i < n; i++) {
    const v = lotVehicles[i];
    const b = boxes[i];
    const len = getLengthInCells(v);
    const maxDist = Math.max(gridCols, gridRows) + len + 2.0;
    let dist = 0.08;
    let mask = 0;
    const vDx = getEffectiveDx(v);
    const vDy = getEffectiveDy(v);
    while (dist <= maxDist) {
      const nx = v.x + vDx * dist;
      const ny = v.y + vDy * dist;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        if (boxesOverlapCoords(nx, ny, b.halfL, b.halfW, b.cosA, b.sinA, boxes[j])) {
          mask |= 1 << j;
        }
      }
      if (nx < -len * 0.6 || nx > gridCols + len * 0.6 || ny < -len * 0.6 || ny > gridRows + len * 0.6) {
        break;
      }
      dist += 0.08;
    }
    blockersMask[i] = mask;
  }

  const fullMask = n === 30 ? 0x3fffffff : (1 << n) - 1;
  const failed = new Set<number>();
  let visited = 0;
  function dfs(presentMask: number): boolean {
    if (presentMask === 0) return true;
    if (failed.has(presentMask)) return false;
    if (++visited > 6000) return false;
    for (let i = 0; i < n; i++) {
      if ((presentMask & (1 << i)) === 0) continue;
      if ((blockersMask[i] & presentMask) === 0) {
        if (dfs(presentMask ^ (1 << i))) return true;
      }
    }
    failed.add(presentMask);
    return false;
  }
  return dfs(fullMask);
}
