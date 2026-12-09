import React, { useEffect, useRef, useState } from 'react';
import { BOOSTER_META, BoosterType } from '../game/types';

export interface OutlinedLabelProps {
  text: string;
  className?: string;
}

export const OutlinedLabel: React.FC<OutlinedLabelProps> = ({
  text,
  className = "font-['Lilita_One'] text-lg cartoon-outline",
}) => {
  return (
    <span className={`inline-block text-white tracking-wide leading-none ${className}`}>
      {text}
    </span>
  );
};

export interface CoinPillProps {
  coins: number;
  onAddClick: () => void;
  width?: number;
}

export const CoinPill: React.FC<CoinPillProps> = ({ coins, onAddClick, width = 132 }) => {
  const widthCls =
    width <= 118 ? 'w-[116px]' : width <= 126 ? 'w-[124px]' : 'w-[132px]';
  const textCls =
    coins >= 10000
      ? 'text-[13px]'
      : coins >= 1000
      ? 'text-[15px]'
      : 'text-[17px]';
  return (
    <button
      type="button"
      onClick={onAddClick}
      className={`relative ${widthCls} aspect-[363/108] flex items-center justify-center active:scale-95 transition-transform cursor-pointer select-none`}
      aria-label={`Coins: ${coins}. Open Shop`}
    >
      <img
        src="/drawable/btn_hud_coin.png"
        alt=""
        className="w-full h-full object-contain pointer-events-none"
      />
      <span className="absolute inset-0 flex items-center justify-center pl-[26%] pr-[24%] pointer-events-none">
        <span className={`font-['Lilita_One'] text-white ${textCls} cartoon-outline-sm leading-none tracking-wide`}>
          {coins}
        </span>
      </span>
    </button>
  );
};

export const NotEnoughCoinsBannerOverlay: React.FC<{ visible: boolean }> = ({ visible }) => {
  if (!visible) return null;
  return (
    <div className="absolute inset-0 z-[70] pointer-events-none flex items-center justify-center px-6 select-none">
      <img
        src="/drawable/banner_not_enough_coins.png"
        alt="Not Enough Coins"
        className="w-[74%] max-w-[300px] h-auto drop-shadow-[0_10px_24px_rgba(0,0,0,0.65)] animate-pulse-glow"
      />
    </div>
  );
};

export const LevelWinConfettiOverlay: React.FC<{ visible: boolean }> = ({ visible }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.clientWidth || 411;
    const h = canvas.clientHeight || 880;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    const colors = ['#FFD438', '#58C419', '#FF4655', '#2A8EFC', '#A462F6', '#FF72B2', '#FFFFFF'];
    const pieces = Array.from({ length: 68 }, (_, i) => ({
      x: Math.random() * w,
      y: -20 - Math.random() * h * 0.45,
      vx: (Math.random() - 0.5) * 90,
      vy: 140 + Math.random() * 190,
      size: 6 + Math.random() * 7,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 8,
      color: colors[i % colors.length],
    }));

    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const p of pieces) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.y > h + 24) {
          p.y = -18;
          p.x = Math.random() * w;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
        ctx.restore();
      }
      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [visible]);

  if (!visible) return null;
  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full z-[45] pointer-events-none"
    />
  );
};

/* ---------- Arched Ribbon Canvas Text (matches Kotlin Paint.drawTextOnPath) ---------- */
interface ArchedRibbonCanvasProps {
  text: string;
  startXFrac: number;
  endXFrac: number;
  endBaselineYFrac: number;
  midBaselineYFrac: number;
  fontSizeWFrac: number;
  maxWidthFrac: number;
  shadowColor: string;
  outlineColor: string;
  sparkles?: Array<[number, number, number, number]>;
}

const ArchedRibbonCanvas: React.FC<ArchedRibbonCanvasProps> = ({
  text,
  startXFrac,
  endXFrac,
  endBaselineYFrac,
  midBaselineYFrac,
  fontSizeWFrac,
  maxWidthFrac,
  shadowColor,
  outlineColor,
  sparkles,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const render = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.clientWidth || 340;
      const h = canvas.clientHeight || 500;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (sparkles && sparkles.length > 0) {
        for (const [sxFrac, syFrac, radWFrac, alpha] of sparkles) {
          const cx = w * sxFrac;
          const cy = h * syFrac;
          const r = w * radWFrac;
          const inner = r * 0.24;
          ctx.save();
          ctx.fillStyle = `rgba(255,255,255,${alpha})`;
          ctx.beginPath();
          ctx.moveTo(cx, cy - r);
          ctx.lineTo(cx + inner, cy - inner);
          ctx.lineTo(cx + r, cy);
          ctx.lineTo(cx + inner, cy + inner);
          ctx.lineTo(cx, cy + r);
          ctx.lineTo(cx - inner, cy + inner);
          ctx.lineTo(cx - r, cy);
          ctx.lineTo(cx - inner, cy - inner);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      let fontSizePx = w * fontSizeWFrac;
      ctx.font = `${fontSizePx}px "Lilita One", "Fredoka", sans-serif`;
      const maxTextW = w * maxWidthFrac;
      const measured = ctx.measureText(text).width;
      if (measured > maxTextW && measured > 0) {
        fontSizePx *= maxTextW / measured;
        ctx.font = `${fontSizePx}px "Lilita One", "Fredoka", sans-serif`;
      }

      const x0 = w * startXFrac;
      const x1 = w * endXFrac;
      const y0 = h * endBaselineYFrac;
      const ym = h * midBaselineYFrac;
      const ctrlX = w * 0.5;
      const ctrlY = 2 * ym - y0;

      // Render characters cleanly along the quadratic ribbon arch
      const chars = Array.from(text);
      const charWidths = chars.map((ch) => ctx.measureText(ch).width);
      const totalWidth = charWidths.reduce((a, b) => a + b, 0);
      const arcSpan = x1 - x0;
      const startArcOffset = (arcSpan - totalWidth) * 0.5;

      const evalQuad = (t: number) => {
        const mt = 1 - t;
        const px = mt * mt * x0 + 2 * mt * t * ctrlX + t * t * x1;
        const py = mt * mt * y0 + 2 * mt * t * ctrlY + t * t * y0;
        const dx = 2 * mt * (ctrlX - x0) + 2 * t * (x1 - ctrlX);
        const dy = 2 * mt * (ctrlY - y0) + 2 * t * (y0 - ctrlY);
        return { px, py, angle: Math.atan2(dy, dx) };
      };

      const drawPass = (mode: 'shadow' | 'outline' | 'fill') => {
        let cursor = startArcOffset;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        for (let i = 0; i < chars.length; i++) {
          const cw = charWidths[i];
          const midPx = cursor + cw * 0.5;
          const t = Math.max(0, Math.min(1, midPx / Math.max(1, arcSpan)));
          const { px, py, angle } = evalQuad(t);
          ctx.save();
          ctx.translate(px, py + (mode === 'shadow' ? h * 0.0045 : 0));
          ctx.rotate(angle);
          if (mode === 'shadow') {
            ctx.strokeStyle = shadowColor;
            ctx.lineWidth = fontSizePx * 0.21;
            ctx.strokeText(chars[i], 0, 0);
          } else if (mode === 'outline') {
            ctx.strokeStyle = outlineColor;
            ctx.lineWidth = fontSizePx * 0.17;
            ctx.strokeText(chars[i], 0, 0);
          } else {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(chars[i], 0, 0);
          }
          ctx.restore();
          cursor += cw;
        }
      };

      drawPass('shadow');
      drawPass('outline');
      drawPass('fill');
      ctx.restore();
    };

    render();
    let mounted = true;
    document.fonts?.ready.then(() => {
      if (mounted) render();
    });
    return () => {
      mounted = false;
    };
  }, [text, startXFrac, endXFrac, endBaselineYFrac, midBaselineYFrac, fontSizeWFrac, maxWidthFrac, shadowColor, outlineColor, sparkles]);

  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />;
};

/* ---------- Cream Tray Background Canvas (Settings Top Icon Container) ---------- */
const SettingsCreamTrayCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.clientWidth || 280;
    const h = canvas.clientHeight || 72;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const r = h * 0.17;
    const roundRect = (x: number, y: number, rw: number, rh: number, rad: number) => {
      ctx.beginPath();
      ctx.roundRect(x, y, rw, rh, Math.max(4, rad));
    };

    // Subtle drop shadow
    ctx.fillStyle = 'rgba(2, 36, 92, 0.28)';
    roundRect(0, 3.5, w, h, r);
    ctx.fill();

    // Warm tan-cream bottom bevel
    ctx.fillStyle = '#D6AB7B';
    roundRect(0, 0, w, h, r);
    ctx.fill();

    // Bright off-white top highlight rim
    ctx.fillStyle = '#FFFAF2';
    roundRect(0, 0, w, h - 2.5, r);
    ctx.fill();

    // Cream interior gradient
    const g = ctx.createLinearGradient(0, 1.5, 0, h - 2.5);
    g.addColorStop(0, '#FCF2E3');
    g.addColorStop(1, '#F6E3CA');
    ctx.fillStyle = g;
    roundRect(1.5, 1.5, w - 3, h - 4, r - 1.5);
    ctx.fill();

    // 4 faint decorative stars inside cream tray matching Kotlin
    const stars = [
      [w * 0.08, h * 0.24, h * 0.085],
      [w * 0.35, h * 0.18, h * 0.062],
      [w * 0.63, h * 0.80, h * 0.068],
      [w * 0.91, h * 0.26, h * 0.082],
    ];
    ctx.fillStyle = 'rgba(235, 208, 172, 0.5)';
    for (const [sx, sy, sr] of stars) {
      ctx.beginPath();
      for (let p = 0; p < 10; p++) {
        const rad = p % 2 === 0 ? sr : sr * 0.46;
        const ang = -Math.PI / 2 + p * (Math.PI / 5);
        const px = sx + rad * Math.cos(ang);
        const py = sy + rad * Math.sin(ang);
        if (p === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }, []);

  return <canvas ref={canvasRef} className="w-full h-full block pointer-events-none" />;
};

/* ---------- Rotating Sunbeam Halo Canvas (Starter Pack & No Ads Pack) ---------- */
const SunbeamHaloCanvas: React.FC<{
  centerYFrac: number;
  sparkles?: Array<[number, number, number]>;
}> = ({ centerYFrac, sparkles = [] }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let rafId = 0;
    const draw = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.clientWidth || 280;
          const h = canvas.clientHeight || 220;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
          }
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          const cx = w * 0.5;
          const cy = h * centerYFrac;
          const maxR = Math.max(w, h) * 0.62;
          const pulsePhase = (now / 2400) % 1;
          const haloAlpha = 0.74 + 0.22 * Math.sin(pulsePhase * 2 * Math.PI);
          const raySpin = ((now / 9000) * Math.PI * 2) % (Math.PI * 2);

          const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * 0.78);
          coreGrad.addColorStop(0, `rgba(255, 248, 214, ${0.94 * haloAlpha})`);
          coreGrad.addColorStop(0.45, `rgba(255, 224, 130, ${0.6 * haloAlpha})`);
          coreGrad.addColorStop(0.75, `rgba(255, 255, 255, ${0.2 * haloAlpha})`);
          coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, maxR * 0.78, 0, Math.PI * 2);
          ctx.fill();

          const rayGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
          rayGrad.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
          rayGrad.addColorStop(0.5, 'rgba(255, 244, 204, 0.4)');
          rayGrad.addColorStop(0.85, 'rgba(255, 255, 255, 0.1)');
          rayGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = rayGrad;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(raySpin);
          const rayCount = 12;
          for (let i = 0; i < rayCount; i++) {
            const a0 = i * ((Math.PI * 2) / rayCount);
            const halfSpread = 0.115;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a0 + halfSpread) * maxR, Math.sin(a0 + halfSpread) * maxR);
            ctx.lineTo(Math.cos(a0 - halfSpread) * maxR, Math.sin(a0 - halfSpread) * maxR);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();

          for (const [sxF, syF, phaseOff] of sparkles) {
            const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((pulsePhase + phaseOff) * 2 * Math.PI));
            const sx = w * sxF;
            const sy = h * syF;
            const sr = Math.min(w, h) * 0.045 * (0.75 + 0.35 * tw);
            ctx.fillStyle = `rgba(255,255,255,${0.88 * tw})`;
            ctx.beginPath();
            ctx.moveTo(sx, sy - sr);
            ctx.quadraticCurveTo(sx, sy, sx + sr, sy);
            ctx.quadraticCurveTo(sx, sy, sx, sy + sr);
            ctx.quadraticCurveTo(sx, sy, sx - sr, sy);
            ctx.quadraticCurveTo(sx, sy, sx, sy - sr);
            ctx.closePath();
            ctx.fill();
          }

          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [centerYFrac, sparkles]);

  return <canvas ref={canvasRef} className="w-full h-full block pointer-events-none" />;
};

/* ---------- Win Level Dialog ---------- */
interface WinLevelDialogProps {
  levelNumber: number;
  starsEarned?: number;
  onNext: () => void;
  onBonusAd: () => void;
}

export const WinLevelDialog: React.FC<WinLevelDialogProps> = ({
  levelNumber,
  onNext,
  onBonusAd,
}) => {
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 px-4 py-4 select-none">
      <div className="relative w-[min(88%,365px,calc(90dvh*408/605))] aspect-[408/605] drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]">
        <img
          src="/drawable/popup_level_win.png"
          alt={`Level ${levelNumber} Complete`}
          className="w-full h-full object-contain block pointer-events-none"
        />

        {/* Arched LEVEL N text on top blue ribbon */}
        <ArchedRibbonCanvas
          text={`LEVEL ${levelNumber}`}
          startXFrac={0.25}
          endXFrac={0.75}
          endBaselineYFrac={0.104}
          midBaselineYFrac={0.097}
          fontSizeWFrac={0.118}
          maxWidthFrac={0.41}
          shadowColor="#031845"
          outlineColor="#062666"
        />

        {/* Crisp Perfect! logo centered between stars */}
        <img
          src="/drawable/txt_win_perfect.png"
          alt="Perfect!"
          className="absolute left-1/2 -translate-x-1/2 top-[25.8%] -translate-y-1/2 w-[46.5%] aspect-[798/228] object-contain pointer-events-none"
        />

        {/* Golden reward panel with baked +20 gold coin pile */}
        <div className="absolute left-1/2 -translate-x-1/2 top-[38.2%] w-[78%] aspect-[596/358] flex items-center justify-center pointer-events-none">
          <img src="/drawable/panel_win_reward.png" alt="" className="w-full h-full object-contain" />
          <img
            src="/drawable/img_win_coins_20.png"
            alt="+20 Coins Reward"
            className="absolute h-[84%] w-auto max-w-[90%] object-contain translate-y-[1.5%]"
          />
        </div>

        {/* Red NEXT and Blue Getx20 400 side-by-side */}
        <div className="absolute left-1/2 -translate-x-1/2 top-[82.2%] -translate-y-1/2 w-[83.8%] flex items-center justify-between gap-[3.3%]">
          <button
            type="button"
            onClick={onNext}
            className="w-[48.3%] aspect-[425/180] active:scale-95 transition-transform cursor-pointer"
            aria-label="NEXT"
          >
            <img src="/drawable/btn_win_next.png" alt="NEXT" className="w-full h-full object-contain" />
          </button>
          <button
            type="button"
            onClick={onBonusAd}
            className="w-[48.3%] aspect-[425/181] active:scale-95 transition-transform cursor-pointer"
            aria-label="Get x20 400"
          >
            <img src="/drawable/btn_win_get_bonus.png" alt="Get x20 400" className="w-full h-full object-contain" />
          </button>
        </div>
      </div>
    </div>
  );
};

/* ---------- Lose Level Dialog ---------- */
interface LoseLevelDialogProps {
  levelNumber?: number;
  coins: number;
  onReviveAd: () => void;
  onReviveCoins: () => void;
  onRestart: () => void;
}

export const LoseLevelDialog: React.FC<LoseLevelDialogProps> = ({
  levelNumber = 1,
  onReviveAd,
  onReviveCoins,
  onRestart,
}) => {
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 px-4 py-4 select-none">
      <div className="relative w-[min(88%,365px,calc(90dvh*932/1602))] aspect-[932/1602] drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]">
        <img
          src="/drawable/popup_level_lose_red.png"
          alt={`Level ${levelNumber} failed popup`}
          className="w-full h-full object-contain block pointer-events-none"
        />

        {/* LEVEL N on top red ribbon */}
        <ArchedRibbonCanvas
          text={`LEVEL ${levelNumber}`}
          startXFrac={0.27}
          endXFrac={0.73}
          endBaselineYFrac={0.075}
          midBaselineYFrac={0.073}
          fontSizeWFrac={0.112}
          maxWidthFrac={0.43}
          shadowColor="#3B0202"
          outlineColor="#520404"
        />

        {/* Side-by-side Orange Get and Teal 2000 buttons */}
        <div className="absolute left-1/2 -translate-x-1/2 top-[80.5%] -translate-y-1/2 w-[84.6%] flex items-center justify-between gap-[4.2%]">
          <button
            type="button"
            onClick={onReviveAd}
            className="relative flex-1 aspect-[198/91] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
            aria-label="Get"
          >
            <img src="/drawable/btn_lose_get_orange.png" alt="" className="w-full h-full object-fill" />
            <span className="absolute inset-0 flex items-center justify-center pl-[31%] pb-[3%] font-['Lilita_One'] text-white text-[clamp(16px,5.2vw,23px)] outline-orange leading-none">
              Get
            </span>
          </button>

          <button
            type="button"
            onClick={onReviveCoins}
            className="relative flex-1 aspect-[196/91] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
            aria-label="2000 Coins"
          >
            <img src="/drawable/btn_lose_coins_teal.png" alt="" className="w-full h-full object-fill" />
            <span className="absolute inset-0 flex items-center justify-center pl-[33%] pb-[3%] font-['Lilita_One'] text-white text-[clamp(14px,4.4vw,20px)] outline-teal leading-none">
              2000
            </span>
          </button>
        </div>

        {/* Underlined Restart action centered below button row */}
        <button
          type="button"
          onClick={onRestart}
          className="absolute left-1/2 -translate-x-1/2 top-[90.8%] -translate-y-1/2 px-5 py-2 flex flex-col items-center active:scale-95 transition-transform cursor-pointer"
        >
          <span className="font-['Lilita_One'] text-white text-[clamp(15px,5vw,21px)] outline-red leading-none">
            Restart
          </span>
          <span className="mt-1 w-16 h-[3.5px] rounded-full bg-white border border-[#3E0505]" />
        </button>
      </div>
    </div>
  );
};

/* ---------- Pause & Home Settings Overlay (1:1 Kotlin SettingsPopupOverlay) ---------- */
interface PauseSettingsDialogProps {
  levelNumber: number;
  highestLevelUnlocked: number;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  cloudSaveEnabled: boolean;
  languageLabel: string;
  passengerSizeScale: number;
  passengerHeadScale: number;
  passengerWidthScale: number;
  passengerHeightScale: number;
  onToggleSound: (enabled: boolean) => void;
  onToggleVibration: (enabled: boolean) => void;
  onToggleCloudSave: (enabled: boolean) => void;
  onCycleLanguage: () => void;
  onSetPassengerSizeScale: (v: number) => void;
  onSetPassengerHeadScale: (v: number) => void;
  onSetPassengerWidthScale: (v: number) => void;
  onSetPassengerHeightScale: (v: number) => void;
  onResetPassengerTuning: () => void;
  onJumpToLevel: (level: number) => void;
  onOpenHelp: () => void;
  onResume: () => void;
  onRestart?: () => void;
  onHome?: () => void;
  onResetProgress?: () => void;
}

export const PauseSettingsDialog: React.FC<PauseSettingsDialogProps> = ({
  levelNumber,
  soundEnabled,
  vibrationEnabled,
  cloudSaveEnabled,
  passengerSizeScale,
  passengerHeadScale,
  passengerWidthScale,
  passengerHeightScale,
  onToggleSound,
  onToggleVibration,
  onToggleCloudSave,
  onSetPassengerSizeScale,
  onSetPassengerHeadScale,
  onSetPassengerWidthScale,
  onSetPassengerHeightScale,
  onResetPassengerTuning,
  onJumpToLevel,
  onOpenHelp,
  onResume,
  onRestart,
  onHome,
  onResetProgress,
}) => {
  const isHomeSettings = !onHome;
  const [showLevelsPanel, setShowLevelsPanel] = useState(false);
  const [showLevelJumpDialog, setShowLevelJumpDialog] = useState(false);
  const [showPassengerTuner, setShowPassengerTuner] = useState(false);
  const [isAdjustingSize, setIsAdjustingSize] = useState(false);
  const [activeLegalDoc, setActiveLegalDoc] = useState<'Terms' | 'Privacy' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const ghostTimerRef = useRef<number | null>(null);
  const pulsePreviewGhost = () => {
    setIsAdjustingSize(true);
    if (ghostTimerRef.current) window.clearTimeout(ghostTimerRef.current);
    ghostTimerRef.current = window.setTimeout(() => setIsAdjustingSize(false), 950);
  };

  useEffect(() => {
    return () => {
      if (ghostTimerRef.current) window.clearTimeout(ghostTimerRef.current);
    };
  }, []);

  if (showPassengerTuner && !isHomeSettings) {
    return (
      <div
        className="absolute inset-0 z-50 flex items-end justify-center px-3 pb-3 select-none"
        onClick={() => setShowPassengerTuner(false)}
      >
        <div
          className="w-full max-w-[440px] rounded-[20px] bg-gradient-to-b from-[#FCF4E8] to-[#F3DEC0] border-[3px] border-[#2475E6] px-3 py-2.5 shadow-2xl space-y-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <span className="font-['Fredoka'] font-extrabold text-[15px] text-[#163569]">
              Bottle Live Tuner
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onResetPassengerTuning}
                className="px-2.5 py-1 rounded-[10px] bg-[#FF8C00] text-white font-['Fredoka'] font-extrabold text-xs cursor-pointer active:scale-95"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setShowPassengerTuner(false)}
                className="px-3 py-1 rounded-[10px] bg-[#1E9E47] text-white font-['Fredoka'] font-extrabold text-xs cursor-pointer active:scale-95"
              >
                Done
              </button>
            </div>
          </div>
          <TunerSliderRow label="Overall Size" value={passengerSizeScale} min={0.65} max={1.5} onChange={onSetPassengerSizeScale} />
          <TunerSliderRow label="Neck / Cap" value={passengerHeadScale} min={0.65} max={1.65} onChange={onSetPassengerHeadScale} />
          <TunerSliderRow label="Width (Mota)" value={passengerWidthScale} min={0.65} max={1.65} onChange={onSetPassengerWidthScale} />
          <TunerSliderRow label="Height (Lamba)" value={passengerHeightScale} min={0.65} max={1.65} onChange={onSetPassengerHeightScale} />
        </div>
      </div>
    );
  }

  const sizePct = Math.round(passengerSizeScale * 100);
  const chromeOpacity = isAdjustingSize && !isHomeSettings ? 'opacity-15' : 'opacity-100';

  return (
    <div
      className={`absolute inset-0 z-50 flex items-center justify-center px-2 py-2.5 select-none transition-colors duration-150 ${
        isAdjustingSize && !isHomeSettings
          ? 'bg-black/10'
          : isHomeSettings
          ? 'bg-black/78'
          : 'bg-black/86'
      }`}
      onClick={onResume}
    >
      <div
        className={`relative ${
          isHomeSettings
            ? 'w-[min(88%,380px,calc(68dvh*950/1050))] aspect-[950/1050]'
            : 'w-[min(94%,396px,calc(90dvh*1058/1442))] aspect-[1058/1442]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Base Settings Frame ("Settings" already baked into top blue ribbon!) */}
        <img
          src={isHomeSettings ? '/drawable/popup_settings_home.png' : '/drawable/popup_settings.png'}
          alt="Settings"
          className={`w-full h-full object-contain block pointer-events-none drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)] transition-opacity ${chromeOpacity}`}
        />

        {/* Top-Right Close Button protruding on ribbon corner */}
        <button
          type="button"
          onClick={onResume}
          className={`absolute -translate-x-1/2 -translate-y-1/2 ${
            isHomeSettings ? 'left-[95.6%] top-[16.9%]' : 'left-[94.6%] top-[11.4%]'
          } w-[15%] aspect-square flex items-center justify-center active:scale-90 transition-transform cursor-pointer`}
          aria-label="Close Settings"
        >
          <span className="w-[95%] h-[95%] rounded-full bg-[#131D3A] flex items-center justify-center p-[2px]">
            <img src="/drawable/btn_settings_close.png" alt="" className="w-full h-full object-contain" />
          </span>
        </button>

        {/* Cream Rounded Tray behind the 3 top icon buttons (Sound, Vibrate, Guide) */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 ${
            isHomeSettings ? 'top-[25.4%] w-[79%] h-[16.4%]' : 'top-[17.2%] w-[80%] h-[15%]'
          } transition-opacity ${chromeOpacity}`}
        >
          <SettingsCreamTrayCanvas />
          <div className="absolute inset-0 flex items-center justify-evenly px-[3%]">
            {/* 1. Sound On/Off */}
            <button
              type="button"
              onClick={() => onToggleSound(!soundEnabled)}
              className="w-[22%] h-[78%] flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
              aria-label={soundEnabled ? 'Sound On' : 'Sound Off'}
            >
              <img
                src={soundEnabled ? '/drawable/btn_settings_sound_on.png' : '/drawable/btn_settings_sound_off.png'}
                alt=""
                className="w-full h-full object-contain"
              />
            </button>

            {/* 2. Vibrate (diagonal red slash when off, matching Kotlin) */}
            <button
              type="button"
              onClick={() => onToggleVibration(!vibrationEnabled)}
              className="relative w-[22%] h-[78%] flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
              aria-label={vibrationEnabled ? 'Vibration On' : 'Vibration Off'}
            >
              <img src="/drawable/btn_settings_vibrate.png" alt="" className="w-full h-full object-contain" />
              {!vibrationEnabled && (
                <svg viewBox="0 0 100 100" className="absolute inset-[14%] w-[72%] h-[72%] pointer-events-none">
                  <line
                    x1="14"
                    y1="86"
                    x2="86"
                    y2="14"
                    stroke="#FF2B3D"
                    strokeWidth="12"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </button>

            {/* 3. Guide / Tropical Themes Panel */}
            <button
              type="button"
              onClick={() => setShowLevelsPanel(true)}
              className="w-[22%] h-[78%] flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
              aria-label="Themes & Stages"
            >
              <img src="/drawable/btn_settings_guide.png" alt="" className="w-full h-full object-contain" />
            </button>
          </div>
        </div>

        {/* Middle Action Buttons */}
        {!isHomeSettings ? (
          <>
            {/* In-Game Row 1: Resume (green) + Replay (orange) */}
            <div
              className={`absolute inset-x-0 top-[34.4%] flex items-center justify-center gap-[4.5%] transition-opacity ${chromeOpacity}`}
            >
              <PausePillBtn
                label="Resume"
                bg="/drawable/btn_pause_pill.png"
                outlineCls="outline-green"
                onClick={onResume}
                className="w-[34.5%] aspect-[202/79]"
              />
              {onRestart && (
                <PausePillBtn
                  label="Replay"
                  bg="/drawable/btn_pause_pill_orange.png"
                  outlineCls="outline-orange"
                  onClick={onRestart}
                  className="w-[34.5%] aspect-[202/79]"
                />
              )}
            </div>

            {/* In-Game Row 2: Home (red) + Support (purple) */}
            <div
              className={`absolute inset-x-0 top-[46.4%] flex items-center justify-center gap-[4.5%] transition-opacity ${chromeOpacity}`}
            >
              {onHome && (
                <PausePillBtn
                  label="Home"
                  bg="/drawable/btn_pause_pill_red.png"
                  outlineCls="outline-red"
                  onClick={onHome}
                  className="w-[34.5%] aspect-[202/79]"
                />
              )}
              <PausePillBtn
                label="Support"
                bg="/drawable/btn_pause_pill_purple.png"
                outlineCls="outline-purple"
                onClick={onOpenHelp}
                className="w-[34.5%] aspect-[202/79]"
              />
            </div>

            {/* In-Game Select Level Blue Pill */}
            <button
              type="button"
              onClick={() => setShowLevelJumpDialog(true)}
              className={`absolute left-1/2 -translate-x-1/2 top-[59.2%] w-[68%] h-[8.8%] rounded-full bg-white p-[2.5px] shadow-md active:scale-95 transition-all cursor-pointer ${chromeOpacity}`}
            >
              <div className="w-full h-full rounded-full bg-[#0A397A] pb-[3px]">
                <div className="relative w-full h-full rounded-full bg-gradient-to-b from-[#42B8FF] via-[#1A78F0] to-[#0E58C8] border border-[#0D4494] flex items-center justify-center gap-1.5 overflow-hidden">
                  <div className="absolute top-[2px] inset-x-2 h-[28%] rounded-full bg-gradient-to-b from-white/50 to-white/10 pointer-events-none" />
                  <span className="text-white text-xs leading-none">▶</span>
                  <span className="font-['Lilita_One'] text-white text-[clamp(13px,3.8vw,17px)] outline-blue leading-none">
                    Select Level (L{levelNumber})
                  </span>
                </div>
              </div>
            </button>

            {/* Passenger Size Live Slider Panel */}
            <div className="absolute left-1/2 -translate-x-1/2 top-[73.8%] w-[78%] rounded-[14px] bg-gradient-to-b from-[#FCF2E3] to-[#F3DEC0] border-2 border-[#D6AB7B] px-2.5 py-1.5 flex flex-col justify-between gap-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-['Fredoka'] font-extrabold text-[11px] sm:text-xs text-[#1A3A70] leading-none">
                  Bottle Size
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowPassengerTuner(true)}
                    className="rounded-lg bg-[#1E9E47] px-2 py-0.5 font-['Fredoka'] font-extrabold text-[10px] text-white cursor-pointer active:scale-95"
                  >
                    Cap • W • H
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      pulsePreviewGhost();
                      onSetPassengerSizeScale(1);
                    }}
                    className={`rounded-lg px-2 py-0.5 font-['Fredoka'] font-extrabold text-[10px] text-white cursor-pointer active:scale-95 ${
                      sizePct === 100 ? 'bg-[#2878E8]' : 'bg-[#FF8C00]'
                    }`}
                  >
                    {sizePct}%
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    pulsePreviewGhost();
                    onSetPassengerSizeScale(Math.max(0.65, Number((passengerSizeScale - 0.05).toFixed(2))));
                  }}
                  className="w-7 h-6 rounded-lg bg-[#2475E6] text-white font-['Fredoka'] font-extrabold text-sm flex items-center justify-center cursor-pointer active:scale-95"
                >
                  −
                </button>
                <input
                  type="range"
                  min={0.65}
                  max={1.5}
                  step={0.05}
                  value={passengerSizeScale}
                  onChange={(e) => {
                    pulsePreviewGhost();
                    onSetPassengerSizeScale(parseFloat(e.target.value));
                  }}
                  className="flex-1 accent-[#FF8C00] cursor-pointer"
                  aria-label="Bottle Size"
                />
                <button
                  type="button"
                  onClick={() => {
                    pulsePreviewGhost();
                    onSetPassengerSizeScale(Math.min(1.5, Number((passengerSizeScale + 0.05).toFixed(2))));
                  }}
                  className="w-7 h-6 rounded-lg bg-[#2475E6] text-white font-['Fredoka'] font-extrabold text-sm flex items-center justify-center cursor-pointer active:scale-95"
                >
                  +
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Home Row 1: Support (gold) + Select Level (blue) */}
            <div className="absolute inset-x-0 top-[43.6%] flex items-center justify-center gap-[4%]">
              <PausePillBtn
                label="Support"
                bg="/drawable/btn_pause_pill_gold.png"
                outlineCls="outline-gold"
                onClick={onOpenHelp}
                className="w-[36.5%] aspect-[202/74]"
              />
              <button
                type="button"
                onClick={() => setShowLevelJumpDialog(true)}
                className="w-[40%] aspect-[202/68] rounded-full bg-white p-[2px] shadow-md active:scale-95 transition-transform cursor-pointer"
              >
                <div className="w-full h-full rounded-full bg-[#0A397A] pb-[3px]">
                  <div className="relative w-full h-full rounded-full bg-gradient-to-b from-[#42B8FF] via-[#1A78F0] to-[#0E58C8] border border-[#0D4494] flex items-center justify-center gap-1 overflow-hidden">
                    <div className="absolute top-[2px] inset-x-2 h-[28%] rounded-full bg-gradient-to-b from-white/50 to-white/10 pointer-events-none" />
                    <span className="text-white text-[11px] leading-none">▶</span>
                    <span className="font-['Lilita_One'] text-white text-[clamp(12px,3.4vw,15px)] outline-blue leading-none">
                      Select Level
                    </span>
                  </div>
                </div>
              </button>
            </div>

            {/* Home Row 2: Reset Progress Glossy Orange Pill */}
            <div className="absolute left-1/2 -translate-x-1/2 top-[56.2%] w-[62%] h-[10.5%] flex items-center justify-center">
              {confirmReset && onResetProgress ? (
                <div className="w-full flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      onResetProgress();
                    }}
                    className="flex-1 py-2 rounded-full bg-[#E04800] border-2 border-white text-white font-['Lilita_One'] text-xs outline-orange cursor-pointer active:scale-95"
                  >
                    Confirm Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="flex-1 py-2 rounded-full bg-slate-600 border-2 border-white text-white font-['Lilita_One'] text-xs cursor-pointer active:scale-95"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => (onResetProgress ? setConfirmReset(true) : onRestart?.())}
                  className="w-full h-full rounded-full bg-white p-[2.5px] shadow-md active:scale-95 transition-transform cursor-pointer"
                >
                  <div className="w-full h-full rounded-full bg-[#7A2200] pb-[3.5px]">
                    <div className="relative w-full h-full rounded-full bg-gradient-to-b from-[#FFAC1C] via-[#FF6D00] to-[#E04800] border border-[#9E3000] flex items-center justify-center gap-1.5 overflow-hidden">
                      <div className="absolute top-[2px] inset-x-2 h-[28%] rounded-full bg-gradient-to-b from-white/50 to-white/10 pointer-events-none" />
                      <span className="text-white text-base leading-none font-bold">↻</span>
                      <span className="font-['Lilita_One'] text-white text-[clamp(14px,4vw,18px)] outline-orange leading-none">
                        Reset Progress
                      </span>
                    </div>
                  </div>
                </button>
              )}
            </div>

            {/* Home Row 3: Terms (red) + Privacy (green) */}
            <div className="absolute inset-x-0 top-[68.8%] flex items-center justify-center gap-[4.5%]">
              <PausePillBtn
                label="Terms"
                bg="/drawable/btn_pause_pill_red.png"
                outlineCls="outline-red"
                onClick={() => setActiveLegalDoc('Terms')}
                className="w-[34.5%] aspect-[202/79]"
              />
              <PausePillBtn
                label="Privacy"
                bg="/drawable/btn_pause_pill.png"
                outlineCls="outline-green"
                onClick={() => setActiveLegalDoc('Privacy')}
                className="w-[34.5%] aspect-[202/79]"
              />
            </div>
          </>
        )}

        {/* Bottom Cloud Save label + ON/OFF toggle */}
        <div
          className={`absolute left-[13%] ${
            isHomeSettings ? 'top-[87.8%]' : 'top-[90%]'
          } -translate-y-1/2 w-[74%] flex items-center justify-between gap-[3%] transition-opacity ${chromeOpacity}`}
        >
          <img
            src="/drawable/lbl_settings_cloud_save.png"
            alt="Cloud Save"
            className="w-[62%] h-auto object-contain pointer-events-none"
          />
          <button
            type="button"
            onClick={() => onToggleCloudSave(!cloudSaveEnabled)}
            className="w-[27.5%] aspect-[194/131] flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
            aria-label={cloudSaveEnabled ? 'Cloud Save On' : 'Cloud Save Off'}
          >
            <img
              src={cloudSaveEnabled ? '/drawable/btn_settings_cloud_on.png' : '/drawable/btn_settings_cloud_off.png'}
              alt=""
              className="w-full h-full object-contain"
            />
          </button>
        </div>

        {/* Inner Tropical Themes & Stages Subpanel (triggered by Guide button) */}
        {showLevelsPanel && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 ${
              isHomeSettings ? 'top-[16.5%] h-[78%]' : 'top-[13.5%] h-[72%]'
            } w-[88%] flex items-end justify-center z-20`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-[96%] aspect-[935/1253]">
              <img
                src="/drawable/panel_settings_levels.png"
                alt="Theme Stages"
                className="w-full h-full object-contain block"
              />
              <button
                type="button"
                onClick={() => setShowLevelsPanel(false)}
                className="absolute left-[96.2%] top-[4.4%] -translate-x-1/2 -translate-y-1/2 w-[15%] aspect-square active:scale-90 transition-transform cursor-pointer"
                aria-label="Close Stages Panel"
              >
                <img src="/drawable/btn_panel_close_red.png" alt="" className="w-full h-full object-contain" />
              </button>
            </div>
          </div>
        )}

        {/* Inner Terms / Privacy Legal Document Overlay */}
        {activeLegalDoc && (
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[84%] h-[72%] z-20 rounded-[20px] bg-gradient-to-b from-[#FCF4E8] to-[#F3DEC0] border-[3px] border-[#2475E6] p-3.5 flex flex-col gap-2.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-['Lilita_One'] text-[19px] text-[#163569]">
                {activeLegalDoc === 'Terms' ? 'Terms of Service' : 'Privacy Policy'}
              </span>
              <button
                type="button"
                onClick={() => setActiveLegalDoc(null)}
                className="w-8 h-8 cursor-pointer active:scale-90"
                aria-label="Close Document"
              >
                <img src="/drawable/btn_panel_close_red.png" alt="" className="w-full h-full object-contain" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto font-['Fredoka'] text-sm leading-relaxed text-[#28416B]">
              {activeLegalDoc === 'Terms'
                ? 'By playing Bus Jam, you agree to use the game fairly for personal entertainment. Virtual coins, boosters, and level progress are stored locally or synced when Cloud Save is enabled and carry no real-world monetary value.'
                : 'Bus Jam respects your privacy. Game settings, sound preferences, and level progress remain on your device unless you choose to enable Cloud Save. We do not sell personal data to third parties.'}
            </div>
          </div>
        )}

        {/* Inner Select Level Card Overlay (matches Kotlin SelectLevelDialogCard) */}
        {showLevelJumpDialog && (
          <SelectLevelCardOverlay
            currentLevel={levelNumber}
            tall={isHomeSettings}
            onSelectLevel={(lvl) => {
              setShowLevelJumpDialog(false);
              onJumpToLevel(lvl);
            }}
            onDismiss={() => setShowLevelJumpDialog(false)}
          />
        )}
      </div>
    </div>
  );
};

const PausePillBtn: React.FC<{
  label: string;
  bg: string;
  outlineCls: string;
  onClick: () => void;
  className?: string;
}> = ({ label, bg, outlineCls, onClick, className = '' }) => (
  <button
    type="button"
    onClick={onClick}
    className={`relative ${className} flex items-center justify-center active:scale-95 transition-transform cursor-pointer`}
  >
    <img src={bg} alt="" className="w-full h-full object-contain pointer-events-none" />
    <span
      className={`absolute inset-0 flex items-center justify-center pb-[2%] font-['Lilita_One'] text-white text-[clamp(14px,4.2vw,19px)] ${outlineCls} leading-none pointer-events-none`}
    >
      {label}
    </span>
  </button>
);

const SelectLevelCardOverlay: React.FC<{
  currentLevel: number;
  tall: boolean;
  onSelectLevel: (lvl: number) => void;
  onDismiss: () => void;
}> = ({ currentLevel, tall, onSelectLevel, onDismiss }) => {
  const [valStr, setValStr] = useState(String(currentLevel));
  const parsed = Math.min(999, Math.max(1, parseInt(valStr, 10) || currentLevel));

  return (
    <div
      className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[88%] ${
        tall ? 'h-[76%]' : 'h-[64%]'
      } z-20 rounded-[22px] bg-gradient-to-b from-[#FCF4E8] to-[#F3DEC0] border-[3px] border-[#2475E6] p-3.5 flex flex-col justify-between shadow-2xl`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <span className="font-['Lilita_One'] text-[20px] text-[#163569]">Select Level</span>
        <button
          type="button"
          onClick={onDismiss}
          className="w-8 h-8 cursor-pointer active:scale-90"
          aria-label="Close Select Level"
        >
          <img src="/drawable/btn_panel_close_red.png" alt="" className="w-full h-full object-contain" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3, 4, 5, 6].map((lvl) => {
          const isCur = lvl === currentLevel;
          return (
            <button
              key={lvl}
              type="button"
              onClick={() => onSelectLevel(lvl)}
              className={`h-11 rounded-[14px] font-['Fredoka'] font-extrabold text-sm text-white border-2 cursor-pointer active:scale-95 transition-transform ${
                isCur
                  ? 'bg-gradient-to-b from-[#42DC5A] to-[#15A82C] border-[#0A6618]'
                  : 'bg-gradient-to-b from-[#42B8FF] to-[#1A78F0] border-[#0D4494]'
              }`}
            >
              Level {lvl}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setValStr(String(Math.max(1, parsed - 1)))}
          className="w-11 h-11 rounded-xl bg-[#2475E6] text-white font-['Fredoka'] font-extrabold text-xl cursor-pointer active:scale-95"
        >
          −
        </button>
        <input
          type="number"
          min={1}
          max={999}
          value={valStr}
          onChange={(e) => setValStr(e.target.value.replace(/\D/g, '').slice(0, 3))}
          className="flex-1 min-w-0 h-11 rounded-xl bg-white border-2 border-[#B38E63] px-2.5 text-center font-['Fredoka'] font-bold text-[#163569] text-base"
          aria-label="Level number"
        />
        <button
          type="button"
          onClick={() => setValStr(String(Math.min(999, parsed + 1)))}
          className="w-11 h-11 rounded-xl bg-[#2475E6] text-white font-['Fredoka'] font-extrabold text-xl cursor-pointer active:scale-95"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => onSelectLevel(parsed)}
          className="h-11 px-3.5 rounded-xl bg-gradient-to-b from-[#42DC5A] to-[#15A82C] border-2 border-[#0A6618] font-['Lilita_One'] text-white text-base cursor-pointer active:scale-95"
        >
          GO
        </button>
      </div>
    </div>
  );
};

const TunerSliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, onChange }) => (
  <div className="flex items-center gap-2">
    <span className="w-24 font-['Fredoka'] font-bold text-xs text-[#163569] truncate">{label}</span>
    <input
      type="range"
      min={min}
      max={max}
      step={0.05}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="flex-1 accent-[#2475E6] cursor-pointer"
    />
    <span className="w-10 text-right font-['Fredoka'] font-extrabold text-xs text-[#2475E6]">
      {Math.round(value * 100)}%
    </span>
  </div>
);

/* ---------- Help Dialog (matches Kotlin CartoonPopupCard HOW TO PLAY) ---------- */
export const HelpDialog: React.FC<{ onDismiss: () => void }> = ({ onDismiss }) => (
  <div
    className="absolute inset-0 z-[65] flex items-center justify-center bg-black/75 px-5 select-none"
    onClick={onDismiss}
  >
    <div
      className="w-full max-w-[348px] rounded-[26px] bg-white border-[3px] border-[#0B1A3E] overflow-hidden shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="bg-[#2980FF] py-3.5 px-4 text-center border-b-2 border-[#0B1A3E]">
        <span className="font-['Fredoka'] font-bold text-xl text-white">HOW TO PLAY</span>
      </div>
      <div className="p-5 space-y-3">
        <HelpStepRow
          step="1"
          title="Tap Clear Pickups"
          desc="Pickups drive in the direction of their bed arrow. Tap unblocked pickups to send them to the loading bay."
        />
        <HelpStepRow
          step="2"
          title="Load Matching Bottles"
          desc="Soda bottles ride the top track and hop cleanly into waiting pickup beds of the same color."
        />
        <HelpStepRow
          step="3"
          title="Watch Slots & Tunnels"
          desc="Don't fill all waiting slots with mismatched pickups! Tunnels spawn extra trucks once space opens."
        />
        <button
          type="button"
          onClick={onDismiss}
          className="mt-2 w-full py-2.5 rounded-2xl bg-gradient-to-b from-[#69DF24] to-[#3EA70B] border-2 border-[#0B1A3E] font-['Lilita_One'] text-lg text-white outline-green active:scale-95 transition-transform cursor-pointer"
        >
          Got It!
        </button>
      </div>
    </div>
  </div>
);

const HelpStepRow: React.FC<{ step: string; title: string; desc: string }> = ({ step, title, desc }) => (
  <div className="flex items-start gap-2.5">
    <div className="w-6 h-6 rounded-full bg-[#2980FF] text-white font-['Lilita_One'] text-sm flex items-center justify-center shrink-0 mt-0.5">
      {step}
    </div>
    <div>
      <div className="font-['Fredoka'] font-bold text-sm text-[#162C56] leading-tight">{title}</div>
      <p className="font-['Fredoka'] text-xs text-slate-600 leading-snug mt-0.5">{desc}</p>
    </div>
  </div>
);

/* ---------- Unlock Slot Dialog (exact popup_parking_slot.png + btn_parking_slot_get.png) ---------- */
export const UnlockSlotDialog: React.FC<{
  slotIndex?: number;
  onWatchAdUnlock: () => void;
  onDismiss: () => void;
}> = ({ onWatchAdUnlock, onDismiss }) => (
  <div
    className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 px-4 select-none"
    onClick={onDismiss}
  >
    <div
      className="relative w-[min(86%,350px,calc(88dvh*406/508))] aspect-[406/508] drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]"
      onClick={(e) => e.stopPropagation()}
    >
      <img
        src="/drawable/popup_parking_slot.png"
        alt="Add one Parking Slot"
        className="w-full h-full object-contain block pointer-events-none"
      />
      <button
        type="button"
        onClick={onDismiss}
        className="absolute left-[94.6%] top-[10.8%] -translate-x-1/2 -translate-y-1/2 w-[13%] aspect-square active:scale-90 transition-transform cursor-pointer"
        aria-label="Close Parking Slot popup"
      >
        <img src="/drawable/btn_panel_close_red.png" alt="" className="w-full h-full object-contain" />
      </button>
      <button
        type="button"
        onClick={onWatchAdUnlock}
        className="absolute left-1/2 -translate-x-1/2 top-[87.4%] -translate-y-1/2 w-[43.5%] aspect-[656/250] active:scale-95 transition-transform cursor-pointer"
        aria-label="Get extra Parking Slot"
      >
        <img src="/drawable/btn_parking_slot_get.png" alt="Get" className="w-full h-full object-contain" />
      </button>
    </div>
  </div>
);

/* ---------- Booster Purchase Dialog (1:1 Kotlin BoosterPurchaseDialog) ---------- */
export const BoosterPurchaseDialog: React.FC<{
  boosterType: BoosterType;
  coins?: number;
  onFreeWithAd: () => void;
  onBuyCoins: () => void;
  onDismiss: () => void;
}> = ({ boosterType, onFreeWithAd, onBuyCoins, onDismiss }) => {
  const meta = BOOSTER_META[boosterType];

  if (boosterType === BoosterType.BOARD) {
    return (
      <div
        className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 px-4 select-none"
        onClick={onDismiss}
      >
        <div
          className="relative w-[min(86%,350px,calc(88dvh*390/538))] aspect-[390/538] drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]"
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src="/drawable/popup_booster_board_red.png"
            alt="Board"
            className="w-full h-full object-fill block pointer-events-none"
          />

          {/* "Board" title centered in red ribbon arch */}
          <div className="absolute inset-x-0 top-[1.4%] h-[12.6%] flex items-center justify-center pointer-events-none">
            <span className="font-['Lilita_One'] text-white text-[clamp(24px,8vw,34px)] outline-red leading-none">
              {meta.title}
            </span>
          </div>

          {/* Close X */}
          <button
            type="button"
            onClick={onDismiss}
            className="absolute left-[90.5%] top-[15.2%] -translate-x-1/2 -translate-y-1/2 w-[14%] aspect-square active:scale-90 transition-transform cursor-pointer"
            aria-label="Close Board popup"
          >
            <img src="/drawable/btn_panel_close_red.png" alt="" className="w-full h-full object-contain" />
          </button>

          {/* Off-white Cream Panel + Purple Board Icon + Brown description */}
          <div className="absolute left-1/2 -translate-x-1/2 top-[27%] w-[85.5%] h-[47.8%] flex items-center justify-center">
            <img
              src="/drawable/panel_booster_cream.png"
              alt=""
              className="w-full h-full object-fill block pointer-events-none"
            />
            <div className="absolute inset-0 px-[6%] py-[8%] flex flex-col items-center justify-evenly text-center pointer-events-none">
              <img
                src="/drawable/ic_booster_board_purple.png"
                alt="Board Booster"
                className="w-[40%] aspect-[340/325] object-contain"
              />
              <p className="font-['Fredoka'] font-bold text-[clamp(12px,3.6vw,16px)] text-[#5D3A1A] leading-tight px-1">
                Force buffered pickups to load matching bottles immediately.
              </p>
            </div>
          </div>

          {/* Bottom side-by-side Orange Get + Teal 200 */}
          <div className="absolute left-1/2 -translate-x-1/2 top-[86%] -translate-y-1/2 w-[85.5%] flex items-center justify-between gap-[4%]">
            <button
              type="button"
              onClick={onFreeWithAd}
              className="relative flex-1 aspect-[198/91] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
            >
              <img src="/drawable/btn_booster_board_get_orange.png" alt="" className="w-full h-full object-fill" />
              <span className="absolute inset-0 flex items-center justify-center pl-[28%] pb-[4%] font-['Lilita_One'] text-white text-[clamp(16px,5vw,23px)] outline-orange leading-none">
                Get
              </span>
            </button>
            <button
              type="button"
              onClick={onBuyCoins}
              className="relative flex-1 aspect-[196/91] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
            >
              <img src="/drawable/btn_booster_board_buy_teal.png" alt="" className="w-full h-full object-fill" />
              <span className="absolute inset-0 flex items-center justify-center pl-[29%] pb-[4%] font-['Lilita_One'] text-white text-[clamp(16px,5vw,23px)] outline-teal leading-none">
                {meta.costCoins}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // REFRESH and VIP_SLOT use baked complete PNG cards with transparent exact hitboxes (matching Kotlin)
  const isVip = boosterType === BoosterType.VIP_SLOT;
  const popupImg = isVip ? '/drawable/popup_booster_vip.png' : '/drawable/popup_booster_refresh.png';

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 px-4 select-none"
      onClick={onDismiss}
    >
      <div
        className={`relative ${
          isVip
            ? 'w-[min(86%,350px,calc(88dvh*890/1143))] aspect-[890/1143]'
            : 'w-[min(86%,350px,calc(88dvh*890/1122))] aspect-[890/1122]'
        } drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]`}
        onClick={(e) => e.stopPropagation()}
      >
        <img src={popupImg} alt={meta.title} className="w-full h-full object-contain block pointer-events-none" />
        <button
          type="button"
          onClick={onDismiss}
          className={`absolute left-[93.2%] ${
            isVip ? 'top-[16.1%]' : 'top-[14.8%]'
          } -translate-x-1/2 -translate-y-1/2 w-[14.5%] aspect-square rounded-full cursor-pointer`}
          aria-label={`Close ${meta.title} popup`}
        />
        <button
          type="button"
          onClick={onFreeWithAd}
          className={`absolute left-[10.5%] ${
            isVip ? 'top-[77.5%]' : 'top-[79%]'
          } w-[37.5%] h-[15.5%] rounded-2xl cursor-pointer active:scale-95`}
          aria-label={`Get ${meta.title}`}
        />
        <button
          type="button"
          onClick={onBuyCoins}
          className={`absolute left-[50.5%] ${
            isVip ? 'top-[77.5%]' : 'top-[79%]'
          } w-[38.5%] h-[15.5%] rounded-2xl cursor-pointer active:scale-95`}
          aria-label={`Buy ${meta.title} for ${meta.costCoins} coins`}
        />
      </div>
    </div>
  );
};

/* ---------- Starter Pack Dialog (1:1 Kotlin StarterPackDialog) ---------- */
const STARTER_SPARKLES: Array<[number, number, number]> = [
  [0.08, 0.34, 0],
  [0.89, 0.16, 0.33],
  [0.92, 0.62, 0.67],
];

export const StarterPackDialog: React.FC<{
  claimed: boolean;
  onClaim: () => void;
  onDismiss: () => void;
}> = ({ claimed, onClaim, onDismiss }) => (
  <div
    className="absolute inset-0 z-50 flex items-center justify-center bg-black/74 px-2 py-2.5 select-none"
    onClick={onDismiss}
  >
    <div
      className="relative w-[min(94%,410px,calc(92dvh*982/1336))] aspect-[982/1336] drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]"
      onClick={(e) => e.stopPropagation()}
    >
      <img
        src="/drawable/popup_starter_pack.png"
        alt="Starter Pack"
        className="w-full h-full object-contain block pointer-events-none"
      />

      {/* Animated Sunbeam Halo + Sparkles behind Chest */}
      <div className="absolute left-1/2 -translate-x-1/2 top-[15.4%] w-[85%] h-[44%] rounded-2xl overflow-hidden pointer-events-none">
        <SunbeamHaloCanvas centerYFrac={0.518} sparkles={STARTER_SPARKLES} />
      </div>

      {/* Red Treasure Chest overflowing with coins + bold x1000 */}
      <div className="absolute left-1/2 -translate-x-1/2 top-[38.2%] -translate-y-1/2 w-[76%] aspect-[654/369] pointer-events-none">
        <img src="/drawable/img_starter_pack_chest_red.png" alt="1000 Coins Chest" className="w-full h-full object-fill" />
        <div className="absolute left-[45.5%] -translate-x-1/2 top-[72%] w-[46%] flex justify-center">
          <span className="font-['Lilita_One'] text-white text-[clamp(22px,8vw,36px)] outline-black leading-none">
            x1000
          </span>
        </div>
      </div>

      {/* Close X */}
      <button
        type="button"
        onClick={onDismiss}
        className="absolute left-[91.6%] top-[13.2%] -translate-x-1/2 -translate-y-1/2 w-[12%] aspect-square active:scale-90 transition-transform cursor-pointer"
        aria-label="Close"
      >
        <img src="/drawable/btn_settings_close.png" alt="" className="w-full h-full object-contain" />
      </button>

      {/* Blue Rewards Tray with VIP x2, Bus x2, Refresh x2 */}
      <div className="absolute left-1/2 -translate-x-1/2 top-[59.2%] w-[54%] h-[15.8%]">
        <img
          src="/drawable/panel_starter_pack_blue_tray.png"
          alt="2 VIP, 2 Bus Clear, 2 Refresh"
          className="w-full h-full object-fill block pointer-events-none"
        />
        <div className="absolute inset-0 px-[6.5%] py-[7.5%] flex items-center justify-evenly pointer-events-none">
          {[
            '/drawable/ic_shop_booster_vip.png',
            '/drawable/ic_shop_booster_bus.png',
            '/drawable/ic_shop_booster_refresh.png',
          ].map((iconSrc) => (
            <div key={iconSrc} className="flex-1 h-full flex flex-col items-center justify-between">
              <img src={iconSrc} alt="" className="w-[88%] h-[62%] object-contain" />
              <span className="font-['Lilita_One'] text-white text-[clamp(13px,4vw,19px)] outline-black leading-none">
                x2
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Price Green Button + 50% OFF badge */}
      <div className="absolute left-1/2 -translate-x-1/2 top-[79.8%] w-[51%] aspect-[594/191]">
        <button
          type="button"
          onClick={() => (claimed ? onDismiss() : onClaim())}
          className={`relative w-full h-full active:scale-95 transition-transform cursor-pointer flex items-center justify-center ${
            claimed ? 'opacity-75' : ''
          }`}
        >
          <img src="/drawable/btn_starter_pack_price_green.png" alt="" className="w-full h-full object-fill" />
          <span className="absolute inset-0 flex items-center justify-center pb-[5%] font-['Lilita_One'] text-white text-[clamp(17px,5.5vw,24px)] outline-green leading-none">
            {claimed ? 'Claimed' : 'Rs 550.00'}
          </span>
        </button>
        {!claimed && (
          <img
            src="/drawable/badge_shop_50_off.png"
            alt="50% OFF"
            className="absolute -top-[18%] -right-[4%] w-[56%] aspect-[404/137] object-contain pointer-events-none"
          />
        )}
      </div>
    </div>
  </div>
);

/* ---------- No Ads Pack Dialog (1:1 Kotlin NoAdsPackDialog) ---------- */
export const NoAdsPackDialog: React.FC<{
  noAdsUnlocked: boolean;
  onClaimPack: () => void;
  onDismiss: () => void;
}> = ({ noAdsUnlocked, onClaimPack, onDismiss }) => (
  <div
    className="absolute inset-0 z-50 flex items-center justify-center bg-black/74 px-2 py-2.5 select-none"
    onClick={onDismiss}
  >
    <div
      className="relative w-[min(94%,410px,calc(92dvh*1024/1536))] aspect-[1024/1536] drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]"
      onClick={(e) => e.stopPropagation()}
    >
      <img
        src="/drawable/popup_no_ads_pack.png"
        alt="No Ads Pack"
        className="w-full h-full object-contain block pointer-events-none"
      />

      <button
        type="button"
        onClick={onDismiss}
        className="absolute left-[91.6%] top-[10.8%] -translate-x-1/2 -translate-y-1/2 w-[12%] aspect-square active:scale-90 transition-transform cursor-pointer"
        aria-label="Close"
      >
        <img src="/drawable/btn_panel_close_red.png" alt="" className="w-full h-full object-contain" />
      </button>

      {/* Upper-center Orange ADS Badge with animated sunbeams behind it */}
      <div className="absolute left-1/2 -translate-x-1/2 top-[32.4%] -translate-y-1/2 w-[64%] aspect-square flex items-center justify-center pointer-events-none">
        <SunbeamHaloCanvas centerYFrac={0.5} />
        <img
          src="/drawable/badge_no_ads_orange.png"
          alt="No Ads"
          className="relative w-[48%] aspect-[354/340] object-contain animate-pulse-glow"
        />
      </div>

      {/* Green VIP reward bar */}
      <img
        src="/drawable/panel_no_ads_rewards.png"
        alt="1 VIP, 1 Bus Clear, 1 Refresh, 1000 Coins"
        className="absolute left-1/2 -translate-x-1/2 top-[49%] w-[72%] aspect-[1823/533] object-contain pointer-events-none"
      />

      {/* Remove ads permanently */}
      <div className="absolute left-1/2 -translate-x-1/2 top-[72%] w-[86%] flex justify-center pointer-events-none">
        <span className="font-['Fredoka'] font-extrabold text-white text-[clamp(14px,4.4vw,20px)] outline-green text-center leading-none">
          Remove ads permanently
        </span>
      </div>

      {/* Glossy Green Price Button */}
      <button
        type="button"
        onClick={() => (noAdsUnlocked ? onDismiss() : onClaimPack())}
        className={`absolute left-1/2 -translate-x-1/2 top-[81.8%] w-[51%] aspect-[594/191] active:scale-95 transition-transform cursor-pointer flex items-center justify-center ${
          noAdsUnlocked ? 'opacity-75' : ''
        }`}
      >
        <img src="/drawable/btn_no_ads_price_green.png" alt="" className="w-full h-full object-fill" />
        <span className="absolute inset-0 flex items-center justify-center pb-[5%] font-['Lilita_One'] text-white text-[clamp(17px,5.5vw,24px)] outline-green leading-none">
          {noAdsUnlocked ? 'Active' : 'Rs 3,350.00'}
        </span>
      </button>
    </div>
  </div>
);

/* ---------- Free Rewards Dialog (1:1 Kotlin FreeRewardsDialog with 4 horizontal tracks) ---------- */
export const FreeRewardsDialog: React.FC<{
  topReadyAtMs: number;
  collectedCount: number;
  resetUntilMs: number;
  onClaimTop: () => void;
  onWatchAdSlot: (slotIdx: number) => void;
  onDismiss: () => void;
}> = ({
  topReadyAtMs,
  collectedCount,
  resetUntilMs,
  onClaimTop,
  onWatchAdSlot,
  onDismiss,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const topRemainingMs = Math.max(0, topReadyAtMs - nowMs);
  const topReady = topRemainingMs <= 0;
  const totalCooldownSecs = Math.floor(Math.max(0, topRemainingMs) / 1000);
  const cdMins = Math.floor(totalCooldownSecs / 60);
  const cdSecs = totalCooldownSecs % 60;

  const resetRemainingMs = Math.max(0, resetUntilMs - nowMs);
  const isResetTimerActive = resetRemainingMs > 0;
  const effectiveCollected = resetUntilMs > 0 && !isResetTimerActive ? 0 : Math.min(4, Math.max(0, collectedCount));

  const slots: Array<{ amount: number; topClass: string }> = [
    { amount: 200, topClass: 'top-[34.29%]' },
    { amount: 300, topClass: 'top-[48.34%]' },
    { amount: 400, topClass: 'top-[62.32%]' },
    { amount: 500, topClass: 'top-[76.63%]' },
  ];

  const resetTotalSecs = Math.floor(resetRemainingMs / 1000);
  const resetHours = Math.floor(resetTotalSecs / 3600);
  const resetMins = Math.floor((resetTotalSecs % 3600) / 60);

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/74 px-2 py-2.5 select-none"
      onClick={onDismiss}
    >
      <div
        className="relative w-[min(94%,410px,calc(92dvh*1003/1502))] aspect-[1003/1502] drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src="/drawable/popup_free_rewards_panel.png"
          alt="Free Rewards"
          className="w-full h-full object-contain block pointer-events-none"
        />

        {/* Close X */}
        <button
          type="button"
          onClick={onDismiss}
          className="absolute left-[92%] top-[8.8%] -translate-x-1/2 -translate-y-1/2 w-[12%] aspect-square active:scale-90 transition-transform cursor-pointer"
          aria-label="Close"
        >
          <img src="/drawable/btn_settings_close.png" alt="" className="w-full h-full object-contain" />
        </button>

        {/* Top centered 100 / Collect now! yellow button */}
        <button
          type="button"
          disabled={!topReady}
          onClick={onClaimTop}
          className={`absolute left-1/2 -translate-x-1/2 top-[21.5%] -translate-y-1/2 w-[41.5%] aspect-[285/92] transition-transform ${
            topReady ? 'active:scale-95 cursor-pointer' : 'cursor-default'
          }`}
        >
          <img
            src={topReady ? '/drawable/btn_free_reward_top_yellow_coin.png' : '/drawable/btn_free_reward_top_black_coin.png'}
            alt=""
            className="w-full h-full object-fill"
          />
          <div
            className={`absolute inset-0 pl-[28.5%] pr-[5.5%] pb-[4%] flex flex-col items-center justify-center leading-none ${
              topReady ? 'outline-brown' : 'outline-black'
            }`}
          >
            <span
              className={`font-['Fredoka'] font-bold text-white leading-none ${
                topReady ? 'text-[clamp(14px,4.5vw,21px)]' : 'text-[clamp(11px,3.2vw,16px)]'
              }`}
            >
              {topReady ? '100' : 'Collect in:'}
            </span>
            <span
              className={`font-['Fredoka'] font-bold text-white leading-tight ${
                topReady ? 'text-[clamp(9px,2.7vw,13px)]' : 'text-[clamp(8.5px,2.5vw,12px)]'
              }`}
            >
              {topReady ? 'Collect now!' : `${cdMins} min ${String(cdSecs).padStart(2, '0')} sec`}
            </span>
          </div>
        </button>

        {/* 4 horizontal track rows inside the 4 dark red slots */}
        {slots.map((slot, idx) => {
          const isCollected = idx < effectiveCollected;
          const isActive = idx === effectiveCollected;
          return (
            <React.Fragment key={slot.amount}>
              <img
                src="/drawable/ic_shop_pack_coins.png"
                alt={`${slot.amount} Coins`}
                className={`absolute left-[13.2%] ${slot.topClass} -translate-y-1/2 w-[11.5%] aspect-[204/188] object-contain pointer-events-none ${
                  isCollected ? 'opacity-45' : 'opacity-100'
                }`}
              />
              <span
                className={`absolute left-[29.5%] ${slot.topClass} -translate-y-1/2 font-['Fredoka'] font-bold text-white text-[clamp(19px,5.8vw,28px)] outline-red leading-none pointer-events-none ${
                  isCollected ? 'opacity-45' : 'opacity-100'
                }`}
              >
                {slot.amount}
              </span>
              {isCollected ? (
                <div
                  className={`absolute right-[11.2%] ${slot.topClass} -translate-y-1/2 w-[34%] aspect-[260/92] flex items-center justify-center pointer-events-none`}
                >
                  <span className="font-['Nunito'] font-extrabold text-white text-[clamp(16px,4.8vw,22px)] drop-shadow">
                    Collected
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!isActive}
                  onClick={() => onWatchAdSlot(idx)}
                  className={`absolute right-[11.2%] ${slot.topClass} -translate-y-1/2 w-[34%] aspect-[260/92] transition-transform ${
                    isActive ? 'active:scale-95 cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <img
                    src={isActive ? '/drawable/btn_free_reward_yellow.png' : '/drawable/btn_free_reward_black.png'}
                    alt=""
                    className="w-full h-full object-fill"
                  />
                  <span
                    className={`absolute inset-0 pl-[24%] pr-[6%] flex items-center justify-center font-['Fredoka'] font-bold text-white text-[clamp(13px,4vw,19px)] leading-none ${
                      isActive ? 'outline-brown' : 'outline-black'
                    }`}
                  >
                    Collect
                  </span>
                </button>
              )}
            </React.Fragment>
          );
        })}

        {/* Bottom footer Reset timer */}
        {effectiveCollected > 0 && isResetTimerActive && (
          <div className="absolute left-1/2 -translate-x-1/2 top-[87.5%] w-[84%] flex justify-center pointer-events-none">
            <span className="font-['Fredoka'] font-bold text-white text-[clamp(15px,4.8vw,22px)] outline-red leading-none">
              Resets in {resetHours}h {resetMins}m
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------- Rewarded Ad Preview Overlay ---------- */
export const RewardedAdOverlay: React.FC<{
  visible: boolean;
  label: string;
  onComplete: () => void;
  onCancel: () => void;
}> = ({ visible, label, onComplete, onCancel }) => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!visible) {
      setProgress(0);
      return;
    }
    const start = performance.now();
    const durationMs = 1600;
    const id = window.setInterval(() => {
      const pct = Math.min(100, ((performance.now() - start) / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(id);
        onComplete();
      }
    }, 40);
    return () => window.clearInterval(id);
  }, [visible, onComplete]);

  if (!visible) return null;
  return (
    <div className="absolute inset-0 z-[80] flex items-center justify-center bg-black/85 backdrop-blur-sm px-6 select-none">
      <div className="w-full max-w-[320px] rounded-3xl bg-[#111E38] border-2 border-[#FFD84A] p-5 text-center space-y-4 shadow-2xl">
        <span className="font-['Lilita_One'] text-xl text-white cartoon-outline-sm block">
          Reward Preview
        </span>
        <p className="font-['Fredoka'] text-sm text-sky-100">{label}</p>
        <div className="w-full h-3.5 rounded-full bg-slate-800 overflow-hidden border border-slate-600 p-0.5 flex gap-0.5">
          {Array.from({ length: 16 }, (_, idx) => {
            const filled = progress >= ((idx + 1) / 16) * 100 - 3;
            return (
              <div
                key={idx}
                className={`flex-1 h-full rounded-sm transition-colors duration-75 ${
                  filled ? 'bg-gradient-to-b from-[#72F024] to-[#48B00E]' : 'bg-slate-700/60'
                }`}
              />
            );
          })}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-slate-300 underline cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};

/* ---------- 8 Feature Unlock Popups (1:1 Kotlin) ---------- */
export type FeatureUnlockKind =
  | 'BOARD'
  | 'REFRESH'
  | 'MYSTERY'
  | 'VIP'
  | 'TUNNEL'
  | 'WINTER'
  | 'DESERT'
  | 'CONVEYOR';

export const FeatureUnlockDialog: React.FC<{
  kind: FeatureUnlockKind;
  onContinue: () => void;
}> = ({ kind, onContinue }) => {
  if (kind === 'BOARD') {
    return (
      <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 select-none">
        <div className="relative w-[min(94%,410px,calc(90dvh*433/577))] aspect-[433/577] drop-shadow-2xl">
          <img src="/drawable/popup_board_unlocked.png" alt="Board booster unlocked" className="w-full h-full object-contain" />
          <button
            type="button"
            onClick={onContinue}
            className="absolute left-1/2 -translate-x-1/2 top-[86%] -translate-y-1/2 w-[42%] aspect-[787/275] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
          >
            <img src="/drawable/btn_board_unlocked_green_pill.png" alt="" className="w-full h-full object-fill" />
            <span className="absolute inset-0 pb-[5%] flex items-center justify-center font-['Lilita_One'] text-white text-[clamp(18px,6vw,28px)] outline-green leading-none">
              OK
            </span>
          </button>
        </div>
      </div>
    );
  }

  if (kind === 'REFRESH') {
    return (
      <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 select-none">
        <div className="relative w-[min(94%,410px,calc(90dvh*1086/1448))] aspect-[1086/1448] drop-shadow-2xl">
          <img src="/drawable/popup_refresh_unlocked.png" alt="Refresh booster unlocked" className="w-full h-full object-contain" />
          <button
            type="button"
            onClick={onContinue}
            className="absolute left-1/2 -translate-x-1/2 top-[85.4%] -translate-y-1/2 w-[44%] aspect-[788/276] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
          >
            <img src="/drawable/btn_refresh_unlocked_green_pill.png" alt="" className="w-full h-full object-fill" />
            <span className="absolute inset-0 pb-[4%] flex items-center justify-center font-['Lilita_One'] text-white text-[clamp(20px,6.5vw,30px)] outline-green leading-none">
              OK
            </span>
          </button>
        </div>
      </div>
    );
  }

  if (kind === 'MYSTERY') {
    return (
      <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 select-none">
        <div className="relative w-[min(88%,385px,calc(88dvh*408/612))] aspect-[408/612] drop-shadow-2xl">
          <img src="/drawable/popup_mystery_truck_panel.png" alt="Mystery Truck unlocked" className="w-full h-full object-contain pointer-events-none" />
          <ArchedRibbonCanvas
            text="Mystery Truck"
            startXFrac={0.245}
            endXFrac={0.755}
            endBaselineYFrac={0.106}
            midBaselineYFrac={0.085}
            fontSizeWFrac={0.098}
            maxWidthFrac={0.475}
            shadowColor="#280305"
            outlineColor="#141824"
            sparkles={[
              [0.252, 0.055, 0.018, 0.9],
              [0.742, 0.055, 0.022, 0.95],
              [0.195, 0.205, 0.032, 0.95],
              [0.79, 0.212, 0.03, 0.95],
              [0.295, 0.365, 0.024, 0.92],
              [0.695, 0.562, 0.02, 0.88],
            ]}
          />
          <div className="absolute inset-x-0 top-[20.8%] -translate-y-1/2 flex justify-center pointer-events-none">
            <span className="font-['Lilita_One'] text-white text-[clamp(22px,7vw,31px)] outline-black leading-none">
              UNLOCKED!
            </span>
          </div>
          <img
            src="/drawable/img_mystery_truck_bus.png"
            alt="Mystery Truck"
            className="absolute left-1/2 -translate-x-1/2 top-[45.5%] -translate-y-1/2 w-[56%] aspect-[490/509] object-contain pointer-events-none"
          />
          <div className="absolute inset-x-[8.5%] top-[66.5%] text-center pointer-events-none">
            <p className="font-['Lilita_One'] text-white text-[clamp(13px,4vw,18px)] outline-black leading-snug">
              Mystery trucks reveal their color only when they can drive away.
            </p>
          </div>
          <button
            type="button"
            onClick={onContinue}
            className="absolute left-1/2 -translate-x-1/2 top-[85.8%] -translate-y-1/2 w-[62%] aspect-[834/299] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
          >
            <img src="/drawable/btn_mystery_truck_continue.png" alt="" className="w-full h-full object-fill" />
            <span className="absolute inset-0 pb-[4%] flex items-center justify-center font-['Lilita_One'] text-white text-[clamp(18px,5.5vw,27px)] outline-green leading-none">
              CONTINUE
            </span>
          </button>
        </div>
      </div>
    );
  }

  if (kind === 'VIP') {
    return (
      <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 select-none">
        <div className="relative w-[min(88%,385px,calc(88dvh*1024/1535))] aspect-[1024/1535] drop-shadow-2xl">
          <img src="/drawable/popup_remove_unlocked.png" alt="Remove booster unlocked" className="w-full h-full object-contain pointer-events-none" />
          <ArchedRibbonCanvas
            text="Remove"
            startXFrac={0.27}
            endXFrac={0.73}
            endBaselineYFrac={0.101}
            midBaselineYFrac={0.089}
            fontSizeWFrac={0.132}
            maxWidthFrac={0.45}
            shadowColor="#280305"
            outlineColor="#141824"
          />
          <div className="absolute inset-x-[8.5%] top-[67.8%] text-center pointer-events-none">
            <p className="font-['Lilita_One'] text-white text-[clamp(13px,4vw,18px)] outline-black leading-snug">
              Use a helicopter to move a truck into the VIP buffer slot.
            </p>
          </div>
          <button
            type="button"
            onClick={onContinue}
            className="absolute left-1/2 -translate-x-1/2 top-[86.2%] -translate-y-1/2 w-[58%] aspect-[834/299] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
          >
            <img src="/drawable/btn_mystery_truck_continue.png" alt="" className="w-full h-full object-fill" />
            <span className="absolute inset-0 pb-[4%] flex items-center justify-center font-['Lilita_One'] text-white text-[clamp(20px,6.5vw,30px)] outline-green leading-none">
              OK
            </span>
          </button>
        </div>
      </div>
    );
  }

  if (kind === 'TUNNEL') {
    return (
      <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 select-none">
        <div className="relative w-[min(88%,385px,calc(88dvh*816/1224))] aspect-[816/1224] drop-shadow-2xl">
          <img src="/drawable/popup_tunnel_unlocked.png" alt="Tunnel unlocked" className="w-full h-full object-contain pointer-events-none" />
          <div className="absolute inset-x-[7.5%] top-[70.4%] flex flex-col items-center gap-[5%] text-center">
            <p className="font-['Lilita_One'] text-white text-[clamp(12px,3.6vw,16px)] outline-black leading-tight pointer-events-none">
              Buses inside tunnels come out once the space in front is clear.
            </p>
            <button
              type="button"
              onClick={onContinue}
              className="relative w-[56%] aspect-[834/299] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
            >
              <img src="/drawable/btn_tunnel_continue_green.png" alt="" className="w-full h-full object-fill" />
              <span className="absolute inset-0 pb-[4%] flex items-center justify-center font-['Lilita_One'] text-white text-[clamp(17px,5vw,25px)] outline-green leading-none">
                CONTINUE
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (kind === 'WINTER' || kind === 'DESERT') {
    const isDesert = kind === 'DESERT';
    return (
      <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 select-none">
        <div className="relative w-[min(88%,385px,calc(88dvh*1024/1536))] aspect-[1024/1536] drop-shadow-2xl">
          <img
            src={isDesert ? '/drawable/popup_desert_scene_unlocked.png' : '/drawable/popup_new_scene_unlocked.png'}
            alt="New scene unlocked"
            className="w-full h-full object-contain pointer-events-none"
          />
          <div
            className={`absolute inset-x-[6.5%] ${
              isDesert ? 'top-[74%]' : 'top-[72%]'
            } flex flex-col items-center gap-[6%] text-center`}
          >
            <p className="font-['Lilita_One'] text-white text-[clamp(14px,4.4vw,20px)] outline-black leading-none pointer-events-none">
              Unlocked a new scene!
            </p>
            <button
              type="button"
              onClick={onContinue}
              className="relative w-[62%] aspect-[834/299] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
            >
              <img src="/drawable/btn_new_scene_continue_green.png" alt="" className="w-full h-full object-fill" />
              <span className="absolute inset-0 pb-[4%] flex items-center justify-center font-['Lilita_One'] text-white text-[clamp(18px,5.5vw,27px)] outline-green leading-none">
                CONTINUE
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // CONVEYOR
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 select-none">
      <div className="relative w-[min(88%,385px,calc(88dvh*1024/1536))] aspect-[1024/1536] drop-shadow-2xl">
        <img
          src="/drawable/popup_conveyor_unlocked.png"
          alt="Conveyor unlocked"
          className="w-full h-full object-contain pointer-events-none"
        />
        <div className="absolute inset-x-[6.5%] top-[67.8%] flex flex-col items-center gap-[6%] text-center">
          <p className="font-['Lilita_One'] text-white text-[clamp(14px,4.4vw,19px)] outline-black leading-snug pointer-events-none">
            The bus kept moving on the conveyor belt.
          </p>
          <button
            type="button"
            onClick={onContinue}
            className="relative w-[62%] aspect-[788/276] active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
          >
            <img src="/drawable/btn_conveyor_continue_green.png" alt="" className="w-full h-full object-fill" />
            <span className="absolute inset-0 pb-[4%] flex items-center justify-center font-['Lilita_One'] text-white text-[clamp(18px,5.5vw,27px)] outline-green leading-none">
              CONTINUE
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
