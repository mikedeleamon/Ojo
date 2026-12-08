/**
 * tomorrowOnHome.ts — the evening "Tonight and tomorrow" card on Home.
 *
 * From 5 PM to midnight Home adds a card under today's outfit with tonight's
 * low (and rain, when the hourly data has it) and tomorrow's forecast and
 * outfit. Tomorrow's outfit is the same pick the Tomorrow Prep widget and Siri
 * show (widget/tomorrowOutfit), so all three agree.
 *
 * Pure: no storage, no network, no clock reads except through `now`.
 */

import { humanizeConditionShort } from './weather/humanizeCondition';
import { toLocalISODate, todayDayIndex } from './tripMode';
import { fToC } from './units';
import type { DailyForecast, Forecast, SavedTripFitPlan } from '../types';

/** The card shows from this local hour until midnight. */
export const EVENING_START_HOUR = 17;

/** "Tonight" runs until this local hour tomorrow morning. */
const TONIGHT_END_HOUR = 6;

/** Fewer hourly entries than this and there's not enough to call it tonight. */
const MIN_TONIGHT_HOURS = 3;

/** A rain chance at or above this names the hour it starts. */
const RAIN_LIKELY = 50;

/** Below this the line says "dry". */
const RAIN_MENTION = 30;

export const isEvening = (now: Date = new Date()): boolean =>
  now.getHours() >= EVENING_START_HOUR;

/**
 * Milliseconds until the card should next appear or disappear: today's 5 PM
 * before then, otherwise the coming midnight. Calendar arithmetic, so a DST
 * night can't skip or repeat the change. Never less than one second.
 */
export const msUntilEveningChange = (now: Date = new Date()): number => {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const next = isEvening(now) ? new Date(y, m, d + 1) : new Date(y, m, d, EVENING_START_HOUR);
  return Math.max(1000, next.getTime() - now.getTime());
};

/** "9 PM" for a local hour. */
const hourLabel = (date: Date): string => {
  const h24 = date.getHours();
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h} ${h24 >= 12 ? 'PM' : 'AM'}`;
};

export interface TonightSummary {
  /** Lowest temperature until 6 AM, in the display unit. */
  low: number;
  /** Highest hourly rain chance, or null when the hourly data has none. */
  rainChance: number | null;
  /** "9 PM" when rain becomes likely after this hour, "now" when it already is. */
  rainFrom: string | null;
}

/**
 * Tonight from the hourly forecast: the hours from now until 6 AM. Null when
 * the data covers too little of it to say anything honest.
 */
export const summarizeTonight = (
  hourly: Forecast[] | undefined,
  isMetric: boolean,
  now: Date = new Date(),
): TonightSummary | null => {
  if (!hourly || hourly.length === 0) return null;
  const hourStart = new Date(now);
  hourStart.setMinutes(0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, TONIGHT_END_HOUR);

  const hours = hourly
    .map((f) => ({ f, at: new Date(f.DateTime) }))
    .filter(({ f, at }) =>
      !Number.isNaN(at.getTime()) &&
      at.getTime() >= hourStart.getTime() &&
      at.getTime() < end.getTime() &&
      Number.isFinite(f.Temperature?.Value),
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  if (hours.length < MIN_TONIGHT_HOURS) return null;

  const lowF = Math.min(...hours.map(({ f }) => f.Temperature.Value));
  const chances = hours
    .map(({ f, at }) => ({ p: f.PrecipitationProbability, at }))
    .filter((h): h is { p: number; at: Date } => typeof h.p === 'number' && Number.isFinite(h.p));
  const rainChance = chances.length > 0 ? Math.round(Math.max(...chances.map((h) => h.p))) : null;
  const firstLikely = chances.find((h) => h.p >= RAIN_LIKELY);
  const rainFrom = firstLikely
    ? firstLikely.at.getTime() <= hourStart.getTime()
      ? 'now'
      : hourLabel(firstLikely.at)
    : null;

  return {
    low: isMetric ? fToC(lowF) : Math.round(lowF),
    rainChance,
    rainFrom,
  };
};

/** "Down to 41°, rain likely from 9 PM" — the card's tonight line. */
export const tonightLine = (t: TonightSummary): string => {
  const base = `Down to ${t.low}°`;
  if (t.rainFrom === 'now') return `${base}, rain on and off`;
  if (t.rainFrom) return `${base}, rain likely from ${t.rainFrom}`;
  if (t.rainChance === null) return base;
  if (t.rainChance >= RAIN_MENTION) return `${base}, ${t.rainChance}% chance of rain`;
  return `${base} and dry`;
};

/** Tomorrow's local ISO date. Calendar arithmetic (not +24h) for DST nights. */
export const tomorrowISO = (now: Date = new Date()): string =>
  toLocalISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

/** "Wednesday" for a local ISO date. Noon anchor avoids a time zone off-by-one. */
export const weekdayFor = (isoDate: string): string =>
  new Date(`${isoDate}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });

/** "58° / 41° · Light rain · 60% rain" — tomorrow's weather line. */
export const tomorrowWeatherLine = (day: DailyForecast, isMetric: boolean): string => {
  const hi = isMetric ? fToC(day.maxTempF) : Math.round(day.maxTempF);
  const lo = isMetric ? fToC(day.minTempF) : Math.round(day.minTempF);
  const parts = [`${hi}° / ${lo}°`];
  const condition = humanizeConditionShort(day.dayPhrase);
  if (condition) parts.push(condition);
  if (typeof day.precipProbability === 'number' && day.precipProbability >= RAIN_MENTION) {
    parts.push(`${Math.round(day.precipProbability)}% rain`);
  }
  return parts.join(' · ');
};

export interface TomorrowTrip {
  plan: SavedTripFitPlan;
  /** 1-based day of the trip tomorrow is. */
  day: number;
  total: number;
}

/**
 * The saved trip tomorrow belongs to, if any. Home's tomorrow outfit is built
 * from the weather where the phone is now, which is the wrong city on the
 * night before a trip starts, and TripFit already holds the planned outfit for
 * every trip day. So in either case the card points to the trip instead.
 */
export const tripForTomorrow = (
  {
    activeTrip,
    upcoming,
  }: {
    /** The trip Trip Mode is showing today, if any. */
    activeTrip: SavedTripFitPlan | null | undefined;
    /** The next trip that hasn't started, with whole days until it does. */
    upcoming: { plan: SavedTripFitPlan; daysUntil: number } | null | undefined;
  },
  now: Date = new Date(),
): TomorrowTrip | null => {
  const iso = tomorrowISO(now);
  const covers = (p: SavedTripFitPlan) => p.startDate <= iso && iso <= p.endDate;
  const plan =
    activeTrip && covers(activeTrip)
      ? activeTrip
      : upcoming && upcoming.daysUntil === 1 && covers(upcoming.plan)
        ? upcoming.plan
        : null;
  if (!plan) return null;
  const { index, total } = todayDayIndex(plan, iso);
  return { plan, day: index, total };
};
