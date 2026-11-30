/**
 * The rain lens on Home's Now tile: what the next hour's minute-by-minute rain
 * says right now, and which badge (if any) Now should carry.
 *
 * Everything is worked out against the caller's clock, not the time the data
 * was fetched. The server caches a bundle for up to 30 minutes and Home keeps
 * cached snapshots per city, so a payload can be well into its hour by the
 * time it's on screen. Reading from "now" keeps a countdown honest as it ages;
 * once too little of the hour is left, the next-hour view goes away entirely
 * and Home falls back to the hourly chance.
 */
import type { NextHourRain } from '../../types';

const MINUTE_MS = 60_000;

/** A minute counts as rain at this intensity (mm/h) AND this chance (%) or more. */
export const WET_MM_H = 0.1;
export const WET_CHANCE = 30;
/** Rain has stopped only once this many dry minutes follow. Stops a one-minute
 *  lull from announcing "Ends in 4 min". */
const DRY_RUN = 5;
/** Rain has started only once this many wet minutes follow. */
const WET_RUN = 2;
/** With fewer forecast minutes than this left, the data is too stale to use. */
export const MIN_MINUTES_LEFT = 20;
/** An hour this likely to rain earns a badge when the next hour has no news. */
export const LATER_AT = 40;
/** Bars in the Now tile's chart. */
export const CHART_MINUTES = 60;

export interface NextHourNews {
  kind: 'starts' | 'ends';
  /** Minutes from now, at least 1. */
  inMin: number;
  /** For "starts": when it begins and, if the data reaches it, when it stops.
   *  For "ends": when it stops. */
  from?: number;
  until?: number;
}

export interface NextHourView {
  /** Start of the current minute; bar i covers [startMs + i min, +1 min). */
  startMs: number;
  /** Up to CHART_MINUTES intensities (mm/h) from the current minute. */
  intensity: number[];
  wetNow: boolean;
  news: NextHourNews | null;
}

function isWet(nh: NextHourRain, i: number): boolean {
  return (nh.intensity[i] ?? 0) >= WET_MM_H && (nh.chance[i] ?? 0) >= WET_CHANCE;
}

/** First index from `from` where `n` minutes in a row match (the data's end counts as a match). */
function firstRun(nh: NextHourRain, from: number, end: number, n: number, wet: boolean): number {
  for (let i = from; i < end; i++) {
    let ok = true;
    for (let k = 0; k < n && i + k < end; k++) {
      if (isWet(nh, i + k) !== wet) { ok = false; break; }
    }
    if (ok) return i;
  }
  return -1;
}

export function readNextHour(nh: NextHourRain | undefined, nowMs: number): NextHourView | null {
  if (!nh || !Array.isArray(nh.intensity) || !Array.isArray(nh.chance)) return null;
  const start = Date.parse(nh.start);
  if (!Number.isFinite(start)) return null;
  const len = Math.min(nh.intensity.length, nh.chance.length);
  // A device clock a little behind the server's lands before minute 0; treat
  // that as minute 0 rather than dropping the data.
  const i0 = Math.max(0, Math.floor((nowMs - start) / MINUTE_MS));
  if (len - i0 < MIN_MINUTES_LEFT) return null;

  const end = Math.min(len, i0 + CHART_MINUTES);
  const at = (i: number) => start + i * MINUTE_MS;
  const wetNow = isWet(nh, i0);
  let news: NextHourNews | null = null;

  if (wetNow) {
    const stop = firstRun(nh, i0 + 1, end, DRY_RUN, false);
    if (stop > 0) news = { kind: 'ends', inMin: stop - i0, until: at(stop) };
  } else {
    const begin = firstRun(nh, i0 + 1, end, WET_RUN, true);
    if (begin > 0) {
      const stop = firstRun(nh, begin + 1, len, DRY_RUN, false);
      news = {
        kind: 'starts',
        inMin: begin - i0,
        from: at(begin),
        ...(stop > 0 && { until: at(stop) }),
      };
    }
  }

  return { startMs: at(i0), intensity: nh.intensity.slice(i0, end), wetNow, news };
}

/** Whether Now opens its minute chart: whenever there's rain in the next hour,
 *  falling now (steady or stopping) or starting. A dry hour has nothing to chart. */
export function nextHourHasRain(view: NextHourView | null): boolean {
  return !!view && (view.wetNow || view.news !== null);
}

export type RainBadge =
  | { kind: 'starts' | 'ends'; text: string }
  /** No next-hour data here: this hour's own chance. */
  | { kind: 'chance'; text: string }
  /** The next hour is dry but a later hour reaches LATER_AT. */
  | { kind: 'later'; hourIndex: number };

/**
 * The badge on Now, which only ever carries news:
 *  - rain starting or stopping within the hour ("12m", "Ends 25m");
 *  - where Apple has no next-hour data, this hour's chance when it's likely ("70%");
 *  - otherwise the first later hour at LATER_AT or more (the caller labels it "4 PM").
 * Steady rain with nothing changing, and a dry day, get no badge.
 *
 * `chances` is the strip's hourly chance of rain, index 0 being the Now hour.
 */
export function rainBadgeFor(
  view: NextHourView | null,
  hasNextHour: boolean,
  chances: (number | undefined)[],
): RainBadge | null {
  if (view?.news) {
    const m = view.news.inMin;
    return view.news.kind === 'starts'
      ? { kind: 'starts', text: `${m}m` }
      : { kind: 'ends', text: `Ends ${m}m` };
  }
  if (view?.wetNow) return null;
  const now = chances[0];
  if (!hasNextHour && typeof now === 'number' && now >= LATER_AT) {
    return { kind: 'chance', text: `${Math.round(now)}%` };
  }
  for (let i = 1; i < chances.length; i++) {
    const c = chances[i];
    if (typeof c === 'number' && c >= LATER_AT) return { kind: 'later', hourIndex: i };
  }
  return null;
}

/** "9:22", the way the chart's heading and ticks read. */
export function shortClock(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours() % 12 || 12;
  const m = d.getMinutes();
  return `${h}:${m < 10 ? '0' : ''}${m}`;
}

/** The chart's heading: "Rain 9:22 to 10:02", "Rain from 9:22", "Rain until 2:30, then dry". */
export function nextHourHeading(view: NextHourView): string {
  const n = view.news;
  if (!n) return view.wetNow ? 'Rain all hour' : 'Dry all hour';
  if (n.kind === 'ends') return `Rain until ${shortClock(n.until!)}, then dry`;
  return n.until !== undefined
    ? `Rain ${shortClock(n.from!)} to ${shortClock(n.until)}`
    : `Rain from ${shortClock(n.from!)}`;
}

/** Words for VoiceOver: "Rain in 12 minutes", "Rain stopping in 25 minutes". */
export function nextHourSpoken(news: NextHourNews): string {
  const unit = news.inMin === 1 ? 'minute' : 'minutes';
  return news.kind === 'starts' ? `Rain in ${news.inMin} ${unit}` : `Rain stopping in ${news.inMin} ${unit}`;
}
