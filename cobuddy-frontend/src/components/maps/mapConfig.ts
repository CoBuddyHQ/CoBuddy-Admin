'use client';

export interface AdminMapPin {
  id: string;
  label: string;
  sublabel?: string;
  lat: number;
  lng: number;
  source?: string;
  accuracyMeters?: number | null;
  updatedAt?: string | null;
  isStale?: boolean;
  isApproximate?: boolean;
  tone?: 'danger' | 'warning' | 'success' | 'neutral' | 'info';
  glyphText?: string;
  zIndex?: number;
  scale?: number;
}

export interface AdminMapCircle {
  id: string;
  center: { lat: number; lng: number };
  radiusMeters: number;
  strokeColor: string;
  fillColor: string;
  fillOpacity?: number;
}

export interface AdminMapPolyline {
  id: string;
  path: Array<{ lat: number; lng: number }>;
  strokeColor: string;
  strokeWeight?: number;
  geodesic?: boolean;
}

function parseStrictCoord(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function isValidAdminCoord(lat: unknown, lng: unknown): boolean {
  const nLat = parseStrictCoord(lat);
  const nLng = parseStrictCoord(lng);
  if (nLat === null || nLng === null) return false;
  if (nLat === 0 && nLng === 0) return false;
  return nLat >= -90 && nLat <= 90 && nLng >= -180 && nLng <= 180;
}

export function getAdminGoogleMapsConfig() {
  const enabledFlag = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_ENABLED || '').trim().toLowerCase();
  const apiKey = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim();
  const mapId = (process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || '').trim() || 'DEMO_MAP_ID';
  const killSwitchOff = enabledFlag !== 'true';
  return {
    apiKey,
    mapId,
    enabled: Boolean(apiKey) && !killSwitchOff,
    killSwitchOff,
  };
}

export function buildGoogleMapsSearchUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function buildGoogleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
}
