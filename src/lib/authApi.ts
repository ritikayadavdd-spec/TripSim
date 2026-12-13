import { CURATED_SAVED_TRIPS } from '../data/presets';
import type { TripPlan } from '../types/trip';
import { apiUrl, parseApiJson } from './apiConfig';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  createdAtMs: number;
}

// Held strictly in JS memory — never persisted to localStorage or sessionStorage
let inMemoryToken: string | null = null;

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return headers;
}

export async function registerWithPassword(params: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<AuthUser> {
  const res = await fetch(apiUrl('/api/auth/register'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(params),
  });

  const payload = await parseApiJson<{ user?: AuthUser; token?: string; error?: string }>(
    res,
    'Registration'
  );
  if (!res.ok || !payload.user || !payload.token) {
    throw new Error(payload.error || 'Could not create account.');
  }

  inMemoryToken = payload.token;
  return payload.user;
}

export async function loginWithPassword(params: {
  username: string;
  password: string;
}): Promise<AuthUser> {
  const res = await fetch(apiUrl('/api/auth/login'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(params),
  });

  const payload = await parseApiJson<{ user?: AuthUser; token?: string; error?: string }>(
    res,
    'Sign in'
  );
  if (!res.ok || !payload.user || !payload.token) {
    throw new Error(payload.error || 'Invalid username/email or password.');
  }

  inMemoryToken = payload.token;
  return payload.user;
}

export async function logoutUser(): Promise<void> {
  const token = inMemoryToken;
  inMemoryToken = null;
  if (!token) return;
  try {
    await fetch(apiUrl('/api/auth/logout'), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Ignore network errors on sign-out once local session token is cleared
  }
}

export async function listAccountTrips(): Promise<TripPlan[]> {
  if (!inMemoryToken) return [];
  const res = await fetch(apiUrl('/api/trips'), {
    method: 'GET',
    headers: authHeaders(),
  });
  const payload = await parseApiJson<{ trips?: TripPlan[]; error?: string }>(res, 'Saved trips');
  if (!res.ok || !Array.isArray(payload.trips)) {
    throw new Error(payload.error || 'Unable to load saved trips.');
  }
  return payload.trips;
}

export async function saveAccountTrip(trip: TripPlan): Promise<TripPlan> {
  if (!inMemoryToken) {
    throw new Error('Please sign in to save your trip.');
  }
  const res = await fetch(apiUrl('/api/trips'), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(trip),
  });
  const payload = await parseApiJson<{ trip?: TripPlan; error?: string }>(res, 'Save trip');
  if (!res.ok || !payload.trip) {
    throw new Error(payload.error || 'Unable to save trip.');
  }
  return payload.trip;
}

export async function deleteAccountTrip(tripId: string): Promise<void> {
  if (!inMemoryToken) {
    throw new Error('Please sign in to delete trips.');
  }
  const res = await fetch(apiUrl(`/api/trips/${encodeURIComponent(tripId)}`), {
    method: 'DELETE',
    headers: authHeaders(),
  });
  const payload = await parseApiJson<{ ok?: boolean; error?: string }>(res, 'Delete trip');
  if (!res.ok) {
    throw new Error(payload.error || 'Unable to delete trip.');
  }
}

export async function seedSampleAccountTrips(): Promise<TripPlan[]> {
  if (!inMemoryToken) {
    throw new Error('Please sign in to load sample trips.');
  }
  const res = await fetch(apiUrl('/api/trips/seed'), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ trips: CURATED_SAVED_TRIPS }),
  });
  const payload = await parseApiJson<{ trips?: TripPlan[]; error?: string }>(
    res,
    'Seed sample trips'
  );
  if (!res.ok || !Array.isArray(payload.trips)) {
    throw new Error(payload.error || 'Unable to load curated sample trips.');
  }
  return payload.trips;
}
