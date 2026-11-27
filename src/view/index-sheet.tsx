import { useEffect, useRef, useState } from 'react';
import { productName } from '../shared/branding';
import type { Photo, Roll } from '../shared/library';
import { failure, Modal, rollNumber, thumbUrl } from './components';

const variants = ['胶片条', '接触印相'] as const;
type Variant = (typeof variants)[number];

function loadPhoto(id: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = thumbUrl(id);
  });
}

async function drawSheet(canvas: HTMLCanvasElement, roll: Roll, photos: Photo[], style: Variant, signal: AbortSignal) {
  const width = 2400;
  const margin = 96;
  const columns = 6;
  const gap = 16;
  const cellWidth = (width - margin * 2 - gap * (columns - 1)) / columns;
  const cellHeight = 255;
  const rowHeight = 308;
  const startY = 280;
  const height = startY + Math.ceil(photos.length / columns) * rowHeight + 76;
  const scale = Math.min(1, 30000 / height, Math.sqrt(30_000_000 / (width * height)));
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('无法生成索引图。');
  const typography = getComputedStyle(canvas);
  const sheetFonts = typography.fontFamily;
  const frameFonts = typography.getPropertyValue('--font-mono');
  context.scale(scale, scale);
  context.imageSmoothingQuality = 'high';
  const contact = style === '接触印相';
  const background = contact ? '#191c2b' : '#f7f8fd';
  const foreground = contact ? '#f4f5ff' : '#202840';
  const secondary = contact ? '#bec6e3' : '#535f80';
  const label = `${rollNumber(roll.number)}  /  ${photos.length} 张`;
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  context.fillStyle = secondary;
  context.font = `600 30px ${sheetFonts}`;
  context.fillText(productName, margin, 90);
  context.textAlign = 'right';
  context.fillText(label, width - margin, 90);
  context.textAlign = 'left';
  context.fillStyle = foreground;
  context.font = `700 60px ${sheetFonts}`;
  context.fillText(roll.name, margin, 165, width - margin * 2);
  context.fillStyle = secondary;
  context.font = `31px ${sheetFonts}`;
  const shotDates = [roll.shotStart, roll.shotEnd].filter(Boolean).join(' ～ ');
  const details = [roll.stock, roll.format, shotDates, roll.camera, roll.location].filter(Boolean).join('   /   ');
  context.fillText(details, margin, 224, width - margin * 2);
  context.fillRect(margin, 249, width - margin * 2, 2);

  let missing = 0;
  const sprockets = !contact && roll.sprockets;
  for (let offset = 0; offset < photos.length; offset += 12) {
    const images = await Promise.all(photos.slice(offset, offset + 12).map(photo => loadPhoto(photo.id)));
    if (signal.aborted) return 0;
    images.forEach((image, index) => {
      const frame = offset + index;
      const x = margin + (frame % columns) * (cellWidth + gap);
      const y = startY + Math.floor(frame / columns) * rowHeight;
      context.fillStyle = contact ? '#2d344b' : '#23273a';
      context.fillRect(x, y, cellWidth, cellHeight);
      if (sprockets) {
        context.fillStyle = background;
        for (let i = 13; i < cellWidth - 27; i += 33) {
          context.fillRect(x + i, y + 8, 19, 12);
          context.fillRect(x + i, y + cellHeight - 20, 19, 12);
        }
      }
      const insetY = sprockets ? 27 : 8;
      if (image) {
        const fit = Math.min((cellWidth - 14) / image.width, (cellHeight - insetY * 2) / image.height);
        const imageWidth = image.width * fit;
        const imageHeight = image.height * fit;
        context.drawImage(image, x + (cellWidth - imageWidth) / 2, y + (cellHeight - imageHeight) / 2, imageWidth, imageHeight);
      } else {
        missing += 1;
        context.fillStyle = '#edf0fb';
        context.font = `24px ${sheetFonts}`;
        context.fillText('照片无法读取', x + 19, y + cellHeight / 2);
      }
      context.fillStyle = secondary;
      context.font = `600 23px ${frameFonts}`;
      context.fillText(String(frame + 1).padStart(2, '0'), x + 3, y + cellHeight + 34);
    });
  }
  return missing;
}

export function IndexDialog({ roll, photos, close, saved }: {
  roll: Roll; photos: Photo[]; close(): void; saved(): void;
}) {
  const [variant, setVariant] = useState<Variant>(variants[0]);
  const [rendered, setRendered] = useState<{ variant: Variant; roll: Roll; photos: Photo[] }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ready = rendered?.variant === variant && rendered.roll === roll && rendered.photos === photos;

  useEffect(() => {
    if (!canvas.current) return;
    const cancel = new AbortController();
    void drawSheet(canvas.current, roll, photos, variant, cancel.signal).then(result => {
      if (!cancel.signal.aborted) {
        setMissing(result);
        setRendered({ variant, roll, photos });
      }
    }).catch(error => { if (!cancel.signal.aborted) setError(failure(error)); });
    return () => cancel.abort();
  }, [roll, photos, variant]);

  async function save() {
    const sheet = canvas.current;
    if (!sheet || !ready) return;
    setSaving(true);
    setError('');
    try {
      const blob = await new Promise<Blob | null>(resolve => sheet.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('无法生成 PNG 文件。');
      const output = await window.filmstack.saveIndex(`${roll.name} - ${variant}`, new Uint8Array(await blob.arrayBuffer()));
      if (output) saved();
    } catch (error) {
      setError(failure(error));
    } finally {
      setSaving(false);
    }
  }

  return <Modal title="导出索引图" subtitle={`${roll.name} · ${photos.length} 张`} onClose={close} busy={saving} layout="index" wide>
    <div className="form-body sheet-body">
      <div className="sheet-toolbar">
        <div className="segmented" aria-label="索引图版式">
          {variants.map(style => <button type="button" key={style} aria-pressed={style === variant} disabled={saving}
            onClick={() => { if (variant !== style) { setRendered(undefined); setError(''); setVariant(style); } }}>{style}</button>)}
        </div>
        {ready && canvas.current && <small className="hint">{canvas.current.width} × {canvas.current.height} px</small>}
      </div>
      <div className="sheet-preview" aria-busy={!ready}>
        <canvas ref={canvas} aria-label={variant + '预览'} hidden={!ready} />
        {!ready && <p className="hint">{error ? '预览无法显示。' : '正在生成预览…'}</p>}
      </div>
      {missing > 0 && ready && <p className="hint">{missing} 张照片无法读取，索引图将显示占位。</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    <footer className="dialog-footer"><button className="button primary" disabled={saving || !ready} onClick={() => void save()}>{saving ? '正在保存…' : '保存 PNG'}</button></footer>
  </Modal>;
}
