import type { ImportMode } from './library';

export interface Preferences {
  startupView: 'workbench' | 'wall' | 'map';
  windowTransparency: number;
  reduceMotion: boolean;
  importMode: ImportMode;
  viewerZoom: 'fit' | 'actual';
  viewerRange: 'hdr' | 'sdr';
  masterMode: boolean;
  fiveStarLimits: Record<MasterModeFormat, number>;
}

export interface SettingsInfo {
  preferences: Preferences;
  dataDirectory: string;
  version: string;
}

export const maxWindowTransparency = 40;
export const maxFiveStarLimits = { '120': 3, '135': 7 } as const;
export type MasterModeFormat = keyof typeof maxFiveStarLimits;

export const defaultPreferences: Preferences = {
  startupView: 'workbench',
  windowTransparency: 20,
  reduceMotion: false,
  importMode: 'copy',
  viewerZoom: 'fit',
  viewerRange: 'hdr',
  masterMode: false,
  fiveStarLimits: { ...maxFiveStarLimits },
};

function normalizeFiveStarLimit(value: unknown, format: MasterModeFormat) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= maxFiveStarLimits[format]
    ? value : defaultPreferences.fiveStarLimits[format];
}

export function fiveStarLimit(preferences: Preferences, format: string) {
  if (!preferences.masterMode) return undefined;
  const film = /^(120|135)\b/.exec(format.trim())?.[1];
  return film === '120' || film === '135' ? preferences.fiveStarLimits[film] : undefined;
}

export function normalizePreferences(input: unknown): Preferences {
  const value = input && typeof input === 'object' ? input as Partial<Preferences> : {};
  const transparency = value.windowTransparency;
  return {
    startupView: value.startupView === 'wall' || value.startupView === 'map' ? value.startupView : defaultPreferences.startupView,
    windowTransparency: typeof transparency === 'number' && Number.isFinite(transparency)
      ? Math.max(0, Math.min(maxWindowTransparency, Math.round(transparency))) : defaultPreferences.windowTransparency,
    reduceMotion: value.reduceMotion === true,
    importMode: value.importMode === 'reference' ? value.importMode : defaultPreferences.importMode,
    viewerZoom: value.viewerZoom === 'actual' ? value.viewerZoom : defaultPreferences.viewerZoom,
    viewerRange: value.viewerRange === 'sdr' ? value.viewerRange : defaultPreferences.viewerRange,
    masterMode: value.masterMode === true,
    fiveStarLimits: {
      '120': normalizeFiveStarLimit(value.fiveStarLimits?.['120'], '120'),
      '135': normalizeFiveStarLimit(value.fiveStarLimits?.['135'], '135'),
    },
  };
}
