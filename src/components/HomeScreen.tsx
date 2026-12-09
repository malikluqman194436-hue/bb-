import React, { useEffect, useRef, useState } from 'react';
import {
  getBottleSpriteCanvas,
  getHomeBluePickupCanvas,
  getLoadedImage,
  homeBackgroundUrlForLevel,
  prewarmHomeAssets,
} from '../game/busSprites';
import { gameEngine } from '../game/engine';
import { soundEngine } from '../game/sound';
import { BoosterType, PlayerProgress } from '../game/types';
import {
  CoinPill,
  FreeRewardsDialog,
  HelpDialog,
  NoAdsPackDialog,
  NotEnoughCoinsBannerOverlay,
  PauseSettingsDialog,
  RewardedAdOverlay,
  StarterPackDialog,
} from './GameDialogs';
import { ShopDialog } from './ShopDialog';

interface HomeScreenProps {
  progress: PlayerProgress;
  showNotEnoughCoins: boolean;
  shopNotice: string | null;
  onPlayLevel: (levelNumber: number) => void;
  onJumpToLevel: (levelNumber: number) => void;
}

interface HomeCoinFly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

const GUEST_OFFSETS = [
  { order: 0, phaseOffset: 0.0 },
  { order: 1, phaseOffset: 0.25 },
  { order: 2, phaseOffset: 0.5 },
  { order: 3, phaseOffset: 0.75 },
];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function drawContactShadowEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  innerColor: string,
  midColor: string
): void {
  if (rx <= 0.5 || ry <= 0.5) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.55, midColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHomePinkBottle(
  ctx: CanvasRenderingContext2D,
  feetX: number,
  feetY: number,
  bottleHeightPx: number,
  scale: number,
  alpha: number,
  idleWavePhase: number,
  phaseOffset: number,
  isStepping: boolean,
  leanDeg: number,
  drawContactShadow: boolean
): void {
  const bottleCanvas = getBottleSpriteCanvas('pink');
  const drawH = bottleHeightPx * scale * 0.92;
  const drawW = drawH * (160 / 256);

  if (drawContactShadow && scale > 0.72) {
    const shadowR = drawW * 0.34;
    drawContactShadowEllipse(
      ctx,
      feetX,
      feetY,
      shadowR,
      shadowR * 0.28,
      `rgba(18,26,40,${0.38 * alpha})`,
      `rgba(18,26,40,${0.16 * alpha})`
    );
  }

  const waveCycle = (idleWavePhase * 3.0 + phaseOffset) % 1;
  const idleSwayDeg = isStepping ? 0 : Math.sin(waveCycle * Math.PI * 2) * 3.6;
  const idleBobY = isStepping ? 0 : -Math.abs(Math.sin(waveCycle * Math.PI * 2)) * drawH * 0.03;
  const totalTiltDeg = leanDeg + idleSwayDeg;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(feetX, feetY + idleBobY);
  if (totalTiltDeg !== 0) {
    ctx.translate(0, -drawH * 0.14);
    ctx.rotate((totalTiltDeg * Math.PI) / 180);
    ctx.translate(0, drawH * 0.14);
  }
  ctx.drawImage(bottleCanvas, -drawW * 0.5, -drawH * (240 / 256), drawW, drawH);
  ctx.restore();
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  progress,
  showNotEnoughCoins,
  shopNotice,
  onPlayLevel,
  onJumpToLevel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boardingStartRef = useRef<number | null>(null);
  const boardingLvlRef = useRef<number>(progress.currentLevel);
  const coinFliesRef = useRef<HomeCoinFly[]>([]);

  const [isBoardingOut, setIsBoardingOut] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [showStarterPack, setShowStarterPack] = useState(false);
  const [showNoAdsPack, setShowNoAdsPack] = useState(false);
  const [showFreeRewards, setShowFreeRewards] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [pendingAd, setPendingAd] = useState<{ label: string; onReward: () => void } | null>(null);

  useEffect(() => {
    prewarmHomeAssets();
    gameEngine.resetFreeRewardAdsIfExpired();
  }, []);

  const spawnCoinCelebration = () => {
    const arr: HomeCoinFly[] = [];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 90 + Math.random() * 140;
      arr.push({
        x: 0.5,
        y: 0.52,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 90,
        life: 0.9,
        maxLife: 0.9,
      });
    }
    coinFliesRef.current = arr;
  };

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
          const w = canvas.clientWidth || 411;
          const h = canvas.clientHeight || 880;
          const pw = Math.round(w * dpr);
          const ph = Math.round(h * dpr);
          if (canvas.width !== pw || canvas.height !== ph) {
            canvas.width = pw;
            canvas.height = ph;
          }
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          const usesTallWinter = progress.currentLevel >= 11;
          const fgBgW = usesTallWinter ? 1008 : 1024;
          const fgBgH = usesTallWinter ? 2240 : 1535;
          const fgCropScale = Math.max(w / fgBgW, h / fgBgH);
          const renderedBgW = fgBgW * fgCropScale;
          const renderedBgH = fgBgH * fgCropScale;
          const bgOffsetX = (w - renderedBgW) * 0.5;
          const bgOffsetY = (h - renderedBgH) * 0.5;

          const bgUrl = homeBackgroundUrlForLevel(progress.currentLevel);
          const bgImg = getLoadedImage(bgUrl);
          if (bgImg) {
            ctx.drawImage(bgImg, bgOffsetX, bgOffsetY, renderedBgW, renderedBgH);
          } else {
            const g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, '#367AE0');
            g.addColorStop(1, '#1A3F7F');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
          }

          const t = now / 1000;
          const totalBoardingSec = 1.9;
          const boardElapsed = boardingStartRef.current !== null ? t - boardingStartRef.current : -1;
          const isBoarding = boardElapsed >= 0;
          const boardT = isBoarding ? clamp(boardElapsed / totalBoardingSec, 0, 1) : 0;

          if (isBoarding && boardElapsed >= totalBoardingSec && boardingStartRef.current !== null) {
            const lvl = boardingLvlRef.current;
            boardingStartRef.current = null;
            onPlayLevel(lvl);
          }

          // 1. Guitarist grooving on the right-side sidewalk beside porch steps
          const guitarImg = getLoadedImage('/drawable/home_standing_guitarist.png');
          const guitaristAspect = 703 / 999;
          const guitaristH = renderedBgH * (usesTallWinter ? 0.084 : 0.092);
          const guitaristW = guitaristH * guitaristAspect;
          const guitaristCenterX = bgOffsetX + renderedBgW * (usesTallWinter ? 0.865 : 0.806);
          const guitaristFeetY = bgOffsetY + renderedBgH * (usesTallWinter ? 0.598 : 0.74);
          const guitaristLeft = guitaristCenterX - guitaristW * 0.5;
          const guitaristTop = guitaristFeetY - guitaristH * 0.987;

          const groovePhase = (t / 1.5) % 1;
          const notePhase = (t / 2.9) % 1;
          const grooveWave = Math.sin(groovePhase * 2 * Math.PI);
          const strumBounce = Math.abs(grooveWave) * (guitaristH * 0.018);
          const grooveAngleDeg = grooveWave * 2.4;

          // Contact shadow under guitarist feet
          drawContactShadowEllipse(
            ctx,
            guitaristLeft + guitaristW * 0.44,
            guitaristFeetY,
            guitaristW * 0.46,
            guitaristW * 0.46 * 0.24,
            'rgba(24,32,46,0.43)',
            'rgba(24,32,46,0.18)'
          );

          if (guitarImg) {
            ctx.save();
            const pivX = guitaristLeft + guitaristW * 0.44;
            const pivY = guitaristTop - strumBounce + guitaristH * 0.98;
            ctx.translate(pivX, pivY);
            ctx.rotate((grooveAngleDeg * Math.PI) / 180);
            ctx.translate(-pivX, -pivY);
            ctx.drawImage(guitarImg, guitaristLeft, guitaristTop - strumBounce, guitaristW, guitaristH);
            ctx.restore();
          }

          // Rising musical notes from guitar strings
          const noteOriginX = guitaristLeft + guitaristW * 0.72;
          const noteOriginY = guitaristTop + guitaristH * 0.52;
          ctx.save();
          ctx.font = `bold ${Math.max(13, Math.round(guitaristH * 0.22))}px Fredoka, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let i = 0; i < 3; i++) {
            const localP = (notePhase + i * 0.333) % 1;
            const fadeIn = clamp(localP / 0.18, 0, 1);
            const fadeOut = clamp((1 - localP) / 0.28, 0, 1);
            const noteAlpha = fadeIn * fadeOut;
            if (noteAlpha <= 0.02) continue;
            const nx = noteOriginX + Math.sin(localP * Math.PI * 2.4 + i) * guitaristW * 0.22 + i * 3;
            const ny = noteOriginY - localP * guitaristH * 0.55;
            ctx.fillStyle = `rgba(11, 26, 62, ${0.85 * noteAlpha})`;
            ctx.fillText(i % 2 === 0 ? '♪' : '♫', nx + 1, ny + 1.5);
            ctx.fillStyle = `rgba(255, 240, 120, ${0.95 * noteAlpha})`;
            ctx.fillText(i % 2 === 0 ? '♪' : '♫', nx, ny);
          }
          ctx.restore();

          // 2. Blue Pickup Dala Coordinates (parked cleanly in the asphalt road lane)
          const busAspect = 640 / 340;
          const busWidth = usesTallWinter
            ? Math.min(renderedBgW * 0.54, renderedBgH * 0.24)
            : renderedBgW * 0.43;
          const busHeight = busWidth / busAspect;
          const busBaseCenterX = bgOffsetX + renderedBgW * (usesTallWinter ? 0.585 : 0.556);
          const tireBottomY = bgOffsetY + renderedBgH * (usesTallWinter ? 0.672 : 0.82);
          const busBaseLeft = busBaseCenterX - busWidth * 0.5;
          const busTop = tireBottomY - busHeight * (299 / 340);

          const driveP = !isBoarding ? 0 : clamp((boardT - 0.74) / 0.26, 0, 1);
          const driveEase = driveP * driveP * (1.4 - 0.4 * driveP);
          const busDriveOffsetX = -driveEase * (busBaseLeft + busWidth * 1.15);
          const busCenterX = busBaseCenterX + busDriveOffsetX;
          const busLeft = busBaseLeft + busDriveOffsetX;
          const busDriveRumble =
            driveP > 0 && driveP < 1 ? Math.sin(driveP * 26) * (busHeight * 0.0065) * (1 - driveP * 0.35) : 0;

          // 3. 4 Pink Soda Bottles standing on left sidewalk & hopping into the Pickup Dala's open cargo bed
          const guestHeight = renderedBgH * (usesTallWinter ? 0.068 : 0.072);
          const queueFrontNx = usesTallWinter ? 0.255 : 0.296;
          const queueStepNx = usesTallWinter ? 0.048 : 0.038;
          const queueNy = usesTallWinter ? 0.6 : 0.746;
          const queueFrontX = bgOffsetX + renderedBgW * queueFrontNx;
          const queueStepX = renderedBgW * queueStepNx;
          const queueBaseY = bgOffsetY + renderedBgH * queueNy;
          const bedRimY = busTop + busHeight * 0.46;

          const staggerStep = 0.14;
          const activeSpan = 0.29;
          let busSeatBounce = 0;

          const computedGuests = GUEST_OFFSETS.map((g) => {
            const startX = queueFrontX - g.order * queueStepX;
            const startY = queueBaseY;
            const staggerStart = g.order * staggerStep;
            const localP = !isBoarding ? 0 : clamp((boardT - staggerStart) / activeSpan, 0, 1);
            const bedTargetX = busLeft + busWidth * (0.48 + g.order * 0.095);

            if (isBoarding && localP >= 0.78 && localP <= 0.94) {
              const sp = (localP - 0.78) / 0.16;
              busSeatBounce += Math.sin(sp * Math.PI) * (busHeight * 0.015);
            }

            if (!isBoarding) {
              return {
                curX: startX,
                curY: startY,
                scale: 1,
                alpha: 1,
                isStepping: false,
                leanDeg: 0,
                showShadow: true,
                phaseOffset: g.phaseOffset,
              };
            }
            if (boardT < staggerStart) {
              let totalAdvance = 0;
              let steppingFrac = -1;
              for (let k = 0; k < g.order; k++) {
                const stepP = clamp((boardT - k * staggerStep) / (staggerStep * 0.84), 0, 1);
                const smooth = stepP * stepP * (3 - 2 * stepP);
                totalAdvance += smooth;
                if (stepP >= 0.02 && stepP <= 0.98) steppingFrac = stepP;
              }
              const currentSlotPos = Math.max(0, g.order - totalAdvance);
              const queueX = queueFrontX - currentSlotPos * queueStepX;
              const stepBounce =
                steppingFrac >= 0 ? Math.abs(Math.sin(steppingFrac * 2 * Math.PI)) * guestHeight * 0.08 : 0;
              const lean = steppingFrac >= 0 ? Math.sin(steppingFrac * 2 * Math.PI) * 6 : 0;
              return {
                curX: queueX,
                curY: queueBaseY - stepBounce,
                scale: 1,
                alpha: 1,
                isStepping: steppingFrac >= 0,
                leanDeg: lean,
                showShadow: true,
                phaseOffset: g.phaseOffset,
              };
            }
            if (localP <= 0.82) {
              const walkP = clamp(localP / 0.82, 0, 1);
              const splitP = 0.45;
              const bedApproachX = busLeft + busWidth * 0.34;
              if (walkP < splitP) {
                const p1 = walkP / splitP;
                const hopBounce = Math.abs(Math.sin(p1 * 2 * Math.PI)) * guestHeight * 0.09;
                const curX = queueFrontX + (bedApproachX - queueFrontX) * p1;
                return {
                  curX,
                  curY: queueBaseY - hopBounce,
                  scale: 1,
                  alpha: 1,
                  isStepping: true,
                  leanDeg: 8,
                  showShadow: true,
                  phaseOffset: g.phaseOffset,
                };
              }
              const hopT = clamp((walkP - splitP) / (1 - splitP), 0, 1);
              const curX = bedApproachX + (bedTargetX - bedApproachX) * hopT;
              const baseArcY = queueBaseY + (bedRimY - queueBaseY) * hopT;
              const arcLift = Math.sin(hopT * Math.PI) * guestHeight * 0.95;
              const walkScale = 1 - 0.24 * hopT;
              const fadeAlpha = clamp(1 - Math.max(0, hopT - 0.72) / 0.28, 0, 1);
              return {
                curX,
                curY: baseArcY - arcLift,
                scale: walkScale,
                alpha: fadeAlpha,
                isStepping: true,
                leanDeg: 14 * Math.sin(hopT * Math.PI),
                showShadow: false,
                phaseOffset: g.phaseOffset,
              };
            }
            return {
              curX: bedTargetX,
              curY: bedRimY,
              scale: 0.76,
              alpha: 0,
              isStepping: true,
              leanDeg: 0,
              showShadow: false,
              phaseOffset: g.phaseOffset,
            };
          });

          // Draw waiting/boarding pink bottles cleanly BEFORE the pickup truck layer so landing bottles tuck inside the open cargo bed
          for (const cg of computedGuests) {
            if (cg.alpha <= 0.01) continue;
            drawHomePinkBottle(
              ctx,
              cg.curX,
              cg.curY,
              guestHeight,
              cg.scale,
              cg.alpha,
              notePhase,
              cg.phaseOffset,
              cg.isStepping,
              cg.leanDeg,
              cg.showShadow && cg.alpha > 0.2
            );
          }

          // 4. Pickup Dala chassis & tire contact shadows on the asphalt
          drawContactShadowEllipse(
            ctx,
            busCenterX,
            tireBottomY - busHeight * 0.012,
            busWidth * 0.44,
            busWidth * 0.44 * 0.14,
            'rgba(11,16,27,0.44)',
            'rgba(11,16,27,0.21)'
          );
          const frontTireX = busLeft + busWidth * (126 / 640);
          const rearTireX = busLeft + busWidth * (476 / 640);
          for (const tireX of [frontTireX, rearTireX]) {
            drawContactShadowEllipse(
              ctx,
              tireX,
              tireBottomY,
              busWidth * 0.1,
              busWidth * 0.1 * 0.22,
              'rgba(8,12,20,0.62)',
              'rgba(8,12,20,0.29)'
            );
          }

          // Exhaust puffs behind rear right bumper while Pickup Dala drives off
          if (driveP > 0.01 && driveP < 0.96) {
            const tailpipeX = busLeft + busWidth * (608 / 640);
            const tailpipeY = tireBottomY - busHeight * 0.14;
            for (let i = 0; i < 4; i++) {
              const puffP = (driveP * 2.4 + i * 0.25) % 1;
              const puffAlpha = clamp((1 - puffP) * 0.55 * (1 - driveP * 0.3), 0, 1);
              const px = tailpipeX + puffP * busWidth * 0.18;
              const py = tailpipeY - puffP * busHeight * 0.16 + Math.sin(puffP * 4 + i) * 3;
              const pr = busHeight * 0.032 * (0.65 + puffP * 1.15);
              ctx.save();
              ctx.fillStyle = `rgba(235, 242, 250, ${puffAlpha})`;
              ctx.beginPath();
              ctx.arc(px, py, pr, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }

          // 5. Standing Blue Pickup Dala canvas
          const pickupCanvas = getHomeBluePickupCanvas();
          const busBounceTotal = busSeatBounce + busDriveRumble;
          ctx.drawImage(pickupCanvas, busLeft, busTop + busBounceTotal, busWidth, busHeight);

          // 6. Floating Celebration Coin Bursts
          if (coinFliesRef.current.length > 0) {
            const coinImg = getLoadedImage('/drawable/ic_coin_star.png');
            const nextFlies: HomeCoinFly[] = [];
            for (const c of coinFliesRef.current) {
              c.life -= dt;
              if (c.life <= 0) continue;
              c.vy += 320 * dt;
              c.x += (c.vx * dt) / w;
              c.y += (c.vy * dt) / h;
              const alpha = Math.min(1, c.life / 0.25);
              if (coinImg) {
                ctx.save();
                ctx.globalAlpha = alpha;
                ctx.drawImage(coinImg, c.x * w - 12, c.y * h - 12, 24, 24);
                ctx.restore();
              }
              nextFlies.push(c);
            }
            coinFliesRef.current = nextFlies;
          }

          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [progress.currentLevel, onPlayLevel]);

  const handleStartLevel = () => {
    if (isBoardingOut) return;
    soundEngine.playClick();
    soundEngine.playBusTap();
    gameEngine.prewarmUpcomingLevel(progress.currentLevel);
    boardingLvlRef.current = progress.currentLevel;
    boardingStartRef.current = performance.now() / 1000;
    setIsBoardingOut(true);
  };

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />

      {/* Top Chrome: Coin Pill + Left Promo Badges */}
      <div
        className={`relative z-10 flex flex-col px-3 pt-3 transition-opacity duration-150 ${
          isBoardingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-center justify-end">
          <CoinPill
            coins={progress.coins}
            onAddClick={() => {
              soundEngine.playClick();
              setShowShop(true);
            }}
          />
        </div>

        {/* Left-side floating promo buttons tucked neatly */}
        <div className="flex flex-col items-start gap-1 mt-1">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setShowNoAdsPack(true);
            }}
            className="relative w-14 h-14 sm:w-16 sm:h-16 flex flex-col items-center justify-center active:scale-90 transition-transform cursor-pointer"
            aria-label={progress.noAdsUnlocked ? 'No Ads Active' : 'No Ads'}
          >
            <img src="/drawable/btn_no_ads_badge.png" alt="No Ads" className="w-full h-full object-contain drop-shadow" />
            {progress.noAdsUnlocked && (
              <span className="-mt-2 px-1.5 py-0.5 rounded bg-[#58C419] border border-[#0B1A3E] text-[8px] font-['Fredoka'] font-bold text-white leading-none">
                ACTIVE
              </span>
            )}
          </button>

          {!progress.starterPackClaimed && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setShowStarterPack(true);
              }}
              className="w-14 h-14 sm:w-16 sm:h-16 active:scale-90 transition-transform cursor-pointer"
              aria-label="Starter Pack"
            >
              <img src="/drawable/btn_starter_pack_badge.png" alt="Starter Pack" className="w-full h-full object-contain drop-shadow" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setShowFreeRewards(true);
            }}
            className="w-14 h-14 sm:w-16 sm:h-16 active:scale-90 transition-transform cursor-pointer"
            aria-label="Free Rewards"
          >
            <img src="/drawable/btn_rwd_ads_badge.png" alt="Free Rewards" className="w-full h-full object-contain drop-shadow" />
          </button>
        </div>
      </div>

      {/* Bottom Action Dock */}
      <div
        className={`absolute inset-x-0 bottom-3 sm:bottom-5 z-10 max-w-[560px] mx-auto px-3 flex items-center justify-between gap-2 transition-opacity duration-150 ${
          isBoardingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            setShowSettings(true);
          }}
          className="h-14 sm:h-16 flex items-center justify-center active:scale-90 transition-transform cursor-pointer shrink-0"
          aria-label="Settings"
        >
          <img src="/drawable/btn_home_settings.png" alt="Settings" className="h-full w-auto object-contain drop-shadow-lg" />
        </button>

        <button
          type="button"
          disabled={isBoardingOut}
          onClick={handleStartLevel}
          className={`relative h-14 sm:h-16 flex-1 max-w-[186px] flex items-center justify-center transition-transform ${
            isBoardingOut ? 'scale-95 opacity-90' : 'active:scale-95 cursor-pointer'
          }`}
        >
          <img src="/drawable/btn_home_level_yellow.png" alt="Play Level" className="h-full w-full object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.45)]" />
          <span className="absolute inset-0 flex items-center justify-center pb-1 font-['Lilita_One'] text-white text-2xl cartoon-outline">
            LEVEL {progress.currentLevel}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            setShowShop(true);
          }}
          className="h-14 sm:h-16 flex items-center justify-center active:scale-90 transition-transform cursor-pointer shrink-0"
          aria-label="Shop"
        >
          <img src="/drawable/btn_home_shop.png" alt="Shop" className="h-full w-auto object-contain drop-shadow-lg" />
        </button>
      </div>

      {/* Home Modals */}
      {showSettings && (
        <PauseSettingsDialog
          levelNumber={progress.currentLevel}
          highestLevelUnlocked={progress.highestLevelUnlocked}
          soundEnabled={progress.soundEnabled}
          vibrationEnabled={progress.vibrationEnabled}
          cloudSaveEnabled={progress.cloudSaveEnabled}
          languageLabel={progress.languageLabel}
          passengerSizeScale={progress.passengerSizeScale}
          passengerHeadScale={progress.passengerHeadScale}
          passengerWidthScale={progress.passengerWidthScale}
          passengerHeightScale={progress.passengerHeightScale}
          onToggleSound={(v) => gameEngine.toggleSound(v)}
          onToggleVibration={(v) => gameEngine.toggleVibration(v)}
          onToggleCloudSave={(v) => gameEngine.toggleCloudSave(v)}
          onCycleLanguage={() => gameEngine.cycleLanguage()}
          onSetPassengerSizeScale={(v) => gameEngine.setPassengerSizeScale(v)}
          onSetPassengerHeadScale={(v) => gameEngine.setPassengerHeadScale(v)}
          onSetPassengerWidthScale={(v) => gameEngine.setPassengerWidthScale(v)}
          onSetPassengerHeightScale={(v) => gameEngine.setPassengerHeightScale(v)}
          onResetPassengerTuning={() => gameEngine.resetPassengerTuning()}
          onJumpToLevel={(lvl) => {
            setShowSettings(false);
            onJumpToLevel(lvl);
          }}
          onOpenHelp={() => {
            soundEngine.playClick();
            setShowHelp(true);
          }}
          onResume={() => {
            soundEngine.playClick();
            setShowSettings(false);
          }}
          onResetProgress={() => {
            gameEngine.resetProgressToLevel1();
            setShowSettings(false);
          }}
        />
      )}

      {showShop && (
        <ShopDialog
          coins={progress.coins}
          boardCount={progress.boardBoosters}
          refreshCount={progress.refreshBoosters}
          vipCount={progress.vipBoosters}
          starterPackClaimed={progress.starterPackClaimed}
          noAdsUnlocked={progress.noAdsUnlocked}
          notice={shopNotice}
          showNotEnoughCoins={showNotEnoughCoins}
          onBuyBooster={(t: BoosterType) => gameEngine.buyBoosterFromShop(t)}
          onClaimFreeCoins={() => {
            gameEngine.addBonusCoins(100);
            spawnCoinCelebration();
          }}
          onClaimStarterPack={() => {
            gameEngine.claimStarterPack();
            spawnCoinCelebration();
          }}
          onUnlockNoAds={() => gameEngine.unlockNoAds()}
          onClaimNoAdsPack={() => {
            gameEngine.claimNoAdsPack();
            spawnCoinCelebration();
          }}
          onClaimSmallPack={() => {
            gameEngine.claimSmallPack();
            spawnCoinCelebration();
          }}
          onDismiss={() => {
            soundEngine.playClick();
            gameEngine.dismissShopNotice();
            setShowShop(false);
          }}
        />
      )}

      {showStarterPack && (
        <StarterPackDialog
          claimed={progress.starterPackClaimed}
          onClaim={() => {
            gameEngine.claimStarterPack();
            spawnCoinCelebration();
            setShowStarterPack(false);
          }}
          onDismiss={() => {
            soundEngine.playClick();
            setShowStarterPack(false);
          }}
        />
      )}

      {showNoAdsPack && (
        <NoAdsPackDialog
          noAdsUnlocked={progress.noAdsUnlocked}
          onClaimPack={() => {
            gameEngine.claimNoAdsPack();
            spawnCoinCelebration();
            setShowNoAdsPack(false);
          }}
          onDismiss={() => {
            soundEngine.playClick();
            setShowNoAdsPack(false);
          }}
        />
      )}

      {showFreeRewards && (
        <FreeRewardsDialog
          topReadyAtMs={progress.freeRewardTopReadyAtMs}
          collectedCount={progress.freeRewardAdsCollectedCount}
          resetUntilMs={progress.freeRewardAdsResetUntilMs}
          onClaimTop={() => {
            if (gameEngine.claimFreeRewardTopBonus()) spawnCoinCelebration();
          }}
          onWatchAdSlot={(idx) => {
            const amounts = [200, 300, 400, 500];
            setPendingAd({
              label: `Claim +${amounts[idx] ?? 200} Free Coins`,
              onReward: () => {
                if (gameEngine.claimFreeRewardAdSlot(idx)) spawnCoinCelebration();
              },
            });
          }}
          onDismiss={() => {
            soundEngine.playClick();
            setShowFreeRewards(false);
          }}
        />
      )}

      {showHelp && (
        <HelpDialog
          onDismiss={() => {
            soundEngine.playClick();
            setShowHelp(false);
          }}
        />
      )}

      <RewardedAdOverlay
        visible={pendingAd !== null}
        label={pendingAd?.label ?? ''}
        onComplete={() => {
          const fn = pendingAd?.onReward;
          setPendingAd(null);
          fn?.();
        }}
        onCancel={() => setPendingAd(null)}
      />

      <NotEnoughCoinsBannerOverlay visible={showNotEnoughCoins} />
    </div>
  );
};
