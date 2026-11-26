import { useEffect, useState, type FormEvent } from 'react';
import { gearFormats, gearKey, gearRegions, type GearCamera, type GearCameraDraft } from '../shared/gear';
import { failure, Modal } from './components';
import { cameraPresets } from './gear-presets';

type Page = 'library' | 'presets' | 'custom' | 'camera';
type GearMode = 'browse' | 'camera' | 'lens';

interface GearLibraryProps {
  mode: GearMode;
  initialCamera?: string;
  close(): void;
  pick?(camera: GearCamera, lens?: string): void;
}

const blankCamera: GearCameraDraft = { name: '', brand: '', format: '135', region: '其他' };
const aliases: Record<string, string> = { Nikon: '尼康', Canon: '佳能', Olympus: '奥林巴斯', Pentax: '宾得',
  Mamiya: '玛米亚', Leica: '徕卡', Rollei: '禄来', Hasselblad: '哈苏' };

function CameraCover({ camera }: { camera?: GearCamera }) {
  return <span className="gear-cover" aria-hidden="true">
    {camera?.coverRevision
      ? <img alt="" src={`filmstack-photo://gear-cover/${camera.id}?v=${camera.coverRevision}`} loading="lazy" decoding="async" />
      : <><span className="gear-camera-icon" /><span className="gear-cover-label">封面待添加</span></>}
  </span>;
}

export function GearLibrary({ mode, initialCamera, close, pick }: GearLibraryProps) {
  const [cameras, setCameras] = useState<GearCamera[]>();
  const [page, setPage] = useState<Page>('library');
  const [cameraId, setCameraId] = useState('');
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState('');
  const [region, setRegion] = useState('');
  const [custom, setCustom] = useState(blankCamera);
  const [lens, setLens] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = cameras?.find(camera => camera.id === cameraId);
  const owned = new Map(cameras?.map(camera => [gearKey(camera.name), camera]));

  useEffect(() => {
    let active = true;
    window.filmstack.listGear().then(saved => {
      if (!active) return;
      setCameras(saved);
      const selected = initialCamera && saved.find(camera => gearKey(camera.name) === gearKey(initialCamera));
      if (mode === 'lens' && selected) {
        setCameraId(selected.id);
        setPage('camera');
      }
    }).catch(reason => { if (active) setError(failure(reason)); });
    return () => { active = false; };
  }, [mode, initialCamera]);

  const terms = gearKey(query).split(' ').filter(Boolean);
  const catalog = page === 'presets' ? cameraPresets : cameras ?? [];
  const candidates = catalog.filter(camera => {
    const text = gearKey([camera.name, camera.brand, aliases[camera.brand], camera.format, camera.region].filter(Boolean).join(' '));
    return (!format || camera.format === format) && (!region || camera.region === region) && terms.every(term => text.includes(term));
  });
  const brands = [...new Set(candidates.map(camera => camera.brand || '自定义'))];

  function go(target: Page) {
    setPage(target);
    setQuery('');
    setFormat('');
    setRegion('');
    setError('');
    setLens('');
  }

  function showCamera(camera: GearCamera) {
    go('camera');
    setCameraId(camera.id);
  }

  function updateCamera(camera: GearCamera) {
    setCameras(previous => [...(previous ?? []).filter(item => item.id !== camera.id), camera]);
  }

  async function addCamera(draft: GearCameraDraft) {
    const existing = owned.get(gearKey(draft.name));
    if (existing) {
      showCamera(existing);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const camera = await window.filmstack.addCamera(draft);
      updateCamera(camera);
      showCamera(camera);
    } catch (reason) {
      setError(failure(reason));
    } finally {
      setBusy(false);
    }
  }

  async function addLens(event: FormEvent) {
    event.preventDefault();
    if (!current || !lens.trim()) return;
    setBusy(true);
    setError('');
    try {
      updateCamera(await window.filmstack.addLens(current.id, lens));
      setLens('');
    } catch (reason) {
      setError(failure(reason));
    } finally {
      setBusy(false);
    }
  }

  async function chooseCover() {
    if (!current) return;
    setBusy(true);
    setError('');
    try {
      const camera = await window.filmstack.chooseCameraCover(current.id);
      if (camera) updateCamera(camera);
    } catch (reason) {
      setError(failure(reason));
    } finally {
      setBusy(false);
    }
  }

  const title = page === 'presets' ? '添加相机' : page === 'custom' ? '添加自定义相机' :
    page === 'camera' && current ? current.name : mode === 'camera' ? '选择机身' : mode === 'lens' ? '选择镜头' : '器材库';

  return <Modal title={title} onClose={close} busy={busy} layout="gear">
    {(page === 'library' || page === 'presets') && <>
      <div className="stock-toolbar gear-toolbar">
        <label className="search stock-search">
          <span className="search-icon" aria-hidden="true" />
          <input type="search" aria-label="搜索相机" placeholder="搜索机身或品牌" value={query}
            onChange={event => setQuery(event.target.value)} />
        </label>
        <div className="stock-filters" role="group" aria-label="胶片规格">
          {['', ...gearFormats].map(item => <button className="button" key={item} type="button"
            aria-pressed={format === item} onClick={() => setFormat(item)}>{item || '全部规格'}</button>)}
        </div>
        <div className="stock-filters stock-brand-filters" role="group" aria-label="机身系列">
          {['', ...gearRegions].map(item => <button className="button" key={item} type="button"
            aria-pressed={region === item} onClick={() => setRegion(item)}>{item || '全部系列'}</button>)}
        </div>
      </div>
      <div className="stock-list gear-list">
        {brands.map(brand => <section className="stock-group" key={brand}>
          <div className="stock-group-header"><h3>{brand}</h3></div>
          <div className="stock-grid">
            {candidates.filter(camera => (camera.brand || '自定义') === brand).map(camera => {
              const saved = owned.get(gearKey(camera.name));
              return <button className="stock-choice gear-card" key={camera.name} type="button" disabled={busy}
                aria-label={camera.name} onClick={() => saved ? showCamera(saved) : void addCamera(camera)}>
                <CameraCover camera={saved} />
                <span className="stock-caption"><strong>{camera.name}</strong>
                  <span className="stock-details"><span>{camera.format} · {camera.region}</span>
                    {page === 'library' && saved && <span>{saved.lenses.length} 支镜头</span>}
                    {page === 'presets' && saved && <span>已添加</span>}
                  </span>
                </span>
              </button>;
            })}
          </div>
        </section>)}
        {!candidates.length && !error && <div className="stock-empty">
          <p>{!cameras ? '正在读取器材库…' : !cameras.length && page === 'library' ? '器材库里还没有相机。' : '没有符合条件的相机。'}</p>
          {cameras?.length === 0 && page === 'library' && <button className="button primary" type="button"
            onClick={() => go('presets')}>添加相机</button>}
        </div>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <footer className="dialog-footer stock-footer">
        <p className="footer-status">{candidates.length} 台相机</p>
        {page === 'presets' ? <>
          <button className="button" type="button" disabled={busy} onClick={() => go('library')}>返回器材库</button>
          <button className="button primary" type="button" disabled={busy} onClick={() => { setCustom(blankCamera); go('custom'); }}>添加自定义</button>
        </> : cameras && cameras.length > 0 && <button className="button primary" type="button"
          onClick={() => go('presets')}>添加相机</button>}
      </footer>
    </>}

    {page === 'custom' && <form className="gear-custom" onSubmit={event => { event.preventDefault(); void addCamera(custom); }}>
      <div className="form-body form-grid">
        <label className="form-field full"><span>机身型号</span>
          <input maxLength={160} value={custom.name} placeholder="例如 Nikon FM2" onChange={event => setCustom({ ...custom, name: event.target.value })} />
        </label>
        <label className="form-field full"><span>品牌</span>
          <input maxLength={80} value={custom.brand} onChange={event => setCustom({ ...custom, brand: event.target.value })} />
        </label>
        <label className="form-field"><span>胶片规格</span>
          <select value={custom.format} onChange={event => setCustom({ ...custom, format: event.target.value as GearCameraDraft['format'] })}>
            {gearFormats.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label className="form-field"><span>机身系列</span>
          <select value={custom.region} onChange={event => setCustom({ ...custom, region: event.target.value as GearCameraDraft['region'] })}>
            {gearRegions.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
        {error && <p className="error full" role="alert">{error}</p>}
      </div>
      <footer className="dialog-footer stock-footer">
        <button className="button" type="button" disabled={busy} onClick={() => go('presets')}>返回预设</button>
        <button className="button primary" type="submit" disabled={busy || !custom.name.trim()}>保存相机</button>
      </footer>
    </form>}

    {page === 'camera' && current && <>
      <div className="stock-list gear-detail">
        <div className="gear-detail-cover">
          <CameraCover camera={current} />
          <button className="button" type="button" disabled={busy} onClick={() => void chooseCover()}>
            {current.coverRevision ? '更换封面' : '添加封面'}
          </button>
        </div>
        <section className="gear-lens-section" aria-label="这台相机的镜头">
          <p className="hint">{[current.brand, current.format, current.region].filter(Boolean).join(' · ')}</p>
          <div className="section-heading"><h3>镜头</h3><span>{current.lenses.length} 支</span></div>
          {current.lenses.length ? <ul className="gear-lenses">
            {current.lenses.map(item => <li key={item.id}><span>{item.name}</span>
              {pick && <button type="button" className="button" disabled={busy}
                aria-label={`使用 ${item.name}`} onClick={() => pick(current, item.name)}>使用</button>}
            </li>)}
          </ul> : <p className="hint">这台相机还没有镜头记录。</p>}
          <form className="gear-lens-form" onSubmit={addLens}>
            <label className="form-field"><span>镜头名称</span>
              <input value={lens} maxLength={160} onChange={event => setLens(event.target.value)} placeholder="例如 Nikkor 50mm f/1.4" />
            </label>
            <button className="button" type="submit" disabled={busy || !lens.trim()}>添加镜头</button>
          </form>
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      </div>
      <footer className="dialog-footer stock-footer">
        <button className="button" type="button" disabled={busy} onClick={() => go('library')}>返回器材库</button>
        {mode === 'camera' && pick && <button className="button primary" type="button" disabled={busy}
          onClick={() => pick(current)}>使用这台机身</button>}
      </footer>
    </>}
  </Modal>;
}
