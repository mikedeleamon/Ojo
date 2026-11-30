import type { Forecast } from '../../types';
import type { OutfitSlot } from '../outfit/types';

/** One step of the layering timeline ("4 PM — add the fleece back"). */
export interface TimelineStep {
  time: string;
  action: string;
  /** Local hour, 0–23. */
  hour: number;
  /** That hour's feels-like (°F) and peak gust (mph), shown beside the step.
   *  Absent when the forecast doesn't carry them (older servers and snapshots). */
  feelsF?: number;
  gustMph?: number;
}

export interface LayeringResult {
  layers: {
    base: OutfitSlot | null;
    mid: OutfitSlot | null;
    outer: OutfitSlot | null;
  };
  recommendation: string;
  timeline?: TimelineStep[];
  confidence: number;
  /** Weather calls for a mid/outer layer but the chosen outfit doesn't have one — a wardrobe gap, not just "extra layer optional." */
  missingMid: boolean;
  missingOuter: boolean;
  /**
   * Whether the weather actually calls for each layer, independent of whether
   * the outfit has one. `missing*` above only fires when needed AND absent, so
   * it can't tell a needed-and-worn layer from an optional one — that split is
   * what the widget's layer pills render.
   */
  needsMid: boolean;
  needsOuter: boolean;
}

/**
 * Weather-derived context computed once per weather snapshot.
 * Hoisted outside any per-outfit loop — deriveDayRange, rainForecast, and
 * necessity scoring all depend only on weather + forecasts + settings.
 */
export interface LayeringContext {
  forecasts: Forecast[];
  currentTemp: number;
  windSpeed: number;
  raining: boolean;
  rainForecast: boolean;
  snowing: boolean;
  high: number;
  low: number;
  offset: number;
  tempDelta: number;
  needsMid: boolean;
  needsOuter: boolean;
}
