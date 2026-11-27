import type { Roll } from '../shared/library';
import { gearKey } from '../shared/gear';
import { Modal, rollNumber } from './components';
import { brandShortcuts, findStock, stockCategory, stockKey, type FilmCategory } from './film-stocks';
import { StockFilters } from './stock-filters';

export const sortLabels = {
  created: '创建时间',
  shot: '拍摄日期',
  name: '卷名',
  stock: '胶片型号',
  count: '成片数量',
} as const;
export type SortField = keyof typeof sortLabels;

export interface ArchiveFilters {
  brand: string;
  category: FilmCategory;
  model: string;
  camera: string;
  lens: string;
}

export const emptyArchiveFilters: ArchiveFilters = { brand: '', category: '全部', model: '', camera: '', lens: '' };
const names = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function archiveFilterCount(filters: ArchiveFilters) {
  return [filters.brand, filters.category !== '全部', filters.model, filters.camera, filters.lens].filter(Boolean).length;
}

function shotDate(roll: Roll) {
  return roll.shotStart || roll.shotEnd;
}

export function rowDate(roll: Roll, sort: SortField) {
  return (sort === 'shot' ? shotDate(roll) : roll.createdAt).slice(0, 10);
}

function compareRolls(first: Roll, second: Roll, sort: SortField, ascending: boolean) {
  let difference: number;
  if (sort === 'shot') {
    const a = shotDate(first);
    const b = shotDate(second);
    if (Boolean(a) !== Boolean(b)) return a ? -1 : 1;
    difference = a.localeCompare(b);
  } else if (sort === 'created') {
    difference = first.createdAt.localeCompare(second.createdAt);
  } else if (sort === 'count') {
    difference = first.count - second.count;
  } else {
    difference = names.compare(first[sort], second[sort]);
  }
  const order = difference || first.number - second.number;
  return ascending ? order : -order;
}

export function filteredRolls(rolls: Roll[], search: string, filters: ArchiveFilters, sort: SortField, ascending: boolean) {
  const terms = search.split(/\s+/).filter(Boolean);
  return rolls.filter(roll => {
    const film = findStock(roll.stock);
    const brand = film?.brand ?? '自定义';
    const category = stockCategory(film?.type);
    if (filters.brand && filters.brand !== brand ||
        filters.category !== '全部' && filters.category !== category ||
        filters.model && filters.model !== stockKey(roll.stock) ||
        filters.camera && filters.camera !== gearKey(roll.camera) ||
        filters.lens && filters.lens !== gearKey(roll.lens)) return false;
    if (!terms.length) return true;
    const fields = [roll.name, roll.stock, roll.camera, roll.location, roll.lens, rollNumber(roll.number),
      brand, brandShortcuts.get(brand) ?? '', category, film?.iso ? `ISO ${film.iso}` : ''].map(stockKey);
    return terms.every(term => fields.some(field => field.includes(term)));
  }).sort((a, b) => compareRolls(a, b, sort, ascending));
}

interface ControlsProps {
  sort: SortField;
  ascending: boolean;
  activeFilters: number;
  setSort(field: SortField): void;
  reverse(): void;
  openFilters(): void;
}

export function ArchiveControls({ sort, ascending, activeFilters, setSort, reverse, openFilters }: ControlsProps) {
  const direction = ascending ? '当前升序，切换为降序' : '当前降序，切换为升序';
  return <div className="archive-controls" role="group" aria-label="胶卷排序和筛选">
    <select className="button archive-sort" aria-label="排序依据" value={sort} onChange={event => setSort(event.target.value as SortField)}>
      {Object.entries(sortLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <button type="button" className="button icon-button archive-sort-direction" aria-label={direction} title={direction}
      onClick={reverse}>{ascending ? '↑' : '↓'}</button>
    <button type="button" className="button archive-filter-toggle" aria-label="筛选胶卷" aria-haspopup="dialog"
      data-active={activeFilters > 0} onClick={openFilters}>
      筛选{!!activeFilters && <span aria-hidden="true">{activeFilters}</span>}
    </button>
  </div>;
}

interface FiltersProps {
  rolls: Roll[];
  count: number;
  filters: ArchiveFilters;
  change(filters: ArchiveFilters): void;
  close(): void;
}

export function ArchiveFilterDialog({ rolls, count, filters, change, close }: FiltersProps) {
  const models = new Map(rolls.map(roll => [stockKey(roll.stock), roll.stock]));
  const moreBrands = [...new Set([...models.values()].map(model => findStock(model)?.brand ?? '自定义'))]
    .filter(brand => !brandShortcuts.has(brand)).sort((a, b) => a.localeCompare(b, 'en'));
  const choices = [...models].sort((a, b) => names.compare(a[1], b[1]));
  const active = archiveFilterCount(filters) > 0;
  const gearChoices = (key: 'camera' | 'lens') => [...new Map(rolls
    .map(roll => [gearKey(roll[key]), roll[key]] as const).filter(([name]) => name)).entries()]
    .sort((a, b) => names.compare(a[1], b[1]));

  return <Modal title="筛选胶卷" onClose={close} layout="archive-filter">
    <div className="archive-filter-body">
      <StockFilters category={filters.category} brand={filters.brand} moreBrands={moreBrands}
        pickCategory={category => change({ ...filters, category })}
        pickBrand={brand => change({ ...filters, brand })} />
      <label className="form-field">
        <span>胶片型号</span>
        <select value={filters.model} onChange={event => change({ ...filters, model: event.target.value })}>
          <option value="">全部型号</option>
          {choices.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </label>
      <div className="archive-gear-filters">
        <label className="form-field"><span>相机机身</span>
          <select value={filters.camera} onChange={event => change({ ...filters, camera: event.target.value })}>
            <option value="">全部机身</option>
            {gearChoices('camera').map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
        </label>
        <label className="form-field"><span>镜头</span>
          <select value={filters.lens} onChange={event => change({ ...filters, lens: event.target.value })}>
            <option value="">全部镜头</option>
            {gearChoices('lens').map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
        </label>
      </div>
    </div>
    <footer className="dialog-footer">
      <p className="footer-status" role="status">{count} / {rolls.length} 卷</p>
      <button className="button quiet" type="button" disabled={!active} onClick={() => change(emptyArchiveFilters)}>清空筛选</button>
      <button className="button primary" type="button" onClick={close}>完成</button>
    </footer>
  </Modal>;
}
