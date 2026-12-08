/**
 * Accessories: what the weather asks for, and which ones finish an outfit.
 *
 * Accessories are add-ons. The clothes are chosen and scored without them, then
 * the ones that improve the outfit are added, so a watch or scarf can't lose a
 * place by pulling down the clothes' averages. The scoring itself (accessoryFit)
 * lives in outfitEngine with the style and occasion tables it shares.
 */

import type { ClothingArticle } from '../../types';
import type { PrecipIntensity, WeatherBucket } from './types';
import { precipMultiplier } from './weatherBuckets';
import { zoneOf } from './roles';

/** Most accessories in one outfit. Only pieces the weather needs can exceed it. */
export const MAX_ACCESSORIES = 2;

const WARM_FABRICS  = new Set(['Wool', 'Fleece']);
const LIGHT_FABRICS = new Set(['Silk', 'Linen', 'Cotton']);

type ByBucket = Record<WeatherBucket, number>;

// 0–1: how much sense each one makes in each kind of weather. 0.5 = no opinion.
const GLOVES:      ByBucket = { hot: 0.00, warm: 0.00, cool: 0.20, cold: 0.80, freezing: 1.00 };
const SCARF:       ByBucket = { hot: 0.00, warm: 0.05, cool: 0.60, cold: 0.90, freezing: 1.00 };
const LIGHT_SCARF: ByBucket = { hot: 0.00, warm: 0.50, cool: 0.60, cold: 0.70, freezing: 0.80 };
const HAT:         ByBucket = { hot: 0.15, warm: 0.15, cool: 0.15, cold: 0.50, freezing: 0.70 };
const WARM_HAT:    ByBucket = { hot: 0.00, warm: 0.00, cool: 0.40, cold: 0.90, freezing: 1.00 };
const CAP:         ByBucket = { hot: 0.50, warm: 0.50, cool: 0.50, cold: 0.30, freezing: 0.10 };

const weatherTable = (a: ClothingArticle): ByBucket | null => {
  const fabric = a.fabricType ?? '';
  switch (a.clothingType) {
    case 'Gloves': return GLOVES;
    case 'Scarf':  return LIGHT_FABRICS.has(fabric) ? LIGHT_SCARF : SCARF;
    case 'Hat':    return WARM_FABRICS.has(fabric) ? WARM_HAT : HAT;
    case 'Cap':    return CAP;
    default:       return null;   // belts, watches, bags… suit any weather
  }
};

/** A hat or cap that makes sense in the sun: a wool beanie doesn't, unless it's cold. */
const isSunHat = (a: ClothingArticle, bucket: WeatherBucket): boolean => {
  if (a.clothingType === 'Cap') return true;
  if (a.clothingType !== 'Hat') return false;
  return !WARM_FABRICS.has(a.fabricType ?? '') || (bucket !== 'hot' && bucket !== 'warm');
};

export interface AccessoryWeather {
  bucket:          WeatherBucket;
  uvHigh:          boolean;
  precipIntensity: PrecipIntensity;
}

/**
 * 0–1 score for an accessory against the weather. `rainResilience` is the
 * fabric's (0 = ruined by water, 1 = waterproof), or undefined when unknown.
 */
export const accessoryWeatherFit = (
  a: ClothingArticle,
  { bucket, uvHigh, precipIntensity }: AccessoryWeather,
  rainResilience?: number,
): number => {
  let s = weatherTable(a)?.[bucket] ?? 0.50;
  // A brim covers more than a cap; a style that favors caps can still tip it.
  if (uvHigh && isSunHat(a, bucket)) s = Math.max(s, a.clothingType === 'Cap' ? 0.90 : 1.00);
  if (rainResilience !== undefined) {
    s += Math.min(0, rainResilience - 0.50) * 1.2 * precipMultiplier(precipIntensity);
  }
  return Math.max(0, Math.min(1, s));
};

/**
 * What the weather calls for, one entry per kind of piece. As with coats, a
 * piece the day needs is worn whenever the closet has one.
 */
export const accessoryNeeds = (
  { bucket, uvHigh }: AccessoryWeather,
): ((a: ClothingArticle) => boolean)[] => [
  ...(bucket === 'freezing'
    ? [
        (a: ClothingArticle) => a.clothingType === 'Gloves',
        (a: ClothingArticle) => a.clothingType === 'Scarf',
      ]
    : []),
  ...(uvHigh ? [(a: ClothingArticle) => isSunHat(a, bucket)] : []),
];

/**
 * The accessories to add to an outfit: the best piece for each need, then
 * whatever else raises `lift` (the score change the whole set brings), up to
 * MAX_ACCESSORIES. Never two on the same body zone.
 */
export const pickAccessories = (
  candidates: ClothingArticle[],
  needs:      ((a: ClothingArticle) => boolean)[],
  lift:       (picked: ClothingArticle[]) => number,
): ClothingArticle[] => {
  const picked: ClothingArticle[] = [];

  const best = (pool: ClothingArticle[]): { article: ClothingArticle; lift: number } | null => {
    let top: { article: ClothingArticle; lift: number } | null = null;
    for (const article of pool) {
      if (picked.some(p => zoneOf(p) === zoneOf(article))) continue;
      const value = lift([...picked, article]);
      if (!top || value > top.lift) top = { article, lift: value };
    }
    return top;
  };

  for (const need of needs) {
    const choice = best(candidates.filter(need));
    if (choice) picked.push(choice.article);
  }
  while (picked.length < MAX_ACCESSORIES) {
    const choice = best(candidates);
    if (!choice || choice.lift <= lift(picked)) break;
    picked.push(choice.article);
  }
  return picked;
};
