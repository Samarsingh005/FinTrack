import type { Collection } from '../db';

/** What travels between a device and the cloud: one record, wherever it came from. */
export interface RemoteRow {
  collection: Collection;
  id: string;
  /** Epoch ms of the last edit. The newer edit wins. */
  updatedAt: number;
  data: Record<string, unknown>;
}

export interface PullResult {
  rows: RemoteRow[];
  /** Opaque position to continue from. */
  cursor: string;
  /** True when more rows are waiting. */
  more: boolean;
}

export type SyncErrorKind = 'offline' | 'auth' | 'server';

export class SyncError extends Error {
  constructor(
    readonly kind: SyncErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'SyncError';
  }
}

/** The cloud side, kept behind an interface so the engine can be tested without a network. */
export interface RemoteAdapter {
  /** Upsert rows. The server must ignore a row that is not newer than what it already has. */
  push(rows: RemoteRow[]): Promise<void>;
  /** Permanently remove rows (retention purge). */
  purge(rows: { collection: Collection; id: string }[]): Promise<void>;
  pull(cursor: string | null, limit: number): Promise<PullResult>;
  /** Photos go to a private bucket, separately from records. */
  uploadFile(id: string, data: ArrayBuffer, mime: string): Promise<void>;
  downloadFile(id: string): Promise<{ data: ArrayBuffer; mime: string } | null>;
}

export type SyncState = 'disabled' | 'idle' | 'syncing' | 'offline' | 'auth' | 'error';

export interface SyncStatus {
  state: SyncState;
  /** Changes made on this device that the cloud hasn't confirmed yet. */
  pending: number;
  lastSyncedAt: number | null;
  message?: string;
}
