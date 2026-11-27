import { brandShortcuts, filmCategories, type FilmCategory } from './film-stocks';

interface FilmTypeFiltersProps {
  category: FilmCategory;
  pickCategory(category: FilmCategory): void;
}

interface StockFiltersProps extends FilmTypeFiltersProps {
  brand: string;
  moreBrands: string[];
  pickBrand(brand: string): void;
}

export function FilmTypeFilters({ category, pickCategory }: FilmTypeFiltersProps) {
  return <div className="stock-filters" role="group" aria-label="胶卷类型">
    {filmCategories.map(type => <button key={type} type="button" className="button"
      aria-pressed={type === category} onClick={() => pickCategory(type)}>{type}</button>)}
  </div>;
}

export function StockFilters({ category, brand, moreBrands, pickCategory, pickBrand }: StockFiltersProps) {
  const moreSelection = brand && !brandShortcuts.has(brand) ? brand : '';
  return <>
    <FilmTypeFilters category={category} pickCategory={pickCategory} />
    <div className="stock-filters stock-brand-filters" role="group" aria-label="按品牌筛选">
      <span className="stock-filter-label" aria-hidden="true">品牌</span>
      <button type="button" className="button" aria-pressed={!brand} onClick={() => pickBrand('')}>全部品牌</button>
      {[...brandShortcuts].map(([key, label]) => <button key={key} type="button" className="button"
        aria-pressed={brand === key} onClick={() => pickBrand(key)}>{label}</button>)}
      <select className="button stock-more-brands" aria-label="更多品牌" data-active={Boolean(moreSelection)} value={moreSelection}
        disabled={!moreBrands.length} onChange={event => pickBrand(event.target.value)}>
        <option value="" disabled>更多品牌</option>
        {moreBrands.map(item => <option key={item} value={item}>{item}</option>)}
      </select>
    </div>
  </>;
}
