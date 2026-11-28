import type { GearCamera, GearCameraDraft } from './gear';
import type { Preferences, SettingsInfo } from './preferences';

export const formats = ['135 全画幅', '135 半格', '120 · 6×4.5', '120 · 6×6', '120 · 6×7', '120 · 6×9', 'APS', '4×5 页片', '8×10 页片', '其他'];

export const textFields = [
  'name', 'stock', 'format', 'camera', 'lens', 'location', 'shotStart', 'shotEnd',
  'lab', 'process', 'developedOn', 'scanner', 'scannedOn', 'pushPull', 'notes',
] as const;

export interface Coordinates { lat: number; lon: number }

export function isCoordinates(value: unknown): value is Coordinates {
  return typeof value === 'object' && value !== null &&
    'lat' in value && typeof value.lat === 'number' && Math.abs(value.lat) <= 90 &&
    'lon' in value && typeof value.lon === 'number' && Math.abs(value.lon) <= 180;
}

export function formatCoordinates({ lat, lon }: Coordinates) {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}

export type RollDraft = Record<(typeof textFields)[number], string> & {
  sprockets: boolean;
  coordinates: Coordinates | null;
};
export const emptyDraft: RollDraft = {
  name: '', stock: '', format: formats[0], camera: '', lens: '', location: '',
  shotStart: '', shotEnd: '', lab: '', process: '', developedOn: '', scanner: '',
  scannedOn: '', pushPull: '', notes: '', sprockets: true, coordinates: null,
};

export interface Roll extends RollDraft {
  id: string;
  number: number;
  createdAt: string;
  coverId: string | null;
  count: number;
  firstPhotoId: string | null;
}

export interface DeletedRoll extends Roll {
  deletedAt: string;
}

export type ImportMode = 'copy' | 'reference';
export type PhotoRating = 0 | 1 | 2 | 3 | 4 | 5;
export const maxPhotoNoteLength = 2000;

export function isPhotoRating(value: unknown): value is PhotoRating {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 5;
}

export interface Photo {
  id: string;
  filename: string;
  position: number;
  mode: ImportMode;
  rating: PhotoRating;
  note: string;
}

export interface PhotoInfo {
  width: number;
  height: number;
  hdr: boolean;
  tiffDepth?: 8 | 16 | 'unsupported';
}

export interface ImportGroup {
  id: string;
  label: string;
  count: number;
  bytes: number;
}

export interface Manifest {
  id: string;
  label: string;
  groups: ImportGroup[];
  skipped: number;
}

export interface ImportReport {
  added: number;
  duplicates: number;
  failures: { filename: string; reason: string }[];
  total: number;
  stopped: boolean;
  rollCount: number;
}

export interface ImportProgress {
  manifest: string;
  filename: string;
  stage: 'checking' | 'copying' | 'thumbnail' | 'processed';
  total: number;
  added: number;
  duplicates: number;
  failed: number;
}

export interface FilmStackApi {
  listGear(): Promise<GearCamera[]>;
  addCamera(draft: GearCameraDraft): Promise<GearCamera>;
  addLens(camera: string, name: string): Promise<GearCamera>;
  deleteCamera(camera: string): Promise<void>;
  deleteLens(camera: string, lens: string): Promise<void>;
  chooseCameraCover(camera: string): Promise<GearCamera | null>;
  listRolls(): Promise<Roll[]>;
  saveRoll(id: string | null, draft: RollDraft): Promise<Roll>;
  deleteRoll(id: string): Promise<void>;
  listDeletedRolls(): Promise<DeletedRoll[]>;
  restoreRoll(id: string): Promise<Roll>;
  listPhotos(roll: string): Promise<Photo[]>;
  photoInfo(photo: string): Promise<PhotoInfo | null>;
  setCover(roll: string, photo: string): Promise<void>;
  setPhotoRating(roll: string, photo: string, rating: PhotoRating): Promise<void>;
  setPhotoNote(roll: string, photo: string, note: string): Promise<string>;
  movePhoto(roll: string, photo: string, direction: -1 | 1): Promise<void>;
  selectSource(kind: 'folder' | 'files'): Promise<Manifest | null>;
  importPhotos(roll: string, manifest: string, groups: string[], mode: ImportMode): Promise<ImportReport>;
  stopImport(manifest: string): Promise<void>;
  onImportProgress(listener: (progress: ImportProgress) => void): () => void;
  saveIndex(filename: string, bytes: Uint8Array): Promise<string | null>;
  openLibrary(): Promise<void>;
  getSettings(): Promise<SettingsInfo>;
  saveSettings(preferences: Preferences): Promise<Preferences>;
}
