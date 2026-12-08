/**
 * Loading screen shown while the engine warms up (docs/02 §15).
 *
 * P0 keeps it intentionally small: title, hint, progress bar driven by a
 * generation token so a stale async task never overwrites a newer phase.
 */
import { createI18n, type I18n } from '../ui/i18n/index.js';

export interface LoadingScreen {
  readonly element: HTMLElement;
  setProgress(fraction: number, label?: string): void;
  hide(): void;
  show(): void;
  destroy(): void;
}

export function createLoadingScreen(
  i18n: I18n = createI18n(),
  root: HTMLElement = document.body,
): LoadingScreen {
  const element = document.createElement('div');
  element.className = 'loading-screen';
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'polite');

  const title = document.createElement('h1');
  title.className = 'loading-screen__title';
  title.textContent = i18n.t('app.title');

  const subtitle = document.createElement('p');
  subtitle.className = 'loading-screen__subtitle';
  subtitle.textContent = i18n.t('app.subtitle');

  const bar = document.createElement('div');
  bar.className = 'loading-screen__bar';

  const fill = document.createElement('div');
  fill.className = 'loading-screen__fill';
  fill.style.width = '0%';
  bar.append(fill);

  const label = document.createElement('p');
  label.className = 'loading-screen__label';
  label.textContent = i18n.t('boot.loading');

  const hint = document.createElement('p');
  hint.className = 'loading-screen__hint';
  hint.textContent = i18n.t('boot.loadingHint');

  element.append(title, subtitle, bar, label, hint);
  root.append(element);

  let progress = 0;
  return {
    element,
    setProgress(fraction: number, nextLabel?: string): void {
      progress = Math.min(1, Math.max(progress, fraction));
      fill.style.width = `${Math.round(progress * 100)}%`;
      if (nextLabel) label.textContent = nextLabel;
      if (progress >= 1) element.classList.add('is-complete');
    },
    hide(): void {
      element.classList.add('is-hidden');
      element.setAttribute('aria-hidden', 'true');
    },
    show(): void {
      element.classList.remove('is-hidden');
      element.removeAttribute('aria-hidden');
    },
    destroy(): void {
      element.remove();
    },
  };
}
