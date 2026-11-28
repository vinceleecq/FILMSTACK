import { useState, type ReactNode } from 'react';
import { productIcon, productName } from '../shared/branding';
import { defaultPreferences, maxFiveStarLimits, maxWindowTransparency, type Preferences, type SettingsInfo } from '../shared/preferences';
import { failure, Modal } from './components';
import './settings.css';

const groups = [
  { id: 'general', label: '常规', icon: '☷' },
  { id: 'storage', label: '导入与存储', icon: '↓' },
  { id: 'viewer', label: '看图', icon: '▣' },
  { id: 'rating', label: '大师模式', icon: '☆' },
  { id: 'about', label: '关于', icon: 'ⓘ' },
] as const;

interface SettingsProps {
  info?: SettingsInfo;
  draft?: Preferences;
  setDraft(draft: Preferences): void;
  loadError: string;
  retry(): void;
  close(): void;
  saved(info: SettingsInfo): void;
}

function SettingRow({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return <label className="setting-row">
    <span><strong>{title}</strong><small>{hint}</small></span>
    {children}
  </label>;
}

export function SettingsDialog({ info, draft, setDraft, loadError, retry, close, saved }: SettingsProps) {
  const [group, setGroup] = useState<(typeof groups)[number]['id']>('general');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const preferences = draft ?? info?.preferences;

  function change<Key extends keyof Preferences>(key: Key, value: Preferences[Key]) {
    if (preferences) setDraft({ ...preferences, [key]: value });
  }

  async function save() {
    if (!info || !draft || busy) return;
    setBusy(true);
    setError('');
    try {
      saved({ ...info, preferences: await window.filmstack.saveSettings(draft) });
    } catch (reason) {
      setError(failure(reason));
      setBusy(false);
    }
  }

  async function openDirectory() {
    setError('');
    try {
      await window.filmstack.openLibrary();
    } catch (reason) {
      setError(failure(reason));
    }
  }

  return <Modal title="设置" layout="settings" onClose={close} busy={busy}>
    <div className="settings-layout">
      <nav className="settings-navigation" aria-label="设置分组">
        {groups.map(item => <button type="button" key={item.id} aria-pressed={group === item.id}
          onClick={() => setGroup(item.id)}>
          <span className="settings-group-icon" aria-hidden="true">{item.icon}</span>{item.label}
        </button>)}
      </nav>
      <section className="settings-content" aria-label={groups.find(item => item.id === group)?.label}>
        {info && preferences ? <fieldset className="settings-fields" disabled={busy}>
          {group === 'general' && <>
            <h3>常规</h3>
            <SettingRow title="启动视图" hint={`下次打开 ${productName} 时显示的档案页面。`}>
              <select aria-label="启动视图" value={preferences.startupView}
                onChange={event => change('startupView', event.target.value as Preferences['startupView'])}>
                <option value="workbench">工作台</option>
                <option value="wall">胶片墙</option>
                <option value="map">地图</option>
              </select>
            </SettingRow>
            <SettingRow title="背景透明度" hint="调节窗口聚焦时工作区背后磨砂底色的透明度。">
              <span className="setting-slider">
                <input type="range" aria-label="背景透明度" aria-valuetext={`${preferences.windowTransparency}%`}
                  min={0} max={maxWindowTransparency} value={preferences.windowTransparency}
                  onChange={event => change('windowTransparency', event.target.valueAsNumber)} />
                <span aria-hidden="true">{preferences.windowTransparency}%</span>
              </span>
            </SettingRow>
            <SettingRow title="减少界面动效" hint="关闭页面、弹窗和悬停的过渡动画。也遵循系统设置。">
              <input aria-label="减少界面动效" type="checkbox" role="switch" checked={preferences.reduceMotion}
                onChange={event => change('reduceMotion', event.target.checked)} />
            </SettingRow>
          </>}
          {group === 'storage' && <>
            <h3>导入与存储</h3>
            <SettingRow title="默认导入方式" hint="每次导入前仍可切换。引用的原片需要保留在原位置。">
              <select aria-label="默认导入方式" value={preferences.importMode}
                onChange={event => change('importMode', event.target.value as Preferences['importMode'])}>
                <option value="copy">复制到资料库</option>
                <option value="reference">引用原片</option>
              </select>
            </SettingRow>
            <div className="settings-directory">
              <div className="settings-directory-heading">
                <strong>资料目录</strong>
                <button className="button" type="button" onClick={() => void openDirectory()}>打开资料目录</button>
              </div>
              <p>{info.dataDirectory}</p>
              <small>存放档案、设置、缩略图和复制导入的原片。</small>
            </div>
          </>}
          {group === 'viewer' && <>
            <h3>看图</h3>
            <SettingRow title="单张照片默认缩放" hint="打开单张成片和切换照片时应用。">
              <select aria-label="单张照片默认缩放" value={preferences.viewerZoom}
                onChange={event => change('viewerZoom', event.target.value as Preferences['viewerZoom'])}>
                <option value="fit">适合窗口</option>
                <option value="actual">100% 实际像素</option>
              </select>
            </SettingRow>
            <SettingRow title="HDR 照片默认显示" hint="识别为 HDR 的照片适用。显示环境未启用 HDR 时使用 SDR。">
              <select aria-label="HDR 照片默认显示" value={preferences.viewerRange}
                onChange={event => change('viewerRange', event.target.value as Preferences['viewerRange'])}>
                <option value="hdr">优先 HDR</option>
                <option value="sdr">SDR</option>
              </select>
            </SettingRow>
          </>}
          {group === 'rating' && <>
            <h3>大师模式</h3>
            <SettingRow title="启用大师模式" hint="限制每卷 120 和 135 胶卷的五星照片数量。已评的五星会保留并计入额度。">
              <input aria-label="启用大师模式" type="checkbox" role="switch" checked={preferences.masterMode}
                onChange={event => change('masterMode', event.target.checked)} />
            </SettingRow>
            {(['120', '135'] as const).map(format => <SettingRow key={format} title={`${format} 胶卷五星上限`}
              hint={`每卷可设 1–${maxFiveStarLimits[format]} 张。`}>
              <select aria-label={`${format} 胶卷五星上限`} value={preferences.fiveStarLimits[format]}
                onChange={event => change('fiveStarLimits', { ...preferences.fiveStarLimits, [format]: Number(event.target.value) })}>
                {Array.from({ length: maxFiveStarLimits[format] }, (_, index) => index + 1).map(limit =>
                  <option key={limit} value={limit}>{limit} 张</option>)}
              </select>
            </SettingRow>)}
          </>}
          {group === 'about' && <>
            <h3>关于</h3>
            <div className="settings-about">
              <img className="app-icon" src={import.meta.env.BASE_URL + productIcon} alt="" draggable={false} />
              <div><strong>{productName}</strong><p>版本 {info.version}</p></div>
            </div>
            <p className="settings-about-note">本地胶卷档案与索引图工具，离线使用，无需账号。</p>
          </>}
        </fieldset> : loadError ? <div className="settings-load-error">
          <p className="error" role="alert">{loadError}</p>
          <button className="button" type="button" onClick={retry}>重试</button>
        </div> : <p className="hint" role="status">正在读取设置…</p>}
        {error && <p className="error settings-error" role="alert">{error}</p>}
      </section>
    </div>
    <footer className="dialog-footer settings-footer">
      <button className="button quiet" type="button" disabled={!info || busy} onClick={() => {
        setError('');
        setDraft(defaultPreferences);
      }}>恢复全部默认</button>
      <div>
        <button className="button" type="button" disabled={busy} onClick={close}>取消</button>
        <button className="button primary" type="button" disabled={!draft || busy} onClick={() => void save()}>
          {busy ? '正在保存…' : '保存设置'}
        </button>
      </div>
    </footer>
  </Modal>;
}
