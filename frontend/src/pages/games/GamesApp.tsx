import { useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router';
import { useAuth } from '../../helpers/AuthContent';
import { LoginDialogHost } from '../../components/modals/login/LoginModal';
import { ToastHost } from '../../components/ui/Toast';
import Splash from './Splash';
import GamesHome from './GamesHome';
import GamePage from './GamePage';
import './games.css';

export const IDLE_LOGOUT_MS = 5 * 60_000;
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

// Kiosk safety: whoever walks away is logged out after five idle minutes, back to the splash.
const useIdleLogout = (enabled: boolean) => {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const last = useRef(Date.now());
  // Latest callbacks in a ref, so re-renders don't restart the timer.
  const onIdle = useRef(() => {});
  onIdle.current = () => {
    logout();
    navigate('/games', { replace: true });
  };

  useEffect(() => {
    if (!enabled) return undefined;
    last.current = Date.now();
    const touch = () => {
      last.current = Date.now();
    };
    ACTIVITY_EVENTS.forEach((type) => window.addEventListener(type, touch, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - last.current >= IDLE_LOGOUT_MS) onIdle.current();
    }, 5_000);
    return () => {
      ACTIVITY_EVENTS.forEach((type) => window.removeEventListener(type, touch));
      window.clearInterval(timer);
    };
  }, [enabled]);
};

// The /games kiosk app, rendered full-page outside the main site's shell.
const GamesApp = () => {
  const { isLoggedIn, changePasswordNeeded } = useAuth();
  useIdleLogout(isLoggedIn);

  if (isLoggedIn && changePasswordNeeded) return <Navigate replace to='/changepassword' />;

  return (
    // Always the dark terminal, whatever the site theme.
    <div data-theme='dark' className='min-h-dvh bg-canvas text-fg'>
      {isLoggedIn ? (
        <Routes>
          <Route index element={<GamesHome />} />
          <Route path=':gameId' element={<GamePage />} />
        </Routes>
      ) : (
        <Splash />
      )}
      <LoginDialogHost />
      <ToastHost />
    </div>
  );
};

export default GamesApp;
