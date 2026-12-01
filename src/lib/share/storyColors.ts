/**
 * storyColors.ts — the two colors Instagram blends behind a sticker Story,
 * taken from the same gradient the home screen draws for that weather look,
 * so a shared sticker sits on the sky it came from.
 */

import { gradientFor } from '../weather/conditions';
import { hexToRgb, rgbToHex } from '../../components/WeatherHUD/colorMath';
import { RECAP_PALETTE, type RecapGradient } from '../recapVisuals';
import { recipeFor, type LoopKey } from '../visualLibrary/looks';

/** Ojo's standard navy, for anything without a look. */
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

/** How strongly the Weekly Recap screen darkens its gradient (RECAP_SCRIM's alpha). */
const RECAP_SCRIM_ALPHA = 0.82;

/** `color` under a layer of `scrim` at `alpha`: plain alpha compositing, per channel. */
function underScrim(color: string, scrim: string, alpha: number): string {
  const [r, g, b] = hexToRgb(color);
  const [sr, sg, sb] = hexToRgb(scrim);
  const mix = (c: number, s: number) => Math.round(c * (1 - alpha) + s * alpha);
  return rgbToHex(mix(r, sr), mix(g, sg), mix(b, sb));
}

/**
 * The recap's gradient as the screen shows it, under its dark scrim, so a
 * shared recap sticker sits on the same colors the person was looking at.
 */
export function recapStoryColors(gradient: RecapGradient): { top: string; bottom: string } {
  const top = gradient[0];
  const bottom = gradient[gradient.length - 1];
  if (!HEX.test(top) || !HEX.test(bottom)) return DEFAULT_STORY_COLORS;
  return {
    top: underScrim(top, RECAP_PALETTE.ink, RECAP_SCRIM_ALPHA),
    bottom: underScrim(bottom, RECAP_PALETTE.ink, RECAP_SCRIM_ALPHA),
  };
}
