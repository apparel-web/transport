import { PortalUser } from '../types';

const PASSWORD_STORE_KEY = 'logistics_user_passwords';

interface StoredPasswordEntry {
  password: string;
  updatedAt: string;
}

type PasswordStoreMap = Record<string, StoredPasswordEntry>;

/**
 * Normalizes an Employee Number for reliable matching (ignores spaces, case, and leading zeros).
 */
export function normalizeEmpNumber(value: string): string {
  const cleaned = String(value ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const stripped = cleaned.replace(/^0+/, '');
  return stripped || cleaned;
}

/**
 * Default initial password for any employee before they set a permanent strong password.
 */
export function getDefaultPassword(employeeId: string): string {
  return `${String(employeeId ?? '').trim()}123`;
}

function readPasswordStore(): PasswordStoreMap {
  try {
    const raw = localStorage.getItem(PASSWORD_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as PasswordStoreMap) : {};
  } catch {
    return {};
  }
}

function writePasswordStore(store: PasswordStoreMap): void {
  try {
    localStorage.setItem(PASSWORD_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Gets the permanently saved custom password record for an Employee Number, if set.
 */
export function getStoredPasswordRecord(employeeId: string): StoredPasswordEntry | null {
  const store = readPasswordStore();
  const key = normalizeEmpNumber(employeeId);
  const entry = store[key];
  if (entry && typeof entry.password === 'string' && entry.password.length > 0) {
    return entry;
  }
  return null;
}

export function generateSalt(length = 24): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-';
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function fallbackSha256Hex(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) W[t] = dv.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H)
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export async function hashPasswordWithSalt(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (
    typeof globalThis.crypto !== 'undefined' &&
    globalThis.crypto.subtle &&
    typeof globalThis.crypto.subtle.digest === 'function'
  ) {
    try {
      const encoded = new TextEncoder().encode(input);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return fallbackSha256Hex(input);
    }
  }
  return fallbackSha256Hex(input);
}

export async function verifyPasswordHash(
  password: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  const computed = await hashPasswordWithSalt(password, salt);
  return computed === expectedHash;
}

/**
 * Permanently saves a user's strong password keyed by normalized Employee Number.
 * Preserved across Google Sheets user re-syncs.
 */
export function savePermanentPassword(employeeId: string, newPassword: string): string {
  const store = readPasswordStore();
  const key = normalizeEmpNumber(employeeId);
  const updatedAt = new Date().toISOString();
  store[key] = { password: newPassword, updatedAt };
  writePasswordStore(store);
  return updatedAt;
}

/**
 * Clears any locally cached permanent password for an employee (used when Admin resets password to default).
 */
export function clearStoredPassword(employeeId: string): void {
  const store = readPasswordStore();
  const key = normalizeEmpNumber(employeeId);
  if (key in store) {
    delete store[key];
    writePasswordStore(store);
  }
}

/**
 * Returns whether the user has already replaced their default password with a permanent one.
 */
export function hasPermanentPassword(user: PortalUser): boolean {
  if (getStoredPasswordRecord(user.employeeId)) return true;
  return Boolean(user.passwordChanged && user.password);
}

/**
 * Applies any saved permanent password metadata onto a list of PortalUsers
 * (used on startup and after syncing Users from Google Sheets).
 */
export function applyStoredPasswordsToUsers(users: PortalUser[]): PortalUser[] {
  const store = readPasswordStore();
  return users.map((u) => {
    const entry = store[normalizeEmpNumber(u.employeeId)];
    if (entry && entry.password) {
      return {
        ...u,
        password: entry.password,
        passwordChanged: true,
        passwordUpdatedAt: entry.updatedAt,
      };
    }
    return u;
  });
}

const CONTACT_STORE_KEY = 'logistics_user_contacts';

interface StoredContactEntry {
  email?: string;
  mobile?: string;
  updatedAt: string;
}

type ContactStoreMap = Record<string, StoredContactEntry>;

function readContactStore(): ContactStoreMap {
  try {
    const raw = localStorage.getItem(CONTACT_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ContactStoreMap) : {};
  } catch {
    return {};
  }
}

/**
 * Saves a user's self-updated Email ID and/or Phone Number keyed by normalized Employee Number
 * so edits persist across Users Google Sheet re-syncs.
 */
export function saveUserContactOverride(
  employeeId: string,
  contact: { email?: string; mobile?: string }
): void {
  const key = normalizeEmpNumber(employeeId);
  if (!key) return;
  const store = readContactStore();
  const existing = store[key] || {};
  store[key] = {
    ...existing,
    ...(contact.email !== undefined ? { email: contact.email } : {}),
    ...(contact.mobile !== undefined ? { mobile: contact.mobile } : {}),
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(CONTACT_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Applies saved user Email ID / Phone Number overrides onto synced PortalUsers.
 */
export function applyStoredContactsToUsers(users: PortalUser[]): PortalUser[] {
  const store = readContactStore();
  return users.map((u) => {
    const entry = store[normalizeEmpNumber(u.employeeId)];
    if (!entry) return u;
    return {
      ...u,
      ...(entry.email !== undefined ? { email: entry.email } : {}),
      ...(entry.mobile !== undefined ? { mobile: entry.mobile } : {}),
    };
  });
}

export interface PasswordVerificationResult {
  ok: boolean;
  mustReset: boolean;
  error?: string;
}

/**
 * Verifies login credentials for an employee:
 * - If they already have a permanent password, ONLY that password is accepted.
 * - Otherwise, only the default `<Employee Number>123` is accepted and forces a strong password reset.
 */
export function verifyUserPassword(
  user: PortalUser,
  enteredPassword: string
): PasswordVerificationResult {
  if (!user.isActive) {
    return {
      ok: false,
      mustReset: false,
      error: 'This employee account is inactive. Contact Admin.',
    };
  }

  const stored = getStoredPasswordRecord(user.employeeId);
  if (stored) {
    if (enteredPassword === stored.password) {
      return { ok: true, mustReset: false };
    }
    return { ok: false, mustReset: false, error: 'Incorrect password. Please try again.' };
  }

  if (user.passwordChanged && user.password) {
    if (enteredPassword === user.password) {
      return { ok: true, mustReset: false };
    }
    return { ok: false, mustReset: false, error: 'Incorrect password. Please try again.' };
  }

  const expectedDefault = getDefaultPassword(user.employeeId);
  const expectedNormalized = `${normalizeEmpNumber(user.employeeId)}123`;
  if (
    enteredPassword === expectedDefault ||
    enteredPassword.trim().toLowerCase() === expectedNormalized.toLowerCase()
  ) {
    return { ok: true, mustReset: true };
  }

  return {
    ok: false,
    mustReset: false,
    error: `Invalid password. First-time users must enter ${expectedDefault}.`,
  };
}

/**
 * Verifies a user's current password inside Settings -> Reset Password.
 */
export function verifyCurrentPassword(
  employeeId: string,
  enteredOldPassword: string,
  fallbackUserPassword?: string
): boolean {
  const stored = getStoredPasswordRecord(employeeId);
  if (stored) return enteredOldPassword === stored.password;
  if (fallbackUserPassword) return enteredOldPassword === fallbackUserPassword;
  return (
    enteredOldPassword === getDefaultPassword(employeeId) ||
    enteredOldPassword.trim().toLowerCase() === `${normalizeEmpNumber(employeeId)}123`.toLowerCase()
  );
}

export interface PasswordChecks {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  notDefault: boolean;
  isValid: boolean;
}

/**
 * Enforces a strong permanent password that differs from `<Employee Number>123`.
 */
export function checkStrongPassword(password: string, employeeId: string): PasswordChecks {
  const defaultPwd = getDefaultPassword(employeeId).toLowerCase();
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  const notDefault = password.trim().toLowerCase() !== defaultPwd && password.length > 0;
  return {
    minLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
    notDefault,
    isValid: minLength && hasUpper && hasLower && hasNumber && hasSpecial && notDefault,
  };
}
