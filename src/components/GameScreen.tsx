import React, { useState } from 'react';
import { gameEngine } from '../game/engine';
import { soundEngine } from '../game/sound';
import { BoosterType, GameOutcome, GameUiState } from '../game/types';
import { GameCanvas } from './GameCanvas';
import {
  BoosterPurchaseDialog,
  CoinPill,
  FeatureUnlockDialog,
  FeatureUnlockKind,
  HelpDialog,
  LevelWinConfettiOverlay,
  LoseLevelDialog,
  NotEnoughCoinsBannerOverlay,
  PauseSettingsDialog,
  RewardedAdOverlay,
  UnlockSlotDialog,
  WinLevelDialog,
} from './GameDialogs';
import { ShopDialog } from './ShopDialog';

interface GameScreenProps {
  uiState: GameUiState;
  highestLevelUnlocked: number;
  starterPackClaimed: boolean;
  noAdsUnlocked: boolean;
  onNavigateHome: () => void;
  onIrisTransitionLevel: (levelNumber: number) => void;
}

const HARD_LEVEL_NUMBERS = new Set([8, 11, 15, 20, 24]);

export const GameScreen: React.FC<GameScreenProps> = ({
  uiState,
  highestLevelUnlocked,
  starterPackClaimed,
  noAdsUnlocked,
  onNavigateHome,
  onIrisTransitionLevel,
}) => {
  const [pendingAd, setPendingAd] = useState<{ label: string; onReward: () => void } | null>(null);

  const isHardLevel = HARD_LEVEL_NUMBERS.has(uiState.levelNumber) || (uiState.levelNumber > 25 && uiState.levelNumber % 5 === 0);
  const canUseBoard = gameEngine.hasStandingBusesForBoardBooster(uiState);

  const activeUnlockKind: FeatureUnlockKind | null = uiState.showBoardUnlockedPopup
    ? 'BOARD'
    : uiState.showRefreshUnlockedPopup
    ? 'REFRESH'
    : uiState.showMysteryTruckUnlockedPopup
    ? 'MYSTERY'
    : uiState.showRemoveUnlockedPopup
    ? 'VIP'
    : uiState.showTunnelUnlockedPopup
    ? 'TUNNEL'
    : uiState.showNewSceneUnlockedPopup
    ? 'WINTER'
    : uiState.showDesertSceneUnlockedPopup
    ? 'DESERT'
    : uiState.showConveyorUnlockedPopup
    ? 'CONVEYOR'
    : null;

  const handleContinueUnlock = () => {
    switch (activeUnlockKind) {
      case 'BOARD':
        gameEngine.confirmBoardUnlockedAndStartNextLevel();
        break;
      case 'REFRESH':
        gameEngine.confirmRefreshUnlockedAndStartNextLevel();
        break;
      case 'MYSTERY':
        gameEngine.confirmMysteryTruckUnlockedAndStartNextLevel();
        break;
      case 'VIP':
        gameEngine.confirmRemoveUnlockedAndStartNextLevel();
        break;
      case 'TUNNEL':
        gameEngine.confirmTunnelUnlockedAndStartNextLevel();
        break;
      case 'WINTER':
        gameEngine.confirmNewSceneUnlockedAndStartNextLevel();
        break;
      case 'DESERT':
        gameEngine.confirmDesertSceneUnlockedAndStartNextLevel();
        break;
      case 'CONVEYOR':
        gameEngine.confirmConveyorUnlockedAndStartNextLevel();
        break;
    }
  };

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* Playfield Canvas */}
      <GameCanvas uiState={uiState} />

      {/* Top HUD Bar (Coins & Pause slightly lower than center Level scroll, matching Kotlin) */}
      <div className="relative z-10 max-w-[560px] mx-auto flex items-start justify-between px-2.5 pt-2.5 pointer-events-none">
        <div className="pointer-events-auto mt-2.5">
          <CoinPill
            coins={uiState.coins}
            onAddClick={() => gameEngine.toggleMainShop(true)}
            width={120}
          />
        </div>

        {/* Center Level Pill */}
        {isHardLevel ? (
          <div className="relative w-[37%] max-w-[172px] aspect-[1331/435] flex items-center justify-center -mt-0.5">
            <img
              src="/drawable/btn_hud_level_hard_blank.png"
              alt={`Hard Level ${uiState.levelNumber}`}
              className="w-full h-full object-contain drop-shadow"
            />
            <span className="absolute inset-0 flex items-center justify-center pt-[10.5%] font-['Lilita_One'] text-white text-[15px] sm:text-[18px] leading-none outline-red whitespace-nowrap">
              Level {uiState.levelNumber}
            </span>
          </div>
        ) : uiState.levelNumber === 1 ? (
          <div className="relative w-[30%] max-w-[140px] aspect-[832/277] flex items-center justify-center mt-0.5">
            <img
              src="/drawable/btn_hud_level.png"
              alt="Level 1"
              className="w-full h-full object-contain drop-shadow"
            />
          </div>
        ) : (
          <div className="relative w-[30%] max-w-[140px] aspect-[832/277] flex items-center justify-center mt-0.5">
            <img
              src="/drawable/btn_hud_level_blank.png"
              alt={`Level ${uiState.levelNumber}`}
              className="w-full h-full object-contain drop-shadow"
            />
            <span
              className={`absolute inset-0 flex items-center justify-center pb-[2%] font-['Lilita_One'] text-white leading-none cartoon-outline-sm whitespace-nowrap ${
                uiState.levelNumber >= 100
                  ? 'text-[14px]'
                  : uiState.levelNumber >= 10
                  ? 'text-[16px]'
                  : 'text-[18px]'
              }`}
            >
              Level {uiState.levelNumber}
            </span>
          </div>
        )}

        {/* Pause Button */}
        <button
          type="button"
          onClick={() => gameEngine.pauseGame()}
          className="pointer-events-auto mt-2.5 w-[42px] aspect-[395/354] flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
          aria-label="Pause"
        >
          <img src="/drawable/btn_hud_pause.png" alt="Pause" className="w-full h-full object-contain drop-shadow" />
        </button>
      </div>

      {/* Hold-to-Speed Indicator or Status Banner */}
      <div className="relative z-10 flex flex-col items-center gap-1.5 px-4 mt-1 pointer-events-none">
        {uiState.isSpeedBoosted && (
          <div className="px-3 py-0.5 rounded-full bg-[#102448]/85 border border-[#FFD84A] text-[#FFD84A] font-['Lilita_One'] text-xs tracking-wider shadow">
            3x SPEED
          </div>
        )}
        {uiState.statusBannerText && (
          <div className="px-3.5 py-1 rounded-2xl bg-[#102448]/90 border-2 border-[#7CC4FF] text-white font-['Fredoka'] font-bold text-xs shadow-lg text-center">
            {uiState.statusBannerText}
          </div>
        )}
      </div>

      {/* VIP Airlift Selection Banner */}
      {uiState.isVipSelectionActive && (
        <div className="absolute inset-x-0 top-14 z-20 flex flex-col items-center px-5 pointer-events-none">
          <div className="relative w-full max-w-[330px] pointer-events-auto">
            <img
              src="/drawable/banner_vip_airlift_tutorial.png"
              alt="Tap any bus to airlift to VIP stand"
              className="w-full h-auto block drop-shadow-xl"
            />
            <button
              type="button"
              onClick={() => gameEngine.cancelVipSelection()}
              className="absolute -top-2 -right-2 w-8 h-8 active:scale-90 transition-transform cursor-pointer"
              aria-label="Cancel VIP Airlift"
            >
              <img src="/drawable/btn_panel_close_red.png" alt="Cancel" className="w-full h-full object-contain" />
            </button>
          </div>
        </div>
      )}

      {/* Hard Level Intro Banner */}
      {uiState.showHardIntroOverlay && (
        <div className="absolute inset-0 z-30 pointer-events-none flex items-center justify-center px-6">
          <img
            src="/drawable/banner_level_hard_intro.png"
            alt="Hard Level"
            className="w-72 max-w-[88%] h-auto drop-shadow-[0_12px_28px_rgba(0,0,0,0.65)] animate-pulse-glow"
          />
        </div>
      )}

      {/* Bottom Bar: Tutorial Hint & 3 Boosters */}
      <div className="absolute inset-x-0 bottom-2 z-10 px-4 flex flex-col items-center gap-1.5 pointer-events-none">
        {uiState.isTutorial && uiState.tutorialHintText && (
          <div className="px-3.5 py-1 rounded-2xl bg-[#0D2144]/88 border border-[#FFE066] text-[#FFF6C7] font-['Fredoka'] font-bold text-xs text-center shadow">
            {uiState.tutorialHintText}
          </div>
        )}

        <div className="w-full flex items-center justify-center gap-4 pointer-events-auto pb-1">
          <BoosterButton
            type={BoosterType.BOARD}
            locked={uiState.levelNumber < 2}
            lockImg="/drawable/btn_booster_lock_lv2.png"
            bgImg="/drawable/btn_booster_board.png"
            count={uiState.boardBoosters}
            disabled={!canUseBoard}
            showHand={uiState.showBoardBoosterHand}
            onClick={() => gameEngine.onBoosterTapped(BoosterType.BOARD)}
          />
          <BoosterButton
            type={BoosterType.REFRESH}
            locked={uiState.levelNumber < 3}
            lockImg="/drawable/btn_booster_lock_lv3.png"
            bgImg="/drawable/btn_booster_refresh.png"
            count={uiState.refreshBoosters}
            disabled={uiState.isShuffling}
            showHand={uiState.showRefreshBoosterHand}
            onClick={() => gameEngine.onBoosterTapped(BoosterType.REFRESH)}
          />
          <BoosterButton
            type={BoosterType.VIP_SLOT}
            locked={uiState.levelNumber < 5}
            lockImg="/drawable/btn_booster_lock_lv5.png"
            bgImg="/drawable/btn_booster_vip.png"
            count={uiState.vipBoosters}
            active={uiState.isVipSelectionActive}
            showHand={uiState.showVipBoosterHand}
            onClick={() => gameEngine.onBoosterTapped(BoosterType.VIP_SLOT)}
          />
        </div>
      </div>

      {/* Win Confetti */}
      <LevelWinConfettiOverlay visible={uiState.outcome === GameOutcome.WON && !activeUnlockKind} />

      {/* Win Dialog */}
      {uiState.outcome === GameOutcome.WON && !activeUnlockKind && (
        <WinLevelDialog
          levelNumber={uiState.levelNumber}
          starsEarned={uiState.starsEarned}
          onNext={() => gameEngine.nextLevel()}
          onBonusAd={() => {
            soundEngine.playClick();
            setPendingAd({
              label: 'Claim +400 Bonus Coins',
              onReward: () => gameEngine.claimWinBonusAndNext(400),
            });
          }}
        />
      )}

      {/* Lose Dialog */}
      {uiState.outcome === GameOutcome.LOST && (
        <LoseLevelDialog
          levelNumber={uiState.levelNumber}
          coins={uiState.coins}
          onReviveAd={() => {
            soundEngine.playClick();
            setPendingAd({
              label: 'Unlock +1 Dock Bay & Keep Going',
              onReward: () => gameEngine.reviveFreeOnLose(),
            });
          }}
          onReviveCoins={() => gameEngine.reviveOnLose()}
          onRestart={() => gameEngine.restartLevel()}
        />
      )}

      {/* Pause / Settings Dialog */}
      {uiState.outcome === GameOutcome.PAUSED && (
        <PauseSettingsDialog
          levelNumber={uiState.levelNumber}
          highestLevelUnlocked={highestLevelUnlocked}
          soundEnabled={uiState.soundEnabled}
          vibrationEnabled={uiState.vibrationEnabled}
          cloudSaveEnabled={uiState.cloudSaveEnabled}
          languageLabel={uiState.languageLabel}
          passengerSizeScale={uiState.passengerSizeScale}
          passengerHeadScale={uiState.passengerHeadScale}
          passengerWidthScale={uiState.passengerWidthScale}
          passengerHeightScale={uiState.passengerHeightScale}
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
            gameEngine.resumeGame();
            onIrisTransitionLevel(lvl);
          }}
          onOpenHelp={() => gameEngine.toggleHelp(true)}
          onResume={() => gameEngine.resumeGame()}
          onRestart={() => gameEngine.restartLevel()}
          onHome={onNavigateHome}
        />
      )}

      {/* Booster Purchase Dialog */}
      {uiState.activeBoosterShop && (
        <BoosterPurchaseDialog
          boosterType={uiState.activeBoosterShop}
          coins={uiState.coins}
          onFreeWithAd={() => {
            const bType = uiState.activeBoosterShop!;
            soundEngine.playClick();
            setPendingAd({
              label: 'Watch Preview to Get +1 Booster Free',
              onReward: () => gameEngine.claimFreeBooster(bType),
            });
          }}
          onBuyCoins={() => gameEngine.buyAndUseBooster(uiState.activeBoosterShop!)}
          onDismiss={() => gameEngine.dismissBoosterShop()}
        />
      )}

      {/* Unlock Dock Slot Dialog */}
      {uiState.activeSlotUnlockIndex !== null && (
        <UnlockSlotDialog
          slotIndex={uiState.activeSlotUnlockIndex}
          onWatchAdUnlock={() => {
            const sIdx = uiState.activeSlotUnlockIndex!;
            soundEngine.playClick();
            setPendingAd({
              label: `Unlock Parking Bay #${sIdx + 1}`,
              onReward: () => gameEngine.confirmUnlockSlot(sIdx),
            });
          }}
          onDismiss={() => gameEngine.dismissSlotUnlock()}
        />
      )}

      {/* Main Shop Dialog */}
      {uiState.showMainShopDialog && (
        <ShopDialog
          coins={uiState.coins}
          boardCount={uiState.boardBoosters}
          refreshCount={uiState.refreshBoosters}
          vipCount={uiState.vipBoosters}
          starterPackClaimed={starterPackClaimed}
          noAdsUnlocked={noAdsUnlocked}
          notice={uiState.shopNotice}
          showNotEnoughCoins={uiState.showNotEnoughCoinsBanner}
          onBuyBooster={(t) => gameEngine.buyBoosterFromShop(t)}
          onClaimFreeCoins={() => gameEngine.addBonusCoins(100)}
          onClaimStarterPack={() => gameEngine.claimStarterPack()}
          onUnlockNoAds={() => gameEngine.unlockNoAds()}
          onClaimNoAdsPack={() => gameEngine.claimNoAdsPack()}
          onClaimSmallPack={() => gameEngine.claimSmallPack()}
          onDismiss={() => gameEngine.toggleMainShop(false)}
        />
      )}

      {/* Help Dialog */}
      {uiState.showHelpDialog && (
        <HelpDialog onDismiss={() => gameEngine.toggleHelp(false)} />
      )}

      {/* 8 Feature Unlock Popups */}
      {activeUnlockKind && (
        <FeatureUnlockDialog kind={activeUnlockKind} onContinue={handleContinueUnlock} />
      )}

      {/* Rewarded Ad Overlay */}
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

      {/* Not Enough Coins Banner */}
      <NotEnoughCoinsBannerOverlay visible={uiState.showNotEnoughCoinsBanner} />
    </div>
  );
};

interface BoosterButtonProps {
  type: BoosterType;
  locked: boolean;
  lockImg: string;
  bgImg: string;
  count: number;
  disabled?: boolean;
  active?: boolean;
  showHand?: boolean;
  onClick: () => void;
}

const BoosterButton: React.FC<BoosterButtonProps> = ({
  type,
  locked,
  lockImg,
  count,
  disabled = false,
  active = false,
  showHand = false,
  onClick,
}) => {
  if (locked) {
    return (
      <div className="relative w-[58px] h-[58px] flex items-center justify-center opacity-95">
        <img src={lockImg} alt="Locked Booster" className="w-full h-full object-contain drop-shadow" />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative w-[60px] h-[60px] flex items-center justify-center transition-transform cursor-pointer ${
        disabled ? 'opacity-55 grayscale-[30%]' : 'active:scale-90'
      } ${active ? 'scale-110 drop-shadow-[0_0_12px_rgba(255,216,74,0.95)]' : ''}`}
      aria-label={type}
    >
      {type === BoosterType.BOARD ? (
        <div className="w-[54px] h-[54px] rounded-[14px] bg-gradient-to-b from-[#FFB21A] to-[#F36F00] border-2 border-white flex items-center justify-center shadow-md">
          <img
            src="/drawable/btn_booster_board_icon.png"
            alt="Board Passengers"
            className="w-[95%] h-[95%] object-contain"
          />
        </div>
      ) : type === BoosterType.REFRESH ? (
        <img
          src="/drawable/btn_booster_refresh_icon.png"
          alt="Refresh Positions"
          className="w-[55px] h-[55px] object-contain drop-shadow-md"
        />
      ) : (
        <img
          src="/drawable/btn_booster_vip_icon.png"
          alt="VIP Helicopter"
          className="w-[55px] h-[53px] object-contain drop-shadow-md"
        />
      )}

      {/* Green count badge at Bottom-End (or glossy red '+' badge when count is 0) */}
      {type === BoosterType.BOARD ? (
        count === 1 ? (
          <img
            src="/drawable/badge_booster_green_1.png"
            alt="1 available"
            className="absolute bottom-0 right-0 w-[21px] h-[21px] object-contain pointer-events-none"
          />
        ) : count > 1 ? (
          <div className="absolute bottom-0 right-0 w-[21px] h-[21px] flex items-center justify-center pointer-events-none">
            <img src="/drawable/badge_booster_green_empty.png" alt="" className="w-full h-full object-contain" />
            <span
              className={`absolute inset-0 flex items-center justify-center font-['Fredoka'] font-extrabold text-white outline-green ${
                count >= 10 ? 'text-[9px]' : 'text-[12px]'
              }`}
            >
              {count}
            </span>
          </div>
        ) : (
          <img
            src="/drawable/badge_booster_red_plus.png"
            alt="Get more Board boosters"
            className="absolute bottom-0 right-0 w-[21px] h-[21px] object-contain pointer-events-none"
          />
        )
      ) : count >= 1 ? (
        <div className="absolute bottom-0 right-0 w-[22px] h-[22px] flex items-center justify-center pointer-events-none">
          <img src="/drawable/badge_booster_green_empty_custom.png" alt="" className="w-full h-full object-contain" />
          <span
            className={`absolute inset-0 flex items-center justify-center pb-[1px] font-['Lilita_One'] text-white outline-green ${
              count >= 10 ? 'text-[11px]' : 'text-[14px]'
            }`}
          >
            {count}
          </span>
        </div>
      ) : (
        <img
          src="/drawable/badge_booster_red_plus.png"
          alt="Get Booster"
          className="absolute bottom-0 right-0 w-[22px] h-[22px] object-contain pointer-events-none"
        />
      )}

      {/* Pulsing Tutorial Hand */}
      {showHand && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-[3px] border-[#FFD84A]/85 animate-ping" />
          <img
            src="/drawable/ic_tutorial_hand.png"
            alt=""
            className="relative translate-x-2 translate-y-2 w-10 h-10 object-contain animate-bounce drop-shadow-lg"
          />
        </div>
      )}
    </button>
  );
};
