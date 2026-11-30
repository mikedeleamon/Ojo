/**
 * useGapPromptScheduler
 * ─────────────────────
 * Keeps tonight's "Have one? Snap it" notification in step with Home's data:
 * scheduled when tomorrow's outfit has a gap, cancelled once the piece is in the
 * closet. The decision lives in lib/gapPromptDay.ts, shared with the background
 * refresh.
 *
 * Its own hook, beside useMorningBriefScheduler rather than inside it, for the
 * reason useSameDayNudgeScheduler gives: one scheduler's failure shouldn't stop
 * another. Gated to the primary location for the same reason as the brief:
 * browsing Tokyo's weather says nothing about what you'll need tomorrow.
 */

import { useEffect, useRef } from 'react';
import api from '../api/client';
import { authHeaders, getToken } from '../lib/auth';
import { useActiveLocation } from '../context/ActiveLocationContext';
import { CURRENT_LOCATION_ID } from '../lib/savedLocations';
import { syncGapPrompt } from '../lib/gapPromptDay';
import { runAfterInteractions } from '../lib/runAfterInteractions';
import type { RecentlyWorn } from '../lib/outfit/types';
import type { UserPreferenceProfile } from '../lib/userPreferences';
import type {
  ClothingArticle,
  DailyForecast,
  NotificationSettings,
  Settings,
} from '../types';

export interface GapPromptSchedulerInput {
  daily: DailyForecast[] | undefined;
  articles: ClothingArticle[];
  settings: Settings;
  worn: RecentlyWorn;
  profile: UserPreferenceProfile;
  /** False while weather/closets are still settling. */
  ready: boolean;
}

export function useGapPromptScheduler({
  daily,
  articles,
  settings,
  worn,
  profile,
  ready,
}: GapPromptSchedulerInput): void {
  const { activeId } = useActiveLocation();
  const notifSettings = useRef<NotificationSettings | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!getToken()) return;
    if (activeId !== CURRENT_LOCATION_ID) return;
    if (!daily || daily.length === 0) return;

    let cancelled = false;
    const task = runAfterInteractions(async () => {
      try {
        if (!notifSettings.current) {
          const { data } = await api.get<NotificationSettings>(
            '/api/notifications/settings',
            authHeaders(),
          );
          if (cancelled) return;
          notifSettings.current = data ?? null;
        }
        if (cancelled || !notifSettings.current) return;
        await syncGapPrompt({
          daily,
          articles,
          settings,
          worn,
          profile,
          enabled: notifSettings.current.closetGapEnabled === true,
        });
      } catch {
        // Best-effort, like the other schedulers: a failed run leaves the
        // previous schedule as it was.
      }
    });

    return () => {
      cancelled = true;
      task.cancel();
    };
  }, [ready, activeId, daily, articles, settings, worn, profile]);
}
