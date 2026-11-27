import { useEffect, useRef, useState, type Dispatch, type KeyboardEvent, type PointerEvent, type ReactNode, type SetStateAction } from 'react';
import type { Coordinates } from '../shared/library';
import { clampView, maxZoom, pixelsPerDegree, pointAt, project, worldView, zoomAt, type MapSize, type MapView, type Pixel } from './map-geometry';
import rawData from './local-map-data.json?raw';

export interface City extends Coordinates {
  name: string;
  english: string;
  region: string;
  rank: number;
}

interface Marker { pixel: Pixel; city: City; labelEnd?: number }

const data = JSON.parse(rawData) as { cities: City[]; land: number[][][][]; lakes: number[][][][] };
export const cities = data.cities;
const landPath = polygonPath(data.land);
const lakePath = polygonPath(data.lakes);

function polygonPath(polygons: number[][][][]) {
  const path = new Path2D();
  for (const polygon of polygons) {
    for (const ring of polygon) {
      const [[lon, lat], ...points] = ring;
      path.moveTo(lon, -lat);
      for (const [x, y] of points) path.lineTo(x, -y);
      path.closePath();
    }
  }
  return path;
}

function drawMap(canvas: HTMLCanvasElement, size: MapSize, view: MapView, point: Coordinates | null) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !size.width || !size.height) return [];
  const { width, height } = size;
  const dpi = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * dpi);
  const pixelHeight = Math.round(height * dpi);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
  ctx.fillStyle = '#e5edf8';
  ctx.fillRect(0, 0, width, height);
  const scale = pixelsPerDegree(size, view.zoom);
  for (const offset of [-360, 0, 360]) {
    const left = width / 2 - (view.lon - offset + 180) * scale;
    if (left > width || left + 360 * scale < 0) continue;
    ctx.save();
    ctx.translate(width / 2 - (view.lon - offset) * scale, height / 2 + view.lat * scale);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#f8f9eb';
    ctx.strokeStyle = '#aebdc6';
    ctx.lineWidth = 0.65 / scale;
    ctx.fill(landPath, 'evenodd');
    ctx.stroke(landPath);
    ctx.fillStyle = '#e5edf8';
    ctx.fill(lakePath, 'evenodd');
    ctx.restore();
  }

  const step = view.zoom >= 18 ? 5 : view.zoom >= 5 ? 10 : 30;
  ctx.beginPath();
  ctx.strokeStyle = '#52658d25';
  for (let lon = -180; lon < 180; lon += step) {
    const [x] = project({ lat: 0, lon }, view, size, scale);
    if (x < 0 || x > width) continue;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let lat = -90; lat <= 90; lat += step) {
    const [, y] = project({ lat, lon: view.lon }, view, size, scale);
    if (y < 0 || y > height) continue;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  const rankLimit = view.zoom < 2 ? 1 : view.zoom < 4 ? 2 : view.zoom < 8 ? 4 : Infinity;
  const markers: Marker[] = [];
  const labelBoxes: [number, number, number][] = [];
  const style = getComputedStyle(canvas);
  ctx.font = `${style.fontSize} ${style.fontFamily}`;
  ctx.textBaseline = 'middle';
  for (const city of cities) {
    if (city.rank > rankLimit) continue;
    const [x, y] = project(city, view, size, scale);
    if (x < 4 || x > width - 4 || y < 4 || y > height - 4) continue;
    const marker: Marker = { pixel: [x, y], city };
    markers.push(marker);
    ctx.fillStyle = '#465c8d';
    ctx.beginPath();
    ctx.arc(x, y, city.rank < 2 ? 2.8 : 2, 0, 2 * Math.PI);
    ctx.fill();
    const right = x + 6 + ctx.measureText(city.name).width;
    if (right > width - 6 || labelBoxes.some(([left, end, row]) => x < end + 4 && right + 4 > left && Math.abs(y - row) < 14)) continue;
    labelBoxes.push([x, right, y]);
    marker.labelEnd = right;
    ctx.strokeStyle = '#fbfcf6';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeText(city.name, x + 6, y);
    ctx.fillStyle = '#354776';
    ctx.fillText(city.name, x + 6, y);
  }

  if (point) {
    const [x, y] = project(point, view, size, scale);
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, 2 * Math.PI);
    ctx.fillStyle = style.getPropertyValue('--accent').trim();
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  return markers;
}

interface SurfaceProps {
  view: MapView;
  setView: Dispatch<SetStateAction<MapView>>;
  selectedPoint?: Coordinates | null;
  pick?(point: Coordinates, city?: City): void;
  overlay?(size: MapSize): ReactNode;
  reset?(): void;
  className?: string;
}

export function MapSurface({ view, setView, selectedPoint = null, pick, overlay, reset, className = '' }: SurfaceProps) {
  const [size, setSize] = useState<MapSize>({ width: 0, height: 0 });
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const markers = useRef<Marker[]>([]);
  const drag = useRef<{ start: Pixel; original: MapView; moved: boolean } | null>(null);

  useEffect(() => {
    const element = canvas.current;
    const container = surface.current;
    if (!element || !container) return;
    const getSize = () => ({ width: element.clientWidth, height: element.clientHeight });
    setSize(getSize());
    const observer = new ResizeObserver(() => setSize(getSize()));
    observer.observe(element);
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!event.deltaY) return;
      const bounds = element.getBoundingClientRect();
      setView(previous => zoomAt(previous, getSize(), event.deltaY < 0 ? 1.4 : 1 / 1.4,
        [event.clientX - bounds.left, event.clientY - bounds.top]));
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      container.removeEventListener('wheel', onWheel);
    };
  }, [setView]);

  useEffect(() => {
    if (canvas.current) markers.current = drawMap(canvas.current, size, view, selectedPoint);
  }, [size, view, selectedPoint]);

  function releasePointer(event: PointerEvent<HTMLCanvasElement>) {
    const previous = drag.current;
    drag.current = null;
    if (!pick || !previous || previous.moved) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    let closest: Marker | undefined;
    let distance = 7;
    for (const marker of markers.current) {
      const candidate = Math.hypot(x - marker.pixel[0], y - marker.pixel[1]);
      if (candidate < distance) {
        closest = marker;
        distance = candidate;
      }
    }
    closest ??= markers.current.find(({ pixel, labelEnd }) =>
      labelEnd !== undefined && x >= pixel[0] + 5 && x <= labelEnd && Math.abs(y - pixel[1]) <= 7);
    pick(pointAt([x, y], view, size), closest?.city);
  }

  function navigate(event: KeyboardEvent<HTMLCanvasElement>) {
    const moves: Record<string, Pixel> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const move = moves[event.key];
    if (move) {
      const step = 36 / pixelsPerDegree(size, view.zoom);
      if (Number.isFinite(step)) setView(clampView({ ...view, lon: view.lon + move[0] * step, lat: view.lat + move[1] * step }));
    } else if (event.key === 'Enter' && pick) {
      pick({ lat: view.lat, lon: view.lon });
    } else if (event.key === '+' || event.key === '=' || event.key === '-') {
      setView(zoomAt(view, size, event.key === '-' ? 1 / 1.5 : 1.5));
    } else {
      return;
    }
    event.preventDefault();
  }

  return <div className={`map-surface ${className}`} ref={surface}>
    <canvas ref={canvas} tabIndex={0} aria-label="全球离线地图" onKeyDown={navigate}
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { start: [event.clientX, event.clientY], original: view, moved: false };
      }}
      onPointerMove={event => {
        if (!event.isPrimary || !drag.current) return;
        const { start, original } = drag.current;
        const x = event.clientX - start[0];
        const y = event.clientY - start[1];
        if (!drag.current.moved && Math.hypot(x, y) < 4) return;
        drag.current.moved = true;
        const scale = pixelsPerDegree(size, original.zoom);
        if (scale) setView(clampView({ ...original, lon: original.lon - x / scale, lat: original.lat + y / scale }));
      }}
      onPointerUp={releasePointer} onPointerCancel={() => { drag.current = null; }}
      onLostPointerCapture={() => { drag.current = null; }} />
    {pick && <span className="map-center" aria-hidden="true">+</span>}
    {overlay?.(size)}
    <div className="map-controls" aria-label="地图缩放">
      <button type="button" className="button icon-button" aria-label="放大地图" disabled={view.zoom === maxZoom} onClick={() => setView(zoomAt(view, size, 1.7))}>+</button>
      <button type="button" className="button icon-button" aria-label="缩小地图" disabled={view.zoom === 1} onClick={() => setView(zoomAt(view, size, 1 / 1.7))}>−</button>
      <button type="button" className="button" onClick={() => { setView(worldView); reset?.(); }}>全球</button>
    </div>
    <span className="map-credit">Natural Earth</span>
  </div>;
}
