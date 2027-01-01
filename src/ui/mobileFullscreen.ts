interface WebkitFullscreenDocument extends Document {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface LockableScreenOrientation {
  lock?: (orientation: string) => Promise<void>;
}

interface ScreenWakeLockSentinel {
  release: () => Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<ScreenWakeLockSentinel>;
  };
}

export function isCoarsePointer(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as WebkitFullscreenDocument;
  const el = document.documentElement as WebkitFullscreenElement;
  const enabled = Boolean(
    document.fullscreenEnabled || doc.webkitFullscreenEnabled,
  );
  const canRequest = Boolean(
    el.requestFullscreen || el.webkitRequestFullscreen,
  );
  return enabled && canRequest;
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as WebkitFullscreenDocument;
  return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
}

export async function enterMobileFullscreen(): Promise<boolean> {
  if (!isFullscreenSupported()) return false;
  const el = document.documentElement as WebkitFullscreenElement;
  let entered = false;

  try {
    if (el.requestFullscreen) {
      try {
        await el.requestFullscreen({ navigationUI: 'hide' });
      } catch {
        await el.requestFullscreen();
      }
      entered = true;
    } else if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
      entered = true;
    }
  } catch {
    return false;
  }

  if (entered) {
    try {
      const orientation = window.screen?.orientation as
        | LockableScreenOrientation
        | undefined;
      await orientation?.lock?.('landscape');
    } catch {
      // Orientation lock is unsupported or blocked in some browsers (e.g. iOS Safari)
    }
  }

  return entered;
}

export async function exitMobileFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as WebkitFullscreenDocument;
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore errors when exiting fullscreen
  }
}

export async function toggleMobileFullscreen(): Promise<boolean> {
  if (isFullscreenActive()) {
    await exitMobileFullscreen();
    return false;
  }
  return enterMobileFullscreen();
}

export function subscribeFullscreenChange(
  onChange: (active: boolean) => void,
): () => void {
  if (typeof document === 'undefined') return () => {};
  const handler = () => onChange(isFullscreenActive());
  document.addEventListener('fullscreenchange', handler);
  document.addEventListener('webkitfullscreenchange', handler);
  return () => {
    document.removeEventListener('fullscreenchange', handler);
    document.removeEventListener('webkitfullscreenchange', handler);
  };
}

export function acquireScreenWakeLock(): () => void {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') {
    return () => {};
  }
  const nav = navigator as NavigatorWithWakeLock;
  if (!nav.wakeLock?.request) return () => {};

  let disposed = false;
  let sentinel: ScreenWakeLockSentinel | null = null;

  const request = async () => {
    if (disposed || document.hidden) return;
    try {
      const next = await nav.wakeLock?.request('screen');
      if (disposed) {
        await next?.release();
        return;
      }
      sentinel = next ?? null;
    } catch {
      // Ignore wake lock failures (battery saver, unsupported browsers)
    }
  };

  const handleVisibility = () => {
    if (!document.hidden && sentinel === null) {
      void request();
    }
  };

  void request();
  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    disposed = true;
    document.removeEventListener('visibilitychange', handleVisibility);
    const active = sentinel;
    sentinel = null;
    if (active) {
      void active.release().catch(() => {});
    }
  };
}
