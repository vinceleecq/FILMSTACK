import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { Photo, PhotoRating, Roll } from '../shared/library';
import type { Preferences } from '../shared/preferences';
import { RollLocation, rollNumber, Thumbnail } from './components';
import { findStock, stockCoverUrl } from './film-stocks';
import { PhotoViewer } from './photo-viewer';
import { RatingBadge, RatingControl, RatingFilterControl, ratingLabel, ratingShortcut, type PhotoFrame, type RatingFilter } from './photo-rating';
import { fadeDialogClose } from './view-motion';

interface ViewerProps {
  roll: Roll;
  photos: Photo[];
  frames: PhotoFrame[];
  preferences: Preferences;
  frameId?: string;
  modifying: boolean;
  shortcuts: boolean;
  messages: ReactNode;
  backLabel: string;
  selectFrame(photo: Photo): void;
  setCover(photo: Photo): void;
  ratingFilter: RatingFilter;
  changeRatingFilter(filter: RatingFilter): void;
  ratePhoto(photo: Photo, rating: PhotoRating): Promise<void>;
  ratingMessage?: string;
  savePhotoNote(photo: Photo, note: string): Promise<void>;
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
  roll, photos, frames, preferences, frameId, modifying, shortcuts, messages, backLabel,
  selectFrame, setCover, ratingFilter, changeRatingFilter, ratePhoto, ratingMessage, savePhotoNote,
  close, edit, openImport, openIndex, openLocation, openDelete,
}: ViewerProps) {
  const view = useRef<HTMLElement>(null);
  const previewImage = useRef<HTMLDivElement>(null);
  const [photoViewer, setPhotoViewer] = useState<PhotoFrame>();
  const initialFrame = roll.coverId ?? roll.firstPhotoId;
  const requested = photos.findIndex(photo => photo.id === (frameId ?? initialFrame)) + 1;
  const activeFrame = frames.find(frame => frame.number >= requested) ?? frames.at(-1);
  const active = activeFrame?.photo;
  const index = activeFrame ? frames.indexOf(activeFrame) : -1;
  const previous = frames[index - 1]?.photo;
  const next = frames[index + 1]?.photo;
  const stock = findStock(roll.stock);
  const details = [
    ['拍摄日期', [roll.shotStart, roll.shotEnd].filter(Boolean).join(' ～ ')],
    ['拍摄地点', <RollLocation roll={roll} onOpen={openLocation} />],
    ['相机', roll.camera], ['镜头', roll.lens],
    ['冲扫', [roll.lab, roll.process, roll.developedOn].filter(Boolean).join(' · ')],
    ['扫描', [roll.scanner, roll.scannedOn].filter(Boolean).join(' · ')],
    ['迫冲 / 减冲', roll.pushPull],
  ] as const;

  function tiltPreview(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse' || preferences.reduceMotion || !active) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, (event.clientX - left) / width * 2 - 1));
    const y = Math.max(-1, Math.min(1, (event.clientY - top) / height * 2 - 1));
    previewImage.current?.style.setProperty(
      '--photo-tilt',
      `perspective(1600px) rotateX(${(y * 4).toFixed(2)}deg) rotateY(${(-x * 4).toFixed(2)}deg)`,
    );
  }

  function resetPreviewTilt() {
    previewImage.current?.style.removeProperty('--photo-tilt');
  }

  useEffect(() => { view.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!frames.length && photoViewer) {
      setPhotoViewer(undefined);
      view.current?.focus({ preventScroll: true });
    }
  }, [frames.length, photoViewer]);
  useEffect(() => {
    if (!shortcuts || photoViewer) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      const rating = ratingShortcut(event);
      if (rating !== undefined && active) {
        event.preventDefault();
        void ratePhoto(active, rating);
        if (event.shiftKey && next) selectFrame(next);
      } else if (event.key === 'Escape') {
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
  }, [shortcuts, photoViewer, previous, next, active, close, selectFrame, ratePhoto]);

  return <main className="roll-viewer" ref={view} aria-labelledby="viewer-roll-title" tabIndex={-1}>
    <div className="viewer-top">
      <button type="button" className="button quiet viewer-back" onClick={close}>
        <span aria-hidden="true">←</span> {backLabel}
      </button>
      <span className="viewer-roll-number">{rollNumber(roll.number)}</span>
    </div>
    {messages}
    <div className="viewer-layout">
      <section className="viewer-stage" aria-label="成片大图"
        onPointerEnter={tiltPreview} onPointerMove={tiltPreview} onPointerLeave={resetPreviewTilt}>
        <div className="viewer-preview">
          <div className="viewer-image" ref={previewImage} aria-busy={Boolean(roll.count && !photos.length)}>
            {active
              ? <Thumbnail key={active.id} id={active.id} alt={active.filename} eager fallback={<span>无法读取这张照片</span>} />
              : <span>{photos.length ? '没有符合此星级的照片' : roll.count ? '正在读取成片…' : '这一卷还没有成片'}</span>}
          </div>
          {previous && <button className="photo-step photo-previous viewer-step" type="button" aria-label="上一张"
            onClick={() => selectFrame(previous)}>←</button>}
          {next && <button className="photo-step photo-next viewer-step" type="button" aria-label="下一张"
            onClick={() => selectFrame(next)}>→</button>}
        </div>
        <span className="viewer-frame-announcement" role="status">
          {activeFrame && `${activeFrame.number} / ${photos.length} · ${activeFrame.photo.filename}`}
        </span>
        {active && <div className="viewer-rating">
          <RatingControl photo={active} rate={rating => void ratePhoto(active, rating)} />
        </div>}
        {ratingMessage && !photoViewer && <p className="photo-rating-error" role="alert">{ratingMessage}</p>}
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
      <div className="section-heading">
        <h2 id="viewer-gallery-title">整卷成片</h2>
        <div className="photo-index-controls">
          <span>{ratingFilter === 'all' ? `${photos.length} 张` : `${frames.length} / ${photos.length} 张`}
            {frames.length > 0 && ' · 双击查看大图'}</span>
          <RatingFilterControl filter={ratingFilter} change={changeRatingFilter} />
        </div>
      </div>
      <div className="viewer-gallery-grid">
        {frames.map(frame => {
          const { photo, number } = frame;
          return <button className="viewer-frame" type="button" key={photo.id}
          aria-pressed={active?.id === photo.id} aria-label={`${number} · ${photo.filename} · ${ratingLabel(photo)}`}
          onClick={() => selectFrame(photo)}
          onDoubleClick={() => setPhotoViewer(frame)}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault();
              setPhotoViewer(frame);
            }
          }}>
          <span className="viewer-frame-image"><Thumbnail id={photo.id} /><RatingBadge rating={photo.rating} /></span>
          <span className="viewer-frame-caption"><strong>{frameLabel(number - 1)}</strong><span>{photo.filename}</span></span>
        </button>;
        })}
      </div>
    </section>}
    {photoViewer && frames.length > 0 && <PhotoViewer roll={roll} frames={frames} initial={photoViewer} preferences={preferences}
      ratePhoto={ratePhoto} ratingMessage={ratingMessage} savePhotoNote={savePhotoNote}
      close={photo => fadeDialogClose(() => { selectFrame(photo); setPhotoViewer(undefined); })} />}
  </main>;
}
