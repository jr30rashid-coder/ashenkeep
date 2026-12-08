/**
 * Match result screen (docs/04 P3 task 5: victory / defeat / retry).
 *
 * One DOM node, shown at the end of a run. It deliberately does NOT unlock anything or
 * offer meta progression — P3's only two actions are "try again" (a full reset with no
 * residue, tested in tests/sim/build-economy.test.ts) and "continue" (a no-op in P3
 * that P5 replaces with the hub).
 */
import type { I18n } from '../i18n/index.js';

export interface MatchSummary {
  readonly result: 'victory' | 'defeat';
  readonly wave: number;
  readonly kills: number;
  readonly gold: number;
}

export interface ResultScreen {
  readonly element: HTMLElement;
  show(summary: MatchSummary): void;
  hide(): void;
  readonly visible: boolean;
  dispose(): void;
}

export interface ResultScreenOptions {
  readonly i18n: I18n;
  readonly container?: HTMLElement;
  readonly onRetry: () => void;
  readonly onContinue: () => void;
}

export function createResultScreen(options: ResultScreenOptions): ResultScreen {
  const { i18n } = options;
  const container = options.container ?? document.body;

  const element = document.createElement('div');
  element.className = 'result-screen';
  element.hidden = true;
  element.setAttribute('role', 'dialog');

  const panel = document.createElement('div');
  panel.className = 'result-screen__panel';

  const title = document.createElement('h2');
  title.className = 'result-screen__title';

  const detail = document.createElement('p');
  detail.className = 'result-screen__detail';

  const stats = document.createElement('p');
  stats.className = 'result-screen__stats';

  const actions = document.createElement('div');
  actions.className = 'result-screen__actions';

  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'result-screen__button result-screen__button--primary';
  retry.textContent = i18n.t('result.retry');
  retry.addEventListener('click', () => options.onRetry());

  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'result-screen__button';
  next.textContent = i18n.t('result.continue');
  next.addEventListener('click', () => options.onContinue());

  actions.append(retry, next);
  panel.append(title, detail, stats, actions);
  element.append(panel);
  container.append(element);

  let visible = false;

  return {
    element,
    get visible(): boolean {
      return visible;
    },
    show(summary): void {
      title.textContent = i18n.t(summary.result === 'victory' ? 'result.victory' : 'result.defeat');
      title.dataset['result'] = summary.result;
      detail.textContent = i18n.t('result.wave', { wave: summary.wave });
      stats.textContent = [
        i18n.t('result.kills', { kills: summary.kills }),
        i18n.t('result.gold', { gold: Math.round(summary.gold) }),
      ].join(' · ');
      element.hidden = false;
      visible = true;
    },
    hide(): void {
      element.hidden = true;
      visible = false;
    },
    dispose(): void {
      element.remove();
    },
  };
}
