import { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  APILoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { buildGeocodeCandidates } from '../../lib/tripIntelligence';
import type {
  GeocodedMapPoint,
  MapPointCategory,
  TripPlan,
} from '../../types/trip';

interface MapsPolylineLike {
  setMap: (map: unknown) => void;
}

interface InteractiveMapPanelProps {
  trip: TripPlan;
  quotaExceeded: boolean;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

const CATEGORY_STYLE: Record<
  MapPointCategory,
  { label: string; pinBg: string; border: string; icon: string }
> = {
  origin: { label: 'Origin', pinBg: '#005C55', border: '#003d38', icon: 'trip_origin' },
  destination: { label: 'Destination', pinBg: '#A73A00', border: '#571A00', icon: 'flag' },
  stay: { label: 'Accommodation', pinBg: '#0F766E', border: '#004943', icon: 'hotel' },
  food: { label: 'Restaurants', pinBg: '#D04B00', border: '#7F4025', icon: 'restaurant' },
  attraction: { label: 'Attractions', pinBg: '#1D4ED8', border: '#1E3A8A', icon: 'photo_camera' },
  station: { label: 'Transport Stations', pinBg: '#475569', border: '#1E293B', icon: 'train' },
};

function DailyRoutePolylineOverlay({
  points,
  selectedDay,
}: {
  points: GeocodedMapPoint[];
  selectedDay: number | 'all';
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const mapsLib = useMapsLibrary('maps');
  const polylinesRef = useRef<MapsPolylineLike[]>([]);

  const routeKey = useMemo(() => {
    const ordered = points
      .filter(
        (p) =>
          p.lat !== null &&
          p.lng !== null &&
          p.category === 'attraction' &&
          (selectedDay === 'all' || p.dayNumber === selectedDay)
      )
      .sort((a, b) => (a.dayNumber ?? 99) - (b.dayNumber ?? 99));
    return ordered.map((p) => `${p.id}:${p.lat},${p.lng}`).join('|');
  }, [points, selectedDay]);

  useEffect(() => {
    // Clear existing imperative polylines
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || !mapsLib || !coreLib) return;

    const validPoints = points.filter(
      (p): p is GeocodedMapPoint & { lat: number; lng: number } =>
        typeof p.lat === 'number' && typeof p.lng === 'number'
    );

    if (validPoints.length === 0) return;

    // Fit bounds around active destination markers (excluding distant origin unless only origin)
    const destFocusPoints = validPoints.filter((p) => p.category !== 'origin');
    const boundsPool = destFocusPoints.length > 0 ? destFocusPoints : validPoints;
    const bounds = new coreLib.LatLngBounds();
    boundsPool.forEach((pt) => bounds.extend({ lat: pt.lat, lng: pt.lng }));
    if (boundsPool.length === 1) {
      map.setCenter({ lat: boundsPool[0].lat, lng: boundsPool[0].lng });
      map.setZoom(12);
    } else {
      map.fitBounds(bounds, 56);
    }

    // Draw daily sightseeing sequence polyline
    const dayStops = validPoints
      .filter(
        (p) =>
          p.category === 'attraction' &&
          (selectedDay === 'all' || p.dayNumber === selectedDay)
      )
      .sort((a, b) => (a.dayNumber ?? 99) - (b.dayNumber ?? 99));

    if (dayStops.length >= 2) {
      const dailyLine = new mapsLib.Polyline({
        path: dayStops.map((s) => ({ lat: s.lat, lng: s.lng })),
        strokeColor: '#005C55',
        strokeOpacity: 0.85,
        strokeWeight: 3.5,
      });
      dailyLine.setMap(map);
      polylinesRef.current.push(dailyLine);
    }

    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, mapsLib, coreLib, routeKey, points, selectedDay]);

  return null;
}

function InteractiveMarkerItem({
  point,
  isSelected,
  onSelect,
}: {
  point: GeocodedMapPoint & { lat: number; lng: number };
  isSelected: boolean;
  onSelect: (point: GeocodedMapPoint) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const style = CATEGORY_STYLE[point.category];

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: point.lat, lng: point.lng }}
        title={point.label}
        zIndex={isSelected ? 999 : 1}
        onClick={() => onSelect(point)}
      >
        <Pin
          background={style.pinBg}
          borderColor={style.border}
          glyphColor="#FFFFFF"
          scale={isSelected ? 1.25 : 1}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={() => onSelect(point)}>
          <div className="p-1 flex flex-col gap-1 text-left">
            <span className="text-xs font-semibold text-light-primary">
              {style.label}
              {point.dayNumber ? ` · Day ${point.dayNumber}` : ''}
            </span>
            <p className="text-sm font-bold text-light-on-surface leading-snug">{point.label}</p>
            {point.subtitle && (
              <p className="text-xs text-light-on-surface-variant">{point.subtitle}</p>
            )}
            {point.priceHint && (
              <p className="text-xs font-mono font-semibold text-light-on-surface">
                {point.priceHint}
              </p>
            )}
            <p className="text-[11px] font-mono text-light-on-surface-variant tabular-nums">
              {point.lat.toFixed(4)}, {point.lng.toFixed(4)}
            </p>
            <p className="text-[11px] text-light-primary font-medium">{point.sourceLabel}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapApiStatusWatcher({ onFailure }: { onFailure: () => void }) {
  const status = useApiLoadingStatus();
  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      onFailure();
    }
  }, [status, onFailure]);
  return null;
}

export function InteractiveMapPanel({ trip, quotaExceeded }: InteractiveMapPanelProps) {
  const candidates = useMemo(() => buildGeocodeCandidates(trip), [trip]);
  const requestKey = useMemo(
    () => candidates.map((c) => `${c.id}:${c.query}`).join('|'),
    [candidates]
  );

  const [points, setPoints] = useState<GeocodedMapPoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<MapPointCategory | 'all'>('all');
  const [selectedDay, setSelectedDay] = useState<number | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mapLoadFailed, setMapLoadFailed] = useState(false);

  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: Promise<GeocodedMapPoint[]> } | null>(null);

  useEffect(() => {
    if (!requestKey) return;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    let activePromise: Promise<GeocodedMapPoint[]>;
    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      activePromise = fetch('/api/intel/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ items: candidates }),
      }).then(async (res) => {
        const payload = (await res.json()) as { points?: GeocodedMapPoint[]; error?: string };
        if (!res.ok || !Array.isArray(payload.points)) {
          throw new Error(payload.error || 'Could not resolve geographic coordinates.');
        }
        return payload.points;
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then((resolved) => {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        setPoints(resolved);
        const firstVerified = resolved.find((p) => p.lat !== null && p.category === 'destination') ||
          resolved.find((p) => p.lat !== null);
        if (firstVerified) setSelectedId(firstVerified.id);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        setError(err instanceof Error ? err.message : 'Unable to geocode trip locations.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey, candidates]);

  const handleRetryGeocode = () => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setLoading(true);
    fetch('/api/intel/geocode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ items: candidates }),
    })
      .then((r) => r.json())
      .then((payload: { points?: GeocodedMapPoint[] }) => {
        if (Array.isArray(payload.points)) {
          lastFetchedKeyRef.current = requestKey;
          setPoints(payload.points);
        }
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Geocoding failed.');
      })
      .finally(() => setLoading(false));
  };

  const verifiedPoints = useMemo(
    () =>
      points.filter(
        (p): p is GeocodedMapPoint & { lat: number; lng: number } =>
          typeof p.lat === 'number' &&
          typeof p.lng === 'number' &&
          (categoryFilter === 'all' || p.category === categoryFilter) &&
          (selectedDay === 'all' || p.category !== 'attraction' || p.dayNumber === selectedDay)
      ),
    [points, categoryFilter, selectedDay]
  );

  const unverifiedPoints = useMemo(
    () => points.filter((p) => p.lat === null || p.lng === null),
    [points]
  );

  const selectedPoint = points.find((p) => p.id === selectedId) || null;
  const defaultCenter = useMemo(() => {
    const destPt = points.find((p) => p.category === 'destination' && p.lat !== null && p.lng !== null);
    if (destPt && destPt.lat !== null && destPt.lng !== null) {
      return { lat: destPt.lat, lng: destPt.lng };
    }
    const anyPt = verifiedPoints[0];
    return anyPt ? { lat: anyPt.lat, lng: anyPt.lng } : { lat: 28.6139, lng: 77.209 };
  }, [points, verifiedPoints]);

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-light-on-surface">
              Interactive Travel Map (Verified Coordinates)
            </h2>
            <p className="text-xs text-light-on-surface-variant mt-0.5">
              Origin, destination, stays, restaurants, attractions, transit stations, and daily routes plotted strictly from verified geocoded coordinates. Unverified landmarks are never guessed.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-light-on-surface-variant">
            <span className="font-mono font-semibold text-light-primary tabular-nums">
              {verifiedPoints.length} verified pins
            </span>
            {unverifiedPoints.length > 0 && (
              <span>· {unverifiedPoints.length} excluded (unverified)</span>
            )}
          </div>
        </div>

        {/* Category & Daily Route Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-light-outline-variant/40">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                categoryFilter === 'all'
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              All Markers
            </button>
            {(Object.keys(CATEGORY_STYLE) as MapPointCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-primary-95 text-light-primary border border-light-primary/40'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: CATEGORY_STYLE[cat].pinBg }}
                  aria-hidden="true"
                />
                <span>{CATEGORY_STYLE[cat].label}</span>
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-light-on-surface">
            <span>Daily Route:</span>
            <select
              value={selectedDay}
              onChange={(e) =>
                setSelectedDay(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-xs font-medium"
            >
              <option value="all">All Days Combined</option>
              {Array.from({ length: trip.days }, (_, idx) => idx + 1).map((day) => (
                <option key={day} value={day}>
                  Day {day} Route
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="bg-light-error-container text-light-on-error-container rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-medium"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={handleRetryGeocode}
            className="font-semibold underline whitespace-nowrap"
          >
            Retry Coordinate Lookup
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Map Canvas */}
        <div className="lg:col-span-2 bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="h-[460px] flex flex-col items-center justify-center gap-3 p-6 text-center bg-light-surface-container-low">
              <span className="w-6 h-6 border-2 border-light-primary border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-semibold text-light-on-surface">
                Resolving verified geographic coordinates for {trip.destination}...
              </p>
              <p className="text-xs text-light-on-surface-variant max-w-md">
                Querying geocoding services for your origin, stays, restaurants, landmarks, and transit stations.
              </p>
            </div>
          ) : !MAPS_API_KEY || quotaExceeded || mapLoadFailed ? (
            <div className="h-[460px] flex flex-col items-center justify-center gap-3 p-6 text-center bg-light-surface-container-low">
              <span className="material-symbols-outlined text-3xl text-light-secondary">
                map
              </span>
              <p className="text-sm font-semibold text-light-on-surface">
                Interactive Google Map canvas is currently unavailable
              </p>
              <p className="text-xs text-light-on-surface-variant max-w-md leading-relaxed">
                {quotaExceeded
                  ? 'Google Maps Platform daily quota was reached. Verified coordinates remain listed in the directory panel on the right.'
                  : 'Verified geocoded coordinates remain available in the directory alongside external map links.'}
              </p>
              {selectedPoint && selectedPoint.lat !== null && selectedPoint.lng !== null && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${selectedPoint.lat},${selectedPoint.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary text-xs font-semibold hover:bg-light-primary-container"
                >
                  Open {selectedPoint.label} in Google Maps →
                </a>
              )}
            </div>
          ) : (
            <div className="h-[460px] w-full">
              <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']} language="en">
                <MapApiStatusWatcher onFailure={() => setMapLoadFailed(true)} />
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  defaultCenter={defaultCenter}
                  defaultZoom={11}
                  gestureHandling="greedy"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  style={{ width: '100%', height: '100%' }}
                >
                  <DailyRoutePolylineOverlay points={verifiedPoints} selectedDay={selectedDay} />
                  {verifiedPoints.map((pt) => (
                    <InteractiveMarkerItem
                      key={pt.id}
                      point={pt}
                      isSelected={selectedId === pt.id}
                      onSelect={(p) =>
                        setSelectedId((prev) => (prev === p.id ? null : p.id))
                      }
                    />
                  ))}
                </GoogleMap>
              </APIProvider>
            </div>
          )}
        </div>

        {/* Synced Marker Details & Directory Sidebar */}
        <aside className="bg-light-surface-container-lowest border border-light-outline-variant/60 rounded-2xl p-5 shadow-sm flex flex-col gap-4 max-h-[500px] overflow-y-auto">
          {selectedPoint && (
            <div className="p-4 rounded-xl bg-primary-95/40 border border-light-primary/30 flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-light-primary">
                Selected Marker · {CATEGORY_STYLE[selectedPoint.category].label}
                {selectedPoint.dayNumber ? ` · Day ${selectedPoint.dayNumber}` : ''}
              </span>
              <h3 className="text-sm font-bold text-light-on-surface">{selectedPoint.label}</h3>
              {selectedPoint.subtitle && (
                <p className="text-xs text-light-on-surface-variant">{selectedPoint.subtitle}</p>
              )}
              {selectedPoint.formattedAddress && (
                <p className="text-xs text-light-on-surface-variant">
                  {selectedPoint.formattedAddress}
                </p>
              )}
              {selectedPoint.lat !== null && selectedPoint.lng !== null ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-light-outline-variant/40 text-xs">
                  <span className="font-mono text-light-on-surface tabular-nums">
                    {selectedPoint.lat.toFixed(4)}, {selectedPoint.lng.toFixed(4)}
                  </span>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${selectedPoint.lat},${selectedPoint.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-light-primary hover:underline"
                  >
                    Directions →
                  </a>
                </div>
              ) : (
                <p className="text-xs text-light-secondary font-medium">
                  {selectedPoint.sourceLabel}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold text-light-on-surface-variant uppercase tracking-wide">
              Verified Locations ({verifiedPoints.length})
            </h3>
            {verifiedPoints.length === 0 && !loading && (
              <p className="text-xs text-light-on-surface-variant">
                No verified markers match the current category or day filter.
              </p>
            )}
            {verifiedPoints.map((pt) => {
              const active = pt.id === selectedId;
              return (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => setSelectedId(pt.id)}
                  className={`text-left p-3 rounded-lg border transition-colors flex flex-col gap-0.5 ${
                    active
                      ? 'bg-primary-95/35 border-light-primary'
                      : 'bg-light-surface-container-low border-transparent hover:border-light-outline-variant'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-light-on-surface truncate">
                      {pt.label}
                    </span>
                    <span className="text-[11px] font-medium text-light-primary shrink-0">
                      {CATEGORY_STYLE[pt.category].label}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-light-on-surface-variant tabular-nums">
                    {pt.lat.toFixed(4)}, {pt.lng.toFixed(4)} · {pt.sourceLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {unverifiedPoints.length > 0 && (
            <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-1.5">
              <h3 className="text-xs font-semibold text-light-secondary">
                Excluded (Unverified Coordinates: {unverifiedPoints.length})
              </h3>
              <p className="text-[11px] text-light-on-surface-variant leading-relaxed">
                These AI-suggested names could not be matched to verified geographic coordinates and were excluded rather than invented:
              </p>
              <ul className="list-disc pl-4 text-xs text-light-on-surface-variant">
                {unverifiedPoints.map((u) => (
                  <li key={u.id}>{u.label}</li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
