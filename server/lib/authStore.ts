import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const TRIPS_FILE = path.join(DATA_DIR, 'trips.json');

// Session signing key read from process.env with an in-memory random fallback
const SESSION_SECRET: Buffer = (() => {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return crypto.randomBytes(32);
})();

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const DUMMY_SALT = '0123456789abcdef0123456789abcdef';
const DUMMY_HASH = crypto.scryptSync('tripsim-dummy-timing-check', DUMMY_SALT, 64).toString('hex');

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  createdAtMs: number;
}

interface StoredUser extends PublicUser {
  passwordHash: string;
}

export interface StoredTripRecord {
  id: string;
  ownerId: string;
  title: string;
  origin: string;
  destination: string;
  month: string;
  days: number;
  travelers: number;
  budgetTier: string;
  diet: string;
  interests: string[];
  startDate?: string;
  endDate?: string;
  travelerType?: string;
  totalBudgetInr?: number;
  estimatedTotalInr: number;
  estimatedTotalLabel: string;
  summaryText: string;
  imageKey: string;
  simulationData: Record<string, unknown>;
  isCurated?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

let usersCache: StoredUser[] | null = null;
let tripsCache: StoredTripRecord[] | null = null;
const revokedTokenIds = new Map<string, number>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonArray<T>(filePath: string): T[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(filePath: string, items: T[]): void {
  try {
    ensureDataDir();
    const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(items, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Keep operating cleanly with in-memory cache if filesystem is ephemeral/read-only
  }
}

function loadUsers(): StoredUser[] {
  if (!usersCache) {
    usersCache = readJsonArray<StoredUser>(USERS_FILE);
  }
  return usersCache;
}

function saveUsers(users: StoredUser[]): void {
  usersCache = users;
  writeJsonArray(USERS_FILE, users);
}

function loadTrips(): StoredTripRecord[] {
  if (!tripsCache) {
    tripsCache = readJsonArray<StoredTripRecord>(TRIPS_FILE);
  }
  return tripsCache;
}

function saveTrips(trips: StoredTripRecord[]): void {
  tripsCache = trips;
  writeJsonArray(TRIPS_FILE, trips);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) {
    crypto.scryptSync(password, DUMMY_SALT, 64);
    return false;
  }
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) {
    crypto.scryptSync(password, DUMMY_SALT, 64);
    return false;
  }
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    createdAtMs: user.createdAtMs,
  };
}

export function registerUser(input: {
  username: string;
  password: string;
  displayName?: string;
}): { user: PublicUser } | { error: string; status: number } {
  const normalizedUsername = input.username.trim().toLowerCase();
  const displayName = (input.displayName ?? '').trim().slice(0, 60) || input.username.trim();

  const users = loadUsers();
  if (users.some((u) => u.username === normalizedUsername)) {
    return { error: 'An account with this username or email already exists.', status: 409 };
  }

  const newUser: StoredUser = {
    id: `usr_${crypto.randomUUID()}`,
    username: normalizedUsername,
    displayName: displayName.slice(0, 60),
    passwordHash: hashPassword(input.password),
    createdAtMs: Date.now(),
  };

  saveUsers([...users, newUser]);
  return { user: toPublicUser(newUser) };
}

export function authenticateUser(
  username: string,
  password: string
): PublicUser | null {
  const normalizedUsername = username.trim().toLowerCase();
  const users = loadUsers();
  const found = users.find((u) => u.username === normalizedUsername);
  if (!found) {
    verifyPassword(password, `${DUMMY_SALT}:${DUMMY_HASH}`);
    return null;
  }
  if (!verifyPassword(password, found.passwordHash)) {
    return null;
  }
  return toPublicUser(found);
}

export function findUserById(userId: string): PublicUser | null {
  const users = loadUsers();
  const found = users.find((u) => u.id === userId);
  return found ? toPublicUser(found) : null;
}

interface SessionPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

function pruneRevokedTokens(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp <= now) revokedTokenIds.delete(jti);
  }
}

export function issueSessionToken(userId: string): string {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: userId,
    jti: crypto.randomBytes(12).toString('hex'),
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): { user: PublicUser; jti: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<SessionPayload>;
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > payload.exp) return null;
    if (revokedTokenIds.has(payload.jti)) return null;

    const user = findUserById(payload.sub);
    if (!user) return null;
    return { user, jti: payload.jti, exp: payload.exp };
  } catch {
    return null;
  }
}

export function revokeSessionToken(jti: string, exp: number): void {
  pruneRevokedTokens();
  revokedTokenIds.set(jti, exp);
}

export function listTripsForOwner(ownerId: string): StoredTripRecord[] {
  const trips = loadTrips();
  return trips
    .filter((t) => t.ownerId === ownerId)
    .sort((a, b) => (b.updatedAtMs || b.createdAtMs) - (a.updatedAtMs || a.createdAtMs));
}

export function saveTripForOwner(
  ownerId: string,
  tripInput: Omit<StoredTripRecord, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'> & {
    id?: string;
    isCurated?: boolean;
  }
): { trip: StoredTripRecord } | { error: string; status: number } {
  const trips = loadTrips();
  const now = Date.now();

  const existingIndex =
    tripInput.id && !tripInput.isCurated
      ? trips.findIndex((t) => t.id === tripInput.id)
      : -1;

  if (existingIndex >= 0) {
    const existing = trips[existingIndex];
    if (existing.ownerId !== ownerId) {
      return { error: 'You do not have permission to update this trip.', status: 403 };
    }
    const updated: StoredTripRecord = {
      ...tripInput,
      id: existing.id,
      ownerId,
      isCurated: false,
      createdAtMs: existing.createdAtMs,
      updatedAtMs: now,
    };
    const next = trips.map((t, idx) => (idx === existingIndex ? updated : t));
    saveTrips(next);
    return { trip: updated };
  }

  const newTrip: StoredTripRecord = {
    ...tripInput,
    id: `trip_${crypto.randomUUID()}`,
    ownerId,
    isCurated: false,
    createdAtMs: now,
    updatedAtMs: now,
  };
  saveTrips([newTrip, ...trips]);
  return { trip: newTrip };
}

export function deleteTripForOwner(
  ownerId: string,
  tripId: string
): { deleted: boolean; status?: number; error?: string } {
  const trips = loadTrips();
  const existing = trips.find((t) => t.id === tripId);
  if (!existing) {
    return { deleted: false, status: 404, error: 'Trip not found.' };
  }
  if (existing.ownerId !== ownerId) {
    return { deleted: false, status: 403, error: 'You do not have permission to delete this trip.' };
  }
  saveTrips(trips.filter((t) => t.id !== tripId));
  return { deleted: true };
}
