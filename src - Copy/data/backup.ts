import { COLLECTIONS, type Collection, type FinanceDB } from './db';
import type { Mode } from '../domain/types';

export const BACKUP_FORMAT = 2;

export interface BackupPhoto {
  id: string;
  mime: string;
  /** base64 */
  data: string;
}

export interface BackupFile {
  app: 'personal-finance-tracker';
  format: typeof BACKUP_FORMAT;
  exportedAt: string;
  mode: Mode;
  data: Record<Collection, unknown[]>;
  photos: BackupPhoto[];
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(text: string): ArrayBuffer {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** Everything in the open mode's database as one JSON file: all records (deleted ones too), history and pictures. */
export async function buildBackup(db: FinanceDB, mode: Mode, options: { photos?: boolean; now?: Date } = {}): Promise<BackupFile> {
  const data = {} as Record<Collection, unknown[]>;
  for (const c of COLLECTIONS) data[c] = await db.table(c).toArray();
  const photos: BackupPhoto[] = [];
  if (options.photos !== false) {
    for (const a of await db.attachments.toArray()) photos.push({ id: a.id, mime: a.mime, data: toBase64(a.data) });
  }
  return { app: 'personal-finance-tracker', format: BACKUP_FORMAT, exportedAt: (options.now ?? new Date()).toISOString(), mode, data, photos };
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

export interface RestoreResult {
  added: number;
  updated: number;
  kept: number;
  photos: number;
}

type AnyRecord = { id: string; updatedAt: number };
const isRecord = (v: unknown): v is AnyRecord => typeof v === 'object' && v !== null && typeof (v as AnyRecord).id === 'string' && typeof (v as AnyRecord).updatedAt === 'number';

/** Check a parsed file before touching anything. Returns the file or explains what is wrong. */
export function validateBackup(parsed: unknown, mode: Mode): BackupFile {
  const f = parsed as Partial<BackupFile> | null;
  if (!f || f.app !== 'personal-finance-tracker' || typeof f.data !== 'object' || f.data === null) throw new BackupError('This is not a backup from this app.');
  if ((f.format as number) !== 1 && (f.format as number) !== BACKUP_FORMAT) throw new BackupError('This backup was made by a newer version of the app.');
  if (f.mode !== mode) throw new BackupError(f.mode === 'dummy' ? 'This is a sample-data backup and can only be restored in the sample (Dummy) mode.' : 'This is a Real backup. Switch to Real mode first, then restore it.');
  for (const c of COLLECTIONS) {
    const list = (f.data as Record<string, unknown>)[c];
    if (list === undefined) continue;
    if (!Array.isArray(list) || !list.every(isRecord)) throw new BackupError(`The ${c} in this file are damaged, so nothing was restored.`);
  }
  return { ...(f as BackupFile), photos: Array.isArray(f.photos) ? f.photos : [] };
}

/**
 * Merge a backup into the open database. Nothing is ever removed: a record is added when it is
 * missing and replaced only when the file's copy is newer. A replaced copy is kept in the history.
 */
export async function restoreBackup(db: FinanceDB, file: BackupFile, options: { sync: boolean; now?: () => number } = { sync: false }): Promise<RestoreResult> {
  const now = options.now ?? Date.now;
  const result: RestoreResult = { added: 0, updated: 0, kept: 0, photos: 0 };
  const tables = [...COLLECTIONS.map((c) => db.table(c)), db.outbox, db.attachments];
  await db.transaction('rw', tables, async () => {
    for (const collection of COLLECTIONS) {
      const incoming = ((file.data as Record<string, unknown[]>)[collection] ?? []) as AnyRecord[];
      const table = db.table(collection);
      for (const record of incoming) {
        const local = (await table.get(record.id)) as AnyRecord | undefined;
        if (local && local.updatedAt >= record.updatedAt) {
          result.kept += 1;
          continue;
        }
        if (local && collection !== 'history') {
          const at = now();
          await db.history.put({ id: `import_${collection}_${record.id}_${at}`, collection, recordId: record.id, at, reason: 'import', before: local, after: record, createdAt: at, updatedAt: at });
          if (options.sync) await db.outbox.put({ key: `history:import_${collection}_${record.id}_${at}`, collection: 'history', recordId: `import_${collection}_${record.id}_${at}`, op: 'upsert', at });
        }
        await table.put(record);
        if (options.sync) await db.outbox.put({ key: `${collection}:${record.id}`, collection, recordId: record.id, op: 'upsert', at: now() });
        if (local) result.updated += 1;
        else result.added += 1;
      }
    }
    for (const p of file.photos) {
      if (!p || typeof p.id !== 'string' || typeof p.data !== 'string' || (await db.attachments.get(p.id))) continue;
      const data = fromBase64(p.data);
      await db.attachments.put({ id: p.id, mime: p.mime, size: data.byteLength, data, uploaded: options.sync ? 0 : 1, createdAt: now() });
      result.photos += 1;
    }
  });
  return result;
}

export { downloadBlob as downloadFile } from '../export/download';

export function downloadJson(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
