import { useEffect, useState, type FormEvent } from 'react';
import { gearFormats, gearKey, gearRegions, type GearCamera, type GearCameraDraft, type GearLens } from '../shared/gear';
import { failure, Modal } from './components';
import { CameraBrandLogo } from './gear-brand-logo';
import { cameraPresets, presetCover } from './gear-presets';

type Page = 'library' | 'presets' | 'preview' | 'custom' | 'camera';
type GearMode = 'browse' | 'camera' | 'lens';
type GearRemoval = { kind: 'camera' } | { kind: 'lens'; lens: GearLens };

interface GearLibraryProps {
  mode: GearMode;
  initialCamera?: string;
  close(): void;
  pick?(camera: GearCamera, lens?: string): void;
  cameraUpdated?(camera: GearCamera): void;
}

const blankCamera: GearCameraDraft = { name: '', brand: '', format: '135', region: '其他' };
const aliases: Record<string, string> = { Nikon: '尼康', Canon: '佳能', Olympus: '奥林巴斯', Pentax: '宾得',
  Mamiya: '玛米亚', Leica: '徕卡', Rollei: '禄来', Hasselblad: '哈苏', Minolta: '美能达',
  Bronica: '勃朗尼卡', Voigtländer: '福伦达 Voigtlander', Kodak: '柯达' };

function coverEdgeColor(image: HTMLImageElement) {
  const samples = 24;
  const canvas = document.createElement('canvas');
  canvas.width = samples;
  canvas.height = 4;
  const context = canvas.getContext('2d');
  if (!context) return;
  const { naturalWidth: width, naturalHeight: height } = image;
  context.drawImage(image, 0, 0, width, 1, 0, 0, samples, 1);
  context.drawImage(image, 0, height - 1, width, 1, 0, 1, samples, 1);
  context.drawImage(image, 0, 0, 1, height, 0, 2, samples, 1);
  context.drawImage(image, width - 1, 0, 1, height, 0, 3, samples, 1);
  const pixels = context.getImageData(0, 0, samples, 4).data;
  const opaqueSamples = Array.from({ length: samples * 4 }, (_, index) => index * 4)
    .filter(offset => pixels[offset + 3] === 255);
  if (!opaqueSamples.length) return;
  const channels = [0, 1, 2].map(channel => {
    const values = opaqueSamples.map(offset => pixels[offset + channel]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
  return `rgb(${channels.join(', ')})`;
}

function CameraCover({ name, camera }: { name: string; camera?: GearCamera }) {
  const [sampled, setSampled] = useState<{ src: string; color?: string }>();
  const customSrc = camera?.coverRevision
    ? `filmstack-photo://gear-cover/${camera.id}?v=${camera.coverRevision}`
    : undefined;
  const preset = presetCover(name);
  const src = customSrc ?? preset?.src;
  const backgroundColor = customSrc ? (sampled?.src === customSrc ? sampled.color : undefined) : preset?.background;
  return <span className="gear-cover" aria-hidden="true" style={{ backgroundColor }}>
    {src
      ? <img key={src} alt="" src={src} loading="lazy" decoding="async" crossOrigin={customSrc ? 'anonymous' : undefined}
          onLoad={customSrc ? event => setSampled({ src, color: coverEdgeColor(event.currentTarget) }) : undefined} />
      : <><span className="gear-camera-icon" /><span className="gear-cover-label">封面待添加</span></>}
  </span>;
}

export function GearLibrary({ mode, initialCamera, close, pick, cameraUpdated }: GearLibraryProps) {
  const [cameras, setCameras] = useState<GearCamera[]>();
  const [page, setPage] = useState<Page>(mode === 'lens' ? 'camera' : 'library');
  const [cameraId, setCameraId] = useState('');
  const [preview, setPreview] = useState<GearCameraDraft>();
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState('');
  const [brand, setBrand] = useState<string | null>(null);
  const [custom, setCustom] = useState(blankCamera);
  const [lens, setLens] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removal, setRemoval] = useState<GearRemoval>();
  const current = cameras?.find(camera => camera.id === cameraId);
  const owned = new Map(cameras?.map(camera => [gearKey(camera.name), camera]));

  useEffect(() => {
    let active = true;
    window.filmstack.listGear().then(saved => {
      if (!active) return;
      setCameras(saved);
      const selected = initialCamera && saved.find(camera => gearKey(camera.name) === gearKey(initialCamera));
      if (mode === 'lens') setCameraId(selected ? selected.id : '');
    }).catch(reason => { if (active) setError(failure(reason)); });
    return () => { active = false; };
  }, [mode, initialCamera]);

  const terms = gearKey(query).split(' ').filter(Boolean);
  const catalog = page === 'presets' ? cameraPresets : cameras ?? [];
  const brandLabels = new Map(catalog.map(camera => [gearKey(camera.brand), camera.brand || '未标品牌']));
  const availableBrands = [...brandLabels].sort(([, left], [, right]) => left.localeCompare(right, 'zh-CN'));
  const candidates = catalog.filter(camera => {
    const text = gearKey([camera.name, camera.brand, aliases[camera.brand], camera.format, camera.region].filter(Boolean).join(' '));
    return (!format || camera.format === format) &&
      (brand === null || gearKey(camera.brand) === brand) && terms.every(term => text.includes(term));
  });
  const visibleBrands = new Set(candidates.map(camera => gearKey(camera.brand)));

  function go(target: Page) {
    setPage(target);
    setPreview(undefined);
    setQuery('');
    setFormat('');
    setBrand(null);
    setError('');
    setLens('');
  }

  function showCamera(camera: GearCamera) {
    go('camera');
    setCameraId(camera.id);
  }

  function openCamera(camera: GearCameraDraft, saved?: GearCamera) {
    if (saved) {
      showCamera(saved);
      return;
    }
    setPreview(camera);
    setError('');
    setPage('preview');
  }

  function returnToPresets() {
    setPreview(undefined);
    setError('');
    setPage('presets');
  }

  function updateCamera(camera: GearCamera) {
    setCameras(previous => [...(previous ?? []).filter(item => item.id !== camera.id), camera]);
    cameraUpdated?.(camera);
  }

  async function addCamera(draft: GearCameraDraft) {
    if (busy) return;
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

  function closeRemoval() {
    setRemoval(undefined);
    setError('');
  }

  async function confirmRemoval() {
    if (!current || !removal || busy) return;
    setBusy(true);
    setError('');
    try {
      if (removal.kind === 'camera') {
        await window.filmstack.deleteCamera(current.id);
        setCameras(previous => previous?.filter(camera => camera.id !== current.id));
        setCameraId('');
        go('library');
      } else {
        await window.filmstack.deleteLens(current.id, removal.lens.id);
        updateCamera({ ...current, lenses: current.lenses.filter(lens => lens.id !== removal.lens.id) });
      }
      closeRemoval();
    } catch (reason) {
      setError(failure(reason));
    } finally {
      setBusy(false);
    }
  }

  const detailCamera = page === 'camera' ? current : page === 'preview' ? preview : undefined;
  const title = page === 'presets' ? '添加相机' : page === 'custom' ? '添加自定义相机' :
    detailCamera?.name ?? (mode === 'camera' ? '选择机身' : mode === 'lens' ? '选择镜头' : '器材库');

  return <><Modal title={title} onClose={close} busy={busy} layout="gear"
    headerAccessory={detailCamera && <CameraBrandLogo brand={detailCamera.brand} model={detailCamera.name} />}>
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
        <div className="stock-filters stock-brand-filters" role="group" aria-label="按相机品牌筛选">
          <button className="button" type="button" aria-pressed={brand === null} onClick={() => setBrand(null)}>全部品牌</button>
          {availableBrands.map(([key, label]) => <button className="button" key={key} type="button"
            aria-pressed={brand === key} onClick={() => setBrand(key)}>{label}</button>)}
        </div>
      </div>
      <div className="stock-list gear-list">
        {[...visibleBrands].map(key => <section className="stock-group" key={key}>
          <div className="stock-group-header"><h3>{brandLabels.get(key)}</h3></div>
          <div className="stock-grid">
            {candidates.filter(camera => gearKey(camera.brand) === key).map(camera => {
              const saved = owned.get(gearKey(camera.name));
              return <button className="stock-choice gear-card" key={camera.name} type="button" disabled={busy}
                aria-label={camera.name} onClick={() => openCamera(camera, saved)}>
                <CameraCover name={camera.name} camera={saved} />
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

    {page === 'preview' && preview && <>
      <div className="stock-list gear-detail">
        <div className="gear-detail-cover">
          <CameraCover name={preview.name} />
        </div>
        <div>
          <p className="hint">{[preview.brand, preview.format, preview.region].filter(Boolean).join(' · ')}</p>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      </div>
      <footer className="dialog-footer stock-footer">
        <button className="button" type="button" autoFocus disabled={busy} onClick={returnToPresets}>返回预设</button>
        <button className="button primary" type="button" disabled={busy} onClick={() => void addCamera(preview)}>
          {busy ? '正在添加…' : '添加到器材库'}
        </button>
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

    {mode === 'lens' && !current && <div className="stock-list stock-empty">
      {error ? <p className="error" role="alert">{error}</p>
        : <p>{cameras ? '在器材库里找不到这台相机。' : '正在读取这台相机的镜头…'}</p>}
    </div>}

    {page === 'camera' && current && <>
      <div className="stock-list gear-detail">
        <div className="gear-detail-cover">
          <CameraCover name={current.name} camera={current} />
          <button className="button" type="button" disabled={busy} onClick={() => void chooseCover()}>
            {current.coverRevision || presetCover(current.name) ? '更换封面' : '添加封面'}
          </button>
        </div>
        <section className="gear-lens-section" aria-label="这台相机的镜头">
          <p className="hint">{[current.brand, current.format, current.region].filter(Boolean).join(' · ')}</p>
          <div className="section-heading"><h3>镜头</h3><span>{current.lenses.length} 支</span></div>
          {current.lenses.length ? <ul className="gear-lenses">
            {current.lenses.map(item => <li key={item.id}><span>{item.name}</span>
              {pick && <button type="button" className="button" disabled={busy}
                aria-label={`使用 ${item.name}`} onClick={() => pick(current, item.name)}>使用</button>}
              {mode === 'browse' && <button type="button" className="button danger-outline" disabled={busy}
                aria-label={`删除镜头 ${item.name}`} onClick={() => { setError(''); setRemoval({ kind: 'lens', lens: item }); }}>删除</button>}
            </li>)}
          </ul> : <p className="hint">这台相机还没有镜头记录。</p>}
          <form className="gear-lens-form" onSubmit={addLens}>
            <label className="form-field"><span>镜头名称</span>
              <input value={lens} maxLength={160} onChange={event => setLens(event.target.value)} placeholder="例如 Nikkor 50mm f/1.4" />
            </label>
            <button className="button" type="submit" disabled={busy || !lens.trim()}>添加镜头</button>
          </form>
          {error && !removal && <p className="error" role="alert">{error}</p>}
        </section>
      </div>
      <footer className="dialog-footer stock-footer">
        {mode === 'lens'
          ? <button className="button" type="button" disabled={busy} onClick={close}>返回拍摄记录</button>
          : <button className="button" type="button" disabled={busy} onClick={() => go('library')}>返回器材库</button>}
        {mode === 'browse' && <button type="button" className="button danger-outline" disabled={busy}
          onClick={() => { setError(''); setRemoval({ kind: 'camera' }); }}>删除机身</button>}
        {mode === 'camera' && pick && <button className="button primary" type="button" disabled={busy}
          onClick={() => pick(current)}>使用这台机身</button>}
      </footer>
    </>}
  </Modal>
    {current && removal && <Modal title={removal.kind === 'camera' ? '删除机身' : '删除镜头'}
      subtitle={removal.kind === 'camera' ? current.name : removal.lens.name} onClose={closeRemoval} busy={busy} layout="roll-removal">
      <div className="form-body roll-removal-body">
        <p>{removal.kind === 'camera'
          ? '这台机身、关联的镜头记录和自定义封面将从器材库永久删除。'
          : '这条镜头记录将从器材库永久删除。'}</p>
        <p>胶卷档案中已填写的器材名称会保留。</p>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button" autoFocus disabled={busy} onClick={closeRemoval}>取消</button>
        <button type="button" className="button danger-primary" disabled={busy} onClick={() => void confirmRemoval()}>
          {busy ? '正在删除…' : '确认删除'}
        </button>
      </footer>
    </Modal>}
  </>;
}
