import { useEffect, useRef, useState } from 'react';
import type { ImportProgress, ImportReport, Roll } from '../shared/library';
import { failure, rollNumber, type ImportSelection } from './components';

const stages: Record<ImportProgress['stage'], string> = {
  checking: '检查文件',
  copying: '复制原片',
  thumbnail: '生成缩略图',
  processed: '处理完成',
};

interface ImportPageProps {
  roll: Roll;
  selection: ImportSelection;
  finish(destination: 'roll' | 'import' | 'archive'): void;
}

export function ImportPage({ roll, selection, finish }: ImportPageProps) {
  const [progress, setProgress] = useState<ImportProgress>();
  const [report, setReport] = useState<ImportReport>();
  const [error, setError] = useState('');
  const [stopError, setStopError] = useState('');
  const [stopping, setStopping] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const done = Boolean(report || error);

  useEffect(() => {
    const api = window.filmstack;
    let mounted = true;
    const stopListening = api.onImportProgress(event => {
      if (event.manifest === selection.manifest) setProgress(event);
    });
    api.importPhotos(roll.id, selection.manifest, selection.groups, selection.mode).then(result => {
      if (mounted) setReport(result);
    }).catch(reason => {
      if (mounted) setError(failure(reason));
    });
    return () => {
      mounted = false;
      stopListening();
    };
  }, [roll.id, selection]);

  useEffect(() => { heading.current?.focus(); }, [done]);

  async function stop() {
    setStopping(true);
    setStopError('');
    try {
      await window.filmstack.stopImport(selection.manifest);
    } catch (reason) {
      setStopping(false);
      setStopError(failure(reason));
    }
  }

  const total = progress?.total ?? selection.count;
  const added = progress?.added ?? 0;
  const duplicates = progress?.duplicates ?? 0;
  const failed = progress?.failed ?? 0;
  const processed = added + duplicates + failed;
  const unprocessed = report ? report.total - report.added - report.duplicates - report.failures.length : 0;
  const status = report?.stopped ? '导入已停止' : error ? '导入遇到问题' : '导入完成';
  const stats: Array<[string, number]> = report
    ? [['已导入', report.added], ['重复跳过', report.duplicates], ['失败', report.failures.length], ['卷内总数', report.rollCount]]
    : [['已导入', added], ['重复跳过', duplicates], ['失败', failed]];

  return <main className="ingest-page" aria-labelledby="ingest-title">
    <div className="ingest-context">
      <span>导入成片</span>
      <div><span>{rollNumber(roll.number)}</span><strong>{roll.name}</strong></div>
    </div>
    <section className={done ? 'ingest-card ingest-result' : 'ingest-card'} key={done ? 'result' : 'progress'}>
      <div className="ingest-card-header">
        <div>
          <h1 id="ingest-title" ref={heading} tabIndex={-1}>{done ? status : '正在导入这一卷'}</h1>
          {report ? <p>已导入 {report.added} 张 · {roll.name}</p> : !error &&
            <p>{selection.mode === 'copy' ? '复制原片并生成本地缩略图' : '引用原片并生成本地缩略图'}</p>}
        </div>
        {report && <span className={report.stopped || report.failures.length ? 'ingest-status ingest-attention' : 'ingest-status'}
          aria-hidden="true">{report.stopped || report.failures.length ? '!' : '✓'}</span>}
      </div>
      {!done && <>
        <div className="ingest-meter">
          <div className="ingest-meter-label">
            <div><strong>{processed}</strong><span> / {total} 张</span></div>
            <strong>{Math.floor(processed * 100 / total)}%</strong>
          </div>
          <progress className="ingest-progress" aria-label="照片导入进度" aria-valuetext={`已处理 ${processed} 张，共 ${total} 张`}
            value={processed} max={total} />
          <p className="ingest-current" role="status">
            <span>{stopping ? '处理完当前文件后停止' : progress ? stages[progress.stage] : '准备导入'}</span>
            {progress && <strong title={progress.filename}>{progress.filename}</strong>}
          </p>
        </div>
      </>}
      {!error && <dl className="ingest-stats">
        {stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>}
      {report && <>
        {report.stopped && <p className="ingest-detail">还有 {unprocessed} 张未处理。已导入的照片已保存。</p>}
        {(report.duplicates > 0 || report.failures.length > 0) &&
          <p className="ingest-detail">跳过 {report.duplicates} 张重复照片，{report.failures.length} 张导入失败。</p>}
        {report.failures.length > 0 && <details className="ingest-failures">
          <summary>查看失败文件</summary>
          <ul>{report.failures.map((item, index) => <li key={index}>{item.filename} · {item.reason}</li>)}</ul>
        </details>}
      </>}
      {(error || (!done && stopError)) && <p role="alert" className="ingest-detail error">{error || stopError}</p>}
      <div className="ingest-actions">
        {done ? <>
          {report && <button type="button" className="button primary" onClick={() => finish('roll')}>查看胶卷 <span aria-hidden="true">→</span></button>}
          <button type="button" className={report ? 'button' : 'button primary'} onClick={() => finish('import')}>
            {report ? '继续导入' : '重新选择来源'}
          </button>
          <button type="button" className="button quiet" onClick={() => finish('archive')}>返回档案</button>
        </> : <button type="button" className="button quiet ingest-stop" disabled={stopping} onClick={() => void stop()}>
          {stopping ? '正在停止…' : '停止导入'}
        </button>}
      </div>
    </section>
  </main>;
}
