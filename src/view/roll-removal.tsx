import { useEffect, useState } from 'react';
import type { DeletedRoll, Roll } from '../shared/library';
import { failure, Modal, rollNumber } from './components';

export function DeleteRollDialog({ roll, close, deleted }: { roll: Roll; close(): void; deleted(): void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await window.filmstack.deleteRoll(roll.id);
      deleted();
    } catch (reason) {
      setError(failure(reason));
      setBusy(false);
    }
  }

  return <Modal title="删除胶卷" subtitle={roll.name} onClose={close} busy={busy} layout="roll-removal">
    <div className="form-body roll-removal-body">
      <p>{rollNumber(roll.number)} · {roll.count} 张成片</p>
      <p>这卷档案将移入「最近删除」，胶卷资料和照片会保留，以便恢复。引用的原片仍在来源文件夹。</p>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    <footer className="dialog-footer">
      <button type="button" className="button" onClick={close} disabled={busy}>取消</button>
      <button type="button" className="button danger-primary" onClick={() => void confirm()} disabled={busy}>
        {busy ? '正在删除…' : '确认删除'}
      </button>
    </footer>
  </Modal>;
}

export function RecentlyDeletedDialog({ close, restored }: { close(): void; restored(roll: Roll): void }) {
  const [rolls, setRolls] = useState<DeletedRoll[]>();
  const [restoring, setRestoring] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    window.filmstack.listDeletedRolls().then(result => {
      if (mounted) setRolls(result);
    }).catch(reason => {
      if (mounted) setError(failure(reason));
    });
    return () => { mounted = false; };
  }, []);

  async function restore(id: string) {
    setRestoring(id);
    setError('');
    try {
      const roll = await window.filmstack.restoreRoll(id);
      setRolls(previous => previous?.filter(item => item.id !== id));
      restored(roll);
    } catch (reason) {
      setError(failure(reason));
    } finally {
      setRestoring('');
    }
  }

  return <Modal title="最近删除" onClose={close} busy={Boolean(restoring)} layout="roll-removal">
    <div className="form-body roll-removal-body">
      {rolls?.length ? <ul className="deleted-roll-list">
        {rolls.map(roll => <li key={roll.id}>
          <div>
            <strong>{roll.name}</strong>
            <small>{rollNumber(roll.number)} · {roll.count} 张成片 · {new Date(roll.deletedAt).toLocaleDateString('zh-CN')}</small>
          </div>
          <button type="button" className="button" disabled={Boolean(restoring)} aria-label={`恢复 ${roll.name}`}
            onClick={() => void restore(roll.id)}>{restoring === roll.id ? '正在恢复…' : '恢复'}</button>
        </li>)}
      </ul> : !error && <p className="hint" role="status">{rolls ? '暂无已删除的胶卷。' : '正在读取最近删除…'}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    <footer className="dialog-footer">
      <button type="button" className="button" onClick={close} disabled={Boolean(restoring)}>完成</button>
    </footer>
  </Modal>;
}
