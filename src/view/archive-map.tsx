import { useMemo, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { formatCoordinates, type Coordinates, type Roll } from '../shared/library';
import { rollNumber, Thumbnail } from './components';
import { cityZoom, clampView, locationKey, maxZoom, pixelsPerDegree, pointAt, project, type MapSize, type MapView } from './map-geometry';
import { cities, MapSurface } from './offline-map';

interface Place {
  key: string;
  point: Coordinates;
  name: string;
  rolls: Roll[];
}

interface MapMarker {
  x: number;
  y: number;
  places: Place[];
  count: number;
  cover: string | null;
}

const cityNames = new Map(cities.map(city => [locationKey(city), city.name]));

function groupRolls(rolls: Roll[]) {
  const places = new Map<string, Place>();
  for (const roll of rolls) {
    if (!roll.coordinates) continue;
    const point = roll.coordinates;
    const key = locationKey(point);
    const existing = places.get(key);
    if (existing) {
      existing.rolls.push(roll);
    } else {
      places.set(key, { key, point, name: cityNames.get(key) || roll.location.trim() || formatCoordinates(point), rolls: [roll] });
    }
  }
  return [...places.values()];
}

function groupMarkers(places: Place[], view: MapView, size: MapSize) {
  const scale = pixelsPerDegree(size, view.zoom);
  if (!scale) return [];
  const markers: MapMarker[] = [];
  for (const place of places) {
    const [x, y] = project(place.point, view, size, scale);
    if (x < 0 || y < 0 || x > size.width || y > size.height) continue;
    const firstPhotoRoll = place.rolls.find(roll => roll.coverId || roll.firstPhotoId);
    const cover = firstPhotoRoll?.coverId ?? firstPhotoRoll?.firstPhotoId ?? null;
    const nearby = markers.find(marker => Math.hypot(marker.x - x, marker.y - y) < 72);
    if (nearby) {
      const previous = nearby.places.length;
      nearby.x = (nearby.x * previous + x) / (previous + 1);
      nearby.y = (nearby.y * previous + y) / (previous + 1);
      nearby.places.push(place);
      nearby.count += place.rolls.length;
      nearby.cover ??= cover;
    } else {
      markers.push({ x, y, places: [place], count: place.rolls.length, cover });
    }
  }
  return markers;
}

interface ArchiveMapProps {
  rolls: Roll[];
  loaded: boolean;
  filtered: boolean;
  view: MapView;
  setView: Dispatch<SetStateAction<MapView>>;
  selectedKeys: string[];
  select(keys: string[]): void;
  openRoll(roll: Roll): void;
  messages: ReactNode;
}

export default function ArchiveMap({ rolls, loaded, filtered, view, setView, selectedKeys, select, openRoll, messages }: ArchiveMapProps) {
  const places = useMemo(() => groupRolls(rolls), [rolls]);
  const selected = places.filter(place => selectedKeys.includes(place.key));
  const total = places.reduce((count, place) => count + place.rolls.length, 0);
  const selectionCount = selected.reduce((count, place) => count + place.rolls.length, 0);
  const unplaced = rolls.length - total;

  function focusPlace(place: Place) {
    select([place.key]);
    setView(previous => clampView({ ...place.point, zoom: Math.max(previous.zoom, cityZoom) }));
  }

  function openMarker(marker: MapMarker, size: MapSize) {
    select(marker.places.map(place => place.key));
    if (marker.places.length > 1 && view.zoom < maxZoom) {
      setView(clampView({ ...pointAt([marker.x, marker.y], view, size), zoom: Math.min(maxZoom, view.zoom * 2) }));
    }
  }

  return <main className="archive-map" aria-label="拍摄地图">
    {messages}
    <div className="archive-map-layout">
      <MapSurface className="archive-map-surface" view={view} setView={setView} reset={() => select([])}
        overlay={size => <div className="archive-map-markers" aria-label="地图上的拍摄地点">
          {groupMarkers(places, view, size).map(marker => {
            const clustered = marker.places.length > 1;
            const label = clustered ? `${marker.places.length} 个地点` : marker.places[0].name;
            return <button className="archive-map-pin" type="button" key={marker.places[0].key}
              style={{ left: marker.x, top: marker.y }} title={`${label} · ${marker.count} 卷`}
              aria-label={`${label}，${marker.count} 卷`}
              aria-pressed={marker.places.some(place => selectedKeys.includes(place.key))}
              onClick={() => openMarker(marker, size)}>
              <span className="archive-map-pin-cover">
                <Thumbnail id={marker.cover} fallback={<span className="film-mark" aria-hidden="true"><i /><i /></span>} />
                <span className="archive-map-pin-count">{marker.count}</span>
              </span>
              <span className="archive-map-pin-label">{label}</span>
            </button>;
          })}
        </div>} />
      <aside className="archive-map-sidebar" aria-label="地图地点和胶卷">
        <header className="archive-map-side-header">
          <h2>{selected.length === 1 ? selected[0].name : selected.length ? `${selected.length} 个拍摄地点` : '拍摄地点'}</h2>
          <p>{selected.length ? `${selectionCount} 卷胶片` : `${places.length} 个地点 · ${total} 卷胶片`}</p>
          {!!selected.length && <button className="button quiet" type="button" onClick={() => select([])}>所有地点</button>}
        </header>
        <div className="archive-map-list" key={selected.map(place => place.key).join('|')}>
          {selected.length ? selected.map(place => <section key={place.key}>
            {selected.length > 1 && <h3>{place.name}</h3>}
            {place.rolls.map(roll => <button className="archive-map-roll" type="button" key={roll.id} onClick={() => openRoll(roll)}>
              <span className="archive-map-roll-cover">
                <Thumbnail id={roll.coverId ?? roll.firstPhotoId}
                  fallback={<span className="film-mark" aria-hidden="true"><i /><i /></span>} />
              </span>
              <span className="archive-map-roll-text">
                <strong>{roll.name}</strong>
                <small>{rollNumber(roll.number)} · {roll.count ? `${roll.count} 张` : '待导入'}</small>
              </span>
              <span className="archive-map-roll-next" aria-hidden="true">›</span>
            </button>)}
          </section>) : places.length ? places.map(place => <button className="archive-map-place" type="button" key={place.key}
            onClick={() => focusPlace(place)}>
            <strong>{place.name}</strong><span>{place.rolls.length} 卷</span>
          </button>) : loaded && <p className="archive-map-empty">
            {filtered ? '当前条件下没有已标记的胶卷。' : '还没有标记拍摄地点。打开任意胶卷，在「拍摄地点」旁补选城市。'}
          </p>}
        </div>
        {unplaced > 0 && <footer className="archive-map-side-footer">{unplaced} 卷待标记地点</footer>}
      </aside>
    </div>
  </main>;
}
