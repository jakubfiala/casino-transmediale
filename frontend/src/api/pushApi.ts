import { apiRequest, authenticatedApiRequest } from './httpClient';

type Token = string | null | undefined;

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

// iPhone and iPad only offer push to web apps opened from the Home Screen.
export const needsHomeScreen = () => isIos() && !isStandalone();
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export type PushState = 'home-screen' | 'unsupported' | 'denied' | 'off' | 'on';

const post = <T>(path: string, body: unknown, token: Token, method = 'POST') => authenticatedApiRequest<T>(path, {
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  authToken: token,
  fallbackMessage: 'Unable to update push notifications.',
});

const currentSubscription = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();

export const pushState = async (token: Token): Promise<PushState> => {
  if (needsHomeScreen()) return 'home-screen';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = Notification.permission === 'granted' ? await currentSubscription() : null;
  if (!sub) return 'off';
  // The browser's subscription may belong to someone who used to be logged in here.
  const { subscribed } = await post<{ subscribed: boolean }>('/v0/push/subscriptions/status', { endpoint: sub.endpoint }, token);
  return subscribed ? 'on' : 'off';
};

const base64UrlToBytes = (value: string) => {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
};

// Call straight from a click: iOS only shows the permission prompt in response to one.
export const enablePush = async (token: Token) => {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'denied' ? 'Notifications are blocked. Allow them in your browser’s site settings.' : 'Notifications weren’t allowed.');
  }
  const registration = await navigator.serviceWorker.ready;
  let sub = await registration.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await apiRequest<{ publicKey: string }>('/v0/push/public-key', { fallbackMessage: 'Unable to set up push notifications.' });
    sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) });
  }
  await post('/v0/push/subscriptions', sub.toJSON(), token);
};

export const disablePush = async (token: Token) => {
  if (!pushSupported()) return;
  const sub = await currentSubscription();
  if (!sub) return;
  try {
    await post('/v0/push/subscriptions', { endpoint: sub.endpoint }, token, 'DELETE');
  } finally {
    // An expired login can't delete the server's copy, but this browser must still stop receiving.
    await sub.unsubscribe();
  }
};
