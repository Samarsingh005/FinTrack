import { createLazyClient, SupabaseRemote, type CloudConfig } from './supabaseAdapter';
import type { RemoteAdapter } from './types';

export type SignInResult = 'ok' | 'invalid' | 'offline';

/** Everything the app needs from the cloud, behind one small interface. */
export interface CloudGateway {
  /** The typed secret is the password of the one fixed cloud account. */
  signIn(secret: string): Promise<SignInResult>;
  /** Tell the database when this device's Real session ends; it refuses access after that. */
  startDeviceSession(expiresAt: number): Promise<void>;
  /** End this device's session and sign out. Best effort: it must never block locking. */
  endSession(): Promise<void>;
  readonly adapter: RemoteAdapter;
}

export function createSupabaseGateway(config: CloudConfig, deviceId: string): CloudGateway {
  const getClient = createLazyClient(config, deviceId);
  return {
    adapter: new SupabaseRemote(getClient),

    async signIn(secret) {
      try {
        const client = await getClient();
        const { error } = await client.auth.signInWithPassword({ email: config.email, password: secret });
        if (!error) return 'ok';
        if (error.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(error.message)) return 'offline';
        return 'invalid';
      } catch {
        return 'offline';
      }
    },

    async startDeviceSession(expiresAt) {
      const client = await getClient();
      const { error } = await client.rpc('start_device_session', { p_device: deviceId, p_expires: new Date(expiresAt).toISOString() });
      if (error) throw new Error(error.message);
    },

    async endSession() {
      try {
        const client = await getClient();
        await client.rpc('end_device_session', { p_device: deviceId });
        await client.auth.signOut();
      } catch {
        // Offline: the database-side expiry still applies, and the next sign-in replaces this session.
      }
    },
  };
}
