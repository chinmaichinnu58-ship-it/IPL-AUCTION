// @vitest-environment jsdom
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { BrowserRouter, Routes, Route, useNavigate } from 'react-router-dom';
import HomeButton from './HomeButton';
import LobbyEntryPage from '../../pages/LobbyEntryPage';
import LobbyPage from '../../pages/LobbyPage';
import RetentionPage from '../../pages/RetentionPage';

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); sessionStorage.clear(); });

const pages = {
  'Lobby Entry': (p) => <LobbyEntryPage roomCode="ABC123" onJoined={() => {}} {...p} />,
  Lobby: (p) => <LobbyPage roomCode="ABC123" userTeam="CSK" isHost onStartAuction={() => {}} onGoToRetention={() => {}} auctionConfig={{}} edition="2025" {...p} />,
  Retention: (p) => <RetentionPage roomCode="ABC123" userTeam="CSK" onBackToLobby={() => {}} onStartAuction={() => {}} {...p} />,
  'Retention (2026 mini)': (p) => <RetentionPage roomCode="ABC123" userTeam="CSK" edition="2026-mini" onBackToLobby={() => {}} onStartAuction={() => {}} {...p} />,
};

describe('HomeButton', () => {
  it('shows a HOME label linking to /', () => {
    render(<HomeButton onHome={() => {}} />);
    const btn = screen.getByTestId('ipl-home-button');
    expect(btn.textContent).toContain('HOME');
    expect(btn.getAttribute('href')).toBe('/');
  });
  it('calls the parent onHome handler and does not change the URL itself', () => {
    window.history.replaceState(null, '', '/room/ABC123');
    const onHome = vi.fn();
    render(<HomeButton onHome={onHome} />);
    fireEvent.click(screen.getByTestId('ipl-home-button'));
    expect(onHome).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/room/ABC123');
  });
});

describe.each(Object.entries(pages))('%s page', (name, renderPage) => {
  it('HOME returns to the Home route inside React Router (no onHome passed)', async () => {
    window.history.replaceState(null, '', '/room/ABC123');
    sessionStorage.setItem('ipl_room_code', 'ABC123');
    render(<BrowserRouter><Routes>
      <Route path="/" element={<h1>HOME PAGE</h1>} />
      <Route path="/room/:code" element={renderPage({})} />
    </Routes></BrowserRouter>);
    const btn = await screen.findByTestId('ipl-home-button');
    fireEvent.click(btn);
    await screen.findByText('HOME PAGE');
    expect(window.location.pathname).toBe('/');
    expect(sessionStorage.getItem('ipl_room_code')).toBe('ABC123'); // room state preserved
  });

  it('HOME uses the parent navigate when onGoHome is passed', async () => {
    window.history.replaceState(null, '', '/room/ABC123');
    function Wrapper() { const navigate = useNavigate(); return renderPage({ onGoHome: () => navigate('/') }); }
    render(<BrowserRouter><Routes>
      <Route path="/" element={<h1>HOME PAGE</h1>} />
      <Route path="/room/:code" element={<Wrapper />} />
    </Routes></BrowserRouter>);
    fireEvent.click(await screen.findByTestId('ipl-home-button'));
    await screen.findByText('HOME PAGE');
  });

  it('HOME works with a state-based page switcher via onGoHome', async () => {
    function App() { const [page, setPage] = useState('inner'); return page === 'home' ? <h1>HOME PAGE</h1> : renderPage({ onGoHome: () => setPage('home') }); }
    render(<App />);
    fireEvent.click(await screen.findByTestId('ipl-home-button'));
    await screen.findByText('HOME PAGE');
  });
});
