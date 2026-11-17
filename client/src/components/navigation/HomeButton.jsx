import React from 'react';
import './HomeButton.css';

/**
 * Shared HOME navigation button — used in the header of every page except Home.
 *
 * Navigation order (no page reload, no new route, no backend call):
 *  1. `onHome` prop, when the parent passes one (e.g. App's existing page switcher
 *     or React Router's `navigate('/')`).
 *  2. Otherwise it moves the browser history to "/" and fires a `popstate` event,
 *     which React Router's <BrowserRouter> (and any history-based switcher) already
 *     listens to. An `ipl:navigate-home` event is also dispatched for state-based apps.
 *
 * Room/session storage is never touched, so the room can be rejoined as before.
 */
export function navigateHome(onHome) {
  if (typeof onHome === 'function') {
    onHome();
    return;
  }
  if (typeof window === 'undefined') return;
  const { pathname, search, hash } = window.location;
  if (pathname !== '/' || search || hash) {
    const prevIdx = typeof window.history.state?.idx === 'number' ? window.history.state.idx : 0;
    const state = { usr: null, key: Math.random().toString(36).slice(2, 10), idx: prevIdx + 1 };
    window.history.pushState(state, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  }
  window.dispatchEvent(new CustomEvent('ipl:navigate-home'));
}

export default function HomeButton({ onHome, className = '' }) {
  const handleClick = (event) => {
    // Let ctrl/cmd/shift/middle-click open Home in a new tab as a normal link.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigateHome(onHome);
  };

  return (
    <a href="/" className={`ipl-home-btn ${className}`.trim()} onClick={handleClick} aria-label="Go to Home page" data-testid="ipl-home-button">
      <svg className="ipl-home-btn__icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
        <path d="M3 10.5 12 3l9 7.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M5.5 9v11h4.75v-6h3.5v6h4.75V9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      </svg>
      <span className="ipl-home-btn__label">HOME</span>
    </a>
  );
}
