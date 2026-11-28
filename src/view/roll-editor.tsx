import { lazy, Suspense, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { emptyDraft, formatCoordinates, formats, type Roll, type RollDraft } from '../shared/library';
import { gearKey, type GearCamera } from '../shared/gear';
import { failure, Modal, rollNumber } from './components';
import { fadeDialogClose } from './view-motion';
import { brandShortcuts, filterStocks, findStock, stockCoverUrl, stocks, type FilmCategory } from './film-stocks';
import { StockFilters } from './stock-filters';
import { GearLibrary } from './gear-library';

const LocationPicker = lazy(() => import('./location-picker'));

const steps = [
  { name: '胶卷', title: '胶卷规格', description: '型号、画幅与片边' },
  { name: '拍摄', title: '拍摄记录', description: '日期、器材与地点' },
  { name: '冲扫', title: '冲扫记录', description: '工艺、扫描与备注' },
  { name: '确认', title: '核对胶卷档案', description: '校对并保存胶卷' },
];

const labels = {
  name: '卷名', shotStart: '拍摄开始', shotEnd: '拍摄结束', camera: '相机',
  lens: '镜头', location: '拍摄地点', lab: '冲扫店', process: '冲扫工艺',
  developedOn: '冲扫日期', scannedOn: '扫描日期', scanner: '扫描仪', pushPull: '迫冲 / 减冲',
} as const;
const processes = ['C-41', 'E-6', 'ECN-2', '黑白'];
const adjustments = ['正常冲洗', '+1 挡', '+2 挡', '-1 挡', '-2 挡'];

type FieldKey = keyof typeof labels;
type FavoriteKey = 'camera' | 'lab';
const favoriteKeys: FavoriteKey[] = ['camera', 'lab'];
const primaryBrandOrder = new Map([...brandShortcuts.keys()].map((brand, index) => [brand, index]));

function savedValues(key: FavoriteKey) {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(`filmstack.favorite.${key}`) ?? '[]');
    return Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

function StockPicker({ rolls, selected, close, choose }: {
  rolls: Roll[]; selected: string; close(): void; choose(value: string): void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<FilmCategory>('全部');
  const [brandFilter, setBrandFilter] = useState('');
  const [customEntry, setCustomEntry] = useState<string | null>(null);
  const custom = [...new Set([...rolls.map(roll => roll.stock), selected].filter(value => value && !findStock(value)))];
  const catalog = [...stocks, ...custom.map(name => ({ name, model: name, brand: '自定义', type: '自定义', iso: null, cover: null }))];
  const moreBrands = [...new Set(catalog.map(stock => stock.brand))]
    .filter(brand => !brandShortcuts.has(brand)).sort((a, b) => a.localeCompare(b, 'en'));
  const results = filterStocks(catalog, query, category, brandFilter);
  const brands = [...new Set(results.map(stock => stock.brand))].sort((a, b) =>
    (primaryBrandOrder.get(a) ?? 2) - (primaryBrandOrder.get(b) ?? 2) || a.localeCompare(b, 'en'));
  const name = customEntry?.trim() ?? '';
  const matching = findStock(name) ?? catalog.find(stock => stock.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => { list.current?.scrollTo(0, 0); }, [brandFilter, category, query]);

  return <Modal title="选择胶卷型号" onClose={close} layout="stock">
    <div className="stock-toolbar">
      <label className="search stock-search">
        <span className="search-icon" aria-hidden="true" />
        <input type="search" aria-label="搜索胶卷型号" placeholder="输入品牌、型号或 ISO" value={query}
          maxLength={160} autoFocus onChange={event => setQuery(event.target.value)} />
      </label>
      <StockFilters category={category} brand={brandFilter} moreBrands={moreBrands} pickCategory={setCategory} pickBrand={setBrandFilter} />
    </div>
    <div className="stock-list" ref={list} aria-label="胶卷型号">
      {brands.map(brand => {
        const items = results.filter(stock => stock.brand === brand);
        return <section className="stock-group" aria-label={brand} key={brand}>
          <div className="stock-group-header"><h3>{brand}</h3><small>{items.length} 款</small></div>
          <div className="stock-grid">
            {items.map(stock => <button key={stock.name} type="button" className="stock-choice"
              aria-label={`${stock.name} · ${stock.type}${stock.iso ? ` · ISO ${stock.iso}` : ''}`}
              onClick={() => choose(stock.name)}>
              <span className="stock-cover" aria-hidden="true">
                {stock.cover && <img src={stockCoverUrl(stock.cover)} alt="" loading="lazy" decoding="async" />}
              </span>
              <span className="stock-caption">
                <strong>{stock.model}</strong>
                <span className="stock-details"><span>{stock.type}</span>{stock.iso && <span>ISO {stock.iso}</span>}</span>
              </span>
            </button>)}
          </div>
        </section>;
      })}
      {!results.length && <div className="stock-empty">
        <p>没有匹配的型号。</p>
        <button type="button" className="button" onClick={() => {
          setQuery('');
          setCategory('全部');
          setBrandFilter('');
        }}>清空筛选</button>
      </div>}
    </div>
    <footer className="dialog-footer stock-footer">
      {customEntry === null ? <>
        <p className="footer-status">{results.length === catalog.length ? `共 ${catalog.length} 款` : `显示 ${results.length} / ${catalog.length} 款`}</p>
        <button className="button" type="button" onClick={() => setCustomEntry(query.trim())}>
          <span aria-hidden="true">+</span> 添加自定义
        </button>
      </> : <form className="stock-custom" onSubmit={event => {
        event.preventDefault();
        if (name) choose(matching?.name ?? name);
      }}>
        <label className="form-field"><span>自定义型号</span>
          <input value={customEntry} maxLength={160} autoFocus onChange={event => setCustomEntry(event.target.value)} />
        </label>
        <button className="button quiet" type="button" onClick={() => setCustomEntry(null)}>取消</button>
        <button className="button primary" type="submit" disabled={!name}>{matching ? '使用已有型号' : '使用自定义型号'}</button>
      </form>}
    </footer>
  </Modal>;
}

export function RollEditor({ roll, rolls, close, saved, backLabel = '返回档案' }: {
  roll: Roll | null; rolls: Roll[]; close(): void; saved(roll: Roll, startImport: boolean): void; backLabel?: string;
}) {
  const [draft, setDraft] = useState<RollDraft>(() => roll ?? { ...emptyDraft });
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [gearMode, setGearMode] = useState<'camera' | 'lens'>();
  const [cameras, setCameras] = useState<GearCamera[]>([]);
  const [error, setError] = useState('');
  const [favorites, setFavorites] = useState(() => ({
    camera: savedValues('camera'), lab: savedValues('lab'),
  }));
  const page = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const chooser = useRef<HTMLButtonElement>(null);
  const fieldPrefix = useId();
  const camera = cameras.find(item => gearKey(item.name) === gearKey(draft.camera));
  const selectedLens = camera?.lenses.find(item => gearKey(item.name) === gearKey(draft.lens));
  const originalLens = roll && gearKey(roll.camera) === gearKey(draft.camera) && roll.lens === draft.lens;

  useEffect(() => {
    let active = true;
    window.filmstack.listGear().then(items => {
      if (active) setCameras(items);
    }).catch(reason => { if (active) setError(failure(reason)); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    page.current?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  function goTo(index: number) {
    setError('');
    setStep(index);
  }

  function change(key: keyof RollDraft, value: string | boolean) {
    setDraft(previous => ({
      ...previous, [key]: value,
      ...(key === 'format' && typeof value === 'string' ? { sprockets: value.startsWith('135') } : {}),
      ...(key === 'camera' && typeof value === 'string' && gearKey(previous.camera) !== gearKey(value) ? { lens: '' } : {}),
    }));
    setError('');
  }

  function closePicker() {
    fadeDialogClose(() => setPicker(false));
  }

  function selectStock(value: string) {
    fadeDialogClose(() => {
      setDraft(previous => {
        const former = findStock(previous.stock);
        const selected = findStock(value);
        const process = !previous.process || previous.process === former?.process ? selected?.process ?? '' : previous.process;
        return { ...previous, stock: value, process };
      });
      setError('');
      setPicker(false);
    });
  }

  function remember(key: FavoriteKey) {
    const value = draft[key].trim();
    if (!value || favorites[key].includes(value)) return;
    const next = [...favorites[key], value];
    try {
      localStorage.setItem(`filmstack.favorite.${key}`, JSON.stringify(next));
      setFavorites({ ...favorites, [key]: next });
    } catch {
      setError('无法保存常用信息。');
    }
  }

  function field(key: FieldKey, options: { type?: string; placeholder?: string; items?: string[]; full?: boolean } = {}) {
    const id = `${fieldPrefix}-${key}`;
    const favoriteKey = favoriteKeys.find(item => item === key);
    const value = draft[key];
    const remembered = favoriteKey ? favorites[favoriteKey].includes(value.trim()) : false;
    const suggestions = favoriteKey
      ? [...new Set([...favorites[favoriteKey], ...rolls.map(item => item[favoriteKey]).filter(Boolean)])]
      : options.items;

    return <div className={`form-field${options.full ? ' full' : ''}`}>
      <div className="registration-label">
        <label htmlFor={id}>{labels[key]}</label>
        <span className="registration-field-actions">
        {key === 'camera' && <button type="button" className="favorite-action"
          onClick={() => setGearMode('camera')}>从器材库选机身</button>}
        {favoriteKey
          ? <button type="button" className="favorite-action" disabled={!value.trim() || remembered}
            onClick={() => remember(favoriteKey)}>{remembered ? '已设为常用' : '设为常用'}</button>
          : <small>可选</small>}
        </span>
      </div>
      <input id={id} value={value} onChange={event => change(key, event.target.value)}
        type={options.type ?? 'text'} placeholder={options.placeholder} list={suggestions?.length ? id + '-options' : undefined}
        maxLength={160} autoComplete="off" />
      {suggestions && suggestions.length > 0 && <datalist id={id + '-options'}>
        {suggestions.map(item => <option key={item} value={item} />)}
      </datalist>}
    </div>;
  }

  function lensField() {
    if (!camera) return field('lens', { placeholder: '例如 50 mm f/1.4' });
    const id = `${fieldPrefix}-lens`;
    return <div className="form-field">
      <div className="registration-label">
        <label htmlFor={id}>镜头</label>
        <button type="button" className="favorite-action" onClick={() => setGearMode('lens')}>从器材库选镜头</button>
      </div>
      <select id={id} value={selectedLens?.name ?? draft.lens} onChange={event => change('lens', event.target.value)}>
        <option value="">{camera.lenses.length ? '未记录' : '这台相机还没有镜头'}</option>
        {draft.lens && !selectedLens && <option value={draft.lens} disabled>{draft.lens}{originalLens ? '（原记录）' : '（未加入器材库）'}</option>}
        {camera.lenses.map(item => <option key={item.id} value={item.name}>{item.name}</option>)}
      </select>
    </div>;
  }

  function validate() {
    if (!draft.stock.trim()) {
      setStep(0);
      setError('请先选择一个胶卷型号。');
      chooser.current?.focus();
      return false;
    }
    if (draft.shotStart && draft.shotEnd && draft.shotStart > draft.shotEnd) {
      setStep(1);
      setError('拍摄结束日期应晚于或等于开始日期。');
      return false;
    }
    if (camera && draft.lens && !selectedLens && !originalLens) {
      setStep(1);
      setError('请从这台相机的镜头中选择，或将镜头留空。');
      return false;
    }
    return true;
  }

  async function save(startImport: boolean) {
    if (saving || !validate()) return;
    setSaving(true);
    setError('');
    try {
      const record = await window.filmstack.saveRoll(roll?.id ?? null, draft);
      saved(record, startImport);
    } catch (error) {
      setError(failure(error));
      setSaving(false);
    }
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 3) {
      void save(false);
    } else if (validate()) {
      setReached(Math.max(reached, step + 1));
      goTo(step + 1);
    }
  }

  const chosenStock = findStock(draft.stock);
  const displayName = draft.name.trim() || `${draft.stock.trim()} · ${draft.shotStart || draft.shotEnd || '新卷'}`;
  const summary: [string, string][] = [
    ['卷名', displayName], ['画幅', draft.format], ['片边', draft.sprockets ? '显示齿孔' : '普通片边'],
    ['拍摄日期', [draft.shotStart, draft.shotEnd].filter(Boolean).join(' ～ ')],
    ['相机', draft.camera], ['镜头', draft.lens], ['拍摄地点', draft.location],
    ['冲扫工艺', draft.process], ['冲扫店', draft.lab], ['冲扫日期', draft.developedOn],
    ['扫描日期', draft.scannedOn], ['扫描仪', draft.scanner], ['迫冲 / 减冲', draft.pushPull.trim() || '正常冲洗'],
  ];
  if (draft.coordinates) summary.push(['地图坐标', formatCoordinates(draft.coordinates)]);

  return <main ref={page} className="registration" aria-labelledby="registration-title">
    <header className="registration-head">
      <button type="button" className="button quiet registration-back" onClick={close} disabled={saving}>
        <span aria-hidden="true">←</span> {backLabel}
      </button>
      <div>
        <h1 id="registration-title">{roll ? '编辑胶卷档案' : '新建胶卷'}</h1>
        <p>{roll ? roll.name : '记录这一卷的拍摄与冲扫信息，保存后即可导入成片。'}</p>
      </div>
      {roll && <span className="registration-code">{rollNumber(roll.number)}</span>}
    </header>
    <div className="registration-shell">
      <nav className="registration-steps" aria-label="建档步骤">
        {steps.map((item, index) => <button key={item.name} type="button" disabled={saving || index > reached}
          aria-current={step === index ? 'step' : undefined} onClick={() => goTo(index)}>
          <span className="step-number" aria-hidden="true">{index < step ? '✓' : String(index + 1).padStart(2, '0')}</span>
          <span><strong>{item.name}</strong><small>{item.description}</small></span>
        </button>)}
      </nav>
      <form className="registration-form" onSubmit={next}>
        <progress className="registration-progress" value={step + 1} max={steps.length} aria-label="建档进度" />
        <div className="registration-fields">
          <h2 ref={heading} tabIndex={-1}>{steps[step].title}</h2>
          {step === 0 && <>
            <button ref={chooser} className="stock-selection" type="button" onClick={() => setPicker(true)}>
              {chosenStock?.cover
                ? <span className="registration-stock-cover" aria-hidden="true"><img src={stockCoverUrl(chosenStock.cover)} alt="" /></span>
                : <span className="film-mark" aria-hidden="true"><i /><i /></span>}
              <span>
                <strong>{draft.stock || '选择胶卷型号'}</strong>
                <small>{chosenStock ? `${chosenStock.type} · ISO ${chosenStock.iso}`
                  : draft.stock ? '自定义型号' : '从胶卷库选择，或输入自己的型号'}</small>
              </span>
              <span className="stock-change">{draft.stock ? '更换型号' : '选择'} <span aria-hidden="true">›</span></span>
            </button>
            <div className="form-grid">
              <div className="form-field">
                <label htmlFor={fieldPrefix + '-format'}>画幅</label>
                <select id={fieldPrefix + '-format'} value={draft.format} onChange={event => change('format', event.target.value)}>
                  {formats.map(format => <option key={format}>{format}</option>)}
                </select>
              </div>
              {field('name', { placeholder: '留空时按型号和日期命名' })}
              <label className="registration-tip full">
                <input type="checkbox" checked={draft.sprockets} aria-labelledby={fieldPrefix + '-sprockets'}
                  aria-describedby={fieldPrefix + '-sprockets-help'} onChange={event => change('sprockets', event.target.checked)} />
                <span><strong id={fieldPrefix + '-sprockets'}>胶片条版式显示齿孔</strong>
                  <small id={fieldPrefix + '-sprockets-help'}>135 画幅默认开启。其他画幅可按需要打开。</small></span>
              </label>
            </div>
            <div className="registration-id"><span>胶卷编号</span><strong>{roll ? rollNumber(roll.number) : '保存时自动分配'}</strong></div>
          </>}
          {step === 1 && <div className="form-grid">
            {field('shotStart', { type: 'date' })}
            {field('shotEnd', { type: 'date' })}
            {field('camera', { placeholder: '例如 Nikon FM2' })}
            {lensField()}
            <div className="registration-location full">
              {field('location', { placeholder: '输入地点，或使用地图选点' })}
              <button type="button" className="button" onClick={() => setMapOpen(true)}>地图选点</button>
              {draft.coordinates && <div className="registration-location-details">
                <span>{formatCoordinates(draft.coordinates)}</span>
                <button type="button" className="button quiet" onClick={() => setDraft(previous => ({
                  ...previous, coordinates: null,
                  location: previous.coordinates && previous.location === formatCoordinates(previous.coordinates) ? '' : previous.location,
                }))}>移除坐标</button>
              </div>}
            </div>
            <p className="registration-tip full">拍摄日期用于档案排序和索引图，开始与结束日期都可留空。</p>
          </div>}
          {step === 2 && <div className="form-grid">
            {field('lab', { placeholder: '例如 光谱胶片' })}
            {field('process', { placeholder: '例如 C-41', items: processes })}
            {field('developedOn', { type: 'date' })}
            {field('scannedOn', { type: 'date' })}
            {field('scanner', { placeholder: '未记录' })}
            {field('pushPull', { placeholder: '正常冲洗', items: adjustments })}
            <label className="form-field full"><span>备注</span><textarea value={draft.notes} maxLength={2000}
              onChange={event => change('notes', event.target.value)} rows={2} placeholder="记录这卷胶片的其他信息" /></label>
          </div>}
          {step === 3 && <section className="registration-summary" aria-label="胶卷档案预览">
            <div className="summary-stock">
              <div><small>{chosenStock?.type || '自定义胶卷'}</small><h3>{draft.stock}</h3></div>
              {chosenStock && <span>ISO <strong>{chosenStock.iso}</strong></span>}
            </div>
            <dl className="summary-grid">
              {summary.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value.trim() || '未记录'}</dd></div>)}
              <div className="summary-notes"><dt>备注</dt><dd>{draft.notes.trim() || '未记录'}</dd></div>
            </dl>
          </section>}
          {error && <p role="alert" className="error registration-error">{error}</p>}
        </div>
        <footer className="dialog-footer registration-footer">
          {step > 0 && <button type="button" className="button quiet" disabled={saving} onClick={() => goTo(step - 1)}>上一步</button>}
          <div className="spacer" />
          {step === 3 && !roll && <button className="button" type="submit" disabled={saving}>稍后导入</button>}
          {step === 3 && !roll
            ? <button className="button primary" type="button" disabled={saving} onClick={() => void save(true)}>创建胶卷并导入</button>
            : <button className="button primary" type="submit" disabled={saving}>{step === 3 ? '保存档案' : '继续'}</button>}
        </footer>
      </form>
    </div>
    {picker && <StockPicker selected={draft.stock} rolls={rolls} close={closePicker} choose={selectStock} />}
    {gearMode && <GearLibrary mode={gearMode} initialCamera={draft.camera} close={() => fadeDialogClose(() => setGearMode(undefined))}
      cameraUpdated={item => setCameras(previous => [...previous.filter(camera => camera.id !== item.id), item])}
      pick={(camera, lens) => fadeDialogClose(() => {
        setDraft(previous => ({ ...previous, camera: camera.name,
          lens: lens ?? (gearKey(previous.camera) === gearKey(camera.name) ? previous.lens : '') }));
        setGearMode(undefined);
      })} />}
    {mapOpen && <Suspense fallback={<p className="map-loading" role="status">正在打开离线地图…</p>}>
      <LocationPicker initial={draft.coordinates} location={draft.location} close={() => fadeDialogClose(() => setMapOpen(false))}
        choose={(coordinates, location) => fadeDialogClose(() => {
          setDraft(previous => ({ ...previous, coordinates, location }));
          setMapOpen(false);
        })} />
    </Suspense>}
  </main>;
}
