/**
 * occasionToday.ts — the occasion chip picked on Home, kept until midnight.
 *
 * People pick an occasion (Work, Date…) once a day and expect it to stay. It
 * used to live only in component state, so a relaunch or any settings change
 * put the card back on the Preferences default. Stored with its date, so it
 * stops counting at local midnight on its own, like widget/wornToday.ts.
 */

import { storage, storageGetJSON } from './storage';
import { toLocalISODate } from './tripMode';
import type { OutfitOccasion } from '../types';

export const OCCASION_TODAY_KEY = 'ojo_occasion_today';

export interface OccasionPick {
  dateISO: string;
  occasion: OutfitOccasion;
}

/** Whether the pick was made today (local calendar day). */
export const isPickForToday = (
  pick: OccasionPick | null | undefined,
  todayISO: string = toLocalISODate(),
): pick is OccasionPick => !!pick && pick.dateISO === todayISO;

/** Today's pick if there is one, otherwise the default from settings. */
export const resolveOccasion = (
  pick: OccasionPick | null | undefined,
  fallback: OutfitOccasion | undefined,
  todayISO: string = toLocalISODate(),
): OutfitOccasion => (isPickForToday(pick, todayISO) ? pick.occasion : fallback ?? 'everyday');

/** Remember the chip just picked, dated today. */
export const makeOccasionPick = (
  occasion: OutfitOccasion,
  now: Date = new Date(),
): OccasionPick => ({ dateISO: toLocalISODate(now), occasion });

/** The stored pick, or null when there is none (best-effort). */
export const readOccasionPick = async (): Promise<OccasionPick | null> => {
  try {
    const v = await storageGetJSON<OccasionPick | null>(storage, OCCASION_TODAY_KEY, null);
    return v && typeof v.dateISO === 'string' && typeof v.occasion === 'string' ? v : null;
  } catch {
    return null;
  }
};

/** Store the pick (best-effort: losing it only means the default comes back). */
export const saveOccasionPick = async (pick: OccasionPick): Promise<void> => {
  try {
    await storage.setItem(OCCASION_TODAY_KEY, JSON.stringify(pick));
  } catch {
    /* best-effort */
  }
};
