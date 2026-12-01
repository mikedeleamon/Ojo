/**
 * storyColors.ts — the two colors Instagram blends behind a sticker Story,
 * taken from the same gradient the home screen draws for that weather look,
 * so a shared sticker sits on the sky it came from.
 */

import { gradientFor } from '../weather/conditions';
import { recipeFor, type LoopKey } from '../visualLibrary/looks';

/** Ojo's standard navy, for the recap and anything without a look. */
export const DEFAULT_STORY_COLORS = { top: '#0F172A', bottom: '#1E293B' } as const;

/** Instagram reads these as #RRGGBB; anything else falls back to navy. */
const HEX = /^#[0-9a-f]{6}$/i;

export function storyColorsFor(look: LoopKey | undefined): { top: string; bottom: string } {
  if (!look || look === 'recap') return DEFAULT_STORY_COLORS;
  try {
    const { condition, isDayTime, sun } = recipeFor(look);
    const stops = gradientFor(condition, isDayTime, sun?.elevationDeg, sun?.isRising);
    const top = stops[0];
    const bottom = stops[stops.length - 1];
    return top && bottom && HEX.test(top) && HEX.test(bottom) ? { top, bottom } : DEFAULT_STORY_COLORS;
  } catch {
    return DEFAULT_STORY_COLORS;
  }
}
