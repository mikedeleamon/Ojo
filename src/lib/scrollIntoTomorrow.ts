/**
 * scrollIntoTomorrow.ts — what Home says when you keep scrolling past tonight.
 *
 * From 5 PM to midnight Home carries on below today's outfit: a sunrise line,
 * then tomorrow as its own section while the sky changes to tomorrow's morning.
 * Everything here is worked out from the forecast, so no kind of weather needs
 * its own hand-written copy.
 *
 * Pure: no storage, no network, no clock reads except through `now`.
 */

import { classifyCondition } from './weather/conditions';
import { humanizeCondition } from './weather/humanizeCondition';
import { hourLabel, tomorrowISO } from './tomorrowOnHome';
import { toLocalISODate } from './tripMode';
import { synthesizeDayWeather } from './outfit/dayOutfit';
import { buildGenericOutfit, type GenericOutfit } from './archetypes/genericOutfit';
import type { DailyForecast, Forecast, Settings } from '../types';

export type Precip = 'storm' | 'snow' | 'sleet' | 'rain' | 'drizzle';

/** Strongest first: a run of hours is named after the worst thing in it. */
const BY_STRENGTH: Precip[] = ['storm', 'snow', 'sleet', 'rain', 'drizzle'];

const WORD: Record<Precip, string> = {
  storm: 'Storms', snow: 'Snow', sleet: 'Sleet', rain: 'Rain', drizzle: 'Drizzle',
};

const LIKELY = 50;
const POSSIBLE = 30;
const FREEZING_F = 32;
const HOT_F = 90;
/** A day this much warmer or colder than today (°F, by the high). */
const DAY_SWING_F = 10;

/** Tomorrow's tiles. */
const MORNING_HOURS = [7, 10, 13, 16];
/** The morning starts here; what stopped before it fell "overnight". */
const MORNING_FROM_HOUR = 6;
/** Rain from this hour tonight can still be on the ground in the morning. */
const WET_GROUND_FROM_HOUR = 22;
/** Fewer hours than this isn't enough to describe a day. */
const MIN_DAY_HOURS = 8;

/**
 * What's falling in an hour, or null for a dry one. The condition names the
 * kind; the chance decides whether it's worth mentioning. A high chance on a
 * dry-sounding hour still counts, as snow when it's freezing.
 */
export const precipOf = (f: Forecast): Precip | null => {
  const kind = classifyCondition(f.IconPhrase);
  const named: Precip | null =
    kind === 'thunderstorm' ? 'storm'
    : kind === 'snow' ? 'snow'
    : kind === 'ice' ? 'sleet'
    : kind === 'rain' || kind === 'drizzle' ? kind
    : null;
  const chance = f.PrecipitationProbability;
  if (named) return typeof chance !== 'number' || chance >= POSSIBLE ? named : null;
  if (typeof chance === 'number' && chance >= LIKELY) {
    return f.Temperature.Value <= FREEZING_F ? 'snow' : 'rain';
  }
  return null;
};

const strongest = (types: (Precip | null)[]): Precip =>
  BY_STRENGTH.find((t) => types.includes(t)) ?? 'rain';

const hourOf = (f: Forecast): number => new Date(f.DateTime).getHours();

/** "3 PM", with the two hours that have names of their own. */
const clock = (date: Date): string =>
  date.getHours() === 0 ? 'midnight' : date.getHours() === 12 ? 'noon' : hourLabel(date);
const timeOf = (f: Forecast): string => clock(new Date(f.DateTime));

const usable = (hourly: Forecast[] | undefined): Forecast[] =>
  (hourly ?? [])
    .filter((f) => !Number.isNaN(new Date(f.DateTime).getTime()) && Number.isFinite(f.Temperature?.Value))
    .sort((a, b) => new Date(a.DateTime).getTime() - new Date(b.DateTime).getTime());

/** The hours of one local date. */
const hoursOn = (hourly: Forecast[] | undefined, isoDate: string): Forecast[] =>
  usable(hourly).filter((f) => toLocalISODate(new Date(f.DateTime)) === isoDate);

const hourAt = (hourly: Forecast[] | undefined, isoDate: string, hour: number): Forecast | undefined =>
  hoursOn(hourly, isoDate).find((f) => hourOf(f) === hour);

/**
 * What falls between now and morning that could still be underfoot then. Snow
 * and sleet lie, so any of it counts; rain only from late evening; drizzle never.
 */
const overnightFall = (hourly: Forecast[] | undefined, now: Date): 'snow' | 'sleet' | 'rain' | null => {
  const from = new Date(now);
  from.setMinutes(0, 0, 0);
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const wetGround = new Date(y, m, d, WET_GROUND_FROM_HOUR);
  const morning = new Date(y, m, d + 1, MORNING_FROM_HOUR);
  const fallen = usable(hourly)
    .map((f) => ({ type: precipOf(f), at: new Date(f.DateTime) }))
    .filter(({ at }) => at >= from && at < morning);
  if (fallen.some(({ type }) => type === 'snow')) return 'snow';
  if (fallen.some(({ type }) => type === 'sleet')) return 'sleet';
  return fallen.some(({ type, at }) => (type === 'rain' || type === 'storm') && at >= wetGround) ? 'rain' : null;
};

export const tomorrowHours = (hourly: Forecast[] | undefined, now: Date = new Date()): Forecast[] => {
  const iso = tomorrowISO(now);
  return MORNING_HOURS
    .map((h) => hourAt(hourly, iso, h))
    .filter((f): f is Forecast => !!f);
};

const falls = (dayPhrase: string): 'snow' | 'rain' => {
  const kind = classifyCondition(dayPhrase);
  return kind === 'snow' || kind === 'ice' ? 'snow' : 'rain';
};

/** When something falls tomorrow, between 6 AM and 9 PM. */
const precipPhrase = (hours: Forecast[], types: (Precip | null)[]): string => {
  const wet = types.flatMap((t, i) => (t ? [i] : []));
  const first = wet[0];
  const last = wet[wet.length - 1];
  const kind = strongest(types);
  const word = WORD[kind];

  if (wet.length === 1) {
    const one = kind === 'storm' ? 'A storm' : `A little ${word.toLowerCase()}`;
    return `${one} around ${timeOf(hours[first])}`;
  }
  if (wet.length >= hours.length * 0.75) return `${word} most of the day`;
  if (last - first + 1 > wet.length + 1) return `${word} on and off`;

  const stops = clock(new Date(new Date(hours[last].DateTime).getTime() + 3_600_000));
  if (hourOf(hours[first]) <= 7) return `${word} until ${stops}`;
  if (hourOf(hours[last]) >= 20) return `${word} from ${timeOf(hours[first])}`;
  return `${word} from ${timeOf(hours[first])} to ${stops}`;
};

/**
 * The line under tomorrow's day name: when it rains or snows, when the fog
 * lifts, or what the sky does; then at most one more thing, either what fell
 * overnight or something about the temperature.
 */
export const tomorrowSummary = (
  day: DailyForecast,
  hourly: Forecast[] | undefined,
  today: DailyForecast | undefined,
  now: Date = new Date(),
): string => {
  const hours = hoursOn(hourly, tomorrowISO(now))
    .filter((f) => hourOf(f) >= MORNING_FROM_HOUR && hourOf(f) <= 21);
  const types = hours.map(precipOf);
  const condition = humanizeCondition(day.dayPhrase);
  let base = condition;

  if (hours.length >= MIN_DAY_HOURS) {
    const kinds = hours.map((f) => classifyCondition(f.IconPhrase));
    const fogFrom = hours.findIndex((f, i) => kinds[i] === 'fog' && hourOf(f) <= 10);
    if (types.some(Boolean)) {
      base = precipPhrase(hours, types);
    } else if (fogFrom >= 0) {
      const lifts = kinds.findIndex((k, i) => i > fogFrom && k !== 'fog');
      base = lifts < 0 ? 'Fog all day' : `Fog until about ${timeOf(hours[lifts])}`;
    } else if (kinds.every((k) => k === 'clear' || k === 'sunny')) {
      base = kinds.every((k) => k === 'sunny') ? 'Sunny all day' : 'Clear all day';
    }
  } else if ((day.precipProbability ?? 0) >= POSSIBLE) {
    base = `${condition} · ${Math.round(day.precipProbability ?? 0)}% chance of ${falls(day.dayPhrase)}`;
  }

  const change = today ? day.maxTempF - today.maxTempF : 0;
  // The day's low can fall after midnight, so a "freezing start" is read off
  // the morning itself when the hours have it.
  const early = hourAt(hourly, tomorrowISO(now), 7)?.Temperature.Value ?? day.minTempF;
  const about =
    day.maxTempF <= FREEZING_F ? 'below freezing'
    : change <= -DAY_SWING_F ? 'colder than today'
    : change >= DAY_SWING_F ? 'warmer than today'
    : day.maxTempF >= HOT_F && classifyCondition(day.dayPhrase) !== 'hot' ? 'hot'
    : early <= FREEZING_F ? 'a freezing start'
    : null;

  // Said once it has stopped, and only when the day's own hours wouldn't.
  const fell = overnightFall(hourly, now);
  const unsaid =
    hours.length >= MIN_DAY_HOURS && !types[0] && !!fell &&
    (fell === 'rain' ? !types.some(Boolean) : !types.includes(fell));

  return [base, unsaid ? `${fell} overnight` : about].filter(Boolean).join(' · ');
};

/**
 * The two skies the scroll passes through: dawn (7 AM) and mid-morning (10 AM).
 * A hot day takes its hot sky by mid-morning even while the hour still says
 * sunny.
 */
export const tomorrowSkies = (
  day: DailyForecast,
  hourly: Forecast[] | undefined,
  now: Date = new Date(),
): { dawn: string; morning: string } => {
  const iso = tomorrowISO(now);
  const dawn = hourAt(hourly, iso, 7)?.IconPhrase ?? day.dayPhrase;
  const mid = hourAt(hourly, iso, 10)?.IconPhrase ?? day.dayPhrase;
  const midKind = classifyCondition(mid);
  const hotDay = classifyCondition(day.dayPhrase) === 'hot';
  return { dawn, morning: hotDay && (midKind === 'clear' || midKind === 'sunny') ? day.dayPhrase : mid };
};

/** The temperature tomorrow's card glass reacts to: a frosty morning, else a hot afternoon. */
export const tomorrowGlassTempF = (
  day: DailyForecast,
  hourly: Forecast[] | undefined,
  now: Date = new Date(),
): number => {
  const early = hourAt(hourly, tomorrowISO(now), 7)?.Temperature.Value ?? day.minTempF;
  if (early <= FREEZING_F) return early;
  return day.maxTempF >= HOT_F ? day.maxTempF : (day.minTempF + day.maxTempF) / 2;
};

/** The engine writes its lines about "today"; on tomorrow's card they're about tomorrow. */
export const forTomorrow = (line: string): string => line.replace(/\btoday\b/g, 'tomorrow');

/**
 * The engine's notes for tomorrow. It builds a future day from the daily
 * forecast and can only call what falls "rain", so on a snowy day its rain
 * notes are dropped.
 */
export const tomorrowNotes = (notes: string[], day: DailyForecast): string[] =>
  notes
    .filter((n) => !(falls(day.dayPhrase) === 'snow' && /^(Heavy rain|Rain expected|Light rain)/.test(n)))
    .map(forTomorrow);

/**
 * The generic advice for a closet that can't dress tomorrow, worked out from
 * tomorrow's forecast the way the rest of tomorrow is (no hourly steps).
 */
export const genericForTomorrow = (
  day: DailyForecast,
  settings: Settings,
  coords?: { lat: number; lon: number } | null,
): GenericOutfit | null => {
  const generic = buildGenericOutfit({ weather: synthesizeDayWeather(day), settings, coords });
  if (!generic) return null;
  return {
    ...generic,
    headline: forTomorrow(generic.headline),
    recommendation: forTomorrow(generic.recommendation),
    notes: tomorrowNotes(generic.notes, day),
  };
};

export const sunriseLabel = (day: DailyForecast): string => {
  const at = day.sunrise ? new Date(day.sunrise) : null;
  if (!at || Number.isNaN(at.getTime())) return 'Sunrise';
  return `Sunrise ${at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
};
