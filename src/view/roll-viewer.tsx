import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Photo, Roll } from '../shared/library';
import type { Preferences } from '../shared/preferences';
import { RollLocation, rollNumber, Thumbnail } from './components';
import { stockCoverUrl, stocks } from './film-stocks';
import { PhotoViewer } from './photo-viewer';

interface ViewerProps {
  roll: Roll;
  photos: Photo[];
  preferences: Preferences;
  frameId?: string;
  modifying: boolean;
  shortcuts: boolean;
  messages: ReactNode;
  backLabel: string;
  selectFrame(photo: Photo): void;
  setCover(photo: Photo): void;
  close(): void;
  edit(): void;
  openImport(): void;
  openIndex(): void;
  openLocation(): void;
  openDelete(): void;
}

function frameLabel(index: number) {
  return String(index + 1).padStart(2, '0');
}

export function RollViewer({
  roll, photos, preferences, frameId, modifying, shortcuts, messages, backLabel,
  selectFrame, setCover, close, edit, openImport, openIndex, openLocation, openDelete,
}: ViewerProps) {
  const view = useRef<HTMLElement>(null);
  const [photoViewer, setPhotoViewer] = useState<Photo>();
  const initialFrame = roll.coverId ?? roll.firstPhotoId;
  const active = photos.find(photo => photo.id === frameId)
    ?? photos.find(photo => photo.id === initialFrame) ?? photos[0];
  const index = active ? photos.indexOf(active) : -1;
  const previous = photos[index - 1];
  const next = active && photos[index + 1];
  const stock = stocks.find(item => item.name.toLocaleLowerCase() === roll.stock.toLocaleLowerCase());
  const details = [
    ['拍摄日期', [roll.shotStart, roll.shotEnd].filter(Boolean).join(' ～ ')],
    ['拍摄地点', <RollLocation roll={roll} onOpen={openLocation} />],
    ['相机', roll.camera], ['镜头', roll.lens],
    ['冲扫', [roll.lab, roll.process, roll.developedOn].filter(Boolean).join(' · ')],
    ['扫描', [roll.scanner, roll.scannedOn].filter(Boolean).join(' · ')],
    ['迫冲 / 减冲', roll.pushPull],
  ] as const;

  useEffect(() => { view.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!shortcuts || photoViewer) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowLeft' && previous) {
        event.preventDefault();
        selectFrame(previous);
      } else if (event.key === 'ArrowRight' && next) {
        event.preventDefault();
        selectFrame(next);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shortcuts, photoViewer, previous, next, close, selectFrame]);

  return <main className="roll-viewer" ref={view} aria-labelledby="viewer-roll-title" tabIndex={-1}>
    <div className="viewer-top">
      <button type="button" className="button quiet viewer-back" onClick={close}>
        <span aria-hidden="true">←</span> {backLabel}
      </button>
      <span className="viewer-roll-number">{rollNumber(roll.number)}</span>
    </div>
    {messages}
    <div className="viewer-layout">
      <section className="viewer-stage" aria-label="成片大图">
        <div className="viewer-image">
          {active
            ? <Thumbnail key={active.id} id={active.id} alt={active.filename} eager fallback={<span>无法读取这张照片</span>} />
            : <span>{roll.count ? '正在读取成片…' : '这一卷还没有成片'}</span>}
        </div>
        {active && <div className="viewer-stage-controls">
          <button type="button" className="button" disabled={!previous} onClick={() => { if (previous) selectFrame(previous); }}>上一张</button>
          <div className="viewer-frame-status" role="status">
            <strong>{frameLabel(index)} / {String(photos.length).padStart(2, '0')}</strong>
            <span title={active.filename}>{active.filename}</span>
          </div>
          <button type="button" className="button" disabled={!next} onClick={() => { if (next) selectFrame(next); }}>下一张</button>
        </div>}
      </section>

      <section className="viewer-meta" aria-label="胶卷资料">
        <h1 id="viewer-roll-title">{roll.name}</h1>
        <div className="viewer-stock">
          {stock?.cover
            ? <span className="viewer-stock-icon" aria-hidden="true"><img src={stockCoverUrl(stock.cover)} alt="" /></span>
            : <span className="film-mark viewer-stock-icon" aria-hidden="true"><i /><i /></span>}
          <div>
            <strong>{roll.stock}</strong>
            <p>{[roll.format, stock?.type, stock?.iso ? `ISO ${stock.iso}` : ''].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <dl className="viewer-facts">
          {details.map(([label, value]) => <div key={label}>
            <dt>{label}</dt><dd>{value || '—'}</dd>
          </div>)}
          {roll.notes && <div className="viewer-notes"><dt>备注</dt><dd>{roll.notes}</dd></div>}
        </dl>
        <div className="viewer-actions">
          <button type="button" className="button primary" onClick={openImport}>{roll.count ? '继续导入' : '导入成片'}</button>
          <button type="button" className="button" disabled={!photos.length || modifying} onClick={openIndex}>预览并导出索引图</button>
          <button type="button" className="button" onClick={edit}>编辑档案</button>
          <button type="button" className="button" disabled={!active || active.id === roll.coverId || modifying}
            onClick={() => { if (active) setCover(active); }}>设为卷封</button>
          <button type="button" className="button danger-outline" disabled={modifying} onClick={openDelete}>删除胶卷</button>
        </div>
      </section>
    </div>
    {!!photos.length && <section className="viewer-gallery" aria-labelledby="viewer-gallery-title">
      <div className="section-heading"><h2 id="viewer-gallery-title">整卷成片</h2><span>{photos.length} 张 · 双击查看大图</span></div>
      <div className="viewer-gallery-grid">
        {photos.map((photo, position) => <button className="viewer-frame" type="button" key={photo.id}
          aria-pressed={active?.id === photo.id} aria-label={`${position + 1} · ${photo.filename}`}
          onClick={() => selectFrame(photo)}
          onDoubleClick={() => setPhotoViewer(photo)}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault();
              setPhotoViewer(photo);
            }
          }}>
          <span className="viewer-frame-image"><Thumbnail id={photo.id} /></span>
          <span className="viewer-frame-caption"><strong>{frameLabel(position)}</strong><span>{photo.filename}</span></span>
        </button>)}
      </div>
    </section>}
    {photoViewer && <PhotoViewer roll={roll} photos={photos} initial={photoViewer} preferences={preferences}
      close={photo => { selectFrame(photo); setPhotoViewer(undefined); }} />}
  </main>;
}
