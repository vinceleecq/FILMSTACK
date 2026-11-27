import catalog from './film-stocks.json';

interface StockEntry {
  brand: string;
  model: string;
  iso: number | string | null;
  type: string;
  cover: string | null;
  covers?: string[];
  aliases?: string[];
  description: string;
  edgeText: string;
}

export type FilmStock = StockEntry & { name: string; process: string };

// Keep the existing processing presets for names already used in FILMSTACK.
const processPresets = new Map([
  ['Kodak Gold 200', 'C-41'],
  ['Kodak Portra 160', 'C-41'],
  ['Kodak Portra 400', 'C-41'],
  ['Kodak Ektar 100', 'C-41'],
  ['Kodak Ektachrome E100', 'E-6'],
  ['Kodak Tri-X 400', '黑白'],
  ['Fujifilm C200', 'C-41'],
  ['Fujifilm Provia 100F', 'E-6'],
  ['Foma Retropan 320 soft', '黑白'],
  ['Ilford HP5 Plus 400', '黑白'],
  ['Ilford FP4 Plus 125', '黑白'],
  ['Kodak Vision3 5219', 'ECN-2'],
  ['Lomography LomoChrome Turquoise', 'C-41'],
  ['Lomography Redscale XR 120', 'C-41'],
  ['Rollei Retro 400S', '黑白'],
]);

const entries: StockEntry[] = catalog;
export const stocks: FilmStock[] = entries.map(entry => {
  const name = `${entry.brand} ${entry.model}`;
  return { ...entry, name, process: processPresets.get(name) ?? '' };
});

export const filmCategories = ['全部', '彩色负片', '彩色反转', '黑白', '其他'] as const;
export type FilmCategory = (typeof filmCategories)[number];
export const brandShortcuts = new Map([['Kodak', '柯达'], ['Fujifilm', '富士']]);

export function stockCategory(type?: string): Exclude<FilmCategory, '全部'> {
  return type === '彩色负片' || type === '彩色反转' || type === '黑白' ? type : '其他';
}

export const stockKey = (name: string) => name.trim().normalize('NFKC').toLocaleLowerCase();

export function filterStocks<T extends Pick<FilmStock, 'name' | 'brand' | 'type' | 'iso' | 'aliases'>>(
  catalog: T[], query: string, category: FilmCategory, brand?: string,
) {
  const terms = stockKey(query).split(/\s+/).filter(Boolean);
  return catalog.filter(stock => {
    if ((brand && brand !== stock.brand) || (category !== '全部' && category !== stockCategory(stock.type))) return false;
    const alias = brandShortcuts.get(stock.brand) ?? '';
    const searchable = stockKey(`${stock.name} ${stock.aliases?.join(' ') ?? ''} ${alias} ${stock.type}${stock.iso ? ` ISO ${stock.iso}` : ''}`);
    return terms.every(term => searchable.includes(term));
  });
}

const byName = new Map<string, FilmStock>();
for (const stock of stocks) {
  byName.set(stockKey(stock.name), stock);
  for (const alias of stock.aliases ?? []) byName.set(stockKey(alias), stock);
}

export function findStock(name: string) {
  return byName.get(stockKey(name));
}

export function stockCoverUrl(filename: string) {
  return import.meta.env.BASE_URL + 'stock-covers/' + filename;
}
