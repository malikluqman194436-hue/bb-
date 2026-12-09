import React from 'react';
import { BoosterType, BOOSTER_META } from '../game/types';
import { NotEnoughCoinsBannerOverlay } from './GameDialogs';

interface ShopDialogProps {
  coins: number;
  boardCount: number;
  refreshCount: number;
  vipCount: number;
  starterPackClaimed: boolean;
  noAdsUnlocked: boolean;
  notice: string | null;
  showNotEnoughCoins: boolean;
  onBuyBooster: (type: BoosterType) => void;
  onClaimFreeCoins: () => void;
  onClaimStarterPack: () => void;
  onUnlockNoAds: () => void;
  onClaimNoAdsPack: () => void;
  onClaimSmallPack: () => void;
  onDismiss: () => void;
}

export const ShopDialog: React.FC<ShopDialogProps> = ({
  coins,
  boardCount,
  refreshCount,
  vipCount,
  starterPackClaimed,
  noAdsUnlocked,
  notice,
  showNotEnoughCoins,
  onBuyBooster,
  onClaimFreeCoins,
  onClaimStarterPack,
  onUnlockNoAds,
  onClaimNoAdsPack,
  onClaimSmallPack,
  onDismiss,
}) => {
  return (
    <div
      className="absolute inset-0 z-50 flex flex-col bg-gradient-to-b from-[#682BD0] via-[#5620B8] to-[#421495] select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Awning Header */}
      <div className="relative w-full aspect-[856/131] shrink-0">
        <img
          src="/drawable/bg_shop_top_banner.png"
          alt="Shop banner"
          className="w-full h-full object-fill block"
        />
        <div className="absolute inset-0 flex items-center justify-between px-3">
          <button
            type="button"
            onClick={onDismiss}
            className="w-11 h-11 flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
            aria-label="Close Shop"
          >
            <img src="/drawable/btn_settings_close.png" alt="" className="w-10 h-10 object-contain" />
          </button>

          {/* Top-right Coin Pill */}
          <div className="relative flex items-center">
            <div className="ml-4 rounded-full bg-[#180E36]/75 border border-white/35 pl-6 pr-4 py-1 flex items-center justify-center">
              <span className="font-['Lilita_One'] text-white text-lg cartoon-outline-sm leading-none">
                {coins}
              </span>
            </div>
            <img
              src="/drawable/ic_coin_star.png"
              alt=""
              className="absolute left-0 w-8 h-8 object-contain drop-shadow"
            />
          </div>
        </div>
      </div>

      {notice && (
        <div className="px-5 py-1 flex justify-center shrink-0">
          <div className="rounded-[14px] bg-[#1A0940]/85 border-[1.5px] border-[#FFD85A] px-3.5 py-1.5 text-[#FFF6C7] font-['Fredoka'] font-bold text-xs text-center">
            {notice}
          </div>
        </div>
      )}

      {/* Scrollable Glossy Shop Cards matching Kotlin ShopDialog */}
      <div className="flex-1 overflow-y-auto px-3.5 pt-3.5 pb-7 space-y-4">
        {/* 1. Starter Pack Card (Orange-Gold with overlapping 50% OFF badge) */}
        <div className="relative">
          <ShopGlossyCardFrame
            gradientCls="from-[#FFC135] via-[#FCA718] to-[#F08705]"
            innerBorderCls="border-[#FFE58D]/70"
          >
            <div className="p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="w-[46%] flex flex-col items-center">
                  <img
                    src="/drawable/img_starter_pack_chest.png"
                    alt="1000 Coins Chest"
                    className="h-[86px] w-auto object-contain"
                  />
                  <span className="font-['Lilita_One'] text-white text-xl outline-black -mt-2 leading-none">
                    1000
                  </span>
                </div>
                <img
                  src="/drawable/panel_starter_pack_rewards.png"
                  alt="VIP x2, Bus x2, Refresh x2"
                  className="w-[52%] h-[66px] object-contain"
                />
              </div>

              <div className="flex items-center justify-between gap-2.5">
                <ShopRibbonTag
                  title="Starter Pack"
                  gradientCls="from-[#FF880A] to-[#D95600]"
                  borderCls="bg-[#8C3100]"
                  outlineCls="outline-orange"
                  className="flex-[1.35]"
                />
                <ShopGreenPriceButton
                  label={starterPackClaimed ? 'Claimed' : 'Rs 550.00'}
                  disabled={starterPackClaimed}
                  onClick={onClaimStarterPack}
                  className="flex-1"
                />
              </div>
            </div>
          </ShopGlossyCardFrame>
          <img
            src="/drawable/badge_shop_50_off.png"
            alt="50% OFF"
            className="absolute -top-3 right-0 w-[116px] aspect-[404/137] object-contain pointer-events-none drop-shadow"
          />
        </div>

        {/* 2. No Ads Card (Purple) */}
        <ShopGlossyCardFrame
          gradientCls="from-[#9668F7] via-[#7D4CE9] to-[#6030CC]"
          innerBorderCls="border-[#CBB1FF]/70"
        >
          <div className="p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <img
                src="/drawable/badge_no_ads_orange.png"
                alt="No Ads"
                className="w-14 h-14 object-contain shrink-0"
              />
              <ShopRibbonTag
                title="No Ads"
                gradientCls="from-[#B36CFF] to-[#7B31D6]"
                borderCls="bg-[#471696]"
                outlineCls="outline-purple"
                className="flex-[1.25]"
              />
              <ShopGreenPriceButton
                label={noAdsUnlocked ? 'Active' : 'Rs 2,200.00'}
                disabled={noAdsUnlocked}
                onClick={onUnlockNoAds}
                className="flex-1"
              />
            </div>
            <p className="font-['Fredoka'] font-bold text-[10px] tracking-wide text-[#F3EBFF] text-center">
              REWARDED ADS WILL REMAIN AVAILABLE.
            </p>
          </div>
        </ShopGlossyCardFrame>

        {/* 3. No Ads Pack Card (Sky Blue with 4-item bundle) */}
        <ShopGlossyCardFrame
          gradientCls="from-[#56AEFF] via-[#3992F5] to-[#1F74DD]"
          innerBorderCls="border-[#A7D7FF]/70"
        >
          <div className="p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <img
                src="/drawable/badge_no_ads_orange.png"
                alt="No Ads Pack"
                className="w-16 h-16 object-contain shrink-0"
              />
              <img
                src="/drawable/panel_no_ads_rewards.png"
                alt="VIP x1, Bus x1, Refresh x1, Coins x1000"
                className="flex-1 min-w-0 h-[60px] object-contain"
              />
            </div>
            <div className="flex items-center justify-between gap-2.5">
              <ShopRibbonTag
                title="No Ads Pack"
                gradientCls="from-[#289AFF] to-[#0A66D6]"
                borderCls="bg-[#063A8A]"
                outlineCls="outline-blue"
                className="flex-[1.35]"
              />
              <ShopGreenPriceButton
                label={noAdsUnlocked ? 'Active' : 'Rs 3,350.00'}
                disabled={noAdsUnlocked}
                onClick={onClaimNoAdsPack}
                className="flex-1"
              />
            </div>
            <p className="font-['Fredoka'] font-bold text-[10px] tracking-wide text-[#EAF5FF] text-center">
              REWARDED ADS WILL REMAIN AVAILABLE.
            </p>
          </div>
        </ShopGlossyCardFrame>

        {/* 4. Small Pack Card (Royal Blue) */}
        <ShopGlossyCardFrame
          gradientCls="from-[#4398FC] via-[#2B7CEB] to-[#195FD0]"
          innerBorderCls="border-[#9ACBFF]/70"
        >
          <div className="p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="w-[45%] flex flex-col items-center">
                <img
                  src="/drawable/img_win_coins_20.png"
                  alt="5000 Coins"
                  className="h-[72px] w-auto object-contain"
                />
                <span className="font-['Lilita_One'] text-white text-xl outline-black -mt-2 leading-none">
                  5000
                </span>
              </div>
              <div className="w-[53%] rounded-[14px] bg-[#0D357D]/30 border-[1.5px] border-[#9FD0FF] px-2 py-1.5 flex items-center justify-evenly">
                {[
                  ['/drawable/btn_booster_vip.png', 'VIP x1'],
                  ['/drawable/btn_booster_board.png', 'Bus x1'],
                  ['/drawable/btn_booster_refresh.png', 'Refresh x1'],
                ].map(([src, label]) => (
                  <div key={label} className="flex flex-col items-center">
                    <img src={src} alt={label} className="w-9 h-9 object-contain" />
                    <span className="font-['Lilita_One'] text-white text-xs outline-blue leading-none">
                      x1
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2.5">
              <ShopRibbonTag
                title="Small Pack"
                gradientCls="from-[#289AFF] to-[#0A66D6]"
                borderCls="bg-[#063A8A]"
                outlineCls="outline-blue"
                className="flex-[1.35]"
              />
              <ShopGreenPriceButton
                label="Rs 2,800.00"
                onClick={onClaimSmallPack}
                className="flex-1"
              />
            </div>
          </div>
        </ShopGlossyCardFrame>

        {/* 5. Coin Chest & Booster Refills */}
        <ShopGlossyCardFrame
          gradientCls="from-[#2BA8EA] via-[#1E84D4] to-[#1564B5]"
          innerBorderCls="border-[#8CE0FF]/70"
        >
          <div className="p-3 space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  [BoosterType.BOARD, '/drawable/btn_booster_board.png', 'Board', boardCount],
                  [BoosterType.REFRESH, '/drawable/btn_booster_refresh.png', 'Refresh', refreshCount],
                  [BoosterType.VIP_SLOT, '/drawable/btn_booster_vip.png', 'VIP', vipCount],
                ] as Array<[BoosterType, string, string, number]>
              ).map(([bType, icon, label, owned]) => {
                const meta = BOOSTER_META[bType];
                return (
                  <button
                    key={bType}
                    type="button"
                    onClick={() => onBuyBooster(bType)}
                    className="rounded-[14px] bg-[#0B2A68]/28 border-[1.5px] border-white/50 py-2 px-1 flex flex-col items-center gap-1 active:scale-95 transition-transform cursor-pointer"
                  >
                    <img src={icon} alt={label} className="w-10 h-10 object-contain" />
                    <span className="font-['Fredoka'] font-bold text-[11px] text-white leading-none">
                      {label} ({owned})
                    </span>
                    <div className="flex items-center gap-1">
                      <img src="/drawable/ic_coin_star.png" alt="" className="w-3.5 h-3.5 object-contain" />
                      <span className="font-['Lilita_One'] text-[#FFE570] text-xs leading-none">
                        {meta.costCoins}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2.5">
              <ShopRibbonTag
                title="Coin Chest & Boosters"
                gradientCls="from-[#FFB21E] to-[#E07D00]"
                borderCls="bg-[#854400]"
                outlineCls="outline-orange"
                className="flex-[1.35]"
              />
              <ShopGreenPriceButton
                label="+100 Free"
                onClick={onClaimFreeCoins}
                className="flex-1"
              />
            </div>
          </div>
        </ShopGlossyCardFrame>
      </div>

      <NotEnoughCoinsBannerOverlay visible={showNotEnoughCoins} />
    </div>
  );
};

const ShopGlossyCardFrame: React.FC<{
  gradientCls: string;
  innerBorderCls: string;
  children: React.ReactNode;
}> = ({ gradientCls, innerBorderCls, children }) => (
  <div className="rounded-[24px] bg-[#E7C992] pb-[3px] shadow-lg">
    <div className="rounded-[23px] bg-[#FFF5DE] p-[3.5px]">
      <div className={`relative rounded-[20px] bg-gradient-to-b ${gradientCls} border-2 ${innerBorderCls} overflow-hidden`}>
        <div className="absolute inset-0 shop-diagonal-sheen pointer-events-none" />
        <div className="relative z-10">{children}</div>
      </div>
    </div>
  </div>
);

const ShopRibbonTag: React.FC<{
  title: string;
  gradientCls: string;
  borderCls: string;
  outlineCls: string;
  className?: string;
}> = ({ title, gradientCls, borderCls, outlineCls, className = '' }) => (
  <div className={`${className} h-10 rounded-xl ${borderCls} pb-[3px]`}>
    <div
      className={`w-full h-full rounded-[11px] bg-gradient-to-b ${gradientCls} border-[1.5px] border-white/55 px-2 flex items-center justify-between gap-1`}
    >
      <span className="text-[#FFD84D]/55 text-xs leading-none">★</span>
      <span className={`font-['Lilita_One'] text-white text-[13px] ${outlineCls} leading-none truncate`}>
        {title}
      </span>
      <span className="text-[#FFD84D]/55 text-xs leading-none">★</span>
    </div>
  </div>
);

const ShopGreenPriceButton: React.FC<{
  label: string;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
}> = ({ label, disabled = false, onClick, className = '' }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`relative ${className} h-12 flex items-center justify-center transition-transform ${
      disabled ? 'opacity-75 cursor-default' : 'active:scale-95 cursor-pointer'
    }`}
  >
    <img src="/drawable/btn_home_level_blank.png" alt="" className="w-full h-full object-fill" />
    <span className="absolute inset-0 flex items-center justify-center pb-0.5 font-['Lilita_One'] text-white text-[15px] outline-green leading-none">
      {label}
    </span>
  </button>
);
