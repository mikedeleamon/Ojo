/**
 * tomorrowOnHome.ts — tomorrow on the evening Home screen.
 *
 * From 5 PM to midnight Home carries tomorrow's forecast and outfit under
 * today's. Tomorrow's outfit is the same pick the Tomorrow Prep widget and Siri
 * show (widget/tomorrowOutfit), so all three agree.
 *
 * Pure: no storage, no network, no clock reads except through `now`.
 */

import { humanizeConditionShort } from './weather/humanizeCondition';
import { toLocalISODate, todayDayIndex } from './tripMode';
import { fToC } from './units';
import type { DailyForecast, SavedTripFitPlan } from '../types';

/** The card shows from this local hour until midnight. */
export const EVENING_START_HOUR = 17;

/** A rain chance below this isn't worth a mention. */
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
export const hourLabel =(date: Date): string => {
  const h24 = date.getHours();
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h} ${h24 >= 12 ? 'PM' : 'AM'}`;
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
