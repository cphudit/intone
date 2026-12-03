import { DEFAULT_SETTINGS, parseSettings, sanitizeSettings } from './settings-schema.ts';
import type { Settings } from './settings-schema.ts';

const KEY = 'intone.settings';

function load(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** The singer's settings, kept on this device only. */
class SettingsStore {
  value = $state<Settings>(load());

  update(patch: Partial<Settings>): void {
    this.value = sanitizeSettings({ ...this.value, ...patch });
    try {
      localStorage.setItem(KEY, JSON.stringify(this.value));
    } catch {
      // Storage can be blocked; the settings then last until the tab closes.
    }
  }
}

export const settings = new SettingsStore();
