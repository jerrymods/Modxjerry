import { useCallback, useEffect, useState } from 'react';
import { ToastContainer, type ToastItem } from './components/Toast';
import { LandingPage } from './pages/LandingPage';
import { FreeKeyPage } from './pages/FreeKeyPage';
import { ResetKeyPage } from './pages/ResetKeyPage';
import { ConsolePortal } from './pages/ConsolePortal';

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname || '/');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status');
      if (res.ok) {
        const data = (await res.json()) as {
          needsSetup?: boolean;
          turnstileSiteKey?: string;
        };
        setNeedsSetup(Boolean(data.needsSetup));
        setTurnstileSiteKey(data.turnstileSiteKey || '');
      }
    } catch {
      // ignore
    } finally {
      setStatusLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string) => {
    if (to !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', to);
    }
    setPathname(to.split('?')[0] || '/');
    window.scrollTo(0, 0);
  }, []);

  let page = (
    <LandingPage
      navigate={navigate}
      turnstileSiteKey={turnstileSiteKey}
      statusLoaded={statusLoaded}
    />
  );

  if (pathname.startsWith('/admin')) {
    page = (
      <ConsolePortal
        portalMode="admin"
        needsSetup={needsSetup}
        navigate={navigate}
        onToast={addToast}
        onRefreshStatus={refreshAuthStatus}
      />
    );
  } else if (pathname.startsWith('/reseller')) {
    page = (
      <ConsolePortal
        portalMode="reseller"
        needsSetup={false}
        navigate={navigate}
        onToast={addToast}
        onRefreshStatus={refreshAuthStatus}
      />
    );
  } else if (pathname.startsWith('/free')) {
    page = <FreeKeyPage navigate={navigate} turnstileSiteKey={turnstileSiteKey} />;
  } else if (pathname.startsWith('/reset')) {
    page = <ResetKeyPage navigate={navigate} />;
  }

  return (
    <>
      {page}
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
