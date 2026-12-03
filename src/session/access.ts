/**
 * The secret you type to open Real mode is never stored in the app. Only a salted, slow hash of
 * it is (PBKDF2-SHA-256). That hash is public in the bundle, so a long secret matters: anyone
 * can try guesses against it offline. Real data in the cloud is separately protected by sign-in.
 */
export const MIN_SECRET_LENGTH = 8;
export const DEFAULT_ITERATIONS = 310_000;

export interface AccessConfig {
  /** base64 */
  salt: string;
  /** base64 */
  hash: string;
  iterations: number;
}

export function readAccessConfig(env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>): AccessConfig | null {
  const salt = env.VITE_ACCESS_SALT?.trim();
  const hash = env.VITE_ACCESS_HASH?.trim();
  if (!salt || !hash) return null;
  const iterations = Number(env.VITE_ACCESS_ITER) || DEFAULT_ITERATIONS;
  return { salt, hash, iterations };
}

export const normalizeSecret = (input: string): string => input.trim();

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export async function deriveAccessHash(secret: string, saltBase64: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const salt = fromBase64(saltBase64);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer, iterations },
    key,
    256,
  );
  return toBase64(new Uint8Array(bits));
}

function constantTimeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function verifySecret(secret: string, config: AccessConfig): Promise<boolean> {
  const candidate = normalizeSecret(secret);
  if (candidate.length < MIN_SECRET_LENGTH) return false;
  const derived = await deriveAccessHash(candidate, config.salt, config.iterations);
  return constantTimeEqual(derived, config.hash);
}

export async function createAccessConfig(secret: string, iterations = DEFAULT_ITERATIONS): Promise<AccessConfig> {
  const salt = toBase64(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await deriveAccessHash(normalizeSecret(secret), salt, iterations), iterations };
}

/** Slows down guessing on this device: a few misses, then a short lockout. Same message every time. */
export class AttemptLimiter {
  private failures = 0;
  private lockedUntil = 0;

  constructor(
    private readonly maxFailures = 5,
    private readonly lockMs = 30_000,
  ) {}

  isLocked(now: number): boolean {
    return now < this.lockedUntil;
  }

  recordFailure(now: number): void {
    this.failures += 1;
    if (this.failures >= this.maxFailures) {
      this.lockedUntil = now + this.lockMs;
      this.failures = 0;
    }
  }

  recordSuccess(): void {
    this.failures = 0;
    this.lockedUntil = 0;
  }
}
