import type { SupabaseClient } from '@supabase/supabase-js';
import type { Collection } from '../db';
import { SyncError, type PullResult, type RemoteAdapter, type RemoteRow } from './types';

export interface CloudConfig {
  url: string;
  anonKey: string;
  email: string;
}

export function readCloudConfig(env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>): CloudConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
  const email = env.VITE_SUPABASE_USER_EMAIL?.trim();
  return url && anonKey && email ? { url, anonKey, email } : null;
}

/**
 * The Supabase library is only fetched when the cloud is actually used, so the Dummy-mode
 * first load stays small. The device id travels as a header so the database can enforce
 * this device's session expiry.
 */
export function createLazyClient(config: CloudConfig, deviceId: string): () => Promise<SupabaseClient> {
  let pending: Promise<SupabaseClient> | null = null;
  return () => {
    pending ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(config.url, config.anonKey, {
        global: { headers: { 'x-device-id': deviceId } },
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ft-cloud-auth' },
      }),
    );
    return pending;
  };
}

interface DbRow {
  collection: Collection;
  id: string;
  updated_at: number;
  data: Record<string, unknown>;
  seq: number;
}

function classify(error: { message?: string; code?: string; status?: number } | null | undefined): SyncError {
  const message = error?.message ?? 'Sync failed.';
  const status = error?.status;
  if (status === 401 || status === 403 || error?.code === 'PGRST301' || /jwt|not authorized|permission denied|row-level security/i.test(message)) {
    return new SyncError('auth', 'The cloud session has ended. Enter your access phrase again.');
  }
  if (/failed to fetch|network|load failed|fetch/i.test(message) || status === 0) {
    return new SyncError('offline', 'No connection.');
  }
  return new SyncError('server', message);
}

export const PHOTO_BUCKET = 'receipts';

export class SupabaseRemote implements RemoteAdapter {
  constructor(private readonly getClient: () => Promise<SupabaseClient>) {}

  private async call<T>(fn: (client: SupabaseClient) => Promise<T>): Promise<T> {
    try {
      return await fn(await this.getClient());
    } catch (error) {
      if (error instanceof SyncError) throw error;
      throw classify(error as Error);
    }
  }

  async push(rows: RemoteRow[]): Promise<void> {
    // Rows are upserted as-is. A database trigger ignores any row that isn't newer than the stored one.
    const payload = rows.map((r) => ({ collection: r.collection, id: r.id, updated_at: r.updatedAt, data: r.data }));
    await this.call(async (client) => {
      const { error } = await client.from('records').upsert(payload, { onConflict: 'collection,id' });
      if (error) throw classify(error);
    });
  }

  async purge(rows: { collection: Collection; id: string }[]): Promise<void> {
    await this.call(async (client) => {
      for (const r of rows) {
        const { error } = await client.from('records').delete().eq('collection', r.collection).eq('id', r.id);
        if (error) throw classify(error);
      }
    });
  }

  async pull(cursor: string | null, limit: number): Promise<PullResult> {
    const after = cursor ? Number(cursor) : 0;
    return this.call(async (client) => {
      const { data, error } = await client
        .from('records')
        .select('collection,id,updated_at,data,seq')
        .gt('seq', after)
        .order('seq', { ascending: true })
        .limit(limit + 1);
      if (error) throw classify(error);
      const list = (data ?? []) as DbRow[];
      const more = list.length > limit;
      const page = list.slice(0, limit);
      const last = page.length > 0 ? page[page.length - 1].seq : after;
      return {
        rows: page.map((r) => ({ collection: r.collection, id: r.id, updatedAt: Number(r.updated_at), data: r.data })),
        cursor: String(last),
        more,
      };
    });
  }

  private async photoPath(client: SupabaseClient, id: string): Promise<string> {
    const { data } = await client.auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) throw new SyncError('auth', 'The cloud session has ended. Enter your access phrase again.');
    return `${uid}/${id}`;
  }

  async uploadFile(id: string, data: ArrayBuffer, mime: string): Promise<void> {
    await this.call(async (client) => {
      const path = await this.photoPath(client, id);
      const { error } = await client.storage.from(PHOTO_BUCKET).upload(path, new Blob([data], { type: mime }), { contentType: mime, upsert: true });
      if (error) throw classify(error as { message?: string; status?: number });
    });
  }

  async downloadFile(id: string): Promise<{ data: ArrayBuffer; mime: string } | null> {
    return this.call(async (client) => {
      const path = await this.photoPath(client, id);
      const { data, error } = await client.storage.from(PHOTO_BUCKET).download(path);
      if (error) {
        if (/not found|404|does not exist/i.test(error.message)) return null;
        throw classify(error as { message?: string; status?: number });
      }
      return { data: await data.arrayBuffer(), mime: data.type || 'image/jpeg' };
    });
  }
}
