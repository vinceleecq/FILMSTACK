import { useState } from 'react';
import { formatCoordinates, type Coordinates } from '../shared/library';
import { Modal } from './components';
import { wrapLongitude, worldView, type MapView } from './map-geometry';
import { cities, MapSurface, type City } from './offline-map';

export default function LocationPicker({ initial, location, initialQuery, close, choose }: {
  initial: Coordinates | null;
  location: string;
  initialQuery?: string;
  close(): void;
  choose(point: Coordinates, name: string): void;
}) {
  const [view, setView] = useState<MapView>(() => initial ? { ...initial, zoom: 9 } : worldView);
  const [point, setPoint] = useState(initial);
  const [name, setName] = useState(() => initial && location === formatCoordinates(initial) ? '' : location);
  const [query, setQuery] = useState(initialQuery ?? '');
  const term = query.trim().toLocaleLowerCase();
  const searchResults = term ? cities.filter(city => [city.name, city.english, city.region]
    .some(value => value.toLocaleLowerCase().includes(term))).slice(0, 8) : [];

  function selectCity(city: City, center = false) {
    const { lat, lon, name } = city;
    setPoint({ lat, lon });
    setName(name);
    if (center) setView({ lat, lon, zoom: 9 });
    setQuery('');
  }

  function selectCoordinates(lat: number, lon: number) {
    if (Math.abs(lat) > 90) return;
    const round = (coordinate: number) => Math.round(coordinate * 1e5) / 1e5;
    setPoint({ lat: round(lat), lon: round(wrapLongitude(lon)) });
    setName('');
    setQuery('');
  }

  return <Modal title="地图选点" onClose={close} layout="map">
    <div className="map-dialog-content">
      <div className="map-search">
        <label className="search">
          <span className="search-icon" aria-hidden="true" />
          <input type="search" aria-label="搜索城市" placeholder="搜索全球城市，如 北京、Kyoto" value={query}
            onChange={event => setQuery(event.target.value)} onKeyDown={event => {
              if (event.key === 'Enter' && searchResults[0]) {
                event.preventDefault();
                selectCity(searchResults[0], true);
              }
            }} />
        </label>
        {term && <div className="map-search-results" aria-label="城市搜索结果">
          {searchResults.map(city => <button type="button" key={city.lon + '/' + city.lat} onClick={() => selectCity(city, true)}>
            <strong>{city.name}</strong><small>{[city.english !== city.name && city.english, city.region].filter(Boolean).join(' · ')}</small>
          </button>)}
          {!searchResults.length && <p>离线索引里没有匹配的城市。可在地图上手动选点。</p>}
        </div>}
      </div>
      <MapSurface view={view} setView={setView} selectedPoint={point} pick={(position, city) => {
        if (city) selectCity(city);
        else selectCoordinates(position.lat, position.lon);
      }} />
      <div className="map-selection">
        <label className="form-field"><span>地点名称</span>
          <input value={name} placeholder="留空时使用坐标" maxLength={160} onChange={event => setName(event.target.value)} />
        </label>
        <p className="map-coordinate" role="status">{point ? formatCoordinates(point) : '尚未选点'}</p>
      </div>
      <p className="map-help">点击地图落点，拖动或用方向键移动。键盘可用回车在中心落点。</p>
    </div>
    <footer className="dialog-footer">
      <button type="button" className="button" onClick={close}>取消</button>
      <button type="button" className="button primary" disabled={!point}
        onClick={() => { if (point) choose(point, name.trim() || formatCoordinates(point)); }}>使用此地点</button>
    </footer>
  </Modal>;
}
