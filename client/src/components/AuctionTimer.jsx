function AuctionTimer({ seconds = 0, isPaused = false, className = '' }) {
  const safeSeconds = Math.max(0, Math.floor(Number(seconds) || 0));
  return (
    <div className={`ax-sec ${safeSeconds <= 3 && !isPaused ? 'danger' : ''} ${className}`.trim()} aria-label={isPaused ? 'Auction paused' : `${safeSeconds} seconds left`} role="timer">
      <span className="ax-sec-num">{isPaused ? 'II' : safeSeconds}</span>
      <span className="ax-sec-lbl">{isPaused ? 'paused' : 'sec'}</span>
    </div>
  );
}

export default AuctionTimer;
