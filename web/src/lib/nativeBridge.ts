interface NativeBridgeHost {
  platform: 'ios';
  version: string;
}

interface WebKitWindow extends Window {
  __GRAVITYHUB_NATIVE__?: NativeBridgeHost;
  webkit?: {
    messageHandlers?: {
      gravityHub?: {
        postMessage: (payload: Record<string, unknown>) => void;
      };
    };
  };
}

function postNative(payload: Record<string, unknown>): boolean {
  const w = window as unknown as WebKitWindow;
  const handler = w.webkit?.messageHandlers?.gravityHub;
  if (!handler) return false;
  try {
    handler.postMessage(payload);
    return true;
  } catch {
    return false;
  }
}

export function isNativeIosApp(): boolean {
  if (typeof window === 'undefined') return false;
  return (window as unknown as WebKitWindow).__GRAVITYHUB_NATIVE__?.platform === 'ios';
}

export function triggerNativeHaptic(
  kind: 'light' | 'medium' | 'success' | 'warning' | 'error' = 'light'
): void {
  postNative({ type: 'haptic', kind });
}

export function sendNativeNotification(title: string, body: string, force = false): void {
  postNative({ type: 'notify', title, body, force });
}

export function syncNativeTheme(theme: 'dark' | 'light'): void {
  postNative({ type: 'theme', theme });
}

export function openNativeHostSwitcher(): boolean {
  return postNative({ type: 'openHostSwitcher' });
}

export async function copyTextUniversal(text: string): Promise<boolean> {
  if (postNative({ type: 'copyText', text })) {
    triggerNativeHaptic('light');
    return true;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
