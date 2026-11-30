/**
 * gapPromptDay.ts
 * ───────────────
 * Decides tonight's "Have one? Snap it" notification from tomorrow's forecast,
 * and keeps the scheduled one in step with it.
 *
 * Shared by Home (useGapPromptScheduler) and the background refresh, the same
 * split the Morning Brief uses, so a person who doesn't open Ojo today can still
 * be asked tonight when iOS gives the app background time.
 */

import { buildDayOutfit } from './outfit/dayOutfit';
import {
  buildGapPromptItem,
  loadQuietGaps,
  pickGap,
  savePendingPrompt,
  tomorrowISO,
  type GapPromptItem,
} from './gapPrompt';
import { cancelGapPrompt, scheduleGapPrompt } from './notifications';
import type { RecentlyWorn } from './outfit/types';
import type { UserPreferenceProfile } from './userPreferences';
import type { ClothingArticle, DailyForecast, Settings } from '../types';

export interface GapPromptInput {
  daily: DailyForecast[];
  articles: ClothingArticle[];
  settings: Settings;
  worn: RecentlyWorn;
  profile: UserPreferenceProfile;
  now?: Date;
}

/**
 * Tomorrow's prompt, or null when tomorrow's outfit has no gap worth asking
 * about. An empty closet gets none: the engine has nothing to dress, and the
 * first pieces are onboarding's and Home's empty state's job, not a nightly
 * notification's.
 */
export async function buildTomorrowGapPrompt({
  daily,
  articles,
  settings,
  worn,
  profile,
  now = new Date(),
}: GapPromptInput): Promise<GapPromptItem | null> {
  if (articles.length === 0) return null;
  const day = daily.find(d => d.date === tomorrowISO(now));
  if (!day) return null;

  const outfit = buildDayOutfit({ articles, day, settings, worn, profile });
  const type = pickGap(outfit?.gaps, await loadQuietGaps(now));
  return type ? buildGapPromptItem(type, day) : null;
}

/**
 * Bring tonight's prompt in line with the current closet and forecast. When the
 * toggle is off, any scheduled prompt is cancelled. The pending ask Home shows
 * is cleared only when there's no longer a gap: after 7 pm the prompt can't be
 * rescheduled, but the one that already went out is still the card Home should
 * lead with.
 */
export async function syncGapPrompt(
  input: GapPromptInput & { enabled: boolean },
): Promise<void> {
  if (!input.enabled) {
    await cancelGapPrompt();
    return;
  }
  const item = await buildTomorrowGapPrompt(input);
  const scheduled = await scheduleGapPrompt(item, input.now);
  if (!item) await savePendingPrompt(null);
  else if (scheduled) await savePendingPrompt(item);
}
