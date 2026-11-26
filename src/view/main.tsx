import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { productName } from '../shared/branding';
import type { Coordinates, FilmStackApi, Photo, Roll } from '../shared/library';
import { defaultPreferences, type SettingsInfo } from '../shared/preferences';
import { failure, ImportDialog, RollLocation, rollNumber, Thumbnail, type ImportSelection } from './components';
import { ImportPage } from './import-page';
import { RollEditor } from './roll-editor';
import { RollViewer } from './roll-viewer';
import { DeleteRollDialog, RecentlyDeletedDialog } from './roll-removal';
import { GearLibrary } from './gear-library';
import { SettingsDialog } from './settings';
import { findStock, stockCoverUrl, stockKey } from './film-stocks';
import { IndexDialog } from './index-sheet';
import { cityZoom, locationKey, worldView, type MapView } from './map-geometry';
import { ArchiveControls, ArchiveFilterDialog, archiveFilterCount, emptyArchiveFilters, filteredRolls, rowDate, sortLabels, type SortField } from './archive-controls';
import './style.css';
import './photo-viewer.css';
import './import-page.css';
import './archive-map.css';

declare global {
  interface Window { filmstack: FilmStackApi }
}

const ArchiveMap = lazy(() => import('./archive-map'));
const LocationPicker = lazy(() => import('./location-picker'));

type Panel = 'new' | 'edit' | 'import' | 'index' | 'locate' | 'filters' | 'delete' | 'deleted' | 'gear' | 'settings';
type View = SettingsInfo['preferences']['startupView'] | 'viewer';

function ArchiveApp() {
  const [rolls, setRolls] = useState<Roll[]>([]);
  const [selected, setSelected] = useState<string>();
  const [collection, setCollection] = useState<{ roll: string; revision: number; photos: Photo[] }>();
  const [activeFrame, setActiveFrame] = useState<string>();
  const [viewerFrame, setViewerFrame] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState('');
  const [activeView, setView] = useState<View>();
  const [settings, setSettings] = useState<SettingsInfo>();
  const [settingsError, setSettingsError] = useState('');
  const [viewerOrigin, setViewerOrigin] = useState<'workbench' | 'map'>('workbench');
  const [mapViewport, setMapViewport] = useState<MapView>(worldView);
  const [mapSelection, setMapSelection] = useState<string[]>([]);
  const [sort, setSort] = useState<SortField>('shot');
  const [ascending, setAscending] = useState(false);
  const [filters, setFilters] = useState(emptyArchiveFilters);
  const [panel, setPanel] = useState<Panel>();
  const [importTask, setImportTask] = useState<{ roll: Roll; selection: ImportSelection }>();
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [changingFrame, setChangingFrame] = useState(false);

  const preferences = settings?.preferences ?? defaultPreferences;
  const view = activeView ?? preferences.startupView;
  const searchTerm = stockKey(query);
  const activeFilters = archiveFilterCount(filters);
  const restricted = Boolean(searchTerm || activeFilters);
  const visible = useMemo(() => filteredRolls(rolls, searchTerm, filters, sort, ascending),
    [rolls, searchTerm, filters, sort, ascending]);
  const current = (view === 'viewer' ? rolls : visible).find(roll => roll.id === selected) ?? visible[0];
  const id = current?.id;
  const photos = collection?.roll === id && collection?.revision === revision ? collection.photos : [];
  const framesPerStrip = 6;
  const strips = Array.from({ length: Math.ceil(photos.length / framesPerStrip) }, (_, row) => {
    const start = row * framesPerStrip;
    return { start, frames: photos.slice(start, start + framesPerStrip) };
  });
  const selectedPhoto = photos.find(photo => photo.id === activeFrame);
  const frameIndex = photos.findIndex(photo => photo.id === activeFrame);
  const cover = current?.coverId ?? current?.firstPhotoId;
  const stockCover = current && findStock(current.stock)?.cover;

  async function reload() {
    try {
      setRolls(await window.filmstack.listRolls());
      setLoadError('');
      setRevision(previous => previous + 1);
    } catch (error) {
      setLoadError(failure(error));
    } finally {
      setLoaded(true);
    }
  }

  async function loadSettings() {
    setSettingsError('');
    try {
      setSettings(await window.filmstack.getSettings());
    } catch (error) {
      setSettingsError(failure(error));
    }
  }

  useEffect(() => {
    void loadSettings();
    void reload();
  }, []);
  useEffect(() => {
    if (!id || view === 'wall' || view === 'map') return;
    let ignore = false;
    window.filmstack.listPhotos(id).then(items => {
      if (!ignore) setCollection({ roll: id, revision, photos: items });
    }).catch(error => { if (!ignore) setLoadError(failure(error)); });
    return () => { ignore = true; };
  }, [id, revision, view]);

  function pickRoll(roll: Roll) {
    setSelected(roll.id);
    setActiveFrame(undefined);
    setNotice('');
  }

  function openViewer(roll: Roll, origin: 'workbench' | 'map' = 'workbench') {
    pickRoll(roll);
    setViewerFrame(undefined);
    setViewerOrigin(origin);
    setView('viewer');
  }

  function openRollLocation(roll: Roll) {
    if (!roll.coordinates) {
      setPanel('locate');
      return;
    }
    setQuery('');
    setMapViewport({ ...roll.coordinates, zoom: cityZoom });
    setMapSelection([locationKey(roll.coordinates)]);
    setView('map');
  }

  async function saveLocation(roll: Roll, coordinates: Coordinates, location: string) {
    setPanel(undefined);
    try {
      const saved = await window.filmstack.saveRoll(roll.id, { ...roll, location, coordinates });
      setRolls(previous => previous.map(item => item.id === saved.id ? saved : item));
      setNotice('拍摄地点已保存。');
      openRollLocation(saved);
    } catch (error) {
      setNotice(failure(error));
    }
  }

  function saveRoll(roll: Roll, startImport: boolean) {
    setQuery('');
    if (panel === 'new' || startImport) setFilters(emptyArchiveFilters);
    setRolls(previous => [...previous.filter(item => item.id !== roll.id), roll]);
    pickRoll(roll);
    if (panel === 'new' && view === 'viewer') setView('workbench');
    setPanel(startImport ? 'import' : undefined);
    void reload();
  }

  function startImport(selection: ImportSelection) {
    if (!current || importTask) return;
    setPanel(undefined);
    setImportTask({ roll: current, selection });
  }

  function finishImport(destination: 'roll' | 'import' | 'archive') {
    if (!importTask) return;
    setImportTask(undefined);
    if (destination === 'roll') openViewer(importTask.roll, view === 'viewer' ? viewerOrigin : 'workbench');
    if (destination === 'archive') setView('workbench');
    setPanel(destination === 'import' ? 'import' : undefined);
    void reload();
  }

  function rollDeleted(roll: Roll) {
    setRolls(previous => previous.filter(item => item.id !== roll.id));
    setSelected(undefined);
    setActiveFrame(undefined);
    setViewerFrame(undefined);
    setCollection(undefined);
    setPanel(undefined);
    setView(viewerOrigin);
    setNotice(`「${roll.name}」已移入最近删除。`);
  }

  function rollRestored(roll: Roll) {
    setRolls(previous => [...previous.filter(item => item.id !== roll.id), roll]);
    setSelected(roll.id);
    setNotice(`已恢复「${roll.name}」。`);
  }

  async function actOnFrame(action: 'cover' | -1 | 1, photo = selectedPhoto) {
    if (!current || !photo || changingFrame) return;
    setChangingFrame(true);
    setNotice('');
    try {
      if (action === 'cover') {
        await window.filmstack.setCover(current.id, photo.id);
        setNotice('卷封已更新。');
      } else {
        await window.filmstack.movePhoto(current.id, photo.id, action);
      }
      await reload();
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setChangingFrame(false);
    }
  }

  async function openLibrary() {
    try {
      await window.filmstack.openLibrary();
    } catch (error) {
      setNotice(failure(error));
    }
  }

  const messages = <>
    {loadError && <p className="banner error" role="alert">{loadError} <button className="button" onClick={() => void reload()}>重试</button></p>}
    {notice && <div className="banner" role="status">{notice}<button className="close-button" aria-label="关闭提示" onClick={() => setNotice('')}>×</button></div>}
    {!loaded && <p className="hint">正在读取档案…</p>}
  </>;
  const controls = <ArchiveControls sort={sort} ascending={ascending} activeFilters={activeFilters}
    setSort={setSort} reverse={() => setAscending(value => !value)} openFilters={() => setPanel('filters')} />;
  const emptyActions = <div className="archive-empty-actions">
    {Boolean(searchTerm) && <button className="button" onClick={() => setQuery('')}>清空搜索</button>}
    {activeFilters > 0 && <button className="button" onClick={() => setFilters(emptyArchiveFilters)}>清空筛选</button>}
  </div>;
  const editingRoll = panel === 'edit' ? current : undefined;
  const showEditor = panel === 'new' || Boolean(editingRoll);

  return <div className="app" data-reduce-motion={preferences.reduceMotion}>
    <header className="masthead">
      <div className="wordmark"><span className="film-mark" aria-hidden="true"><i /><i /></span>{productName}</div>
      <div className="masthead-actions">
        {!showEditor && !importTask && <button className="masthead-link" onClick={() => setPanel('gear')}>器材库</button>}
        <button className="masthead-link" onClick={() => void openLibrary()}>资料目录</button>
        {!showEditor && !importTask && <button className="button add-roll" onClick={() => setPanel('new')}><span aria-hidden="true">+</span> 新建胶卷</button>}
      </div>
    </header>
    {importTask ? <ImportPage roll={importTask.roll} selection={importTask.selection} finish={finishImport} /> :
    showEditor ? <RollEditor key={editingRoll?.id ?? 'new'} roll={editingRoll ?? null} rolls={rolls}
      close={() => setPanel(undefined)} saved={saveRoll} /> : <>
    {view === 'viewer' && current ? <RollViewer key={current.id} roll={current} photos={photos} preferences={preferences}
      frameId={viewerFrame} selectFrame={photo => setViewerFrame(photo.id)} setCover={photo => void actOnFrame('cover', photo)}
      modifying={changingFrame} messages={messages} shortcuts={!panel} backLabel={viewerOrigin === 'map' ? '返回地图' : '返回档案'}
      close={() => { setView(viewerOrigin); setNotice(''); }} edit={() => setPanel('edit')}
      openLocation={() => openRollLocation(current)}
      openDelete={() => setPanel('delete')}
      openImport={() => setPanel('import')} openIndex={() => { setNotice(''); setPanel('index'); }} /> : <>
    <section className="archive-header" aria-labelledby="archive-heading">
      <div className="library-title">
        <h1 id="archive-heading">胶卷档案</h1>
        <p>{rolls.length} 卷胶片 <span>·</span> {rolls.reduce((count, roll) => count + roll.count, 0)} 张成片</p>
      </div>
      <div className="library-tools">
        <label className="search">
          <span className="search-icon" aria-hidden="true" />
          <input type="search" value={query} onChange={event => setQuery(event.target.value)}
            aria-label="搜索档案" placeholder="搜索胶卷、相机、地点或 ISO" />
        </label>
        {view !== 'workbench' && controls}
        <div className="segmented view-switch" role="group" aria-label="切换档案视图">
          <button type="button" aria-pressed={view === 'workbench'} onClick={() => setView('workbench')}>
            <span className="view-icon view-list" aria-hidden="true" />工作台
          </button>
          <button type="button" aria-pressed={view === 'wall'} onClick={() => setView('wall')}>
            <span className="view-icon view-grid" aria-hidden="true" />胶片墙
          </button>
          <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>
            <span className="view-icon view-map" aria-hidden="true" />地图
          </button>
        </div>
      </div>
    </section>
    {view === 'map' ? <Suspense fallback={<p className="map-loading" role="status">正在打开离线地图…</p>}>
      <ArchiveMap rolls={visible} loaded={loaded} filtered={restricted} view={mapViewport} setView={setMapViewport}
        selectedKeys={mapSelection} select={setMapSelection} openRoll={roll => openViewer(roll, 'map')} messages={messages} />
    </Suspense> : view === 'wall' ? <main className="wall" aria-label="胶片墙">
      {messages}
      {loaded && !loadError && (restricted && !visible.length ? <div className="archive-empty wall-empty">
        <h2>没有匹配的胶卷</h2>{emptyActions}
      </div> : <>
        <div className={'wall-grid' + (visible.length <= 1 ? ' wall-featured' : '')}>
          {visible.map(roll => <button type="button" className="wall-roll" key={roll.id}
            onClick={() => { pickRoll(roll); setView('workbench'); }}>
            <span className="wall-cover">
              <Thumbnail id={roll.coverId ?? roll.firstPhotoId} fallback={<span>暂无卷封</span>} />
            </span>
            <span className="wall-caption">
              <strong>{roll.name}</strong>
              <small>{[roll.stock, roll.format, roll.location].filter(Boolean).join(' · ')}</small>
              <span className="roll-status">{roll.count ? `${roll.count} 张` : '待导入'}</span>
            </span>
          </button>)}
          <button type="button" className="wall-add" onClick={() => setPanel('new')}>
            <span aria-hidden="true">+</span>{rolls.length ? '新建胶卷' : '新建第一卷'}
          </button>
        </div>
        <p className="wall-footer">按{sortLabels[sort]}{ascending ? '升序' : '降序'} · {visible.length} 卷</p>
      </>)}
    </main> : <div className="workspace">
      <aside className="library" aria-label="胶卷列表">
        <div className="list-heading">
          <h2>所有胶卷 <small>{visible.length} 卷</small></h2>
          {controls}
        </div>
        <div className="roll-list">
          {visible.map(roll => {
            const date = rowDate(roll, sort);
            return <button className="roll-item" key={roll.id} aria-pressed={roll.id === id}
            title="双击打开整卷看图" onClick={() => pickRoll(roll)} onDoubleClick={() => openViewer(roll)}>
            <span className="roll-tile"><Thumbnail id={roll.coverId ?? roll.firstPhotoId} /></span>
            <span className="roll-item-text"><strong>{roll.name}</strong><small>{[roll.stock, roll.format, roll.location].filter(Boolean).join(' · ')}</small></span>
            <span className="roll-item-end">
              <span className="roll-status">{roll.count ? `${roll.count} 张` : '待导入'}</span>
              {date ? <time dateTime={date}>{date}</time> : <span className="list-date" title="未记录拍摄日期">—</span>}
            </span>
            </button>;
          })}
          {loaded && !visible.length && <p className="library-empty">{restricted ? '没有匹配的胶卷。' : '暂无胶卷。'}</p>}
        </div>
        <div className="library-footer"><span className="local-dot" /> 本地资料库
          <button className="button quiet deleted-rolls-link" type="button" onClick={() => setPanel('deleted')}>最近删除</button>
        </div>
      </aside>
      <main className="detail">
        {messages}
        {loaded && !current && !loadError && <div className="archive-empty">
          {restricted ? <><h2>没有匹配的胶卷</h2>{emptyActions}</>
            : <>
              <div className="empty-film" aria-hidden="true"><span/><span/><span/></div>
              <h2>从第一卷开始</h2>
              <p>给胶卷建一份档案，导入扫描成片，生成整卷索引图。</p>
              <button className="button primary" onClick={() => setPanel('new')}>新建第一卷</button>
            </>}
        </div>}
        {current && <>
          <article className="roll-card">
            <div className="roll-heading">
              <p className="roll-number">{rollNumber(current.number)} <span>·</span> {current.count ? `${current.count} 张成片` : '待导入'}</p>
              <h2>{current.name}</h2>
            </div>
            <div className="record">
              <div className="cover"><Thumbnail id={cover} alt="胶卷封面" />{!cover && <span>暂无卷封</span>}</div>
              <div className="record-data">
                <dl>
                  <div><dt>胶卷</dt><dd className="roll-stock">
                    {stockCover
                      ? <span className="roll-stock-icon" aria-hidden="true"><img src={stockCoverUrl(stockCover)} alt="" /></span>
                      : <span className="film-mark roll-stock-icon" aria-hidden="true"><i /><i /></span>}
                    <span>{current.stock}</span>
                  </dd></div>
                  <div><dt>画幅</dt><dd>{current.format || '—'}</dd></div>
                  <div><dt>拍摄日期</dt><dd>{[current.shotStart, current.shotEnd].filter(Boolean).join(' ～ ') || '—'}</dd></div>
                  <div><dt>相机</dt><dd>{current.camera || '—'}</dd></div>
                  <div><dt>镜头</dt><dd>{current.lens || '—'}</dd></div>
                  <div><dt>拍摄地点</dt><dd><RollLocation roll={current} onOpen={() => openRollLocation(current)} /></dd></div>
                  <div><dt>冲扫</dt><dd>{[current.lab, current.process, current.developedOn, current.pushPull].filter(Boolean).join(' · ') || '—'}</dd></div>
                  <div><dt>扫描</dt><dd>{[current.scanner, current.scannedOn].filter(Boolean).join(' · ') || '—'}</dd></div>
                </dl>
                {current.notes && <p className="roll-notes">{current.notes}</p>}
              </div>
            </div>
            <div className="roll-actions">
              <button className="button" onClick={() => openViewer(current)}>打开看图</button>
              <button className="button" onClick={() => setPanel('edit')}>编辑档案</button>
              <button className="button primary" onClick={() => setPanel('import')}>{current.count ? '继续导入' : '导入成片'}</button>
            </div>
          </article>
          <section className="frames" aria-labelledby="frames-heading">
            <div className="section-heading"><h3 id="frames-heading">整卷缩略索引 <small>{photos.length} 张</small></h3>
              <button className="button" disabled={!photos.length || changingFrame}
                onClick={() => { setNotice(''); setPanel('index'); }}>预览并导出索引图</button>
            </div>
            {selectedPhoto && <div className="frame-tools">
              <span title={selectedPhoto.filename}>{String(frameIndex + 1).padStart(2, '0')} · {selectedPhoto.filename}</span>
              <button className="button quiet" disabled={frameIndex < 1 || changingFrame} onClick={() => void actOnFrame(-1)}>前移</button>
              <button className="button quiet" disabled={frameIndex >= photos.length - 1 || changingFrame} onClick={() => void actOnFrame(1)}>后移</button>
              <button className="button quiet" disabled={selectedPhoto.id === current.coverId || changingFrame} onClick={() => void actOnFrame('cover')}>设为卷封</button>
            </div>}
            {!photos.length && <div className="frames-empty">{current.count ? '正在读取照片…' : '导入成片后，这里会显示整卷照片。'}</div>}
            {photos.length > 0 && <div className="photo-grid">
              {strips.map(({ start, frames }) => <div className="filmstrip-row" key={start}>
                {frames.map((photo, column) => {
                  const number = start + column + 1;
                  return <button className="photo" key={photo.id} aria-pressed={photo.id === activeFrame}
                    aria-label={`${number} · ${photo.filename}`} title={photo.filename}
                    onClick={() => setActiveFrame(photo.id === activeFrame ? undefined : photo.id)}>
                    <span className="photo-image"><Thumbnail id={photo.id} /></span>
                    <span className="photo-number">{String(number).padStart(2, '0')}</span>
                    {photo.id === cover && <span className="photo-cover-label">卷封</span>}
                  </button>;
                })}
              </div>)}
            </div>}
          </section>
        </>}
      </main>
    </div>}
    </>}
    {panel === 'import' && current && <ImportDialog roll={current} defaultMode={preferences.importMode}
      close={() => setPanel(undefined)} start={startImport} />}
    {panel === 'index' && current && <IndexDialog roll={current} photos={photos} close={() => setPanel(undefined)}
      saved={() => { setPanel(undefined); setNotice('索引图已保存。'); }} />}
    {panel === 'filters' && <ArchiveFilterDialog rolls={rolls} count={visible.length} filters={filters}
      change={setFilters} close={() => setPanel(undefined)} />}
    {panel === 'gear' && <GearLibrary mode="browse" close={() => setPanel(undefined)} />}
    {panel === 'settings' && <SettingsDialog info={settings} loadError={settingsError}
      retry={() => void loadSettings()} close={() => setPanel(undefined)}
      saved={info => { setView(view); setSettings(info); setPanel(undefined); }} />}
    {panel === 'delete' && current && <DeleteRollDialog roll={current} close={() => setPanel(undefined)} deleted={() => rollDeleted(current)} />}
    {panel === 'deleted' && <RecentlyDeletedDialog close={() => setPanel(undefined)} restored={rollRestored} />}
    {panel === 'locate' && current && <Suspense fallback={<p className="map-loading" role="status">正在打开离线地图…</p>}>
      <LocationPicker initial={current.coordinates} location={current.location} initialQuery={current.location}
        close={() => setPanel(undefined)} choose={(coordinates, location) => void saveLocation(current, coordinates, location)} />
    </Suspense>}
    </>}
    {!showEditor && !importTask && <footer className="app-utility">
      <button className="button settings-trigger" type="button" aria-label="设置" title="设置" aria-haspopup="dialog"
        onClick={() => setPanel('settings')}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none"
          stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <polygon points="10.25,2 13.75,2 14.3,4.35 15.72,4.94 17.77,3.66 20.34,6.23 19.06,8.28 19.65,9.7
            22,10.25 22,13.75 19.65,14.3 19.06,15.72 20.34,17.77 17.77,20.34 15.72,19.06 14.3,19.65
            13.75,22 10.25,22 9.7,19.65 8.28,19.06 6.23,20.34 3.66,17.77 4.94,15.72 4.35,14.3
            2,13.75 2,10.25 4.35,9.7 4.94,8.28 3.66,6.23 6.23,3.66 8.28,4.94 9.7,4.35" />
          <circle cx="12" cy="12" r="3.25" />
        </svg>
      </button>
    </footer>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<ArchiveApp />);
