/**
 * outfitEngine.ts
 * ---------------
 * Scoring-based outfit recommendation engine.
 *
 * Architecture:
 *  1. Hard weather filter  — eliminates climatically impossible items
 *  2. Role bucketing       — groups articles into top/bottom/etc., capped for perf
 *  3. Combination generator— enumerates ALL valid cross-role combos of clothes
 *  4. Multi-factor scorer  — fabric×weather, color harmony, style, simplicity, preference
 *  5. Dedup + rank         — picks the top-K unique outfits
 *  6. Accessories          — adds what the weather needs and what suits each outfit
 *
 * Designed so the scoring pipeline can later be swapped for an ML ranker
 * by replacing scoreOutfit() with a model inference call.
 */

import { ClothingArticle, CurrentWeather, Forecast, Settings, OutfitOccasion, WearContext, articleCategories, articleDisplayName } from '../types';
import {
  articlePreferenceScore, colorPairingBonus, UserPreferenceProfile,
  PERSONALIZATION_THRESHOLD, LEARNING_THRESHOLD,
} from './userPreferences';
import { buildLayeringContext, generateLayeringRecommendation, type LayeringContext } from './layeringEngine';
import type {
  GapType,
  OutfitRole,
  WeatherBucket,
  OutfitSlot,
  OutfitStatus,
  ScoreBreakdown,
  OutfitResult,
  PrecipIntensity,
  RecentlyWorn,
  AccessoryAlerts,
} from './outfit/types';
import {
  getWeatherBucket,
  isWeatherAppropriate,
  classifyPrecipitation,
  precipMultiplier,
  UV_HIGH_LABELS,
  AQI_HIGH_LABELS,
  POLLEN_HIGH_LABELS,
} from './outfit/weatherBuckets';
import { roleOf, articleZoneLabel, zoneOf } from './outfit/roles';
import { accessoryNeeds, accessoryWeatherFit, pickAccessories, type AccessoryWeather } from './outfit/accessories';
import { COLOR_NEUTRALS, NEUTRAL_BASE_COLORS, pairHarmony } from './outfit/colorHarmony';
import { currentSeason, SEASONAL_COLORS, seasonalBonus, type Season } from './outfit/seasons';

// Re-export public surface for backwards compatibility with existing callers.
export type {
  OutfitRole,
  WeatherBucket,
  OutfitSlot,
  OutfitStatus,
  ScoreBreakdown,
  OutfitResult,
  PrecipIntensity,
  RecentlyWorn,
  Season,
};
export {
  getWeatherBucket,
  articleZoneLabel,
  COLOR_NEUTRALS,
  pairHarmony,
  currentSeason,
  SEASONAL_COLORS,
};

// ─── 3a. Fabric × weather scoring ────────────────────────────────────────────
// 0–1 score for how appropriate a fabric is in each weather bucket.
// Built as a lookup table so new fabrics can be added without changing logic.

// Fabrics that typically require dry-cleaning (used in care notes).
const DRY_CLEAN_FABRICS = new Set(['Silk', 'Wool']);

// Fabrics the card warns about when it's wet (used in care notes, and to keep
// accessories made of them off a wet day's outfit).
const RAIN_FRAGILE: Record<string, string> = {
  Silk:  'damaged by water and may stain permanently',
  Linen: 'prone to water marks and heavy wrinkling when wet',
};

const FABRIC_WEATHER: Record<string, Record<WeatherBucket, number>> = {
  Cotton:    { hot: 0.90, warm: 0.80, cool: 0.60, cold: 0.30, freezing: 0.10 },
  Linen:     { hot: 1.00, warm: 0.90, cool: 0.50, cold: 0.15, freezing: 0.05 },
  Silk:      { hot: 0.80, warm: 0.70, cool: 0.50, cold: 0.20, freezing: 0.10 },
  Polyester: { hot: 0.50, warm: 0.60, cool: 0.70, cold: 0.65, freezing: 0.55 },
  Denim:     { hot: 0.40, warm: 0.60, cool: 0.80, cold: 0.65, freezing: 0.50 },
  Wool:      { hot: 0.10, warm: 0.30, cool: 0.80, cold: 1.00, freezing: 1.00 },
  Fleece:    { hot: 0.05, warm: 0.20, cool: 0.85, cold: 1.00, freezing: 1.00 },
  Leather:   { hot: 0.20, warm: 0.45, cool: 0.80, cold: 0.90, freezing: 0.80 },
  Synthetic: { hot: 0.45, warm: 0.55, cool: 0.70, cold: 0.70, freezing: 0.65 },
  Other:     { hot: 0.50, warm: 0.50, cool: 0.50, cold: 0.50, freezing: 0.50 },
};

// ─── 3a-bis. Garment thermal weight ───────────────────────────────────────────
// Base warmth from cut/coverage/construction + fabric modifier for material
// insulating properties. A fleece hoodie is significantly warmer than a cotton
// hoodie — the fabric modifier captures this.
// 0 = no insulation (tank), 1 = maximum insulation (heavy coat).

// Exported (read-only) so the archetype catalog test can validate against the
// real table rather than a hand-copied duplicate of its keys.
export const GARMENT_WARMTH_BASE: Record<string, number> = {
  Tank:       0.00,
  'T-Shirt':  0.05,
  Blouse:     0.05,
  Shirt:      0.15,  // long-sleeve button-up
  Hoodie:     0.45,
  Sweater:    0.60,
  Jacket:     0.65,
  Coat:       0.88,
  // Bottoms
  Shorts:     0.05,
  Skirt:      0.10,
  Dress:      0.15,
  Pants:      0.35,
  Jeans:      0.45,
  // Footwear
  Sandals:    0.00,
  Sneakers:   0.30,
  Shoes:      0.40,
  Boots:      0.70,
};

// Fabric contribution to garment warmth — added to base.
// Positive = insulates more; negative = breathes more / less warm.
export const FABRIC_WARMTH_MOD: Record<string, number> = {
  Fleece:     0.15,
  Wool:       0.12,
  Leather:    0.08,
  Polyester:  0.03,
  Synthetic:  0.03,
  Denim:      0.02,
  Cotton:     0.00,
  Silk:      -0.03,
  Linen:     -0.05,
  Other:      0.00,
};

/** Effective garment warmth = base (from clothingType) + modifier (from fabricType), clamped [0, 1]. */
export const garmentWarmth = (article: ClothingArticle): number => {
  const base = GARMENT_WARMTH_BASE[article.clothingType] ?? 0.30;
  const mod  = FABRIC_WARMTH_MOD[article.fabricType ?? 'Other'] ?? 0.00;
  return Math.max(0, Math.min(1, base + mod));
};

/**
 * Ideal aggregate garment warmth for a given feels-like temperature.
 * True linear interpolation so every degree produces a unique target —
 * no boundary artifacts between e.g. 59°F and 60°F.
 *
 * Range: 1.00 at ≤20°F (maximum insulation) → 0.05 at ≥90°F (near-nothing).
 * Clamped at both ends so extreme inputs don't produce nonsensical values.
 */
const idealWarmthForFeelsLike = (feelsLikeF: number): number => {
  const clamped = Math.max(20, Math.min(90, feelsLikeF));
  // Linear from 1.00 (at 20°F) to 0.05 (at 90°F)
  return 1.00 - ((clamped - 20) / 70) * 0.95;
};

// How well each fabric takes rain: 0 = absorbs instantly, 1 = fully waterproof.
const RAIN_RESILIENCE: Record<string, number> = {
  Synthetic: 0.85,  // shell fabrics, nylon — designed for water
  Polyester: 0.70,  // water-resistant, dries fast
  Leather:   0.55,  // water-resistant but can stain/damage over time
  Denim:     0.40,  // absorbs but doesn't disintegrate
  Fleece:    0.35,  // absorbs, gets heavy
  Cotton:    0.25,  // absorbs readily
  Wool:      0.30,  // absorbs slowly but retains warmth when wet
  Silk:      0.10,  // ruined by water
  Linen:     0.15,  // absorbs instantly, wrinkles
  Other:     0.40,
};

/** A name that says the piece is made for rain ("Rain Coat", "Waterproof
 *  parka"). The fabric list has no "waterproof", so a rain coat is often saved
 *  as Other or Polyester; its name is the surest sign. "Rainbow" isn't rain. */
const RAIN_READY_NAME = /\brain(?!bow)|waterproof|water-?resistant|anorak|gore-?tex|slicker|poncho/i;

/** How well the layer the rain lands on keeps it out: the outer layer, else
 *  the mid layer, else the top. Null for an outfit with none of these. */
const outermostRainResilience = (garments: OutfitSlot[]): number | null => {
  const outermost = garments.find(s => s.role === 'outerwear')
    ?? garments.find(s => s.role === 'midLayer')
    ?? garments.find(s => s.role === 'top' || s.role === 'fullBody');
  if (!outermost) return null;
  const fabric = RAIN_RESILIENCE[outermost.article.fabricType ?? 'Other'] ?? RAIN_RESILIENCE.Other;
  return RAIN_READY_NAME.test(outermost.article.name ?? '') ? Math.max(fabric, 0.90) : fabric;
};

/**
 * Outfit-level rain term. fabricScore's own rain modifier is averaged over
 * every garment and then weighted, so it moved a whole outfit by well under a
 * point: a rain coat and a leather jacket scored the same in a downpour. This
 * scores the one layer the rain actually lands on. At full intensity it runs
 * from about −0.08 (silk on top) to +0.08 (a rain coat); light rain is 40% of
 * that. Zero when it isn't raining, so dry-day scores are unchanged, and zero
 * in snow, where warmth matters more than waterproofing: a thin rain shell
 * must not win over a wool coat at 9°F.
 */
const RAIN_SHIELD_WEIGHT = 0.20;
const rainShieldScore = (garments: OutfitSlot[], precipIntensity: PrecipIntensity, isSnowing: boolean): number => {
  const pMul = precipMultiplier(precipIntensity);
  if (pMul === 0 || isSnowing) return 0;
  const r = outermostRainResilience(garments);
  return r === null ? 0 : (r - 0.50) * RAIN_SHIELD_WEIGHT * pMul;
};

const fabricScore = (
  a: ClothingArticle,
  bucket: WeatherBucket,
  feelsLikeF: number,
  precipIntensity: PrecipIntensity,
  humidity: number,
  humidityThreshold: number,
  windMph: number,
  isSnowing: boolean,
): number => {
  const base = a.fabricType
    ? (FABRIC_WEATHER[a.fabricType]?.[bucket] ?? 0.50)
    : 0.50;

  let s = base;

  // Rain modifier: scaled by precipitation intensity and per-fabric resilience.
  // Rewards resilient fabrics and penalizes absorbent ones, proportional to intensity.
  const pMul = precipMultiplier(precipIntensity);
  if (pMul > 0) {
    const resilience = RAIN_RESILIENCE[a.fabricType ?? 'Other'] ?? 0.40;
    // Resilient fabrics (>0.5) get a bonus; absorbent fabrics (<0.5) get a penalty
    // Scaled by intensity: heavy rain = full effect, light drizzle = 40%
    const rainMod = (resilience - 0.50) * 0.24 * pMul;  // range: -0.10 to +0.10 at full intensity
    s += rainMod;
  }

  // Humidity × temperature interaction (heat index).
  // High humidity at high temps is far more oppressive than at low temps.
  // We compute a simplified heat index and scale fabric modifiers accordingly.
  // NWS simplified formula: HI = 0.5 * (T + 61.0 + (T-68)*1.2 + RH*0.094)
  // Only meaningful above ~80°F; below that, humidity affects comfort less.
  const heatIndex = feelsLikeF >= 75
    ? 0.5 * (feelsLikeF + 61.0 + (feelsLikeF - 68) * 1.2 + humidity * 0.094)
    : feelsLikeF;
  const heatStress = heatIndex >= 95 ? 'extreme' : heatIndex >= 85 ? 'high' : 'normal';

  if (heatStress !== 'normal') {
    // In heat-stress conditions, moisture-wicking is critical
    const intensity = heatStress === 'extreme' ? 1.0 : 0.6;
    if (a.fabricType === 'Synthetic' || a.fabricType === 'Polyester') s += 0.12 * intensity;
    if (a.fabricType === 'Linen')                                     s += 0.10 * intensity;
    if (a.fabricType === 'Cotton')                                    s += 0.04 * intensity;  // breathable but absorbs
    if (a.fabricType === 'Wool'  || a.fabricType === 'Fleece')        s -= 0.12 * intensity;
    if (a.fabricType === 'Leather')                                   s -= 0.10 * intensity;
  } else if (humidity > humidityThreshold) {
    // Standard humidity modifier for non-heat-stress conditions
    if (a.fabricType === 'Linen' || a.fabricType === 'Cotton') s += 0.08;
    if (a.fabricType === 'Wool'  || a.fabricType === 'Polyester') s -= 0.05;
  }

  // Wind modifier: dense/windproof fabrics score better in cold + breezy conditions
  if (windMph >= 15 && (bucket === 'cool' || bucket === 'cold' || bucket === 'freezing')) {
    const bump = windMph >= 25 ? 0.10 : 0.06;
    if (['Leather', 'Denim', 'Synthetic', 'Wool', 'Fleece'].includes(a.fabricType ?? '')) s += bump;
    if (['Linen', 'Silk', 'Cotton'].includes(a.fabricType ?? ''))                         s -= bump * 0.7;
  }

  // Snow modifier: Boots surface naturally to the top of the footwear bucket
  if (isSnowing && a.clothingType === 'Boots') s += 0.15;

  // ── Thermal alignment (uses feels-like, not raw temp) ─────────────────────
  // Blends fabric-weather (70%) with garment thermal alignment (30%) so that
  // within a single bucket, garments closer to the ideal warmth for the actual
  // feels-like temp are preferred. Garment warmth now accounts for both the
  // clothing type AND fabric material (e.g. fleece hoodie > cotton hoodie).
  const garmentW   = garmentWarmth(a);
  const ideal      = idealWarmthForFeelsLike(feelsLikeF);
  const thermalAlign = 1 - Math.min(1, Math.abs(garmentW - ideal));
  s = s * 0.70 + thermalAlign * 0.30;

  return Math.max(0, Math.min(1, s));
};

const outfitFabricScore = (
  slots: OutfitSlot[],
  bucket: WeatherBucket,
  feelsLikeF: number,
  precipIntensity: PrecipIntensity,
  humidity: number,
  humidityThreshold: number,
  windMph: number,
  isSnowing: boolean,
): number => {
  if (slots.length === 0) return 0;
  const sum = slots.reduce(
    (acc, s) => acc + fabricScore(s.article, bucket, feelsLikeF, precipIntensity, humidity, humidityThreshold, windMph, isSnowing),
    0,
  );
  return sum / slots.length;
};

// ─── 3b. Color harmony scoring ────────────────────────────────────────────────
// Pure helpers live in ./outfit/colorHarmony and ./outfit/seasons.

const outfitColorScore = (slots: OutfitSlot[], profile?: UserPreferenceProfile): number => {
  const outfitColors = slots.map(s => s.article.color).filter(Boolean) as string[];
  if (outfitColors.length < 2) return 0.70;  // single color → neutral score

  let total = 0, pairs = 0, minPair = 1.0;
  for (let i = 0; i < outfitColors.length; i++) {
    for (let j = i + 1; j < outfitColors.length; j++) {
      const h = pairHarmony(outfitColors[i], outfitColors[j]);
      total += h;
      pairs++;
      if (h < minPair) minPair = h;
    }
  }
  const harmonyAvg = pairs > 0 ? total / pairs : 0.70;

  // Blend average (70%) with worst pair (30%) so a single clash isn't hidden
  // in a 4–5 item outfit. This makes swap suggestions more actionable.
  const blended = harmonyAvg * 0.70 + minPair * 0.30;

  // Add seasonal bonus + learned color pairing bonus — additive, capped at 1.0
  const seasonal = seasonalBonus(outfitColors);
  const pairing  = profile ? colorPairingBonus(outfitColors, profile) : 0;
  return Math.min(1.0, blended + seasonal + pairing);
};

// Returns the outfit slot whose color clashes most with the rest, or null if
// no meaningful clash exists. Used to generate targeted swap suggestions.
const findClashingArticle = (slots: OutfitSlot[]): OutfitSlot | null => {
  const coloredSlots = slots.filter(
    s => s.article.color && !COLOR_NEUTRALS.has(s.article.color),
  );
  if (coloredSlots.length < 2) return null;

  let minAvg = Infinity, worst: OutfitSlot | null = null;
  for (const slot of coloredSlots) {
    const coloredOthers = slots.filter(s => s !== slot && s.article.color);
    if (coloredOthers.length === 0) continue;
    const avg = coloredOthers.reduce(
      (sum, other) => sum + pairHarmony(slot.article.color!, other.article.color!),
      0,
    ) / coloredOthers.length;
    if (avg < minAvg) { minAvg = avg; worst = slot; }
  }
  return minAvg < 0.65 ? worst : null;
};

// ─── 3c. Style alignment scoring ─────────────────────────────────────────────
// Each clothing style has affinities for certain clothing types, categories,
// and fabrics. Scores are additive and capped at 1.

const STYLE_AFFINITIES: Record<string, { types: string[]; categories: string[]; fabrics: string[] }> = {
  Casual:           { types: ['T-Shirt','Jeans','Sneakers','Hoodie','Cap','Shorts'],         categories: ['Casual','Lounge'],               fabrics: ['Cotton','Denim'] },
  'Business Casual':{ types: ['Shirt','Blouse','Pants','Shoes','Belt','Watch'],               categories: ['Business Casual'],               fabrics: ['Cotton','Silk','Polyester','Wool'] },
  Formal:           { types: ['Shirt','Blouse','Pants','Dress','Shoes','Belt','Watch','Bag'], categories: ['Formal'],                        fabrics: ['Silk','Wool','Cotton','Leather'] },
  Athletic:         { types: ['T-Shirt','Shorts','Sneakers','Socks'],                         categories: ['Athletic'],                      fabrics: ['Synthetic','Polyester','Cotton'] },
  Streetwear:       { types: ['Hoodie','Sneakers','Jeans','Cap','Jacket'],                    categories: ['Casual','Streetwear'],           fabrics: ['Cotton','Denim','Synthetic'] },
  Minimalist:       { types: ['T-Shirt','Shirt','Pants','Sneakers','Shoes'],                  categories: ['Casual','Business Casual'],      fabrics: ['Cotton','Linen','Silk'] },
  Outdoor:          { types: ['Jacket','Coat','Boots','Pants'],                               categories: ['Outdoor'],                       fabrics: ['Synthetic','Wool','Leather','Fleece'] },
  Urban:            { types: ['Jacket','Jeans','Sneakers','Hoodie','Cap'],                    categories: ['Casual'],                        fabrics: ['Denim','Cotton','Synthetic'] },
  Cozy:             { types: ['Hoodie','Sweater','Pants','Sneakers'],                         categories: ['Lounge','Casual'],               fabrics: ['Fleece','Wool','Cotton'] },
  Preppy:           { types: ['Shirt','Blouse','Pants','Shoes','Belt'],                       categories: ['Business Casual','Casual'],      fabrics: ['Cotton','Wool','Denim'] },
};

const articleStyleScore = (a: ClothingArticle, style: string): number => {
  const aff = STYLE_AFFINITIES[style];
  if (!aff) return 0.50;

  let s = 0.25; // baseline — every item contributes something
  if (aff.types.includes(a.clothingType))                                        s += 0.45;
  if (articleCategories(a).some(cat => aff.categories.includes(cat)))            s += 0.20;
  if (a.fabricType && aff.fabrics.includes(a.fabricType))                        s += 0.10;
  return Math.min(1, s);
};

const outfitStyleScore = (slots: OutfitSlot[], style: string): number => {
  if (slots.length === 0) return 0;
  return slots.reduce((sum, s) => sum + articleStyleScore(s.article, style), 0) / slots.length;
};

// ─── 3c-bis. Occasion formality scoring ──────────────────────────────────────
// Optional context signal that adjusts which items feel appropriate.
// 'work' penalizes very casual items; 'weekend' rewards relaxed pieces;
// 'date' rewards polished items; 'athletic' strongly rewards sport gear.

const OCCASION_FORMALITY: Record<string, number> = {
  // 0 = very casual, 1 = very formal
  'T-Shirt': 0.15, Hoodie: 0.20, Shorts: 0.15, Cap: 0.10,
  Jeans: 0.30, Sneakers: 0.25, Sandals: 0.10,
  Shirt: 0.60, Blouse: 0.65, Pants: 0.55, Shoes: 0.60,
  Belt: 0.55, Watch: 0.50, Dress: 0.70, Coat: 0.60,
  Jacket: 0.50, Sweater: 0.45, Boots: 0.50, Skirt: 0.50,
};

/** Target formality range for each occasion (min, ideal, max). */
const OCCASION_TARGETS: Record<OutfitOccasion, { min: number; ideal: number; max: number }> = {
  everyday: { min: 0.00, ideal: 0.35, max: 1.00 },  // no penalty
  work:     { min: 0.40, ideal: 0.60, max: 0.85 },
  weekend:  { min: 0.00, ideal: 0.25, max: 0.55 },
  date:     { min: 0.35, ideal: 0.55, max: 0.80 },
  outdoor:  { min: 0.00, ideal: 0.30, max: 0.60 },
  athletic: { min: 0.00, ideal: 0.15, max: 0.35 },
};

/**
 * Returns 0–1 score for how well an outfit fits an occasion.
 * Measures average formality of pieces against the occasion's target range.
 */
const occasionScore = (slots: OutfitSlot[], occasion: OutfitOccasion): number => {
  if (occasion === 'everyday') return 0.70; // neutral — no filtering
  const target = OCCASION_TARGETS[occasion];
  if (!target || slots.length === 0) return 0.70;

  const avgFormality = slots.reduce(
    (sum, s) => sum + (OCCASION_FORMALITY[s.article.clothingType] ?? 0.40),
    0,
  ) / slots.length;

  // Score based on distance from ideal
  const dist = Math.abs(avgFormality - target.ideal);
  // Penalty for being outside the acceptable range
  const outOfRange = avgFormality < target.min
    ? target.min - avgFormality
    : avgFormality > target.max
      ? avgFormality - target.max
      : 0;

  return Math.max(0, Math.min(1, 1.0 - dist * 0.8 - outOfRange * 1.5));
};

// ─── 3d. Simplicity / neutrality scoring ─────────────────────────────────────
// Classic styling principle: neutral base + at most one accent color.

const simplicityScore = (slots: OutfitSlot[]): number => {
  const colors = slots.map(s => s.article.color).filter(Boolean) as string[];
  if (colors.length === 0) return 0.60;

  const accents = colors.filter(c => !NEUTRAL_BASE_COLORS.has(c)).length;

  // All neutrals: clean, timeless
  if (accents === 0) return 0.85;
  // One accent pop: ideal
  if (accents === 1) return 1.00;
  // Two accents: ok if color wheel says they work
  if (accents === 2) return 0.60;
  // Three+ accents: busy
  return 0.30;
};

// ─── 3e. User preference scoring ─────────────────────────────────────────────

const outfitPreferenceScore = (slots: OutfitSlot[], profile: UserPreferenceProfile): number => {
  if (slots.length === 0) return 0.50;
  const scores = slots.map(s => articlePreferenceScore(s.article, profile));
  return scores.reduce((a, b) => a + b, 0) / scores.length;
};

// ─── 3f. Accessory scoring ───────────────────────────────────────────────────
// Accessories never enter the averages above. Each one lifts or lowers the
// finished outfit by how well it fits: 0.5 changes nothing, and the extremes
// move the score by ACCESSORY_LIFT / 2 (5 points).

const ACCESSORY_LIFT = 0.10;

/** Worn daily by the people who wear them, so repeating them isn't a repeat. */
const DAILY_ACCESSORIES = new Set(['Watch', 'Belt', 'Jewelry']);

/** Styles a cap works against. */
const DRESSY_STYLES = new Set(['Business Casual', 'Formal']);

interface AccessoryContext extends AccessoryWeather {
  settings:     Settings;
  recentlyWorn: RecentlyWorn;
  profile:      UserPreferenceProfile;
}

/** Like articleStyleScore, except that a style not listing an accessory has no
 *  opinion on it (0.5): no style lists gloves, and none of them minds gloves. */
const accessoryStyleScore = (a: ClothingArticle, style: string): number => {
  const aff = STYLE_AFFINITIES[style];
  if (!aff || aff.types.includes(a.clothingType)) return articleStyleScore(a, style);
  if (a.clothingType === 'Cap' && DRESSY_STYLES.has(style)) return 0.10;
  let s = 0.50;
  if (articleCategories(a).some(cat => aff.categories.includes(cat))) s += 0.20;
  if (a.fabricType && aff.fabrics.includes(a.fabricType))             s += 0.10;
  return s;
};

/** 0–1 harmony between an accessory and everything else being worn. */
const accessoryColorScore = (a: ClothingArticle, others: OutfitSlot[]): number => {
  const otherColors = others.map(s => s.article.color).filter(Boolean) as string[];
  if (!a.color || otherColors.length === 0) return 0.70;
  const pairs = otherColors.map(c => pairHarmony(a.color!, c));
  const avg = pairs.reduce((x, y) => x + y, 0) / pairs.length;
  const score = avg * 0.70 + Math.min(...pairs) * 0.30;
  // A new color on top of two accents makes the outfit busy, however well it pairs.
  const accents = otherColors.filter(c => !NEUTRAL_BASE_COLORS.has(c)).length;
  const addsAccent = !COLOR_NEUTRALS.has(a.color) && !otherColors.includes(a.color);
  return addsAccent && accents >= 2 ? score * 0.5 : score;
};

const accessoryFit = (
  a:        ClothingArticle,
  garments: OutfitSlot[],
  others:   OutfitSlot[],
  styles:   string[],
  ctx:      AccessoryContext,
): number => {
  const weather = accessoryWeatherFit(a, ctx, a.fabricType ? RAIN_RESILIENCE[a.fabricType] : undefined);
  const style   = Math.max(...styles.map(s => accessoryStyleScore(a, s)));
  const color   = accessoryColorScore(a, others);
  // Relative to the clothes: is this something they wear more or less than the rest?
  const preference = 0.5 + (articlePreferenceScore(a, ctx.profile) - outfitPreferenceScore(garments, ctx.profile)) * 0.5;

  let fit = weather * 0.40 + style * 0.30 + color * 0.15 + preference * 0.15;

  // The wrong accessory for the occasion counts against it (a belt at the gym).
  const occasion = ctx.settings.occasion ?? 'everyday';
  if (occasion !== 'everyday' && OCCASION_FORMALITY[a.clothingType] !== undefined) {
    fit += Math.min(0, occasionScore([{ role: 'accessory', article: a }], occasion) - 0.60) * 0.8;
  }
  if (!DAILY_ACCESSORIES.has(a.clothingType)) fit -= recencyPenaltyForArticle(a._id, ctx.recentlyWorn);

  return Math.max(0, Math.min(1, fit));
};

/** What a set of accessories adds to (or takes from) an outfit's 0–1 score. */
const accessoryLift = (
  garments:    OutfitSlot[],
  accessories: OutfitSlot[],
  styles:      string[],
  ctx:         AccessoryContext,
): number =>
  accessories.reduce((sum, slot) => {
    const others = [...garments, ...accessories.filter(o => o !== slot)];
    return sum + (accessoryFit(slot.article, garments, others, styles, ctx) - 0.5) * ACCESSORY_LIFT;
  }, 0);

const stylesOf = (settings: Settings): string[] =>
  settings.clothingStyles?.length ? settings.clothingStyles : [settings.clothingStyle ?? 'Casual'];

// ─── 4. Outfit composite scorer ───────────────────────────────────────────────

/**
 * Personalization level for external callers (e.g. the UI score badge).
 * Mirrors the thresholds in userPreferences.ts without a circular import.
 */
export const personalizedScoreLevel = (totalOutfits: number): 'none' | 'learning' | 'active' =>
  totalOutfits >= PERSONALIZATION_THRESHOLD ? 'active' :
  totalOutfits >= LEARNING_THRESHOLD        ? 'learning' : 'none';

// Scoring weights vary by weather extremity — fabric matters more when comfort is critical.
// Preference weight scales up as the user logs more outfits (personal style ranker).
const getWeights = (bucket: WeatherBucket, totalOutfits: number) => {
  const extreme = bucket === 'freezing' || bucket === 'hot';
  const base = extreme
    ? { fabric: 0.40, color: 0.22, style: 0.22, simplicity: 0.08, preference: 0.08 }
    : { fabric: 0.30, color: 0.25, style: 0.25, simplicity: 0.10, preference: 0.10 };

  // Graduated personalization: preference weight grows as data accumulates.
  // Surplus is taken proportionally from fabric/color/style/simplicity so weights sum to 1.
  const boost =
    totalOutfits >= PERSONALIZATION_THRESHOLD ? 2.5 :
    totalOutfits >= LEARNING_THRESHOLD        ? 1.5 : 1.0;

  if (boost === 1.0) return base;

  const newPref   = Math.min(0.25, base.preference * boost);
  const delta     = newPref - base.preference;
  const nonPrefSum = 1 - base.preference;
  const scale     = (nonPrefSum - delta) / nonPrefSum;

  return {
    fabric:     base.fabric     * scale,
    color:      base.color      * scale,
    style:      base.style      * scale,
    simplicity: base.simplicity * scale,
    preference: newPref,
  };
};

// ─── Recency decay ─────────────��───────────────────────────���─────────────────
// Items worn yesterday get a full penalty; items worn 5 days ago get almost none.
// Exponential decay: penalty = base / (1 + daysSinceWorn).
// This naturally rotates the wardrobe without hard-blocking repeated items.
const RECENCY_PENALTY_BASE     = 0.15;   // penalty for item worn today/yesterday
const RECENCY_PENALTY_MAX      = 0.25;   // cap for entire outfit

const recencyPenaltyForArticle = (id: string, worn: RecentlyWorn): number => {
  if (worn instanceof Map) {
    const days = worn.get(id);
    if (days === undefined) return 0;
    // Exponential decay: worn today = full penalty, 3 days ago ≈ 25%, 7 days ago ≈ 12%
    return RECENCY_PENALTY_BASE / (1 + days);
  }
  // Legacy Set — flat penalty if present
  return worn.has(id) ? RECENCY_PENALTY_BASE * 0.67 : 0;
};

interface ScoredCombo {
  slots:     OutfitSlot[];
  score:     number;           // 0–100
  breakdown: ScoreBreakdown;
  // Unrounded parts, so mood selection can swap in another style's score
  // without re-scoring the whole combo (see restyle).
  raw:         number;         // pre-clamp composite
  styleRaw:    number;
  styleWeight: number;
}

/** Scores an outfit: the clothes on their own, plus what its accessories add. */
const scoreCombo = (
  slots:          OutfitSlot[],
  bucket:         WeatherBucket,
  feelsLikeF:     number,
  precipIntensity: PrecipIntensity,
  humidity:       number,
  windMph:        number,
  isSnowing:      boolean,
  uvHigh:         boolean,
  settings:       Settings,
  recentlyWorn:   RecentlyWorn,
  profile:        UserPreferenceProfile,
): ScoredCombo => {
  const accessories = slots.filter(s => s.role === 'accessory');
  const clothes     = slots.filter(s => s.role !== 'accessory');
  // Every garment removed by hand: the accessories are all there is to score.
  const garments    = clothes.length > 0 ? clothes : slots;
  const styles      = stylesOf(settings);

  const fabric     = outfitFabricScore(garments, bucket, feelsLikeF, precipIntensity, humidity, settings.humidityPreference, windMph, isSnowing);
  const color      = outfitColorScore(garments, profile);
  const style      = Math.max(...styles.map(s => outfitStyleScore(garments, s)));
  const simplicity = simplicityScore(garments);
  const preference = outfitPreferenceScore(garments, profile);
  const occasion   = occasionScore(garments, settings.occasion ?? 'everyday');

  const weights = getWeights(bucket, profile.totalOutfits);

  const recencyPenalty = Math.min(
    garments.reduce((sum, s) => sum + recencyPenaltyForArticle(s.article._id, recentlyWorn), 0),
    RECENCY_PENALTY_MAX,
  );

  // Occasion modifier: when occasion is set (not 'everyday'), it acts as a
  // multiplier on the style weight — appropriate occasions amplify style fit,
  // inappropriate ones dampen it. Keeps total weight budget stable.
  const occasionMod = (settings.occasion && settings.occasion !== 'everyday')
    ? (occasion - 0.50) * 0.12  // range: -0.06 to +0.06
    : 0;

  const raw =
    fabric     * weights.fabric     +
    color      * weights.color      +
    style      * weights.style      +
    simplicity * weights.simplicity +
    preference * weights.preference
    + occasionMod
    + rainShieldScore(garments, precipIntensity, isSnowing)
    - recencyPenalty
    + (clothes.length > 0
        ? accessoryLift(clothes, accessories, styles, { bucket, uvHigh, precipIntensity, settings, recentlyWorn, profile })
        : 0);

  return {
    slots,
    score: Math.round(Math.max(0, Math.min(1, raw)) * 100),
    breakdown: {
      fabric:     Math.round(fabric     * 100),
      color:      Math.round(color      * 100),
      style:      Math.round(style      * 100),
      simplicity: Math.round(simplicity * 100),
      preference: Math.round(preference * 100),
    },
    raw,
    styleRaw:    style,
    styleWeight: weights.style,
  };
};

/** The combo scored for one style instead of the best of the user's styles.
 *  Style is the only term that depends on it, so only that term is swapped.
 *  For clothes alone: accessories are added afterwards, for that same style. */
const restyle = (combo: ScoredCombo, styleName: string): ScoredCombo => {
  const style = outfitStyleScore(combo.slots, styleName);
  const raw   = combo.raw + (style - combo.styleRaw) * combo.styleWeight;
  return {
    ...combo,
    score:     Math.round(Math.max(0, Math.min(1, raw)) * 100),
    breakdown: { ...combo.breakdown, style: Math.round(style * 100) },
    raw,
    styleRaw:  style,
  };
};

/** The combo finished with the accessories that suit it, in the given styles. */
const withAccessories = <T extends ScoredCombo>(
  combo:       T,
  accessories: ClothingArticle[],
  styles:      string[],
  ctx:         AccessoryContext,
): T => {
  const toSlots = (picked: ClothingArticle[]): OutfitSlot[] =>
    picked.map(article => ({ role: 'accessory', article }));
  const lift = (picked: ClothingArticle[]) => accessoryLift(combo.slots, toSlots(picked), styles, ctx);

  const picked = pickAccessories(accessories, accessoryNeeds(ctx), lift);
  const raw    = combo.raw + lift(picked);
  return {
    ...combo,
    slots: [...combo.slots, ...toSlots(picked)],
    score: Math.round(Math.max(0, Math.min(1, raw)) * 100),
    raw,
  };
};

// ─── 5. Combination generator + engine entry point ───────────────────────────

/**
 * Maximum articles per role bucket to consider during combination generation.
 * Pre-filtering by individual fabric score keeps the search space tractable
 * for large wardrobes while ensuring quality candidates are included.
 *
 * This is a *multiplied* dimension — the enumerated cross-product is roughly
 * top×bottom×mid×outer×shoe, so the cost grows ~polynomially with
 * this cap. 6 keeps the six most weather-appropriate items per role (ample for
 * three diverse suggestions) while cutting the search space ~3× versus 8, which
 * is what pushed generation into multi-second territory on large wardrobes.
 */
const BUCKET_CAP = 6;

const topNByFabric = (
  articles: ClothingArticle[],
  bucket: WeatherBucket,
  feelsLikeF: number,
  precipIntensity: PrecipIntensity,
  humidity: number,
  humidityThreshold: number,
  windMph: number,
  isSnowing: boolean,
): ClothingArticle[] =>
  [...articles]
    .sort((a, b) =>
      fabricScore(b, bucket, feelsLikeF, precipIntensity, humidity, humidityThreshold, windMph, isSnowing) -
      fabricScore(a, bucket, feelsLikeF, precipIntensity, humidity, humidityThreshold, windMph, isSnowing)
    )
    .slice(0, BUCKET_CAP);

// ─── Headline copy ─────────────────────────────────────────────────────────────

const headline = (b: WeatherBucket): string =>
  b === 'hot'      ? "It's hot — keep it light."     :
  b === 'warm'     ? "Nice out — here's what works." :
  b === 'cool'     ? "A bit cool — layer up."        :
  b === 'cold'     ? "Bundle up today."              :
                     "Dress warm — it's freezing.";

// ─── Notes builder ────────────────────────────────────────────────────────────

interface NotesContext {
  bucket:           WeatherBucket;
  precipIntensity:  PrecipIntensity;
  windMph:          number;
  uvHigh:           boolean;
  uvIndexText:      string;
  isSnowing:        boolean;
  settings:         Settings;
  aqiHigh?:         boolean;
  pollenHigh?:      boolean;
  /** The layering engine's verdict, which also decided the mid/outer slots. */
  needsMid:         boolean;
  needsOuter:       boolean;
  /** Whether the closet (weather- and gender-filtered) has each kind of piece. */
  closetHas: {
    outerwear: boolean;
    midLayer:  boolean;
    footwear:  boolean;
    boots:     boolean;
  };
}

const buildNotes = (
  slots:     OutfitSlot[],
  breakdown: ScoreBreakdown,
  ctx:       NotesContext,
): string[] => {
  const notes: string[] = [];

  // ── Wardrobe gap notes ────────────────────────────────────────────────
  // Closet-level: a needed outer layer is always in the outfit when the closet
  // has one, so these only fire when there's nothing to wear.
  const coldBucket = ctx.bucket === 'cool' || ctx.bucket === 'cold' || ctx.bucket === 'freezing';
  if (coldBucket && ctx.needsOuter && !ctx.closetHas.outerwear) {
    notes.push(
      ctx.bucket === 'freezing' || ctx.bucket === 'cold'
        ? 'No coat in your closet — add one for cold days.'
        : 'A light jacket would work well today.',
    );
  }
  if (!ctx.closetHas.footwear) {
    notes.push('No footwear in your closet yet.');
  }

  // ── Condition notes ───────────────────────────────────────────────────
  if (ctx.isSnowing) {
    if (ctx.precipIntensity === 'heavy')
      notes.push('Heavy snow expected — a warm, water-resistant outer layer is strongly recommended.');
    else if (ctx.precipIntensity === 'moderate')
      notes.push('Snow expected — a warm, water-resistant outer layer is recommended.');
    else if (ctx.precipIntensity === 'light')
      notes.push('Light snow possible — a warm outer layer that brushes off easily helps.');
  } else if (ctx.precipIntensity === 'heavy')
    notes.push('Heavy rain expected — waterproof layers strongly recommended.');
  else if (ctx.precipIntensity === 'moderate')
    notes.push('Rain expected — a water-resistant layer is recommended.');
  else if (ctx.precipIntensity === 'light')
    notes.push('Light rain possible — consider a layer you can wipe down.');

  if (ctx.isSnowing && !slots.some(s => s.article.clothingType === 'Boots')) {
    notes.push('Snow expected — boots would serve you better.');
  }

  if (ctx.windMph >= 20 && (ctx.bucket === 'cool' || ctx.bucket === 'cold' || ctx.bucket === 'freezing')) {
    notes.push('Windy today — wind-resistant fabrics like Denim or Leather help.');
  }

  if (ctx.uvHigh && !slots.some(s => s.article.clothingType === 'Hat' || s.article.clothingType === 'Cap')) {
    notes.push(`UV is ${ctx.uvIndexText} today — a hat would help protect you.`);
  }

  if (ctx.aqiHigh) {
    const hasAsthma = ctx.settings.sensitivities?.asthma;
    const syntheticSlots = slots.filter(s =>
      s.article.fabricType === 'Polyester' || s.article.fabricType === 'Synthetic',
    );
    if (hasAsthma) {
      notes.push('Air quality is poor today — choose breathable natural fabrics (Cotton, Linen) and consider a mask outdoors.');
    } else if (syntheticSlots.length > 0) {
      notes.push('Air quality is reduced today — breathable fabrics like Cotton or Linen are more comfortable.');
    } else {
      notes.push('Air quality is reduced today — limit outdoor exposure during peak hours.');
    }
  }

  if (ctx.pollenHigh) {
    const hasAllergies = ctx.settings.sensitivities?.allergies;
    const naturalFabricSlots = slots.filter(s =>
      s.article.fabricType === 'Cotton' || s.article.fabricType === 'Linen' || s.article.fabricType === 'Wool',
    );
    if (hasAllergies && naturalFabricSlots.length > 0) {
      const names = naturalFabricSlots.map(s => articleDisplayName(s.article)).join(' & ');
      notes.push(`High pollen today — natural fabrics like ${names.split(' & ')[0]}'s fabric can trap allergens. Machine-washable synthetics are easier to clean after outdoor exposure.`);
    } else if (hasAllergies) {
      notes.push('High pollen today — shower and change clothes after spending time outdoors.');
    } else {
      notes.push('Pollen levels are high today — allergy sufferers should take precautions.');
    }
  }

  // ── Fabric care warnings (rain-sensitive items) ────────────────────────
  if (ctx.precipIntensity !== 'none') {
    for (const slot of slots) {
      const fabric = slot.article.fabricType ?? '';
      const warning = RAIN_FRAGILE[fabric];
      if (warning) {
        const name = articleDisplayName(slot.article);
        if (ctx.precipIntensity === 'heavy' || ctx.precipIntensity === 'moderate') {
          notes.push(`⚠ Your ${name} (${fabric}) can be ${warning} — strongly consider swapping it today.`);
        } else {
          notes.push(`Your ${name} (${fabric}) can be ${warning} — keep an eye on the sky.`);
        }
      }
    }
    // Leather gets a softer warning (water-resistant but can stain over time)
    const leatherItems = slots.filter(s => s.article.fabricType === 'Leather');
    if (leatherItems.length > 0 && (ctx.precipIntensity === 'heavy' || ctx.precipIntensity === 'moderate')) {
      const names = leatherItems.map(s => articleDisplayName(s.article)).join(' & ');
      notes.push(`Your ${names} (Leather) can water-stain in heavy rain — treat with protectant or swap.`);
    }
  }

  // ── Score-based notes ─────────────────────────────────────────────────
  if (breakdown.color < 55) {
    // The color score covers the clothes, so the piece to swap is one of them.
    const worst = findClashingArticle(slots.filter(s => s.role !== 'accessory'));
    if (worst) {
      const name = articleDisplayName(worst.article);
      notes.push(`Color harmony is low (${breakdown.color}/100) — consider swapping the ${name}.`);
    }
  }

  if (breakdown.fabric < 45) {
    notes.push(`Fabric suitability is low (${breakdown.fabric}/100) — these materials may not suit today's weather.`);
  }

  if (breakdown.style < 50) {
    const styleLabel = stylesOf(ctx.settings).join(' / ');
    notes.push(`Style alignment is low (${breakdown.style}/100) — some pieces don't fit your ${styleLabel} style.`);
  }

  // ── Care notes ────────────────────────────────────────────────────────
  const dryCleanItems = slots.filter(
    s => s.article.fabricType && DRY_CLEAN_FABRICS.has(s.article.fabricType),
  );
  if (dryCleanItems.length > 0) {
    const names = dryCleanItems.map(s => articleDisplayName(s.article)).join(' & ');
    notes.push(`Dry-clean recommended for: ${names}.`);
  }

  return notes;
};

// ─── Widget accessory alerts ───────────────────────────────────────────────────
// Same gaps as the "wardrobe gap"/condition notes above, but as structured flags
// instead of English strings — consumed by the widget's glyph row, which can't
// substring-match prose without risking drift from the copy above.

const buildAccessoryAlerts = (slots: OutfitSlot[], ctx: NotesContext): AccessoryAlerts => ({
  rain:         ctx.precipIntensity,
  missingBoots: ctx.isSnowing && !slots.some(s => s.article.clothingType === 'Boots'),
  missingHat:   ctx.uvHigh && !slots.some(s => s.article.clothingType === 'Hat' || s.article.clothingType === 'Cap'),
  uvIndexText:  ctx.uvIndexText,
});

// ─── Wardrobe gaps ─────────────────────────────────────────────────────────────
// What the closet is missing for today's weather, as structured signals for
// wardrobeGaps (the "consider adding one" cards). Closet-level, so they're the
// same for every outfit in a generation, and someone who owns a raincoat is
// never told to buy one because it rained.

const buildGaps = (ctx: NotesContext): GapType[] => {
  const gaps: GapType[] = [];
  if (ctx.needsOuter && !ctx.closetHas.outerwear) {
    if (ctx.bucket === 'cold' || ctx.bucket === 'freezing') gaps.push('missing_coat');
    else if (ctx.bucket === 'cool')                         gaps.push('missing_jacket');
    if (ctx.precipIntensity === 'moderate' || ctx.precipIntensity === 'heavy') gaps.push('missing_rain_layer');
  }
  if (ctx.needsMid && !ctx.closetHas.midLayer) gaps.push('missing_mid_layer');
  if (ctx.isSnowing && !ctx.closetHas.boots)   gaps.push('missing_boots');
  if (!ctx.closetHas.footwear)                 gaps.push('missing_footwear');
  return gaps;
};

// ─── Main: generate top-K ranked outfits ──────────────────────────────────────

/** Bumped whenever scoring weights/logic change meaningfully, so training data
 *  can distinguish which engine produced a logged score. */
export const ENGINE_VERSION = 3;

interface DerivedWeatherContext {
  feelsLikeF:         number;
  precipIntensity:    PrecipIntensity;
  humidity:           number;
  windMph:            number;
  uvIndexText:        string;
  isSnowing:          boolean;
  uvHigh:             boolean;
  effectiveFeelsLike: number;
  bucket:             WeatherBucket;
}

const deriveWeatherContext = (
  weather:   CurrentWeather,
  settings:  Settings,
  forecasts: Forecast[],
): DerivedWeatherContext => {
  const feelsLikeF       = weather.RealFeelTemperature.Imperial.Value;
  const precipIntensity  = classifyPrecipitation(weather);
  const humidity         = weather.RelativeHumidity;
  const windMph          = weather.Wind.Speed.Imperial.Value;
  const uvIndexText      = weather.UVIndexText ?? '';
  const isSnowing        = /snow/i.test(weather.WeatherText ?? '');
  const uvHigh           = UV_HIGH_LABELS.has(uvIndexText);

  // Time-of-day warmth adjustment: in the morning (before noon) the user is
  // dressing for the full day ahead, which may include cooler temps later. We
  // blend the current feels-like with the forecast low so the ideal warmth
  // leans warmer. By afternoon the current reading is representative.
  const currentHour = new Date().getHours();
  let effectiveFeelsLike = feelsLikeF;
  if (forecasts.length > 0 && currentHour < 12) {
    const feelsOffset = feelsLikeF - weather.Temperature.Imperial.Value;
    const forecastTemps = forecasts.map(f => f.Temperature.Value + feelsOffset);
    const forecastLow = Math.min(...forecastTemps);
    // Blend factor: at 6 AM lean 40% toward the day's low; at 11 AM lean 10%
    const blendFactor = Math.max(0.10, 0.40 - (currentHour - 6) * 0.05);
    effectiveFeelsLike = feelsLikeF * (1 - blendFactor) + forecastLow * blendFactor;
  }
  const bucket = getWeatherBucket(effectiveFeelsLike, settings.hiTempThreshold, settings.lowTempThreshold);

  return { feelsLikeF, precipIntensity, humidity, windMph, uvIndexText, isSnowing, uvHigh, effectiveFeelsLike, bucket };
};

/** The layering context generateOutfits judges layers by, for callers that
 *  re-phrase its advice (genericOutfit) and must agree with its slots. */
export const buildOutfitLayeringContext = (
  weather:   CurrentWeather,
  settings:  Settings,
  forecasts: Forecast[] = [],
): LayeringContext =>
  buildLayeringContext({
    weather, forecasts, settings,
    dressingTemp: deriveWeatherContext(weather, settings, forecasts).effectiveFeelsLike,
  });

/** The weather/settings snapshot to stamp on a wear-log entry, derived exactly
 *  as generateOutfits derives its own scoring context (same bucket, same
 *  morning warmth blend) so training data matches what the engine saw. */
export const buildWearContext = (
  weather:   CurrentWeather,
  settings:  Settings,
  forecasts: Forecast[] = [],
): WearContext => {
  const ctx = deriveWeatherContext(weather, settings, forecasts);
  return {
    feelsLikeF:      ctx.feelsLikeF,
    bucket:          ctx.bucket,
    precipIntensity: ctx.precipIntensity,
    humidity:        ctx.humidity,
    windMph:         ctx.windMph,
    isSnowing:       ctx.isSnowing,
    hourOfDay:       new Date().getHours(),
    occasion:        settings.occasion,
    styles:          settings.clothingStyles?.length
      ? settings.clothingStyles
      : settings.clothingStyle ? [settings.clothingStyle] : undefined,
  };
};

/**
 * Articles that can be worn today, bucketed by role: weather-appropriate and
 * matching the wardrobe's gender preference (unisex items and "All" users
 * always pass).
 */
const eligibleByRole = (
  articles: ClothingArticle[],
  bucket:   WeatherBucket,
  settings: Settings,
): Map<OutfitRole, ClothingArticle[]> => {
  const userGender = settings.gender ?? 'All';
  const byRole = new Map<OutfitRole, ClothingArticle[]>();
  for (const a of articles) {
    if (!isWeatherAppropriate(a, bucket)) continue;
    const itemGender = a.gender ?? 'Unisex';
    if (userGender !== 'All' && itemGender !== 'Unisex' && itemGender !== userGender) continue;
    const r = roleOf(a);
    if (!byRole.has(r)) byRole.set(r, []);
    byRole.get(r)!.push(a);
  }
  return byRole;
};

const buildNotesContext = (
  weather:     CurrentWeather,
  ctx:         Pick<DerivedWeatherContext, 'bucket' | 'precipIntensity' | 'windMph' | 'uvHigh' | 'uvIndexText' | 'isSnowing'>,
  settings:    Settings,
  layeringCtx: LayeringContext,
  byRole:      Map<OutfitRole, ClothingArticle[]>,
): NotesContext => ({
  ...ctx,
  settings,
  aqiHigh:    weather.AirQualityText  ? AQI_HIGH_LABELS.has(weather.AirQualityText)  : undefined,
  pollenHigh: weather.PollenCategory  ? POLLEN_HIGH_LABELS.has(weather.PollenCategory) : undefined,
  needsMid:   layeringCtx.needsMid,
  needsOuter: layeringCtx.needsOuter,
  // From byRole, before capping: what the closet can offer today, not what
  // the chosen outfit happens to contain.
  closetHas: {
    outerwear: (byRole.get('outerwear') ?? []).length > 0,
    midLayer:  (byRole.get('midLayer')  ?? []).length > 0,
    footwear:  (byRole.get('footwear')  ?? []).length > 0,
    boots:     (byRole.get('footwear')  ?? []).some(a => a.clothingType === 'Boots'),
  },
});

/** A scored combo as a full OutfitResult: layering, notes, alerts, and the score with its layering-confidence boost. */
const toOutfitResult = (
  combo:          ScoredCombo,
  bucket:         WeatherBucket,
  layeringCtx:    LayeringContext,
  notesCtx:       NotesContext,
  gaps:           GapType[],
  isPersonalized: boolean,
  moodLabel?:     string,
): OutfitResult => {
  const layering = generateLayeringRecommendation({ context: layeringCtx, slots: combo.slots });
  const confidenceBoost = Math.round((layering.confidence - 0.5) * 6);
  return {
    status:          'ok' as OutfitStatus,
    headline:        headline(bucket),
    slots:           combo.slots,
    notes:           buildNotes(combo.slots, combo.breakdown, notesCtx),
    score:           Math.max(0, Math.min(100, combo.score + confidenceBoost)),
    scoreBreakdown:  combo.breakdown,
    layering,
    accessoryAlerts: buildAccessoryAlerts(combo.slots, notesCtx),
    isPersonalized,
    moodLabel,
    gaps,
  };
};

/** One piece that could stand in for another: the piece and the outfit it makes. */
export interface SwapOption {
  article: ClothingArticle;
  /** The whole outfit with the swap made, scored and annotated like any other. */
  outfit:  OutfitResult;
  /** Score change against the outfit as it stands now (negative = a little worse). */
  delta:   number;
}

/** Alternatives may score at most this much below the current outfit… */
export const SWAP_MAX_DROP = 12;
/** …and never below this, whatever the current outfit scores. */
export const SWAP_MIN_SCORE = 50;

/**
 * Up to `max` pieces that could replace one in an outfit and still score well,
 * best first. A stand-in has to fill the same role (a top for a top; an
 * accessory for one on the same body zone), suit today's weather, not already be
 * in the outfit, and keep the outfit within SWAP_MAX_DROP points of where it is
 * now. The outfit is re-scored exactly as generateOutfits scores, so its notes,
 * layering and score update with the swap.
 *
 * `slots` is the outfit as shown (after any pieces the user removed). Returns []
 * if the piece isn't in it or nothing else works as well today.
 */
export const swapAlternatives = (
  slots:        OutfitSlot[],
  articleId:    string,
  articles:     ClothingArticle[],
  weather:      CurrentWeather,
  settings:     Settings,
  recentlyWorn: RecentlyWorn          = new Set(),
  profile:      UserPreferenceProfile = { colors: {}, fabrics: {}, categories: {}, colorPairs: {}, totalOutfits: 0 },
  forecasts:    Forecast[]           = [],
  max:          number               = 3,
): SwapOption[] => {
  const index = slots.findIndex(s => s.article._id === articleId);
  if (index < 0) return [];
  const current = slots[index];

  const ctx = deriveWeatherContext(weather, settings, forecasts);
  const { precipIntensity, humidity, windMph, isSnowing, uvHigh, effectiveFeelsLike, bucket } = ctx;
  const byRole = eligibleByRole(articles, bucket, settings);
  const layeringCtx = buildLayeringContext({ weather, forecasts, settings, dressingTemp: effectiveFeelsLike });
  const notesCtx = buildNotesContext(weather, ctx, settings, layeringCtx, byRole);
  const gaps = buildGaps(notesCtx);
  const isPersonalized = profile.totalOutfits >= PERSONALIZATION_THRESHOLD;

  const resultFor = (candidateSlots: OutfitSlot[]) =>
    toOutfitResult(
      scoreCombo(candidateSlots, bucket, effectiveFeelsLike, precipIntensity, humidity, windMph, isSnowing, uvHigh, settings, recentlyWorn, profile),
      bucket, layeringCtx, notesCtx, gaps, isPersonalized,
    );
  const baseline = resultFor(slots).score;

  const inOutfit = new Set(slots.map(s => s.article._id));
  const candidates = (byRole.get(current.role) ?? []).filter(a =>
    !inOutfit.has(a._id) &&
    (current.role !== 'accessory' || zoneOf(a) === zoneOf(current.article)),
  );

  const options: SwapOption[] = candidates.map(article => {
    const next = slots.map((s, i) => (i === index ? { role: s.role, article } : s));
    const outfit = resultFor(next);
    return { article, outfit, delta: outfit.score - baseline };
  });

  return options
    .filter(o => o.outfit.score >= SWAP_MIN_SCORE && o.delta >= -SWAP_MAX_DROP)
    .sort((a, b) => b.outfit.score - a.outfit.score || a.article._id.localeCompare(b.article._id))
    .slice(0, max);
};

export const generateOutfits = (
  articles:     ClothingArticle[],
  weather:      CurrentWeather,
  settings:     Settings,
  recentlyWorn: RecentlyWorn          = new Set(),
  topK:         number               = 3,
  profile:      UserPreferenceProfile = { colors: {}, fabrics: {}, categories: {}, colorPairs: {}, totalOutfits: 0 },
  forecasts:    Forecast[]           = [],
): { results: OutfitResult[]; status: OutfitStatus } => {
  const __t0 = __DEV__ ? Date.now() : 0;

  // ── Early exits ──────────────────────────────────────────────────────────
  const empty_result = (status: OutfitStatus): { results: OutfitResult[]; status: OutfitStatus } => ({
    status,
    results: [{
      status,
      headline: '',
      slots:    [],
      notes:    [],
      score:    0,
      scoreBreakdown: { fabric: 0, color: 0, style: 0, simplicity: 0, preference: 0 },
    }],
  });

  if (articles.length === 0) return empty_result('empty_closet');

  // ── Weather context ───────────────────────────────────────────────────────
  const {
    feelsLikeF, precipIntensity, humidity, windMph,
    uvIndexText, isSnowing, uvHigh, effectiveFeelsLike, bucket,
  } = deriveWeatherContext(weather, settings, forecasts);

  // ── Phase 1: Hard filter → role bucketing → pre-rank per bucket ───────────
  const byRole = eligibleByRole(articles, bucket, settings);

  const cap = (role: OutfitRole) =>
    topNByFabric(byRole.get(role) ?? [], bucket, effectiveFeelsLike, precipIntensity, humidity, settings.humidityPreference, windMph, isSnowing);

  const tops        = cap('top');
  const bottoms     = cap('bottom');
  const fullBodies  = cap('fullBody');
  const midLayers   = cap('midLayer');
  const outerwears  = cap('outerwear');
  const footwears   = cap('footwear');
  // Uncapped: accessories aren't enumerated, only tried on the chosen outfits.
  const accessories = byRole.get('accessory') ?? [];

  const hasCoreTopBottom = tops.length > 0 && bottoms.length > 0;
  const hasFullBody      = fullBodies.length > 0;
  if (!hasCoreTopBottom && !hasFullBody) return empty_result('insufficient');

  // ── Phase 2: Build candidate lists for optional/conditional roles ─────────

  // The layering engine decides which layers today needs, judged at the same
  // temperature as the bucket. Mid and outer slots follow it, so the card never
  // omits a layer the layering sentence calls for, or forces one it calls
  // optional.
  const layeringCtx = buildLayeringContext({ weather, forecasts, settings, dressingTemp: effectiveFeelsLike });

  // Mid layer (Hoodie, Sweater): excluded in hot; required when needed and
  // available; otherwise optional (try with and without). The layering text
  // calls an unneeded mid layer a nice-to-have, which matches.
  // Capped at 4 to avoid combinatorial explosion with large wardrobes.
  const midOptions: (ClothingArticle | null)[] =
    bucket === 'hot' || midLayers.length === 0
      ? [null]
      : layeringCtx.needsMid
        ? midLayers.slice(0, 4)
        : [...midLayers.slice(0, 4), null];

  // Outerwear and footwear are *multiplied* dimensions in the enumeration below,
  // so they dominate the combinatorial cost on large closets (all outerwear × all
  // shoes × every core × mid × accessory). Both lists are already fabric-sorted
  // best-first, so we enumerate only the few most weather-appropriate of each.
  const OPTIONAL_ENUM_CAP = 4;
  const outerEnum = outerwears.slice(0, OPTIONAL_ENUM_CAP);
  const shoeEnum  = footwears.slice(0, OPTIONAL_ENUM_CAP);

  // Outerwear: required when needed (below the outer threshold, wind chill,
  // rain now or forecast) and available; skipped otherwise. Not optional: a
  // jacket on the card that the layering sentence says "you likely won't need"
  // is the contradiction this rule exists to prevent.
  const outerOptions: (ClothingArticle | null)[] =
    layeringCtx.needsOuter && outerEnum.length > 0 ? outerEnum : [null];

  const shoeOptions: (ClothingArticle | null)[] =
    shoeEnum.length > 0 ? shoeEnum : [null];

  // ── Phase 3: Enumerate combinations with two-pass optimization ─────────────
  // When the search space is large (>200 core combos), a cheap fabric-only first
  // pass prunes to the top 50 cores before the expensive full cross-product.
  // This keeps performance linear with closet size while preserving quality.

  const scored: ScoredCombo[] = [];

  // Build core combos (top+bottom, or full-body)
  let coreCombos: OutfitSlot[][] = [];
  for (const fb of fullBodies) {
    coreCombos.push([{ role: 'fullBody', article: fb }]);
  }
  if (hasCoreTopBottom) {
    for (const top of tops) {
      for (const bottom of bottoms) {
        coreCombos.push([
          { role: 'top',    article: top    },
          { role: 'bottom', article: bottom },
        ]);
      }
    }
  }

  // Two-pass pruning: if core combos exceed threshold, pre-rank by fabric score
  const CORE_COMBO_THRESHOLD = 200;
  const CORE_COMBO_KEEP      = 50;

  if (coreCombos.length > CORE_COMBO_THRESHOLD) {
    // Cheap pass: score only by fabric appropriateness (no color/style/preference)
    const withFabricScore = coreCombos.map(slots => ({
      slots,
      cheapScore: outfitFabricScore(slots, bucket, effectiveFeelsLike, precipIntensity, humidity, settings.humidityPreference, windMph, isSnowing),
    }));
    withFabricScore.sort((a, b) => b.cheapScore - a.cheapScore);
    coreCombos = withFabricScore.slice(0, CORE_COMBO_KEEP).map(x => x.slots);
  }

  // Enumerate the full cross-product into candidate slot arrays (cheap — no
  // scoring yet). scoreCombo (colour harmony + preference + style + notes) is the
  // hot path, so instead of scoring every candidate we cheap-score them all by
  // fabric appropriateness, keep the best SCORE_BUDGET, and only expensively
  // score those. This bounds the expensive work to a constant regardless of
  // wardrobe size — the previous code scored the entire product (tens of
  // thousands of combos, multi-second on large closets).
  const SCORE_BUDGET = 3500;

  const candidates: OutfitSlot[][] = [];
  for (const core of coreCombos) {
    for (const mid of midOptions) {
      for (const outer of outerOptions) {
        for (const shoe of shoeOptions) {
          const slots: OutfitSlot[] = [...core];
          if (mid)   slots.push({ role: 'midLayer',  article: mid   });
          if (outer) slots.push({ role: 'outerwear', article: outer });
          if (shoe)  slots.push({ role: 'footwear',  article: shoe  });
          candidates.push(slots);
        }
      }
    }
  }

  const toScore =
    candidates.length > SCORE_BUDGET
      ? candidates
          .map(slots => ({
            slots,
            cheap: outfitFabricScore(slots, bucket, effectiveFeelsLike, precipIntensity, humidity, settings.humidityPreference, windMph, isSnowing),
          }))
          .sort((a, b) => b.cheap - a.cheap)
          .slice(0, SCORE_BUDGET)
          .map(x => x.slots)
      : candidates;

  for (const slots of toScore) {
    scored.push(scoreCombo(slots, bucket, effectiveFeelsLike, precipIntensity, humidity, windMph, isSnowing, uvHigh, settings, recentlyWorn, profile));
  }

  // ── Phase 4: Sort → deduplicate → diversity filter → take top-K ──────────

  const CORE_ROLES: OutfitRole[] = ['top', 'bottom', 'fullBody', 'midLayer', 'outerwear'];

  const coreIds = (slots: OutfitSlot[]): string[] =>
    slots.filter(s => CORE_ROLES.indexOf(s.role) !== -1).map(s => s.article._id);

  const coreDifference = (a: OutfitSlot[], b: OutfitSlot[]): number => {
    const idsA = coreIds(a);
    const idsB = coreIds(b);
    const setB = new Set(idsB);
    let shared = 0;
    for (let i = 0; i < idsA.length; i++) {
      if (setB.has(idsA[i])) shared++;
    }
    const totalUnique = idsA.length + idsB.length - shared;
    return totalUnique - shared;
  };

  const comboKey = (slots: OutfitSlot[]): string =>
    slots.map(s => s.article._id).sort().join('|');

  const styleList = stylesOf(settings);
  const multiMood = styleList.length >= 2;

  type MoodCombo = ScoredCombo & { moodLabel?: string; mood?: string };
  const topList: MoodCombo[] = [];
  const seen = new Set<string>();

  const isDiverse = (combo: ScoredCombo) =>
    topList.every(picked => coreDifference(combo.slots, picked.slots) >= 2);

  if (multiMood) {
    // ── Mood-based selection: one outfit per style, then a wild card ──
    const moodSlots = topK - 1; // reserve one slot for the wild card
    for (const styleName of styleList) {
      if (topList.length >= moodSlots) break;
      const reScored = scored.map(c => ({
        ...restyle(c, styleName),
        moodLabel: `${styleName} pick` as string,
        mood:      styleName,
      }));
      reScored.sort((a, b) => b.score - a.score);

      for (const combo of reScored) {
        const key = comboKey(combo.slots);
        if (seen.has(key)) continue;
        if (!isDiverse(combo)) continue;
        seen.add(key);
        topList.push(combo);
        break;
      }
    }

    // Wild card: best overall combo not yet picked
    scored.sort((a, b) => b.score - a.score);
    for (const combo of scored) {
      if (topList.length >= topK) break;
      const key = comboKey(combo.slots);
      if (seen.has(key)) continue;
      if (!isDiverse(combo)) continue;
      seen.add(key);
      topList.push({ ...combo, moodLabel: 'Wild card' });
      break;
    }
  } else {
    // ── Single style: original top-K with diversity ──
    scored.sort((a, b) => b.score - a.score);
    for (const combo of scored) {
      const key = comboKey(combo.slots);
      if (seen.has(key)) continue;
      if (!isDiverse(combo)) continue;
      seen.add(key);
      topList.push(combo);
      if (topList.length >= topK) break;
    }
  }

  // ── Phase 5: Accessories, then notes → OutfitResult[] ─────────────────────

  const accessoryCtx: AccessoryContext = { bucket, uvHigh, precipIntensity, settings, recentlyWorn, profile };
  // In rain or snow, never add a piece the card would then warn about, even
  // when the cold calls for one: a silk scarf stays home.
  const wet = precipIntensity !== 'none' || isSnowing;
  const wearable = wet ? accessories.filter(a => !RAIN_FRAGILE[a.fabricType ?? '']) : accessories;
  const finished = topList.map(combo =>
    withAccessories(combo, wearable, combo.mood ? [combo.mood] : styleList, accessoryCtx));

  const notesCtx = buildNotesContext(weather, { bucket, precipIntensity, windMph, uvHigh, uvIndexText, isSnowing }, settings, layeringCtx, byRole);
  const gaps = buildGaps(notesCtx);

  const isPersonalized = profile.totalOutfits >= PERSONALIZATION_THRESHOLD;

  const results: OutfitResult[] = finished.map(combo =>
    toOutfitResult(combo, bucket, layeringCtx, notesCtx, gaps, isPersonalized, combo.moodLabel),
  );

  results.sort((a, b) => b.score - a.score);

  if (__DEV__) {
    const ms = Date.now() - __t0;
    if (ms > 50) {
      // eslint-disable-next-line no-console
      console.log(
        `[perf] generateOutfits: ${ms}ms — scored ${scored.length}/${candidates.length} ` +
          `(articles=${articles.length}, cores=${coreCombos.length}, ` +
          `mid=${midOptions.length}, outer=${outerOptions.length}, ` +
          `shoe=${shoeOptions.length})`,
      );
    }
  }

  return { results, status: 'ok' };
};

