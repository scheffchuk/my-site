import type { GeoLocation } from "./astronomy";

const LOCATION_STORAGE_KEY = "skill-hunter:ocean:location";

const TIMEZONE_COORDS: Record<string, GeoLocation> = {
  "Asia/Tokyo": { latitude: 35.6762, longitude: 139.6503, label: "Tokyo" },
  "Asia/Seoul": { latitude: 37.5665, longitude: 126.978, label: "Seoul" },
  "Asia/Shanghai": {
    latitude: 31.2304,
    longitude: 121.4737,
    label: "Shanghai",
  },
  "Asia/Hong_Kong": {
    latitude: 22.3193,
    longitude: 114.1694,
    label: "Hong Kong",
  },
  "Asia/Taipei": { latitude: 25.033, longitude: 121.5654, label: "Taipei" },
  "Asia/Singapore": {
    latitude: 1.3521,
    longitude: 103.8198,
    label: "Singapore",
  },
  "Asia/Bangkok": { latitude: 13.7563, longitude: 100.5018, label: "Bangkok" },
  "Asia/Kolkata": { latitude: 22.5726, longitude: 88.3639, label: "Kolkata" },
  "Asia/Dubai": { latitude: 25.2048, longitude: 55.2708, label: "Dubai" },
  "Australia/Sydney": {
    latitude: -33.8688,
    longitude: 151.2093,
    label: "Sydney",
  },
  "Australia/Melbourne": {
    latitude: -37.8136,
    longitude: 144.9631,
    label: "Melbourne",
  },
  "Pacific/Auckland": {
    latitude: -36.8485,
    longitude: 174.7633,
    label: "Auckland",
  },
  "Pacific/Honolulu": {
    latitude: 21.3069,
    longitude: -157.8583,
    label: "Honolulu",
  },
  "America/Los_Angeles": {
    latitude: 34.0522,
    longitude: -118.2437,
    label: "Los Angeles",
  },
  "America/Vancouver": {
    latitude: 49.2827,
    longitude: -123.1207,
    label: "Vancouver",
  },
  "America/Denver": {
    latitude: 39.7392,
    longitude: -104.9903,
    label: "Denver",
  },
  "America/Chicago": {
    latitude: 41.8781,
    longitude: -87.6298,
    label: "Chicago",
  },
  "America/New_York": {
    latitude: 40.7128,
    longitude: -74.006,
    label: "New York",
  },
  "America/Toronto": {
    latitude: 43.6532,
    longitude: -79.3832,
    label: "Toronto",
  },
  "America/Mexico_City": {
    latitude: 19.4326,
    longitude: -99.1332,
    label: "Mexico City",
  },
  "America/Sao_Paulo": {
    latitude: -23.5505,
    longitude: -46.6333,
    label: "São Paulo",
  },
  "America/Santiago": {
    latitude: -33.4489,
    longitude: -70.6693,
    label: "Santiago",
  },
  "Atlantic/Reykjavik": {
    latitude: 64.1466,
    longitude: -21.9426,
    label: "Reykjavík",
  },
  "Europe/London": { latitude: 51.5074, longitude: -0.1278, label: "London" },
  "Europe/Paris": { latitude: 48.8566, longitude: 2.3522, label: "Paris" },
  "Europe/Berlin": { latitude: 52.52, longitude: 13.405, label: "Berlin" },
  "Europe/Amsterdam": {
    latitude: 52.3676,
    longitude: 4.9041,
    label: "Amsterdam",
  },
  "Europe/Zurich": { latitude: 47.3769, longitude: 8.5417, label: "Zurich" },
  "Europe/Madrid": { latitude: 40.4168, longitude: -3.7038, label: "Madrid" },
  "Europe/Rome": { latitude: 41.9028, longitude: 12.4964, label: "Rome" },
  "Europe/Stockholm": {
    latitude: 59.3293,
    longitude: 18.0686,
    label: "Stockholm",
  },
  "Europe/Helsinki": {
    latitude: 60.1699,
    longitude: 24.9384,
    label: "Helsinki",
  },
  "Africa/Cape_Town": {
    latitude: -33.9249,
    longitude: 18.4241,
    label: "Cape Town",
  },
};

export const DEFAULT_LOCATION: GeoLocation = {
  latitude: 35.6762,
  longitude: 139.6503,
  label: "Tokyo",
};

export function inferTimezoneLocation(): GeoLocation {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TIMEZONE_COORDS[tz]) {
      return TIMEZONE_COORDS[tz]!;
    }
    const offsetMin = new Date().getTimezoneOffset();
    const approxLon = Math.max(-180, Math.min(180, -(offsetMin / 4)));
    const city = tz?.split("/").pop()?.replace(/_/g, " ") || "Local";
    return {
      latitude: 35.0,
      longitude: Math.round(approxLon * 100) / 100,
      label: city,
    };
  } catch {
    return DEFAULT_LOCATION;
  }
}

export function loadSavedLocation(): GeoLocation | null {
  try {
    const raw = localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GeoLocation>;
    if (
      typeof parsed.latitude === "number" &&
      typeof parsed.longitude === "number" &&
      Number.isFinite(parsed.latitude) &&
      Number.isFinite(parsed.longitude) &&
      parsed.latitude >= -90 &&
      parsed.latitude <= 90 &&
      parsed.longitude >= -180 &&
      parsed.longitude <= 180
    ) {
      return {
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        label: typeof parsed.label === "string" ? parsed.label : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveLocation(location: GeoLocation): void {
  try {
    localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(location));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
