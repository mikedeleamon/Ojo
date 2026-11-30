/**
 * What Home's hour details panel says when you tap an hour: its feels-like,
 * chance of rain, wind and gusts, and a line about the wind.
 *
 * Every number is optional on the hour (older servers and cached snapshots
 * don't carry them); a missing one reads "—" rather than a made-up zero.
 */
import type { Forecast } from '../../types';
import { fToC } from '../units';
import { humanizeCondition } from './humanizeCondition';

/** Gusts this strong (mph) cut through a light layer. */
export const GUSTY_MPH = 25;
/** Feels-like and air this far apart (°F) are worth saying. */
const GAP_F = 3;
const KMH_PER_MPH = 1.609344;
const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

export interface HourDetails {
  title: string;
  /** "Feels 8° colder than the air", "Feels like the air", or null without a feels-like. */
  gapText: string | null;
  stats: { label: string; value: string }[];
  /** "Wind from the southwest. Gusty enough to cut through a light layer." or null. */
  windNote: string | null;
}

/** "9 PM", the way the hour tiles label themselves. */
export const hourLabel = (iso: string): string =>
  new Date(iso).toLocaleString('en-US', { hour: 'numeric', hour12: true });

export const compassWord = (deg: number): string =>
  COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export function hourDetails(f: Forecast, isMetric: boolean): HourDetails {
  const airF = f.Temperature.Value;
  const feelsF = f.RealFeelTemperature?.Value;
  const deg = (v: number) => `${Math.round(isMetric ? fToC(v) : v)}°`;
  const speed = (mph: number | undefined) =>
    mph === undefined ? '—' : isMetric ? `${Math.round(mph * KMH_PER_MPH)} km/h` : `${Math.round(mph)} mph`;

  let gapText: string | null = null;
  if (typeof feelsF === 'number') {
    // The gap is said in the user's units: 8°F colder is 4° colder in Celsius.
    const gap = isMetric ? fToC(airF) - fToC(feelsF) : Math.round(airF) - Math.round(feelsF);
    const big = Math.abs(airF - feelsF) >= GAP_F;
    gapText = !big
      ? 'Feels like the air'
      : gap > 0
        ? `Feels ${gap}° colder than the air`
        : `Feels ${-gap}° warmer than the air`;
  }

  const gusty = typeof f.WindGust === 'number' && f.WindGust >= GUSTY_MPH;
  const from = typeof f.WindDirection === 'number' ? `Wind from the ${compassWord(f.WindDirection)}.` : null;
  const windNote = [from, gusty ? 'Gusty enough to cut through a light layer.' : null].filter(Boolean).join(' ') || null;

  return {
    title: `${hourLabel(f.DateTime)} · ${humanizeCondition(f.IconPhrase)}`,
    gapText,
    stats: [
      { label: 'Feels like', value: typeof feelsF === 'number' ? deg(feelsF) : '—' },
      { label: 'Rain', value: typeof f.PrecipitationProbability === 'number' ? `${Math.round(f.PrecipitationProbability)}%` : '—' },
      { label: 'Wind', value: speed(f.WindSpeed) },
      { label: 'Gusts', value: speed(f.WindGust) },
    ],
    windNote,
  };
}
