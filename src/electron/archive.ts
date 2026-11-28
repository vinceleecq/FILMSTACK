import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { isCoordinates, isPhotoRating, maxPhotoNoteLength, textFields, type DeletedRoll, type ImportGroup, type ImportMode, type ImportProgress, type ImportReport, type Manifest, type Photo, type PhotoInfo, type Roll, type RollDraft } from '../shared/library';
import { hasHdrColor } from './hdr';
import { losslessTiffDepth, photoPixelLimit } from './tiff';
import { gearFormats, gearKey, gearRegions, type GearCamera, type GearCameraDraft, type GearLens } from '../shared/gear';
import { defaultPreferences, fiveStarLimit, normalizePreferences } from '../shared/preferences';

export const extensions = ['jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp', 'avif'];
const fileOrder = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

interface SourceFile {
  filename: string;
  absolutePath: string;
  bytes: number;
}

interface SourceGroup extends ImportGroup {
  files: SourceFile[];
}

export interface Scan {
  manifest: Manifest;
  groups: SourceGroup[];
}

type StoredRoll = {
  number: number;
  id: string;
  draft: string;
  createdAt: string;
  coverId: string | null;
  count: number;
  firstPhotoId: string | null;
  deletedAt: string | null;
};

type StoredPhoto = Omit<Photo, 'rating' | 'note'> & { source: string; fingerprint: string };
type GearCameraRow = Omit<GearCamera, 'lenses'>;
const cameraColumns = 'id, name, brand, format, region, coverRevision';
const rollQuery = `
  SELECT rolls.*, deleted_rolls.deletedAt,
    (SELECT COUNT(*) FROM photos WHERE rollId = rolls.id) AS count,
    (SELECT id FROM photos WHERE rollId = rolls.id ORDER BY position LIMIT 1) AS firstPhotoId
  FROM rolls LEFT JOIN deleted_rolls ON deleted_rolls.rollId = rolls.id`;

export async function scanSelection(paths: string[], kind: 'folder' | 'files'): Promise<Scan> {
  const groups: SourceGroup[] = [];
  let skipped = 0;

  async function addGroup(label: string, candidates: string[]) {
    const files: SourceFile[] = [];
    for (const absolutePath of candidates) {
      if (!extensions.includes(path.extname(absolutePath).toLowerCase().slice(1))) {
        skipped += 1;
        continue;
      }
      try {
        const info = await stat(absolutePath);
        if (info.isFile()) files.push({ filename: path.basename(absolutePath), absolutePath, bytes: info.size });
      } catch {
        skipped += 1;
      }
    }
    if (files.length) {
      files.sort((a, b) => fileOrder.compare(a.filename, b.filename));
      groups.push({ id: randomUUID(), label, files, count: files.length, bytes: files.reduce((sum, file) => sum + file.bytes, 0) });
    }
  }

  async function visit(dir: string, root: string) {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => fileOrder.compare(a.name, b.name));
    await addGroup(path.relative(root, dir) || '根目录', entries.filter(entry => entry.isFile()).map(entry => path.join(dir, entry.name)));
    for (const entry of entries.filter(entry => entry.isDirectory())) {
      try {
        await visit(path.join(dir, entry.name), root);
      } catch {
        skipped += 1;
      }
    }
  }

  if (kind === 'folder') await visit(paths[0], paths[0]);
  else await addGroup('所选照片', paths);
  return {
    groups,
    manifest: {
      id: randomUUID(),
      label: kind === 'folder' ? path.basename(paths[0]) || paths[0] : '所选照片',
      skipped,
      groups: groups.map(({ id, label, count, bytes }) => ({ id, label, count, bytes })),
    },
  };
}

function parseRoll(row: StoredRoll): Roll {
  const { draft, deletedAt, ...rest } = row;
  const fields = JSON.parse(draft) as RollDraft;
  return { ...fields, ...rest, coordinates: isCoordinates(fields.coordinates) ? fields.coordinates : null };
}

async function fileHash(filename: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filename)) hash.update(chunk);
  return hash.digest('hex');
}

function jpegPreview(source: string, edge: number, quality: number) {
  return sharp(source, { limitInputPixels: photoPixelLimit })
    .autoOrient().resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' }).toColourspace('srgb').jpeg({ quality });
}

export class Archive {
  private readonly thumbnailJobs = new Map<string, Promise<void>>();

  private constructor(private readonly root: string, private readonly db: DatabaseSync) {}

  static async open(root: string) {
    await mkdir(path.join(root, 'thumbnails'), { recursive: true });
    await mkdir(path.join(root, 'originals'), { recursive: true });
    const db = new DatabaseSync(path.join(root, 'filmstack.sqlite3'));
    db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS rolls (
        number INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
        draft TEXT NOT NULL, createdAt TEXT NOT NULL, coverId TEXT
      );
      CREATE TABLE IF NOT EXISTS photos (
        id TEXT PRIMARY KEY, rollId TEXT NOT NULL REFERENCES rolls(id),
        filename TEXT NOT NULL, position INTEGER NOT NULL,
        mode TEXT NOT NULL CHECK(mode IN ('copy','reference')), source TEXT NOT NULL,
        fingerprint TEXT NOT NULL, UNIQUE(rollId, fingerprint)
      );
      CREATE INDEX IF NOT EXISTS photos_roll_position ON photos(rollId, position);
      CREATE TABLE IF NOT EXISTS photo_ratings (
        photoId TEXT PRIMARY KEY REFERENCES photos(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL CHECK (rating IN (0, 1, 2, 3, 4, 5))
      );
      CREATE TABLE IF NOT EXISTS photo_notes (
        photoId TEXT PRIMARY KEY REFERENCES photos(id) ON DELETE CASCADE,
        note TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS deleted_rolls (
        rollId TEXT PRIMARY KEY REFERENCES rolls(id),
        deletedAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS gear_cameras (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, nameKey TEXT NOT NULL UNIQUE,
        brand TEXT NOT NULL, format TEXT NOT NULL, region TEXT NOT NULL,
        cover BLOB, coverRevision INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS gear_lenses (
        id TEXT PRIMARY KEY, cameraId TEXT NOT NULL REFERENCES gear_cameras(id),
        name TEXT NOT NULL, nameKey TEXT NOT NULL, UNIQUE(cameraId, nameKey)
      );
      CREATE TABLE IF NOT EXISTS app_preferences (
        id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL
      );
    `);
    return new Archive(root, db);
  }

  close() {
    this.db.close();
  }

  readPreferences() {
    const row = this.db.prepare('SELECT value FROM app_preferences WHERE id = 1').get();
    if (typeof row?.value !== 'string') return defaultPreferences;
    try {
      return normalizePreferences(JSON.parse(row.value));
    } catch {
      return defaultPreferences;
    }
  }

  savePreferences(input: unknown) {
    const preferences = normalizePreferences(input);
    this.db.prepare(`
      INSERT INTO app_preferences (id, value) VALUES (1, ?)
      ON CONFLICT(id) DO UPDATE SET value = excluded.value
    `).run(JSON.stringify(preferences));
    return preferences;
  }

  listGear(): GearCamera[] {
    const cameras = this.db.prepare(`SELECT ${cameraColumns} FROM gear_cameras ORDER BY name COLLATE NOCASE`)
      .all() as unknown as GearCameraRow[];
    const lenses = this.db.prepare('SELECT cameraId, id, name FROM gear_lenses ORDER BY name COLLATE NOCASE')
      .all() as unknown as (GearLens & { cameraId: string })[];
    const byCamera = new Map<string, GearLens[]>();
    for (const { cameraId, ...lens } of lenses) {
      if (!byCamera.has(cameraId)) byCamera.set(cameraId, []);
      byCamera.get(cameraId)?.push(lens);
    }
    return cameras.map(camera => ({ ...camera, lenses: byCamera.get(camera.id) ?? [] }));
  }

  addCamera(input: GearCameraDraft): GearCamera {
    if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 160 ||
        typeof input.brand !== 'string' || input.brand.trim().length > 80 ||
        !gearFormats.includes(input.format) || !gearRegions.includes(input.region)) {
      throw new Error('请填写有效的机身型号和胶片规格。');
    }
    const name = input.name.trim();
    const key = gearKey(name);
    const row = this.db.prepare('SELECT id FROM gear_cameras WHERE nameKey = ?').get(key) as { id: string } | undefined;
    if (row) return this.getCamera(row.id);
    this.db.prepare('INSERT INTO gear_cameras (id, name, nameKey, brand, format, region) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(nameKey) DO NOTHING')
      .run(randomUUID(), name, key, input.brand.trim(), input.format, input.region);
    const saved = this.db.prepare('SELECT id FROM gear_cameras WHERE nameKey = ?').get(key) as { id: string };
    return this.getCamera(saved.id);
  }

  addLens(camera: string, input: string): GearCamera {
    this.getCamera(camera);
    const name = typeof input === 'string' ? input.trim() : '';
    if (!name || name.length > 160) throw new Error('请输入镜头名称。');
    this.db.prepare('INSERT INTO gear_lenses (id, cameraId, name, nameKey) VALUES (?, ?, ?, ?) ON CONFLICT(cameraId, nameKey) DO NOTHING')
      .run(randomUUID(), camera, name, gearKey(name));
    return this.getCamera(camera);
  }

  deleteCamera(camera: string) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM gear_lenses WHERE cameraId = ?').run(camera);
      this.db.prepare('DELETE FROM gear_cameras WHERE id = ?').run(camera);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  deleteLens(camera: string, lens: string) {
    this.db.prepare('DELETE FROM gear_lenses WHERE cameraId = ? AND id = ?').run(camera, lens);
  }

  setCameraCover(camera: string, cover: Uint8Array): GearCamera {
    const result = this.db.prepare('UPDATE gear_cameras SET cover = ?, coverRevision = coverRevision + 1 WHERE id = ?')
      .run(cover, camera);
    if (!result.changes) throw new Error('找不到这台相机。');
    return this.getCamera(camera);
  }

  cameraCover(camera: string) {
    return this.db.prepare('SELECT cover FROM gear_cameras WHERE id = ?').get(camera)?.cover as Uint8Array | null | undefined;
  }

  private getCamera(id: string): GearCamera {
    const row = this.db.prepare(`SELECT ${cameraColumns} FROM gear_cameras WHERE id = ?`).get(id) as GearCameraRow | undefined;
    if (!row) throw new Error('找不到这台相机。');
    const lenses = this.db.prepare('SELECT id, name FROM gear_lenses WHERE cameraId = ? ORDER BY name COLLATE NOCASE')
      .all(id) as unknown as GearLens[];
    return { ...row, lenses };
  }

  listRolls(): Roll[] {
    return (this.db.prepare(rollQuery + ' WHERE deleted_rolls.rollId IS NULL ORDER BY number DESC')
      .all() as unknown as StoredRoll[]).map(parseRoll);
  }

  listDeletedRolls(): DeletedRoll[] {
    const rows = this.db.prepare(rollQuery + ' WHERE deleted_rolls.rollId IS NOT NULL ORDER BY deletedAt DESC, number DESC')
      .all() as unknown as (StoredRoll & { deletedAt: string })[];
    return rows.map(row => ({ ...parseRoll(row), deletedAt: row.deletedAt }));
  }

  deleteRoll(id: string) {
    const result = this.db.prepare('INSERT OR IGNORE INTO deleted_rolls (rollId, deletedAt) SELECT id, ? FROM rolls WHERE id = ?')
      .run(new Date().toISOString(), id);
    if (!result.changes) throw new Error('找不到这卷胶片，或已移入最近删除。');
  }

  restoreRoll(id: string) {
    const result = this.db.prepare('DELETE FROM deleted_rolls WHERE rollId = ?').run(id);
    if (!result.changes) throw new Error('找不到这卷已删除的胶片。');
    return this.getRoll(id);
  }

  private getRoll(id: string): Roll {
    const row = this.db.prepare(rollQuery + ' WHERE rolls.id = ? AND deleted_rolls.rollId IS NULL').get(id);
    if (!row) throw new Error('找不到这卷胶片。');
    return parseRoll(row as unknown as StoredRoll);
  }

  saveRoll(id: string | null, input: RollDraft): Roll {
    if (!input || textFields.some(field => typeof input[field] !== 'string') || typeof input.sprockets !== 'boolean') {
      throw new Error('胶卷信息格式不正确。');
    }
    const previous = id ? this.getRoll(id) : null;
    const coordinates = input.coordinates === undefined ? previous?.coordinates ?? null : input.coordinates;
    if (coordinates !== null && !isCoordinates(coordinates)) throw new Error('拍摄地点坐标无效。');
    const clean = Object.fromEntries(textFields.map(field => [field, input[field].trim()])) as Pick<RollDraft, (typeof textFields)[number]>;
    const draft = { ...clean, sprockets: input.sprockets, coordinates };
    if (!draft.stock || !draft.format) throw new Error('请填写胶卷型号和画幅。');
    if (draft.shotStart && draft.shotEnd && draft.shotStart > draft.shotEnd) throw new Error('拍摄结束日期应晚于或等于开始日期。');
    if (draft.lens && (!previous || gearKey(draft.camera) !== gearKey(previous.camera) || gearKey(draft.lens) !== gearKey(previous.lens))) {
      const camera = this.db.prepare('SELECT id FROM gear_cameras WHERE nameKey = ?').get(gearKey(draft.camera));
      if (camera && !this.db.prepare('SELECT 1 FROM gear_lenses WHERE cameraId = ? AND nameKey = ?')
        .get(camera.id, gearKey(draft.lens))) {
        throw new Error('请从这台相机的镜头中选择，或将镜头留空。');
      }
    }
    if (!draft.name) draft.name = `${draft.stock} · ${draft.shotStart || draft.shotEnd || '新卷'}`;
    if (id) {
      this.db.prepare('UPDATE rolls SET draft = ? WHERE id = ?').run(JSON.stringify(draft), id);
      return this.getRoll(id);
    }
    const key = randomUUID();
    this.db.prepare('INSERT INTO rolls (id, draft, createdAt) VALUES (?, ?, ?)').run(key, JSON.stringify(draft), new Date().toISOString());
    return this.getRoll(key);
  }

  listPhotos(roll: string): Photo[] {
    return this.db.prepare(`
      SELECT id, filename, position, mode, COALESCE(photo_ratings.rating, 0) AS rating, COALESCE(photo_notes.note, '') AS note
      FROM photos LEFT JOIN photo_ratings ON photo_ratings.photoId = photos.id
      LEFT JOIN photo_notes ON photo_notes.photoId = photos.id
      WHERE rollId = ?
      AND NOT EXISTS (SELECT 1 FROM deleted_rolls WHERE deleted_rolls.rollId = photos.rollId)
      ORDER BY position, id`)
      .all(roll) as unknown as Photo[];
  }

  setPhotoRating(roll: string, photo: string, rating: unknown) {
    if (!isPhotoRating(rating)) throw new Error('星级必须为 0 到 5 的整数。');
    if (rating < 5) {
      this.writePhotoRating(roll, photo, rating);
      return;
    }
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const preferences = this.readPreferences();
      const limit = preferences.masterMode ? fiveStarLimit(preferences, this.getRoll(roll).format) : undefined;
      if (limit !== undefined) {
        const { total, alreadyRated } = this.db.prepare(`
          SELECT COUNT(*) AS total, COUNT(CASE WHEN photos.id = ? THEN 1 END) AS alreadyRated
          FROM photos JOIN photo_ratings ON photo_ratings.photoId = photos.id
          WHERE photos.rollId = ? AND photo_ratings.rating = 5`)
          .get(photo, roll) as { total: number; alreadyRated: number };
        if (!alreadyRated && total >= limit) {
          throw new Error(`大师模式下，这卷最多可有 ${limit} 张五星照片。请先调低或清除已有五星。`);
        }
      }
      this.writePhotoRating(roll, photo, rating);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  setPhotoNote(roll: string, photo: string, value: unknown) {
    if (typeof value !== 'string' || value.length > maxPhotoNoteLength) {
      throw new Error(`照片备注应为不超过 ${maxPhotoNoteLength} 字的文本。`);
    }
    const note = value.trim();
    const result = this.db.prepare(`
      INSERT INTO photo_notes (photoId, note)
      SELECT id, ? FROM photos WHERE id = ? AND rollId = ?
      AND NOT EXISTS (SELECT 1 FROM deleted_rolls WHERE deleted_rolls.rollId = photos.rollId)
      ON CONFLICT(photoId) DO UPDATE SET note = excluded.note`)
      .run(note, photo, roll);
    if (!result.changes) throw new Error('该照片不在当前胶卷中。');
    return note;
  }

  private writePhotoRating(roll: string, photo: string, rating: number) {
    const result = this.db.prepare(`
      INSERT INTO photo_ratings (photoId, rating)
      SELECT id, ? FROM photos WHERE id = ? AND rollId = ?
      AND NOT EXISTS (SELECT 1 FROM deleted_rolls WHERE deleted_rolls.rollId = photos.rollId)
      ON CONFLICT(photoId) DO UPDATE SET rating = excluded.rating`)
      .run(rating, photo, roll);
    if (!result.changes) throw new Error('该照片不在当前胶卷中。');
  }

  setCover(roll: string, photo: string) {
    const result = this.db.prepare(`
      UPDATE rolls SET coverId = ? WHERE id = ?
      AND EXISTS (SELECT 1 FROM photos WHERE id = ? AND rollId = ?)
      AND NOT EXISTS (SELECT 1 FROM deleted_rolls WHERE rollId = rolls.id)`)
      .run(photo, roll, photo, roll);
    if (!result.changes) throw new Error('该照片不在当前胶卷中。');
  }

  movePhoto(roll: string, photo: string, direction: -1 | 1) {
    if (direction !== -1 && direction !== 1) throw new Error('无法识别移动方向。');
    const list = this.listPhotos(roll);
    const current = list.findIndex(frame => frame.id === photo);
    if (current < 0) throw new Error('该照片不在当前胶卷中。');
    const target = list[current + direction];
    if (!target) return;
    this.db.prepare('UPDATE photos SET position = CASE WHEN id = ? THEN ? ELSE ? END WHERE id IN (?, ?)')
      .run(photo, target.position, list[current].position, photo, target.id);
  }

  private thumbnailFile(id: string) {
    return path.join(this.root, 'thumbnails', `${id}.jpg`);
  }

  private originalFile(photo: StoredPhoto) {
    return photo.mode === 'copy' ? path.join(this.root, 'originals', photo.source) : photo.source;
  }

  private findPhoto(id: string) {
    return this.db.prepare(`
      SELECT photos.* FROM photos WHERE id = ?
      AND NOT EXISTS (SELECT 1 FROM deleted_rolls WHERE deleted_rolls.rollId = photos.rollId)`)
      .get(id) as unknown as StoredPhoto | undefined;
  }

  async photoPath(id: string) {
    const photo = this.findPhoto(id);
    if (!photo) return null;
    const thumb = this.thumbnailFile(id);
    try {
      await stat(thumb);
      return thumb;
    } catch {
      try {
        let job = this.thumbnailJobs.get(id);
        if (!job) {
          job = this.makeThumbnail(this.originalFile(photo), thumb).finally(() => this.thumbnailJobs.delete(id));
          this.thumbnailJobs.set(id, job);
        }
        await job;
        return thumb;
      } catch {
        return null;
      }
    }
  }

  async photoInfo(id: string): Promise<PhotoInfo | null> {
    const photo = this.findPhoto(id);
    if (!photo) return null;
    const source = this.originalFile(photo);
    try {
      const info = await sharp(source, { limitInputPixels: photoPixelLimit }).metadata();
      const hdr = info.format === 'jpeg' ? Boolean(info.gainMap?.image.length)
        : info.format === 'png' ? await hasHdrColor(source, 'png')
        : info.format === 'heif' && info.compression === 'av1' && await hasHdrColor(source, 'avif');
      return { width: info.autoOrient.width, height: info.autoOrient.height, hdr, tiffDepth: losslessTiffDepth(info) };
    } catch {
      return null;
    }
  }

  photoDetail(id: string) {
    const photo = this.findPhoto(id);
    if (!photo) return null;
    const source = this.originalFile(photo);
    const extension = path.extname(source).toLowerCase();
    switch (extension) {
      case '.jpg':
      case '.jpeg': return { source, mimeType: 'image/jpeg' };
      case '.png': return { source, mimeType: 'image/png' };
      case '.avif': return { source, mimeType: 'image/avif' };
      case '.webp': return { source, mimeType: 'image/webp' };
      case '.tif':
      case '.tiff': return { source, mimeType: 'image/tiff' };
      default: return null;
    }
  }

  private async makeThumbnail(source: string, destination: string) {
    const temporary = `${destination}.${randomUUID()}.tmp`;
    try {
      await jpegPreview(source, 680, 87).toFile(temporary);
      await rename(temporary, destination);
    } finally {
      await unlink(temporary).catch(() => {});
    }
  }

  async importPhotos(
    roll: string, scan: Scan, ids: string[], mode: ImportMode, signal: AbortSignal,
    onProgress: (progress: ImportProgress) => void,
  ): Promise<ImportReport> {
    const { count } = this.getRoll(roll);
    if (mode !== 'copy' && mode !== 'reference') throw new Error('无法识别存储方式。');
    if (!Array.isArray(ids) || !ids.length) throw new Error('请选择要导入的照片。');
    const selected = new Set(ids);
    const files = scan.groups.filter(group => selected.has(group.id)).flatMap(group => group.files);
    if (!files.length) throw new Error('导入清单已失效，请重新选择来源。');
    const report: ImportReport = { added: 0, duplicates: 0, failures: [], total: files.length, stopped: false, rollCount: count };
    const progress = (stage: ImportProgress['stage'], filename: string) => onProgress({
      manifest: scan.manifest.id, filename, stage, total: report.total,
      added: report.added, duplicates: report.duplicates, failed: report.failures.length,
    });
    const exists = this.db.prepare('SELECT 1 FROM photos WHERE rollId = ? AND fingerprint = ?');
    const insert = this.db.prepare(`
      INSERT INTO photos (id, rollId, filename, position, mode, source, fingerprint)
      VALUES (?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM photos WHERE rollId = ?), ?, ?, ?)
    `);

    for (const file of files) {
      if (signal.aborted) {
        report.stopped = true;
        break;
      }
      const id = randomUUID();
      const source = mode === 'copy' ? id + path.extname(file.filename).toLowerCase() : file.absolutePath;
      const original = mode === 'copy' ? path.join(this.root, 'originals', source) : source;
      const thumb = this.thumbnailFile(id);
      let copied = false;
      progress('checking', file.filename);
      try {
        const fingerprint = await fileHash(file.absolutePath);
        if (exists.get(roll, fingerprint)) {
          report.duplicates += 1;
          continue;
        }
        if (mode === 'copy') {
          progress('copying', file.filename);
          copied = true;
          await copyFile(file.absolutePath, original);
        }
        progress('thumbnail', file.filename);
        await this.makeThumbnail(original, thumb);
        insert.run(id, roll, file.filename, roll, mode, source, fingerprint);
        report.added += 1;
      } catch (error) {
        await unlink(thumb).catch(() => {});
        if (copied) await unlink(original).catch(() => {});
        if (typeof error === 'object' && error && 'errcode' in error && error.errcode === 2067) {
          report.duplicates += 1;
        } else {
          const reason = typeof error === 'object' && error && 'code' in error && error.code === 'ENOSPC'
            ? '磁盘空间不足' : '无法读取或保存该照片';
          report.failures.push({ filename: file.filename, reason });
        }
      } finally {
        progress('processed', file.filename);
      }
    }
    report.rollCount = this.getRoll(roll).count;
    return report;
  }
}
