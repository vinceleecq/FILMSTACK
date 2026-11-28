import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { Photo, PhotoInfo, PhotoRating, Roll } from '../shared/library';
import type { Preferences } from '../shared/preferences';
import { rollNumber, Thumbnail, thumbUrl } from './components';
import { PhotoNoteDialog } from './photo-note-dialog';
import { RatingBadge, RatingControl, ratingLabel, ratingShortcut, type PhotoFrame } from './photo-rating';

interface Size { width: number; height: number }
interface Point { x: number; y: number }
interface Transform extends Point { scale: number }
type Zoom = Transform | 'actual' | null;

const centered = { x: 0, y: 0 };
const margin = 24;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function fitScale(stage: Size, image: Size, actual: number) {
  return Math.min(actual, Math.max(1, stage.width - margin * 2) / image.width,
    Math.max(1, stage.height - margin * 2) / image.height);
}

function keepInView(point: Transform, stage: Size, image: Size) {
  const maxX = Math.max(0, (image.width * point.scale - stage.width) / 2);
  const maxY = Math.max(0, (image.height * point.scale - stage.height) / 2);
  return { scale: point.scale, x: clamp(point.x, -maxX, maxX), y: clamp(point.y, -maxY, maxY) };
}

function resolveZoom(zoom: Zoom, actual: number, fit: number): Transform {
  return zoom === 'actual' ? { ...centered, scale: actual } : zoom ?? { ...centered, scale: fit };
}

interface ViewerProps {
  roll: Roll;
  frames: PhotoFrame[];
  initial: PhotoFrame;
  preferences: Preferences;
  ratePhoto(photo: Photo, rating: PhotoRating): Promise<void>;
  ratingMessage?: string;
  savePhotoNote(photo: Photo, note: string): Promise<void>;
  close(photo: Photo): void;
}

export function PhotoViewer({ roll, frames, initial, preferences, ratePhoto, ratingMessage, savePhotoNote, close }: ViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const toolbarBack = useRef<HTMLButtonElement>(null);
  const stageElement = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; origin: Point; view: Transform } | null>(null);
  const [currentFrame, setCurrentFrame] = useState(initial);
  const [notePhoto, setNotePhoto] = useState<Photo>();
  const [stage, setStage] = useState<Size>({ width: 1, height: 1 });
  const [pixelsPerCssPixel, setPixelsPerCssPixel] = useState(window.devicePixelRatio || 1);
  const [image, setImage] = useState<Size>();
  const [info, setInfo] = useState<PhotoInfo | null>();
  const [source, setSource] = useState<'detail' | 'thumbnail' | 'unavailable'>('detail');
  const defaultZoom = preferences.viewerZoom === 'actual' ? 'actual' : null;
  const [manual, setManual] = useState<Zoom>(defaultZoom);
  const [dragging, setDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenFailed, setFullscreenFailed] = useState(false);
  const [hdrOutput, setHdrOutput] = useState(false);
  const [wantHdr, setWantHdr] = useState(preferences.viewerRange === 'hdr');

  const activeFrame = frames.find(({ photo }) => photo.id === currentFrame.photo.id)
    ?? frames.find(({ number }) => number >= currentFrame.number) ?? frames[frames.length - 1];
  const { photo: active } = activeFrame;
  const index = frames.indexOf(activeFrame);
  const actual = 1 / pixelsPerCssPixel;
  const fit = image ? fitScale(stage, image, actual) : actual;
  const zoom = resolveZoom(manual, actual, fit);
  const transform = image ? keepInView(zoom, stage, image) : zoom;
  const canPan = Boolean(image && (image.width * transform.scale > stage.width || image.height * transform.scale > stage.height));
  const isHdr = info?.hdr && source === 'detail';
  const hdr = isHdr && hdrOutput && wantHdr;
  const dimensions = source === 'detail' ? info ?? image : image;
  const url = source === 'detail' ? `filmstack-photo://detail/${active.id}` : thumbUrl(active.id);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const full = workspace.current;
    const stageNode = stageElement.current!;
    modal.showModal();
    toolbarBack.current?.focus({ preventScroll: true });
    const measure = () => {
      setStage({ width: stageNode.clientWidth, height: stageNode.clientHeight });
      setPixelsPerCssPixel(window.devicePixelRatio || 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(stageNode);
    const fullscreenChanged = () => setIsFullscreen(document.fullscreenElement === full);
    document.addEventListener('fullscreenchange', fullscreenChanged);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      if (document.fullscreenElement === full && full) void document.exitFullscreen().catch(() => {});
      document.removeEventListener('fullscreenchange', fullscreenChanged);
      window.removeEventListener('resize', measure);
      observer.disconnect();
      modal.close();
    };
  }, []);

  useEffect(() => {
    const display = window.matchMedia('(dynamic-range: high)');
    const update = () => setHdrOutput(display.matches &&
      CSS.supports('dynamic-range-limit', 'standard') && CSS.supports('dynamic-range-limit', 'no-limit'));
    update();
    display.addEventListener('change', update);
    return () => display.removeEventListener('change', update);
  }, []);

  useLayoutEffect(() => {
    if (currentFrame.photo.id !== active.id) setCurrentFrame(activeFrame);
    setInfo(undefined);
    setImage(undefined);
    setSource('detail');
    setManual(defaultZoom);
    stopDrag();
  }, [active.id]);

  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (!dialog.current?.contains(focused) || focused?.matches(':disabled')) {
      toolbarBack.current?.focus({ preventScroll: true });
    }
  }, [active.id, active.rating]);

  useEffect(() => {
    let activeRequest = true;
    window.filmstack.photoInfo(active.id).then(result => {
      if (activeRequest) setInfo(result);
    }).catch(() => { if (activeRequest) setInfo(null); });
    strip.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return () => { activeRequest = false; };
  }, [active.id]);

  function select(position: number) {
    const frame = frames[position];
    if (frame && frame.photo.id !== active.id) setCurrentFrame(frame);
  }

  function positionZoom(scale: number, point: Point = centered) {
    if (!image) return;
    const next = clamp(scale, fit / 2, actual * 8);
    setManual(previous => {
      const before = keepInView(resolveZoom(previous, actual, fit), stage, image);
      const ratio = next / before.scale;
      return keepInView({
        scale: next, x: point.x - (point.x - before.x) * ratio, y: point.y - (point.y - before.y) * ratio,
      }, stage, image);
    });
  }

  async function toggleFullscreen() {
    const target = workspace.current;
    if (!target) return;
    setFullscreenFailed(false);
    try {
      if (document.fullscreenElement === target) await document.exitFullscreen();
      else await target.requestFullscreen();
    } catch {
      setFullscreenFailed(true);
    }
  }

  function leave() {
    if (document.fullscreenElement === workspace.current && workspace.current) {
      void document.exitFullscreen().finally(() => close(active)).catch(() => {});
    } else close(active);
  }

  useEffect(() => {
    const node = stageElement.current!;
    const filmstrip = strip.current!;
    const zoomWheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = node.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? stage.height : 1);
      positionZoom(transform.scale * Math.exp(-clamp(delta, -420, 420) * 0.002), {
        x: event.clientX - bounds.left - bounds.width / 2,
        y: event.clientY - bounds.top - bounds.height / 2,
      });
    };
    const scrollFilmstrip = (event: WheelEvent) => {
      if (event.deltaX || !event.deltaY || filmstrip.scrollWidth <= filmstrip.clientWidth) return;
      event.preventDefault();
      filmstrip.scrollLeft += event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
    };
    node.addEventListener('wheel', zoomWheel, { passive: false });
    filmstrip.addEventListener('wheel', scrollFilmstrip, { passive: false });
    return () => {
      node.removeEventListener('wheel', zoomWheel);
      filmstrip.removeEventListener('wheel', scrollFilmstrip);
    };
  });

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!canPan || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, origin: { x: event.clientX, y: event.clientY }, view: transform };
    setDragging(true);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId || !image) return;
    setManual(keepInView({
      scale: start.view.scale,
      x: start.view.x + event.clientX - start.origin.x,
      y: start.view.y + event.clientY - start.origin.y,
    }, stage, image));
  }

  function stopDrag(event?: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || (event && start.id !== event.pointerId)) return;
    drag.current = null;
    const node = stageElement.current;
    if (node?.hasPointerCapture(start.id)) node.releasePointerCapture(start.id);
    setDragging(false);
  }

  return <dialog ref={dialog} className="photo-viewer-dialog" aria-labelledby="photo-viewer-title"
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      if (document.fullscreenElement === workspace.current && workspace.current) void toggleFullscreen();
      else leave();
    }}
    onKeyDown={event => {
      if (notePhoto || event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
      const rating = ratingShortcut(event.nativeEvent);
      if (rating !== undefined) {
        event.preventDefault();
        void ratePhoto(active, rating);
        if (event.shiftKey) select(index + 1);
        return;
      }
      switch (event.key.toLowerCase()) {
        case 'escape':
          if (document.fullscreenElement !== workspace.current) return;
          void toggleFullscreen();
          break;
        case 'arrowleft': select(index - 1); break;
        case 'arrowright': select(index + 1); break;
        case 'home': select(0); break;
        case 'end': select(frames.length - 1); break;
        case '+':
        case '=': positionZoom(transform.scale * 1.25); break;
        case '-': positionZoom(transform.scale / 1.25); break;
        case 'z': if (!event.repeat && image) setManual(manual === null ? 'actual' : null); break;
        case 'f': if (!event.repeat) void toggleFullscreen(); break;
        default: return;
      }
      event.preventDefault();
    }}>
    <div className="photo-viewer" ref={workspace}>
      <header className="photo-toolbar">
        <div className="photo-viewer-heading">
          <button className="photo-tool photo-back" type="button" onClick={leave} ref={toolbarBack} title="返回整卷（Esc）">
            <span aria-hidden="true">←</span> 返回整卷
          </button>
          <div className="photo-title">
            <small>{rollNumber(roll.number)}</small>
            <h2 id="photo-viewer-title" title={roll.name}>{roll.name}</h2>
          </div>
        </div>
        <div className="photo-tools">
          <div className="photo-zoom" role="group" aria-label="缩放">
            <button className="photo-tool photo-tool-icon" type="button" disabled={!image} aria-label="缩小" title="缩小（−）"
              onClick={() => positionZoom(transform.scale / 1.25)}>−</button>
            <button className="photo-tool photo-fit" type="button" aria-pressed={!manual} disabled={!image}
              onClick={() => setManual(null)} title="适合窗口（Z 切换缩放）">适合</button>
            <button className="photo-tool photo-100" type="button" disabled={!image} onClick={() => setManual('actual')}
              title="按当前图像的实际像素查看（Z 切换缩放）">100%</button>
            <button className="photo-tool photo-tool-icon" type="button" disabled={!image} aria-label="放大" title="放大（+）"
              onClick={() => positionZoom(transform.scale * 1.25)}>+</button>
          </div>
          {isHdr && <div className="photo-range" role="group" aria-label="动态范围">
            <button className="photo-tool" type="button" aria-pressed={!hdr} onClick={() => setWantHdr(false)}>SDR</button>
            <button className="photo-tool" type="button" aria-pressed={Boolean(hdr)} disabled={!hdrOutput}
              title={hdrOutput ? '显示原片的高动态范围' : '当前显示环境未启用 HDR'} onClick={() => setWantHdr(true)}>HDR</button>
          </div>}
          <button className="photo-tool photo-note" type="button" aria-haspopup="dialog"
            onClick={() => setNotePhoto(active)}>{active.note ? '查看备注' : '添加备注'}</button>
          <button className="photo-tool photo-fullscreen" type="button" onClick={() => void toggleFullscreen()}
            title={isFullscreen ? '退出全屏（F）' : '全屏（F）'}>{isFullscreen ? '退出全屏' : '全屏'}</button>
        </div>
      </header>
      <div className="photo-canvas">
        <div ref={stageElement} className="photo-stage" data-can-pan={canPan} data-dragging={dragging}
          onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={stopDrag}
          onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}
          onDoubleClick={event => {
            if (manual) setManual(null);
            else {
              const bounds = event.currentTarget.getBoundingClientRect();
              positionZoom(actual, { x: event.clientX - bounds.left - bounds.width / 2,
                y: event.clientY - bounds.top - bounds.height / 2 });
            }
          }}>
          {source !== 'unavailable' && <img key={url} src={url} alt={active.filename} draggable={false} decoding="async"
            className={hdr ? 'photo-original hdr' : 'photo-original'} hidden={!image}
            style={image ? {
              width: image.width * transform.scale,
              height: image.height * transform.scale,
              transform: `translate3d(calc(-50% + ${transform.x}px), calc(-50% + ${transform.y}px), 0)`,
            } : undefined}
            onLoad={event => setImage({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            onError={() => {
              setImage(undefined);
              setManual(null);
              setSource(source === 'detail' ? 'thumbnail' : 'unavailable');
            }} />}
          {!image && <p className="photo-stage-message" role="status">
            {source === 'unavailable' ? '这张成片暂时无法读取' : '正在读取成片…'}
          </p>}
        </div>
        {index > 0 && <button className="photo-step photo-previous" type="button" aria-label="上一张" title="上一张（←）"
          onClick={() => select(index - 1)}>←</button>}
        {index < frames.length - 1 && <button className="photo-step photo-next" type="button" aria-label="下一张" title="下一张（→）"
          onClick={() => select(index + 1)}>→</button>}
      </div>
      <div className="photo-filmstrip" ref={strip} aria-label="整卷胶片条" role="group">
        {frames.map(({ photo, number }, position) => <button type="button" key={photo.id} className="photo-strip-frame"
          aria-label={`第 ${number} 张，${photo.filename}，${ratingLabel(photo)}`} aria-current={photo.id === active.id}
          title={photo.filename} onClick={() => select(position)}>
          <Thumbnail id={photo.id} /><span className="photo-strip-number">{String(number).padStart(2, '0')}</span>
          <RatingBadge rating={photo.rating} />
        </button>)}
      </div>
      <footer className="photo-footer">
        <div className="photo-file" aria-live="polite">
          <span>{activeFrame.number} / {roll.count}</span><strong title={active.filename}>{active.filename}</strong>
        </div>
        <RatingControl photo={active} rate={rating => void ratePhoto(active, rating)} />
        <div className="photo-readout">
          {ratingMessage && <span className="photo-rating-error" role="alert">{ratingMessage}</span>}
          {fullscreenFailed && <span role="status">当前窗口无法进入全屏</span>}
          {isHdr && !hdrOutput && <span>显示器当前以 SDR 显示</span>}
          {source === 'detail' && image && typeof info?.tiffDepth === 'number' && <span>{info.tiffDepth} 位 TIFF · 无损</span>}
          {source === 'thumbnail' && info?.tiffDepth === 'unsupported' && <span>此 TIFF 类型暂不支持无损查看</span>}
          {source === 'thumbnail' && image && <span>正在查看缓存缩略图</span>}
          {dimensions && <span>{dimensions.width} × {dimensions.height}</span>}
          {image && <span className="photo-zoom-value">{Math.round(transform.scale * pixelsPerCssPixel * 100)}%</span>}
        </div>
      </footer>
      {notePhoto && <PhotoNoteDialog photo={notePhoto} save={savePhotoNote} close={() => setNotePhoto(undefined)} />}
    </div>
  </dialog>;
}
