/**
 * WeatherKit's minute-by-minute forecast for the next hour (`forecastNextHour`),
 * trimmed to what Home's rain lens needs.
 *
 * Apple only offers this data set in some countries. Where it isn't offered the
 * key is simply missing from the response, so `normaliseNextHour` returns null
 * and the client falls back to the hourly chance of rain.
 *
 * Only the per-minute arrays are kept. Apple's `summary` periods are derived
 * from the same minutes, and the client works out "rain starts / stops in N
 * minutes" from the minutes against its own clock, so a cached payload stays
 * honest as it ages (see src/lib/weather/nextHour.ts).
 */

export interface WKNextHourMinute {
  startTime: string;
  precipitationChance: number;    // 0..1
  precipitationIntensity: number; // mm/h
}

export interface WKNextHour {
  forecastStart?: string;
  forecastEnd?: string;
  minutes?: WKNextHourMinute[];
}

export interface NormalisedNextHour {
  /** Start of the first minute (ISO). Minute i covers [start + i min, start + i + 1 min). */
  start: string;
  /** Precipitation intensity per minute, mm/h, 2 decimals. */
  intensity: number[];
  /** Chance of precipitation per minute, 0–100. */
  chance: number[];
}

const MINUTE_MS = 60_000;

export function normaliseNextHour(n: WKNextHour | undefined | null): NormalisedNextHour | null {
  const minutes = n?.minutes;
  if (!Array.isArray(minutes) || minutes.length === 0) return null;

  const first = Date.parse(minutes[0].startTime);
  if (!Number.isFinite(first)) return null;

  const intensity: number[] = [];
  const chance: number[] = [];
  for (let i = 0; i < minutes.length; i++) {
    const m = minutes[i];
    // The arrays are positional, so a gap or a reordered minute would shift
    // every later reading. Stop at the first one rather than mislabel the rest.
    if (Date.parse(m.startTime) !== first + i * MINUTE_MS) break;
    intensity.push(Math.round(Math.max(0, m.precipitationIntensity ?? 0) * 100) / 100);
    chance.push(Math.round(Math.min(1, Math.max(0, m.precipitationChance ?? 0)) * 100));
  }
  if (intensity.length === 0) return null;

  return { start: new Date(first).toISOString(), intensity, chance };
}
