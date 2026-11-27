import type { ImportMode } from './library';

export interface Preferences {
  startupView: 'workbench' | 'wall' | 'map';
  windowTransparency: number;
  reduceMotion: boolean;
  importMode: ImportMode;
  viewerZoom: 'fit' | 'actual';
  viewerRange: 'hdr' | 'sdr';
}

export interface SettingsInfo {
  preferences: Preferences;
  dataDirectory: string;
  version: string;
}

export const maxWindowTransparency = 40;

export const defaultPreferences: Preferences = {
  startupView: 'workbench',
  windowTransparency: 20,
  reduceMotion: false,
  importMode: 'copy',
  viewerZoom: 'fit',
  viewerRange: 'hdr',
};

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
  };
}
