import {useEffect, useState} from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

export type DevicePlatform = 'ios' | 'android' | 'desktop';
export type DeviceBrowser =
  | 'safari'
  | 'chrome'
  | 'edge'
  | 'firefox'
  | 'samsung'
  | 'opera'
  | 'inapp'
  | 'other';
export type DesktopOS = 'mac' | 'windows' | 'other';

export interface DeviceEnvironment {
  platform: DevicePlatform;
  browser: DeviceBrowser;
  desktopOS: DesktopOS;
  deviceLabel: string;
  browserLabel: string;
}

function detectEnvironment(): DeviceEnvironment {
  if (typeof window === 'undefined') {
    return {
      platform: 'desktop',
      browser: 'other',
      desktopOS: 'other',
      deviceLabel: 'Device',
      browserLabel: 'Browser',
    };
  }

  const ua = window.navigator.userAgent.toLowerCase();
  const navPlatform = (window.navigator.platform || '').toLowerCase();
  const maxTouchPoints = window.navigator.maxTouchPoints || 0;

  const isIPadOS = navPlatform === 'macintel' && maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(ua) || isIPadOS;
  const isAndroid = !isIOS && /android/.test(ua);

  const platform: DevicePlatform = isIOS ? 'ios' : isAndroid ? 'android' : 'desktop';

  let desktopOS: DesktopOS = 'other';
  if (/macintosh|mac os x/.test(ua) && !isIPadOS) {
    desktopOS = 'mac';
  } else if (/windows/.test(ua)) {
    desktopOS = 'windows';
  }

  const isInApp =
    /fban|fbav|instagram|whatsapp|line\/|micromessenger|gsa\/|wv\b/.test(ua);

  let browser: DeviceBrowser = 'other';
  if (isInApp) {
    browser = 'inapp';
  } else if (isIOS) {
    if (/crios/.test(ua)) browser = 'chrome';
    else if (/edgios/.test(ua)) browser = 'edge';
    else if (/fxios/.test(ua)) browser = 'firefox';
    else if (/opt\/|opios/.test(ua)) browser = 'opera';
    else if (/safari/.test(ua)) browser = 'safari';
  } else {
    if (/samsungbrowser/.test(ua)) browser = 'samsung';
    else if (/edg\/|edga\//.test(ua)) browser = 'edge';
    else if (/opr\/|opera/.test(ua)) browser = 'opera';
    else if (/firefox|fxios/.test(ua)) browser = 'firefox';
    else if (/chrome|chromium/.test(ua)) browser = 'chrome';
    else if (/safari/.test(ua)) browser = 'safari';
  }

  let deviceLabel = 'Desktop / Laptop';
  if (isIOS) {
    deviceLabel = /ipad/.test(ua) || isIPadOS ? 'iPad' : 'iPhone';
  } else if (isAndroid) {
    deviceLabel = 'Android Device';
  } else if (desktopOS === 'mac') {
    deviceLabel = 'Mac';
  } else if (desktopOS === 'windows') {
    deviceLabel = 'Windows PC';
  }

  const browserLabels: Record<DeviceBrowser, string> = {
    safari: 'Safari',
    chrome: 'Chrome',
    edge: 'Microsoft Edge',
    firefox: 'Firefox',
    samsung: 'Samsung Internet',
    opera: 'Opera',
    inapp: 'In-App Browser',
    other: 'Web Browser',
  };

  return {
    platform,
    browser,
    desktopOS,
    deviceLabel,
    browserLabel: browserLabels[browser],
  };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [environment, setEnvironment] = useState<DeviceEnvironment>(() =>
    detectEnvironment(),
  );

  useEffect(() => {
    setEnvironment(detectEnvironment());

    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone === true;

    setIsInstalled(checkStandalone());

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const displayMedia = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => setIsInstalled(checkStandalone());

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    if (typeof displayMedia.addEventListener === 'function') {
      displayMedia.addEventListener('change', handleDisplayChange);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (typeof displayMedia.removeEventListener === 'function') {
        displayMedia.removeEventListener('change', handleDisplayChange);
      }
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const {outcome} = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS: environment.platform === 'ios',
    environment,
    install,
  };
}
