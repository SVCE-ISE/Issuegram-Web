/* eslint-disable @typescript-eslint/no-explicit-any */

declare global {
  interface Window {
    google?: {
      maps: any;
    };
    gm_authFailure?: () => void;
  }
}

let loaderPromise: Promise<any> | null = null;
const authFailureListeners = new Set<() => void>();
let authFailed = false;

export function onGoogleMapsAuthFailure(cb: () => void): () => void {
  if (authFailed) cb();
  authFailureListeners.add(cb);
  return () => authFailureListeners.delete(cb);
}

export function loadGoogleMaps(): Promise<any> {
  if (window.google?.maps?.Map) {
    return Promise.resolve(window.google.maps);
  }
  if (loaderPromise) return loaderPromise;

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return Promise.reject(new Error('Google Maps API key is not configured (VITE_GOOGLE_MAPS_API_KEY).'));
  }

  window.gm_authFailure = () => {
    authFailed = true;
    authFailureListeners.forEach((fn) => fn());
  };

  loaderPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-maps]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.google?.maps));
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Maps JS API.')));
      return;
    }

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.dataset.googleMaps = 'true';
    script.onload = () => {
      if (window.google?.maps?.Map) {
        resolve(window.google.maps);
      } else {
        reject(new Error('Google Maps loaded without Map constructor.'));
      }
    };
    script.onerror = () => {
      loaderPromise = null;
      reject(new Error('Failed to load Google Maps JS API.'));
    };
    document.head.appendChild(script);
  });

  return loaderPromise;
}

export function isResolvedDarkScheme(): boolean {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content;
  if (meta === 'dark') return true;
  if (meta === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}
