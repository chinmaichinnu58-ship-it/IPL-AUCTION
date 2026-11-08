import { memo, useCallback, useLayoutEffect, useSyncExternalStore } from 'react';
import { getAuctionTimerSnapshot, subscribeAuctionTimer } from '../services/auctionTimerStore';

function useAuctionTimer(roomId) {
  const subscribe = useCallback(listener => subscribeAuctionTimer(roomId, listener), [roomId]);
  const getSnapshot = useCallback(() => getAuctionTimerSnapshot(roomId), [roomId]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function AuctionTimer({ seconds = 0, isPaused = false, className = '', roomId, onCommit }) {
  const timer = useAuctionTimer(roomId);
  const displaySeconds = roomId ? timer.timeLeft : seconds;
  const displayPaused = roomId ? timer.isPaused : isPaused;
  const safeSeconds = Math.max(0, Math.floor(Number(displaySeconds) || 0));

  useLayoutEffect(() => {
    onCommit?.(timer);
  }, [timer, onCommit]);

  return (
    <div className={`ax-sec ${safeSeconds <= 3 && !displayPaused ? 'danger' : ''} ${className}`.trim()} aria-label={displayPaused ? 'Auction paused' : `${safeSeconds} seconds left`} role="timer">
      <span className="ax-sec-num">{displayPaused ? 'II' : safeSeconds}</span>
      <span className="ax-sec-lbl">{displayPaused ? 'paused' : 'sec'}</span>
    </div>
  );
}

export const AuctionTimerProgress = memo(function AuctionTimerProgress({ roomId }) {
  const timer = useAuctionTimer(roomId);
  const percent = Math.max(0, Math.min(100, (timer.timeLeft / Math.max(1, timer.timerLimit)) * 100));
  return (
    <div className="ax-timer-strip">
      <div className={`ax-timer-fill ${timer.timeLeft <= 3 ? 'danger' : ''}`} style={{ width: `${percent}%` }} />
    </div>
  );
});

export default memo(AuctionTimer);
