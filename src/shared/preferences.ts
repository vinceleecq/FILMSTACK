import type { ImportMode } from './library';

export interface Preferences {
  startupView: 'workbench' | 'wall' | 'map';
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

export const defaultPreferences: Preferences = {
  startupView: 'workbench',
  reduceMotion: false,
  importMode: 'copy',
  viewerZoom: 'fit',
  viewerRange: 'hdr',
};

export function normalizePreferences(input: unknown): Preferences {
  const value = input && typeof input === 'object' ? input as Partial<Preferences> : {};
  return {
    startupView: value.startupView === 'wall' || value.startupView === 'map' ? value.startupView : defaultPreferences.startupView,
    reduceMotion: value.reduceMotion === true,
    importMode: value.importMode === 'reference' ? value.importMode : defaultPreferences.importMode,
    viewerZoom: value.viewerZoom === 'actual' ? value.viewerZoom : defaultPreferences.viewerZoom,
    viewerRange: value.viewerRange === 'sdr' ? value.viewerRange : defaultPreferences.viewerRange,
  };
}
