import type { ArrivalWindowMinutes, TravelZoneDto } from "../schemas/travel";

export type GeoPoint = { lat: number; lng: number };

export function normalizePostalCode(raw: string): string {
  return raw.replace(/\s+/g, "").trim();
}

/**
 * Matches a 5-digit French postal code against a pattern (2-5 digits).
 * Example: pattern "35" matches "35700"; pattern "35700" matches only "35700".
 */
export function postalCodeMatchesPattern(
  postalCode: string,
  pattern: string,
): boolean {
  const cleanCode = normalizePostalCode(postalCode);
  const cleanPattern = normalizePostalCode(pattern);
  if (!/^[0-9]{5}$/.test(cleanCode) || !/^[0-9]{2,5}$/.test(cleanPattern)) {
    return false;
  }
  return cleanCode.startsWith(cleanPattern);
}

export function postalCodeMatchesZone(
  postalCode: string,
  zone: Pick<TravelZoneDto, "postalCodes">,
): boolean {
  return zone.postalCodes.some((pattern) =>
    postalCodeMatchesPattern(postalCode, pattern),
  );
}

export type WeekdayZoneEvaluation =
  | { allowed: true; reason: "unrestricted" }
  | { allowed: true; reason: "matched_zone"; zoneLabel: string }
  | {
      allowed: false;
      reason: "outside_day_zones";
      dayZones: string[];
      allowedWeekdays: number[];
    };

/**
 * Evaluates whether a client's postal code is allowed on a given local weekday
 * (0 = Sunday .. 6 = Saturday) according to the professional's tour zones.
 *
 * Semantics:
 * - If no zone is defined for `weekday`, that day is open to any postal code.
 * - If >= 1 zone is defined for `weekday`, the postal code must match at least one.
 */
export function evaluatePostalCodeForWeekday(
  postalCode: string,
  weekday: number,
  zones: readonly Pick<TravelZoneDto, "weekday" | "label" | "postalCodes">[],
): WeekdayZoneEvaluation {
  const dayZones = zones.filter((zone) => zone.weekday === weekday);
  if (dayZones.length === 0) {
    return { allowed: true, reason: "unrestricted" };
  }

  const matched = dayZones.find((zone) =>
    postalCodeMatchesZone(postalCode, zone),
  );
  if (matched) {
    return { allowed: true, reason: "matched_zone", zoneLabel: matched.label };
  }

  return {
    allowed: false,
    reason: "outside_day_zones",
    dayZones: dayZones.map((zone) => zone.label),
    allowedWeekdays: allowedWeekdaysForPostalCode(postalCode, zones),
  };
}

/**
 * Lists all weekdays (0..6) on which a given postal code may book:
 * - either the weekday has no tour restriction,
 * - or at least one tour zone on that weekday matches the postal code.
 */
export function allowedWeekdaysForPostalCode(
  postalCode: string,
  zones: readonly Pick<TravelZoneDto, "weekday" | "postalCodes">[],
): number[] {
  const allowed: number[] = [];
  for (let weekday = 0; weekday <= 6; weekday += 1) {
    const dayZones = zones.filter((zone) => zone.weekday === weekday);
    if (
      dayZones.length === 0 ||
      dayZones.some((zone) => postalCodeMatchesZone(postalCode, zone))
    ) {
      allowed.push(weekday);
    }
  }
  return allowed;
}

/**
 * Effective buffer between two consecutive appointments when mobile travel mode
 * is active. Always preserves at least the service's own buffer.
 */
export function effectiveTravelBufferMinutes(
  serviceBufferMinutes: number,
  travelBufferMinutes: number,
  isMobile: boolean,
): number {
  const safeService = Math.max(0, Math.trunc(serviceBufferMinutes));
  if (!isMobile) return safeService;
  const safeTravel = Math.max(0, Math.trunc(travelBufferMinutes));
  return Math.max(safeService, safeTravel);
}

/**
 * Formats an arrival window in French from a wall-clock time (`HH:MM` or `HHhMM`).
 * Example: ("14:00", 30) -> "14h00 – 14h30"; ("14:00", 0) -> "14h00".
 */
export function formatArrivalWindow(
  startWallTime: string,
  windowMinutes: ArrivalWindowMinutes | number,
): string {
  const match = /^([01]\d|2[0-3])[:h]([0-5]\d)$/.exec(startWallTime.trim());
  if (!match) return startWallTime;

  const startHours = Number(match[1]);
  const startMins = Number(match[2]);
  const startLabel = `${String(startHours).padStart(2, "0")}h${String(startMins).padStart(2, "0")}`;

  if (!windowMinutes || windowMinutes <= 0) {
    return startLabel;
  }

  const endTotal =
    (startHours * 60 + startMins + Math.trunc(windowMinutes)) % (24 * 60);
  const endHours = Math.floor(endTotal / 60);
  const endMins = endTotal % 60;
  const endLabel = `${String(endHours).padStart(2, "0")}h${String(endMins).padStart(2, "0")}`;
  return `${startLabel} – ${endLabel}`;
}

/**
 * Great-circle Haversine distance in km (0€ alternative to paid routing APIs).
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Conservative road drive-time estimate (minutes) from straight-line distance:
 * applies a 1.3x detour factor and realistic urban/peri-urban average speed.
 */
export function estimateDriveMinutes(
  a: GeoPoint,
  b: GeoPoint,
  averageSpeedKmh = 35,
): number {
  const straightKm = haversineDistanceKm(a, b);
  if (straightKm < 0.2) return 5;
  const roadKm = straightKm * 1.3;
  return Math.max(5, Math.ceil((roadKm / Math.max(10, averageSpeedKmh)) * 60));
}

/**
 * Parses a comma/space/semicolon separated list of French postal code patterns
 * entered by a professional in the tour zone editor.
 */
export function parsePostalCodeList(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\s,;]+/)
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ];
}

/**
 * Short, scannable location label for home appointments inside agenda cards
 * (mobile 375 px first): "À domicile · Rennes" or "À domicile · 12 rue des Lilas".
 */
export function formatHomeLocation(
  travel:
    | {
        address?: string | null;
        city?: string | null;
        postalCode?: string | null;
      }
    | null
    | undefined,
): string | null {
  const address = travel?.address?.trim();
  if (!address) return null;
  const city = travel?.city?.trim();
  if (city) return `À domicile · ${city}`;
  return `À domicile · ${address}`;
}
