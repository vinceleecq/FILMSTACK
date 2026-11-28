import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { formatCoordinates, type ImportMode, type Manifest, type Roll } from '../shared/library';

export function failure(error: unknown) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : '操作失败，请重试。';
}

export function rollNumber(number: number) {
  return `FS-${String(number).padStart(4, '0')}`;
}

export function thumbUrl(id: string) {
  return `filmstack-photo://thumbnail/${id}`;
}

export function Thumbnail({ id, alt = '', fallback = null, eager = false }: { id?: string | null; alt?: string; fallback?: ReactNode; eager?: boolean }) {
  const [broken, setBroken] = useState<string>();
  if (!id || broken === id) return fallback;
  return <img src={thumbUrl(id)} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false}
    onError={() => setBroken(id)} />;
}

export function RollLocation({ roll, onOpen }: { roll: Roll; onOpen(): void }) {
  const point = roll.coordinates && formatCoordinates(roll.coordinates);
  const label = roll.location || point || '—';
  return <>
    {label}
    {point && point !== label && <small className="roll-coordinates">{point}</small>}
    <button className="roll-map-link" type="button" onClick={onOpen}>
      {point ? '在地图查看' : '补选城市'}
    </button>
  </>;
}

export function Modal({ title, subtitle, headerAccessory, children, onClose, busy, wide, layout }: {
  title: string; subtitle?: string; children: ReactNode; onClose(): void; busy?: boolean; wide?: boolean;
  headerAccessory?: ReactNode;
  layout?: 'import' | 'index' | 'stock' | 'map' | 'archive-filter' | 'roll-removal' | 'gear' | 'settings' | 'photo-note';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} className={['dialog', wide && 'dialog-wide', layout && `dialog-${layout}`].filter(Boolean).join(' ')} aria-labelledby={heading}
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <header className="dialog-header">
        <div><h2 id={heading}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        {headerAccessory}
        <button className="close-button" aria-label="关闭" type="button" disabled={busy} onClick={onClose}>×</button>
      </header>
      {children}
    </dialog>
  );
}

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export interface ImportSelection {
  manifest: string;
  groups: string[];
  mode: ImportMode;
  count: number;
}

export function ImportDialog({ roll, defaultMode, close, start }: {
  roll: Roll; defaultMode: ImportMode; close(): void; start(selection: ImportSelection): void;
}) {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState(defaultMode);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const groups = manifest?.groups.filter(group => selected.includes(group.id)) ?? [];
  const count = groups.reduce((total, group) => total + group.count, 0);
  const bytes = groups.reduce((total, group) => total + group.bytes, 0);

  async function selectSource(kind: 'files' | 'folder') {
    setScanning(true);
    setError('');
    try {
      const result = await window.filmstack.selectSource(kind);
      if (result) {
        setManifest(result);
        setSelected(result.groups.length === 1 ? [result.groups[0].id] : []);
      }
    } catch (error) {
      setError(failure(error));
    } finally {
      setScanning(false);
    }
  }

  return <Modal title="导入成片" subtitle={roll.name} onClose={close} busy={scanning} layout="import" wide>
    <div className="form-body import-body">
        <div className="import-layout">
        <section className="import-source" aria-label="导入来源">
        <h3 className="form-heading">照片来源</h3>
        <div className="source-actions">
          <button className="button" disabled={scanning} onClick={() => void selectSource('folder')}>选择文件夹</button>
          <button className="button" disabled={scanning} onClick={() => void selectSource('files')}>选择照片</button>
        </div>
        {!manifest && <p className="hint">支持 JPEG、PNG、TIFF、WebP 和 AVIF。选择文件夹后可勾选要导入的子目录。</p>}
        {manifest && <section className="manifest">
          <div className="manifest-title"><strong>{manifest.label}</strong>
            <button className="button quiet" disabled={scanning || !manifest.groups.length}
              onClick={() => setSelected(selected.length === manifest.groups.length ? [] : manifest.groups.map(group => group.id))}>
              {selected.length === manifest.groups.length && selected.length ? '清空选择' : '全选'}
            </button>
          </div>
          {!manifest.groups.length && <p className="hint">找不到支持的照片。请选择其他文件夹。</p>}
          {manifest.groups.map(group => <label className="manifest-row" key={group.id}>
            <input type="checkbox" checked={selected.includes(group.id)} disabled={scanning}
              onChange={event => setSelected(event.target.checked ? [...selected, group.id] : selected.filter(id => id !== group.id))} />
            <span>{group.label}</span><small>{group.count} 张 · {fileSize(group.bytes)}</small>
          </label>)}
          {manifest.skipped > 0 && <p className="hint">{manifest.skipped} 项格式不支持或无法读取。</p>}
        </section>}
        <fieldset className="mode-options" disabled={scanning}>
          <legend>存储方式</legend>
          <label><input type="radio" name="store" value="copy" checked={mode === 'copy'} onChange={() => setMode('copy')} />
            <span><strong>复制到资料库</strong><small>保存原片副本，来源文件保留原位。</small></span>
          </label>
          <label><input type="radio" name="store" value="reference" checked={mode === 'reference'} onChange={() => setMode('reference')} />
            <span><strong>引用原片</strong><small>记录来源位置，仅在资料库保存缩略图。</small></span>
          </label>
        </fieldset>
        </section>
        <aside className="import-summary" aria-label="导入清单">
          <h3>导入清单</h3>
          <p>{manifest?.label ?? '等待选择来源'}</p>
          <dl>
            <div><dt>文件夹</dt><dd>{groups.length}</dd></div>
            <div><dt>存储方式</dt><dd>{mode === 'copy' ? '复制' : '引用'}</dd></div>
          </dl>
          <strong>已选 {count} 张 · {fileSize(bytes)}</strong>
        </aside>
        </div>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
    <footer className="dialog-footer">
      <span className="footer-status" role="status">{scanning ? '正在扫描来源…' : ''}</span>
      <button className="button primary" disabled={!count || scanning} onClick={() => {
        if (manifest && count) start({ manifest: manifest.id, groups: selected, mode, count });
      }}>开始导入</button>
    </footer>
  </Modal>;
}
