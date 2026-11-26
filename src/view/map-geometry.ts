import type { Coordinates } from '../shared/library';

export interface MapView extends Coordinates { zoom: number }
export interface MapSize { width: number; height: number }
export type Pixel = [number, number];

export const worldView: MapView = { lat: 0, lon: 0, zoom: 1 };
export const maxZoom = 72;
export const cityZoom = 13;

export function wrapLongitude(value: number) {
  return ((value + 180) % 360 + 360) % 360 - 180;
}

export function locationKey({ lat, lon }: Coordinates) {
  return `${lat.toFixed(5)}/${wrapLongitude(Math.round(lon * 1e5) / 1e5).toFixed(5)}`;
}

export function pixelsPerDegree(size: MapSize, zoom: number) {
  return Math.min(size.width, size.height * 2) * zoom / 360;
}

export function project(point: Coordinates, view: MapView, size: MapSize, scale: number): Pixel {
  return [size.width / 2 + wrapLongitude(point.lon - view.lon) * scale, size.height / 2 - (point.lat - view.lat) * scale];
}

export function pointAt([x, y]: Pixel, view: MapView, size: MapSize): Coordinates {
  const scale = pixelsPerDegree(size, view.zoom);
  if (!scale) return view;
  return { lat: view.lat - (y - size.height / 2) / scale, lon: view.lon + (x - size.width / 2) / scale };
}

export function clampView(view: MapView) {
  return { ...view, lat: Math.min(90, Math.max(-90, view.lat)), lon: wrapLongitude(view.lon) };
}

export function zoomAt(view: MapView, size: MapSize, factor: number, point: Pixel = [size.width / 2, size.height / 2]) {
  const zoom = Math.max(1, Math.min(maxZoom, view.zoom * factor));
  const scale = pixelsPerDegree(size, view.zoom);
  const nextScale = pixelsPerDegree(size, zoom);
  if (!scale || zoom === view.zoom) return view;
  const offset = 1 / scale - 1 / nextScale;
  return clampView({
    zoom, lon: view.lon + (point[0] - size.width / 2) * offset,
    lat: view.lat - (point[1] - size.height / 2) * offset,
  });
}
