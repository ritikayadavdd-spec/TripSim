import { Router, type Response } from 'express';
import {
  deleteTripForOwner,
  listTripsForOwner,
  saveTripForOwner,
} from '../lib/authStore.ts';
import { requireAuth, type AuthenticatedRequest } from './authRoutes.ts';

function sanitizeString(val: unknown, maxLen: number, fallback = ''): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : fallback;
}

function parseTripPayload(body: Record<string, unknown>) {
  const title = sanitizeString(body.title, 160);
  const origin = sanitizeString(body.origin, 100);
  const destination = sanitizeString(body.destination, 100);
  const month = sanitizeString(body.month, 30, 'May');
  const days = Math.round(Number(body.days));
  const travelers = Math.round(Number(body.travelers));
  const budgetTier =
    body.budgetTier === 'Budget' || body.budgetTier === 'Luxury' ? body.budgetTier : 'Mid-range';
  const diet = body.diet === 'Non-veg' ? 'Non-veg' : 'Veg';

  if (!title || !origin || !destination) {
    return 'Trip title, origin, and destination are required.';
  }
  if (!Number.isInteger(days) || days < 1 || days > 30) {
    return 'Trip days must be between 1 and 30.';
  }
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 20) {
    return 'Travelers must be between 1 and 20.';
  }

  const interests = Array.isArray(body.interests)
    ? body.interests
        .filter((i): i is string => typeof i === 'string' && i.trim().length > 0)
        .map((i) => i.trim().slice(0, 40))
        .slice(0, 10)
    : [];

  const startDate =
    typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate.trim())
      ? body.startDate.trim()
      : undefined;
  const endDate =
    typeof body.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.endDate.trim())
      ? body.endDate.trim()
      : undefined;

  const travelerType =
    body.travelerType === 'Solo' ||
    body.travelerType === 'Couple' ||
    body.travelerType === 'Family' ||
    body.travelerType === 'Group'
      ? body.travelerType
      : undefined;

  const totalBudgetRaw = Number(body.totalBudgetInr);
  const totalBudgetInr =
    Number.isFinite(totalBudgetRaw) && totalBudgetRaw > 0
      ? Math.min(100_000_000, Math.round(totalBudgetRaw))
      : undefined;

  const estimatedTotalRaw = Number(body.estimatedTotalInr);
  const estimatedTotalInr =
    Number.isFinite(estimatedTotalRaw) && estimatedTotalRaw >= 0
      ? Math.min(100_000_000, Math.round(estimatedTotalRaw))
      : 0;

  const estimatedTotalLabel = sanitizeString(body.estimatedTotalLabel, 100, 'Estimated');
  const summaryText = sanitizeString(
    body.summaryText,
    300,
    `${days} days exploring ${destination}.`
  );

  const allowedImages = [
    'kashmir',
    'goa',
    'darjeeling',
    'jaipur',
    'kerala',
    'mountains',
    'beaches',
    'heritage',
    'cityscape',
    'default',
  ];
  const rawImg = sanitizeString(body.imageKey, 30, 'default');
  const imageKey = allowedImages.includes(rawImg) ? rawImg : 'default';

  const simulationData =
    body.simulationData && typeof body.simulationData === 'object' && !Array.isArray(body.simulationData)
      ? (body.simulationData as Record<string, unknown>)
      : {
          coordinator: null,
          transport: null,
          stay: null,
          food: null,
          places: null,
          itinerary: null,
          budget: null,
        };

  return {
    id: typeof body.id === 'string' ? body.id.slice(0, 128) : undefined,
    isCurated: Boolean(body.isCurated),
    title,
    origin,
    destination,
    month,
    days,
    travelers,
    budgetTier,
    diet,
    interests,
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...(travelerType ? { travelerType } : {}),
    ...(totalBudgetInr ? { totalBudgetInr } : {}),
    estimatedTotalInr,
    estimatedTotalLabel,
    summaryText,
    imageKey,
    simulationData,
  };
}

export function createTripsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req: AuthenticatedRequest, res: Response) => {
    const trips = listTripsForOwner(req.authUser!.id);
    res.json({ trips });
  });

  router.post('/', (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const parsed = parseTripPayload(body);
    if (typeof parsed === 'string') {
      res.status(400).json({ error: parsed });
      return;
    }

    const result = saveTripForOwner(req.authUser!.id, parsed);
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.status(201).json({ trip: result.trip });
  });

  router.post('/seed', (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as { trips?: unknown[] };
    const rawTrips = Array.isArray(body.trips) ? body.trips.slice(0, 6) : [];
    const existing = listTripsForOwner(req.authUser!.id);
    const existingTitles = new Set(existing.map((t) => t.title));

    const added = [];
    for (const item of rawTrips) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const parsed = parseTripPayload(item as Record<string, unknown>);
      if (typeof parsed === 'string') continue;
      if (existingTitles.has(parsed.title)) continue;
      const saved = saveTripForOwner(req.authUser!.id, {
        ...parsed,
        id: undefined,
        isCurated: false,
      });
      if ('trip' in saved) {
        added.push(saved.trip);
      }
    }

    res.json({ trips: listTripsForOwner(req.authUser!.id), addedCount: added.length });
  });

  router.delete('/:id', (req: AuthenticatedRequest, res: Response) => {
    const tripId = sanitizeString(req.params.id, 128);
    if (!tripId || !/^[a-zA-Z0-9_\-]+$/.test(tripId)) {
      res.status(400).json({ error: 'Invalid trip identifier.' });
      return;
    }
    const result = deleteTripForOwner(req.authUser!.id, tripId);
    if (!result.deleted) {
      res.status(result.status ?? 404).json({ error: result.error ?? 'Trip not found.' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
