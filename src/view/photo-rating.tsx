import { isPhotoRating, type Photo, type PhotoRating } from '../shared/library';

const stars = [1, 2, 3, 4, 5] as const;
export type RatingFilter = 'all' | PhotoRating;
export type PhotoFrame = { photo: Photo; number: number };

export function matchesRating(photo: Photo, filter: RatingFilter) {
  if (filter === 'all') return true;
  return filter === 0 ? photo.rating === 0 : photo.rating >= filter;
}

export function ratingShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
    (event.target instanceof HTMLElement && event.target.closest('input, select, textarea, [contenteditable]'))) return;
  const digit = /^[0-5]$/.test(event.key)
    ? event.key
    : event.shiftKey ? /^(?:Digit|Numpad)([0-5])$/.exec(event.code)?.[1] : undefined;
  if (digit === undefined) return;
  const rating = Number(digit);
  return isPhotoRating(rating) ? rating : undefined;
}

export function ratingLabel(photo: Photo) {
  return photo.rating ? `${photo.rating} 星` : '未评分';
}

export function RatingBadge({ rating }: { rating: PhotoRating }) {
  return rating > 0 && <span className="photo-rating-badge" data-rating={rating} aria-hidden="true">{'★'.repeat(rating)}</span>;
}

export function RatingControl({ photo, rate }: { photo: Photo; rate(rating: PhotoRating): void }) {
  return <div className="photo-rating-control" role="group" aria-label={`照片星级评分，当前${ratingLabel(photo)}`}>
    {stars.map(value => <button type="button" key={value} aria-label={`评为 ${value} 星`}
      aria-pressed={photo.rating === value} data-filled={photo.rating >= value}
      title={`评为 ${value} 星（${value}）`} onClick={() => rate(value)}>
      <span aria-hidden="true">{photo.rating >= value ? '★' : '☆'}</span>
    </button>)}
    <button className="photo-rating-clear" type="button" aria-label="清除评分" title="清除评分（0）"
      disabled={!photo.rating} onClick={() => rate(0)}>×</button>
  </div>;
}

export function RatingFilterControl({ filter, change }: { filter: RatingFilter; change(filter: RatingFilter): void }) {
  return <select className="button photo-rating-filter" aria-label="筛选照片星级" value={filter} data-filter={filter}
    onChange={event => {
      const value = event.target.value;
      if (value === 'all') change(value);
      else {
        const rating = Number(value);
        if (isPhotoRating(rating)) change(rating);
      }
    }}>
    <option value="all">全部星级</option>
    <option value={0}>未评分</option>
    {stars.map(value => <option key={value} value={value}>
      {value === 5 ? '★★★★★' : `${'★'.repeat(value)} 及以上`}
    </option>)}
  </select>;
}
