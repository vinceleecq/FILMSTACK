import { useEffect, useRef, useState } from 'react';
import { maxPhotoNoteLength, type Photo } from '../shared/library';
import { failure, Modal } from './components';

export function PhotoNoteDialog({ photo, close, save }: {
  photo: Photo;
  close(): void;
  save(photo: Photo, note: string): Promise<void>;
}) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(photo.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = draft.trim() !== photo.note;

  useEffect(() => { editor.current?.focus(); }, []);

  async function submit() {
    if (busy || !changed) return;
    setBusy(true);
    setError('');
    try {
      await save(photo, draft);
      close();
    } catch (reason) {
      setError(failure(reason));
      setBusy(false);
    }
  }

  return <Modal title="照片备注" subtitle={photo.filename} onClose={close} busy={busy} layout="photo-note">
    <form onSubmit={event => { event.preventDefault(); void submit(); }}>
      <div className="form-body">
        <label className="form-field">
          <span>备注</span>
          <textarea ref={editor} value={draft} rows={5} maxLength={maxPhotoNoteLength} readOnly={busy}
            onChange={event => { setDraft(event.target.value); setError(''); }} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <footer className="dialog-footer">
        <button className="button" type="button" onClick={close} disabled={busy}>取消</button>
        <button className="button primary" type="submit" disabled={busy || !changed}>{busy ? '正在保存…' : '保存备注'}</button>
      </footer>
    </form>
  </Modal>;
}
