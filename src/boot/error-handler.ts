/**
 * Global friendly error screen (docs/04 P0 task 4).
 *
 * Uncaught errors and unhandled rejections replace the canvas with a readable
 * message instead of a black screen. The technical detail is collapsed by default so
 * a player is never shown a raw stack trace first.
 */
import { createI18n, type I18n } from '../ui/i18n/index.js';

export interface ErrorScreenOptions {
  i18n?: I18n;
  root?: HTMLElement;
  onReload?: () => void;
}

export interface ErrorHandlerHandle {
  show(error: unknown, context?: string): void;
  hide(): void;
  dispose(): void;
  readonly lastError: unknown;
}

function describe(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}\n${error.stack ?? ''}`.trim();
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function createErrorHandler(options: ErrorScreenOptions = {}): ErrorHandlerHandle {
  const i18n = options.i18n ?? createI18n();
  const root = options.root ?? document.body;
  const onReload = options.onReload ?? (() => window.location.reload());

  let element: HTMLElement | null = null;
  let lastError: unknown = null;

  const render = (detail: string, context?: string): void => {
    element?.remove();
    const container = document.createElement('div');
    container.className = 'error-screen';
    container.setAttribute('role', 'alertdialog');
    container.setAttribute('aria-modal', 'true');

    const title = document.createElement('h2');
    title.textContent = i18n.t('error.title');

    const body = document.createElement('p');
    body.textContent = context ? `${i18n.t('error.body')} (${context})` : i18n.t('error.body');

    const reload = document.createElement('button');
    reload.type = 'button';
    reload.className = 'button button--primary';
    reload.textContent = i18n.t('error.reload');
    reload.addEventListener('click', onReload);

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = i18n.t('error.details');
    const pre = document.createElement('pre');
    pre.textContent = detail;
    details.append(summary, pre);

    container.append(title, body, reload, details);
    root.append(container);
    element = container;
  };

  const onWindowError = (event: ErrorEvent): void => {
    lastError = event.error ?? event.message;
    render(describe(lastError), event.filename ? event.filename.split('/').pop() : undefined);
  };

  const onRejection = (event: PromiseRejectionEvent): void => {
    lastError = event.reason;
    render(describe(event.reason), 'unhandled rejection');
  };

  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onRejection);

  return {
    show(error: unknown, context?: string): void {
      lastError = error;
      render(describe(error), context);
    },
    hide(): void {
      element?.remove();
      element = null;
    },
    dispose(): void {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onRejection);
      element?.remove();
      element = null;
    },
    get lastError(): unknown {
      return lastError;
    },
  };
}
