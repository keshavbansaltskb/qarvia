import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { Root } from './Root';
import { parseLocationRoute } from './routes';
import { screens } from './screens';

// Fetch the app and the opened screen together, not one after the other.
const { view } = parseLocationRoute();
const screen = {
  home: screens.home,
  legal: screens.legal,
  auth: screens.auth,
  dashboard: screens.dashboard,
  staff: screens.staff,
  'super-admin': screens.admin,
  storefront: null,
}[view];
if (screen) {
  // A failure here is shown by the screen itself when it renders.
  void screens.app().catch(() => {});
  void screen().catch(() => {});
}

// A page left open during an update asks for files that are gone: load it anew,
// once, so a real network problem cannot keep reloading.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('qarvia_reloaded') ?? 0);
  if (!navigator.onLine || Date.now() - last < 60_000) return;
  event.preventDefault();
  sessionStorage.setItem('qarvia_reloaded', String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
