import { useEffect, useRef, useState } from 'react';
import { filterStocks, stockCoverUrl, stocks, type FilmCategory, type FilmStock } from './film-stocks';
import { Modal } from './components';
import { FilmTypeFilters } from './stock-filters';
import { fadeDialogClose } from './view-motion';
import './film-library.css';

const catalog = [...stocks].sort((a, b) => a.brand.localeCompare(b.brand, 'en') ||
  a.model.localeCompare(b.model, 'en', { numeric: true }));

function FilmCover({ file, alt = '', eager = false }: { file: string | null; alt?: string; eager?: boolean }) {
  return <span className="film-library-cover">
    {file ? <img src={stockCoverUrl(file)} alt={alt} draggable={false} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      : <><span className="film-mark" aria-hidden="true"><i /><i /></span><span>暂无封面</span></>}
  </span>;
}

function FilmStockDetail({ stock, close }: { stock: FilmStock; close(): void }) {
  const [coverIndex, setCoverIndex] = useState(0);
  const cover = stock.covers?.[coverIndex] ?? stock.cover;

  return <Modal title={stock.name} onClose={close} wide>
    <div className="form-body film-stock-detail">
      <div className="film-stock-art">
        <FilmCover file={cover} alt={`${stock.name} · 封面 ${coverIndex + 1}`} eager />
        {stock.covers && <div className="stock-filters film-stock-covers" role="group" aria-label="选择封面">
          {stock.covers.map((file, index) => <button className="button" type="button" key={file}
            aria-pressed={index === coverIndex} onClick={() => setCoverIndex(index)}>封面 {index + 1}</button>)}
        </div>}
      </div>
      <section className="film-stock-facts" aria-label="胶卷资料">
        <dl>
          <div><dt>类型</dt><dd>{stock.type}</dd></div>
          {stock.iso !== null && <div><dt>ISO</dt><dd>{stock.iso}</dd></div>}
          {stock.edgeText && <div className="film-stock-edge"><dt>片边文字</dt><dd>{stock.edgeText}</dd></div>}
        </dl>
        {stock.description && <p>{stock.description}</p>}
      </section>
    </div>
  </Modal>;
}

export function FilmLibrary({ close }: { close(): void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<FilmCategory>('全部');
  const [detail, setDetail] = useState<FilmStock>();
  const page = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const results = filterStocks(catalog, query, category);
  const brands = new Set(results.map(stock => stock.brand)).size;

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { page.current?.scrollTo(0, 0); }, [query, category]);

  return <main className="film-library" ref={page} aria-labelledby="film-library-title">
    <div className="film-library-content">
      <header className="film-library-heading">
        <div>
          <h1 id="film-library-title" ref={heading} tabIndex={-1}>胶卷库</h1>
          <p role="status">{results.length} 款胶卷 · {brands} 个品牌</p>
        </div>
        <button className="button" type="button" onClick={close}><span aria-hidden="true">←</span> 返回档案</button>
      </header>
      <div className="film-library-controls">
        <label className="search">
          <span className="search-icon" aria-hidden="true" />
          <input type="search" aria-label="搜索胶卷库" placeholder="搜索品牌、型号、ISO 或类型"
            value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <FilmTypeFilters category={category} pickCategory={setCategory} />
      </div>
      {results.length ? <ul className="film-library-grid" aria-label="胶卷型号">
        {results.map(stock => <li className="film-library-card" key={stock.name}>
          <button className="film-library-card-button" type="button" aria-label={stock.name} aria-haspopup="dialog"
            onClick={() => setDetail(stock)}>
            <FilmCover file={stock.cover} />
            <span className="film-library-caption">
              <span>{stock.brand}</span>
              <strong>{stock.model}</strong>
              <span>{[stock.iso !== null && `ISO ${stock.iso}`, stock.type].filter(Boolean).join(' · ')}</span>
            </span>
          </button>
        </li>)}
      </ul> : <div className="film-library-empty">
        <h2>没有匹配的胶卷型号</h2>
        <button className="button" type="button" onClick={() => { setQuery(''); setCategory('全部'); }}>清空筛选</button>
      </div>}
    </div>
    {detail && <FilmStockDetail stock={detail} close={() => fadeDialogClose(() => setDetail(undefined))} />}
  </main>;
}
