import React from 'react';
import Dialog from '../ui/Dialog';
import TradeTabs from '../tabs/TradeTabs';
import { openLogin } from '../modals/login/LoginModal';
import { pct } from '../markets/MarketKit';
import { TradeBarShell } from './DetailKit';
import type { ComponentProps, ReactNode } from 'react';

type Side = 'YES' | 'NO';

interface MarketTradeBarProps {
  isLoggedIn: boolean;
  yesLabel: ReactNode;
  noLabel: ReactNode;
  probability: number;
  onPick: (side: Side) => void;
}

type TradeSheetProps = Omit<ComponentProps<typeof TradeTabs>, 'initialOutcome'> & {
  open: boolean;
  outcome?: Side | null;
  onClose: () => void;
  title?: ReactNode;
};

export { TradeBarShell };

export const LoginToTrade = ({ className = 'w-full' }) => (
  <button type='button' className={`inline-flex h-12 items-center justify-center bg-accent px-5 text-body text-on-accent transition-colors hover:bg-accent-hover ${className}`} onClick={() => openLogin()}>
    Log in to trade
  </button>
);

const BAR_BUTTON = 'mb-[0.25em] inline-flex h-12 min-w-0 items-center justify-center gap-1.5 px-4 text-body-sm';

export const MarketTradeBar = ({ isLoggedIn, yesLabel, noLabel, probability, onPick }: MarketTradeBarProps) => (
  <TradeBarShell>
    {isLoggedIn ? (
      <div className='grid grid-cols-2 gap-2.5'>
        <button type='button' className={`${BAR_BUTTON} key-yes`} onClick={() => onPick('YES')}>
          <span className='sr-only'>Buy </span><span className='truncate'>{yesLabel}</span>
          <span className='font-num'>{pct(probability)}</span>
        </button>
        <button type='button' className={`${BAR_BUTTON} key-no`} onClick={() => onPick('NO')}>
          <span className='sr-only'>Buy </span><span className='truncate'>{noLabel}</span>
          <span className='font-num'>{pct(1 - probability)}</span>
        </button>
      </div>
    ) : (
      <LoginToTrade />
    )}
  </TradeBarShell>
);

export const TradeSheet = ({ open, outcome, onClose, title, ...tradeProps }: TradeSheetProps) => (
  <Dialog open={open} onClose={onClose} title='Trade' description={title} variant='sheet' size='sm'>
    <TradeTabs key={outcome || 'none'} initialOutcome={outcome} {...tradeProps} />
  </Dialog>
);
