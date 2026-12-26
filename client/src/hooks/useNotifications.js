import { useCallback, useEffect, useState } from 'react';

/**
 * Bonus feature: browser & Service Worker push-style wicket notifications.
 */
export function useNotifications() {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [permission, setPermission] = useState(
    supported ? Notification.permission : 'unsupported'
  );
  const [enabled, setEnabled] = useState(() => {
    if (!supported) return false;
    try {
      return localStorage.getItem('krikbuzz_wicket_alerts') === 'true' && Notification.permission === 'granted';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!supported) return;
    setPermission(Notification.permission);
  }, [supported]);

  const toggle = useCallback(async () => {
    if (!supported) return { ok: false, reason: 'Browser notifications not supported' };

    if (enabled) {
      setEnabled(false);
      try {
        localStorage.setItem('krikbuzz_wicket_alerts', 'false');
      } catch {}
      return { ok: true, enabled: false };
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
      setPermission(perm);
    }
    if (perm === 'granted') {
      setEnabled(true);
      try {
        localStorage.setItem('krikbuzz_wicket_alerts', 'true');
      } catch {}
      return { ok: true, enabled: true };
    }
    return { ok: false, reason: 'Notification permission blocked in browser settings' };
  }, [enabled, supported]);

  const notifyWicket = useCallback(
    async (title, body) => {
      if (!supported || !enabled || Notification.permission !== 'granted') return;
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          if (reg?.showNotification) {
            await reg.showNotification(title, {
              body,
              icon: '/icon.svg',
              badge: '/icon.svg',
              tag: `wicket-${Date.now()}`,
              vibrate: [200, 100, 200],
            });
            return;
          }
        }
        new Notification(title, { body, icon: '/icon.svg' });
      } catch {
        // ignore notification display failure
      }
    },
    [enabled, supported]
  );

  return { supported, permission, enabled, toggle, notifyWicket };
}
