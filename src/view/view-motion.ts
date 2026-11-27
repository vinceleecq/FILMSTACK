import { flushSync } from 'react-dom';

type Change = () => void;
type ScreenDirection = 'forward' | 'backward';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let pending: { skip(): void; commit(): void } | undefined;

function waitForPage(signal: AbortSignal) {
  const app = document.querySelector('.app');
  if (!app || signal.aborted) return;

  const ready = () => {
    if (app.querySelector(':scope > .map-loading')) return false;
    const preview = app.querySelector(':scope > .roll-viewer .viewer-image');
    return preview?.getAttribute('aria-busy') !== 'true' &&
      (preview?.querySelector('img')?.complete ?? true);
  };

  if (ready()) return;
  const delay = app.querySelector(':scope > .map-loading') ? 420 : 160;
  return new Promise<void>(resolve => {
    const observer = new MutationObserver(check);
    const timeout = window.setTimeout(finish, delay);

    function finish() {
      observer.disconnect();
      window.clearTimeout(timeout);
      app?.removeEventListener('load', check, true);
      app?.removeEventListener('error', check, true);
      signal.removeEventListener('abort', finish);
      resolve();
    }

    function check() {
      if (ready()) finish();
    }

    observer.observe(app, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy', 'src'] });
    app.addEventListener('load', check, true);
    app.addEventListener('error', check, true);
    signal.addEventListener('abort', finish, { once: true });
    check();
  });
}

function animateChange(kind: 'screen-slide' | 'dialog-fade', update: Change,
  { dialog, direction }: { dialog?: HTMLDialogElement; direction?: ScreenDirection } = {}) {
  if (pending) {
    const previous = pending;
    previous.skip();
    previous.commit();
    update();
    return;
  }
  if (reducedMotion.matches || document.querySelector('.app[data-reduce-motion="true"]') ||
      document.fullscreenElement || typeof document.startViewTransition !== 'function' ||
      !CSS.supports('selector(:active-view-transition-type(screen-slide))')) {
    update();
    return;
  }

  const wait = new AbortController();
  let committed = false;
  function commit() {
    if (committed) return;
    committed = true;
    flushSync(update);
  }

  dialog?.setAttribute('data-fade-dismissal', '');
  const transition = document.startViewTransition({
    types: direction === 'backward' ? [kind, direction] : [kind],
    update: () => {
      commit();
      if (kind === 'screen-slide') return waitForPage(wait.signal);
    },
  });
  const change = { commit, skip: () => { wait.abort(); transition.skipTransition(); } };
  pending = change;
  void transition.ready.catch(() => {});
  void transition.finished.catch(() => {}).finally(() => {
    dialog?.removeAttribute('data-fade-dismissal');
    if (pending === change) pending = undefined;
  });
}

export function slideScreen(update: Change, direction: ScreenDirection | 'same' = 'forward') {
  if (direction === 'same' && !pending) return;
  animateChange('screen-slide', update, { direction: direction === 'same' ? 'forward' : direction });
}

export function fadeDialogClose(update: Change) {
  const dialog = [...document.querySelectorAll<HTMLDialogElement>('.app dialog:modal')].at(-1);
  if (dialog) animateChange('dialog-fade', update, { dialog });
  else update();
}
