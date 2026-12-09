import { useCallback, useEffect, useRef, useState } from 'react';
import { GameScreen } from './components/GameScreen';
import { HomeScreen } from './components/HomeScreen';
import { prewarmHomeAssets } from './game/busSprites';
import { gameEngine } from './game/engine';

type IrisPhase = 'IDLE' | 'CLOSING' | 'HOLD' | 'OPENING';

export function App() {
  const [, setTick] = useState(0);
  const [inGame, setInGame] = useState(false);

  const irisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const irisStateRef = useRef<{
    phase: IrisPhase;
    elapsedSec: number;
    onMidpoint: (() => void) | null;
  }>({
    phase: 'IDLE',
    elapsedSec: 0,
    onMidpoint: null,
  });

  // Subscribe to gameEngine updates & auto-resume active saved session if player had acted
  useEffect(() => {
    const unsub = gameEngine.subscribe(() => {
      setTick((n) => (n + 1) % 1000000);
    });
    prewarmHomeAssets();
    const resumedMidLevel = gameEngine.startSavedLevelIfNeeded();
    if (resumedMidLevel) {
      setInGame(true);
    }
    return unsub;
  }, []);

  // Main 60fps simulation loop when actively in GameScreen + Iris overlay transition renderer
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (inGame) {
        gameEngine.stepFrame(dt);
      }

      const iris = irisStateRef.current;
      const canvas = irisCanvasRef.current;
      if (iris.phase !== 'IDLE') {
        iris.elapsedSec += dt;
        const closeDur = 0.5;
        const holdDur = 0.16;
        const openDur = 0.54;
        let openFrac = 1;

        if (iris.phase === 'CLOSING') {
          const t = Math.min(1, iris.elapsedSec / closeDur);
          const eased = t * t * (3 - 2 * t);
          openFrac = 1 - eased;
          if (t >= 1) {
            const cb = iris.onMidpoint;
            iris.onMidpoint = null;
            iris.phase = 'HOLD';
            iris.elapsedSec = 0;
            openFrac = 0;
            cb?.();
          }
        } else if (iris.phase === 'HOLD') {
          openFrac = 0;
          if (iris.elapsedSec >= holdDur) {
            iris.phase = 'OPENING';
            iris.elapsedSec = 0;
          }
        } else if (iris.phase === 'OPENING') {
          const t = Math.min(1, iris.elapsedSec / openDur);
          const eased = t * t * (3 - 2 * t);
          openFrac = eased;
          if (t >= 1) {
            iris.phase = 'IDLE';
            iris.elapsedSec = 0;
            openFrac = 1;
          }
        }

        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const w = canvas.clientWidth || 411;
            const h = canvas.clientHeight || 880;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const pw = Math.round(w * dpr);
            const ph = Math.round(h * dpr);
            if (canvas.width !== pw || canvas.height !== ph) {
              canvas.width = pw;
              canvas.height = ph;
            }
            ctx.save();
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, w, h);
            if (iris.phase !== 'IDLE') {
              const maxR = Math.hypot(w * 0.5, h * 0.5) * 1.08;
              const curR = Math.max(0, openFrac * maxR);
              ctx.beginPath();
              ctx.rect(0, 0, w, h);
              ctx.arc(w * 0.5, h * 0.5, curR, 0, Math.PI * 2, true);
              ctx.fillStyle = '#040812';
              ctx.fill('evenodd');
            }
            ctx.restore();
          }
        }
      } else if (canvas && canvas.width > 0) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [inGame]);

  const startIrisTransition = useCallback((onMidpoint: () => void) => {
    const iris = irisStateRef.current;
    if (iris.phase !== 'IDLE') return;
    iris.phase = 'CLOSING';
    iris.elapsedSec = 0;
    iris.onMidpoint = onMidpoint;
  }, []);

  const handlePlayFromHome = useCallback(
    (levelNumber: number) => {
      startIrisTransition(() => {
        gameEngine.transitionToLevel(levelNumber);
        setInGame(true);
      });
    },
    [startIrisTransition]
  );

  const handleJumpToLevelFromHome = useCallback(
    (levelNumber: number) => {
      startIrisTransition(() => {
        gameEngine.jumpToLevel(levelNumber, false);
        setInGame(true);
      });
    },
    [startIrisTransition]
  );

  const handleJumpToLevelInGame = useCallback(
    (levelNumber: number) => {
      startIrisTransition(() => {
        gameEngine.jumpToLevel(levelNumber, false);
      });
    },
    [startIrisTransition]
  );

  const handleNavigateHome = useCallback(() => {
    startIrisTransition(() => {
      gameEngine.onNavigateHomeFromGame();
      setInGame(false);
    });
  }, [startIrisTransition]);

  const uiState = gameEngine.uiState;
  const progress = gameEngine.progress;

  return (
    <div className="w-full h-[100dvh] bg-[#070E1D] flex items-center justify-center overflow-hidden">
      <div className="relative w-[min(100vw,440px,calc(100dvh*0.48))] h-full bg-[#0F1B35] shadow-[0_0_50px_rgba(0,0,0,0.75)] overflow-hidden">
        {inGame ? (
          <GameScreen
            uiState={uiState}
            highestLevelUnlocked={progress.highestLevelUnlocked}
            starterPackClaimed={progress.starterPackClaimed}
            noAdsUnlocked={progress.noAdsUnlocked}
            onNavigateHome={handleNavigateHome}
            onIrisTransitionLevel={handleJumpToLevelInGame}
          />
        ) : (
          <HomeScreen
            progress={progress}
            showNotEnoughCoins={uiState.showNotEnoughCoinsBanner}
            shopNotice={uiState.shopNotice}
            onPlayLevel={handlePlayFromHome}
            onJumpToLevel={handleJumpToLevelFromHome}
          />
        )}

        <canvas
          ref={irisCanvasRef}
          className="absolute inset-0 w-full h-full z-[90] pointer-events-none"
        />
      </div>
    </div>
  );
}

export default App;
