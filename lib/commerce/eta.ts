/**
 * Travel speed assumption for delivery ETA:
 * 25 km/h average urban two-wheeler delivery speed + 2 minutes pickup/handoff buffer.
 */
export const DELIVERY_SPEED_KMH = 25;
export const PICKUP_BUFFER_MINUTES = 2;

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function calculateTravelMinutes(distanceKm: number): number {
  const travel = (distanceKm / DELIVERY_SPEED_KMH) * 60;
  return Math.ceil(travel) + PICKUP_BUFFER_MINUTES;
}

export function calculateDeliveryEtaMinutes(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): { distanceKm: number; travelMinutes: number; etaMinutes: number } {
  const distanceKm = Number(haversineKm(userLat, userLng, restLat, restLng).toFixed(2));
  const travelMinutes = calculateTravelMinutes(distanceKm);
  return {
    distanceKm,
    travelMinutes,
    etaMinutes: prepMinutes + travelMinutes,
  };
}
