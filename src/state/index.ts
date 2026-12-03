import { useStore } from 'zustand';
import { createSupabaseGateway } from '../data/sync/cloudGateway';
import { readCloudConfig } from '../data/sync/supabaseAdapter';
import { deviceTimeZone } from '../domain/dates';
import { readAccessConfig } from '../session/access';
import { deviceId, safeBrowserStore } from '../session/session';
import { createAppStore, type AppState } from './appStore';

const storage = safeBrowserStore();
const cloudConfig = readCloudConfig();

export const appStore = createAppStore({
  now: () => Date.now(),
  timezone: deviceTimeZone(),
  storage,
  access: readAccessConfig(),
  cloud: cloudConfig ? createSupabaseGateway(cloudConfig, deviceId(storage)) : null,
});

export function useApp<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector);
}
