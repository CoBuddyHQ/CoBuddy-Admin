import axios from '@/lib/api/client';
import { LiveBookingMarker } from './types';

function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    Math.abs(lat) <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    Math.abs(lng) <= 180
  );
}

export const liveMapApi = {
  getLiveBookings: async (): Promise<LiveBookingMarker[]> => {
    const response = await axios.get('/operations/live-map/active-bookings');
    const rows = response.data.data?.data ?? response.data.data;
    if (!Array.isArray(rows)) throw new Error('Invalid live bookings response');
    return rows.map((booking) => {
      const snapshot = booking.venueSnapshot ?? {};
      const vLat = booking.venue?.lat ?? snapshot.lat;
      const vLng = booking.venue?.lng ?? snapshot.lng;
      const venueLocated = isValidCoord(vLat, vLng) && isValidCoord(vLng, vLat);
      const live = booking.liveLocation ?? null;
      const liveLocated =
        Boolean(live?.active) &&
        Boolean(live?.consentGranted) &&
        isValidCoord(live?.latitude, live?.longitude);

      const latitude = liveLocated
        ? Number(live.latitude)
        : venueLocated
          ? Number(vLat)
          : null;
      const longitude = liveLocated
        ? Number(live.longitude)
        : venueLocated
          ? Number(vLng)
          : null;

      return {
        id: booking.id,
        sessionId: booking.bookingRef,
        companionName: booking.companion?.name ?? 'Unassigned',
        userName: booking.customer?.name ?? 'Unknown',
        latitude,
        longitude,
        venueLatitude: venueLocated ? Number(vLat) : null,
        venueLongitude: venueLocated ? Number(vLng) : null,
        liveLocation: live,
        status: booking.status,
      };
    });
  },
};
