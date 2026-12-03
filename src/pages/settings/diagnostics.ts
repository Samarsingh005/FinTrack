/**
 * A small on-device log of recent errors, so a problem can be described accurately without any
 * data leaving the phone. It keeps only the last few messages and never records amounts or titles.
 */
export interface LoggedError {
  at: number;
  message: string;
}

const LIMIT = 20;
const buffer: LoggedError[] = [];

export function logError(error: unknown, now: number = Date.now()): void {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === 'string' ? error : 'Unknown error';
  buffer.push({ at: now, message: raw.slice(0, 300) });
  if (buffer.length > LIMIT) buffer.splice(0, buffer.length - LIMIT);
}

export const readErrors = (): LoggedError[] => [...buffer].reverse();
export const clearErrors = (): void => void buffer.splice(0, buffer.length);

let installed = false;

/** Start listening for uncaught errors. Safe to call more than once. */
export function installDiagnostics(target: Pick<Window, 'addEventListener'> = window): void {
  if (installed) return;
  installed = true;
  target.addEventListener('error', (e) => logError((e as ErrorEvent).error ?? (e as ErrorEvent).message));
  target.addEventListener('unhandledrejection', (e) => logError((e as PromiseRejectionEvent).reason));
}

export function diagnosticsText(version: string, mode: string, now: number = Date.now()): string {
  const lines = readErrors().map((e) => `${new Date(e.at).toISOString()}  ${e.message}`);
  return [`Money ${version} (${mode} mode)`, `Report made ${new Date(now).toISOString()}`, lines.length ? '' : 'No errors recorded.', ...lines].join('\n');
}
