import catalog from './film-stocks.json';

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
  ['Ilford HP5 Plus 400', '黑白'],
  ['Ilford FP4 Plus 125', '黑白'],
  ['Kodak Vision3 500T 5219', 'ECN-2'],
]);

export const stocks = catalog.map(entry => {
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
const byName = new Map(stocks.map(stock => [stockKey(stock.name), stock]));

export function findStock(name: string) {
  return byName.get(stockKey(name));
}

export function stockCoverUrl(filename: string) {
  return import.meta.env.BASE_URL + 'stock-covers/' + filename;
}
