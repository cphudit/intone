import { t } from '../i18n/index.ts';
import type { MessageKey } from '../i18n/index.ts';

/**
 * Microphone access: the constraints, what went wrong in plain words, and the
 * remembered input device. The browser calls themselves are in
 * audio-session.ts; everything here is plain data so it can be tested in Node.
 */

/** The browser's speech tuning is for calls: it pumps the level and can gate out a sustained note. */
export const AUDIO_CONSTRAINTS = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: 1,
} as const;

export type MicProblem = 'denied' | 'dismissed' | 'no-device' | 'in-use' | 'saved-device-missing' | 'insecure' | 'unsupported' | 'unknown';

export interface MicError {
  problem: MicProblem;
  /** One or two plain sentences for the user. */
  message: string;
}

const MESSAGES: Record<MicProblem, MessageKey> = {
  denied: 'mic.error.denied',
  dismissed: 'mic.error.dismissed',
  'no-device': 'mic.error.noDevice',
  'in-use': 'mic.error.inUse',
  'saved-device-missing': 'mic.error.savedMissing',
  insecure: 'mic.error.insecure',
  unsupported: 'mic.error.unsupported',
  unknown: 'mic.error.unknown',
};

/** Classify a getUserMedia rejection. */
export function describeMicError(error: unknown): MicError {
  const name = typeof error === 'object' && error !== null && 'name' in error ? String((error as { name: unknown }).name) : '';
  const text = error instanceof Error ? error.message : '';
  let problem: MicProblem;
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      problem = /dismiss/i.test(text) ? 'dismissed' : 'denied';
      break;
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      problem = 'no-device';
      break;
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      problem = 'in-use';
      break;
    case 'OverconstrainedError':
      problem = 'saved-device-missing';
      break;
    case 'SecurityError':
      problem = 'insecure';
      break;
    case 'TypeError':
      problem = 'unsupported';
      break;
    default:
      problem = 'unknown';
  }
  return { problem, message: t(MESSAGES[problem]) };
}

/**
 * Which of the three processing stages the browser left on despite the
 * request. A setting the browser does not report at all is not counted.
 */
export function ignoredProcessing(settings: MediaTrackSettings): string[] {
  const ignored: string[] = [];
  if (settings.echoCancellation === true) ignored.push('echo cancellation');
  if (settings.noiseSuppression === true) ignored.push('noise suppression');
  if (settings.autoGainControl === true) ignored.push('automatic gain control');
  return ignored;
}

const DEVICE_KEY = 'intone.deviceId';

/** The input device chosen last time, kept only on this device. */
export function rememberedDeviceId(storage: Pick<Storage, 'getItem'> = localStorage): string | null {
  try {
    return storage.getItem(DEVICE_KEY);
  } catch {
    return null;
  }
}

export function rememberDeviceId(deviceId: string | null, storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage): void {
  try {
    if (deviceId) storage.setItem(DEVICE_KEY, deviceId);
    else storage.removeItem(DEVICE_KEY);
  } catch {
    // Storage can be blocked; the default microphone is then used every time.
  }
}
