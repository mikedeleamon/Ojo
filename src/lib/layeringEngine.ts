/**
 * layeringEngine.ts
 * -----------------
 * Layering Intelligence Engine — extends outfitEngine with layer-aware reasoning.
 *
 * Architecture:
 *  1. Layer extraction      — maps OutfitRole to base / mid / outer
 *  2. Day range derivation  — extracts real high/low from hourly Forecast[]
 *  3. Layer necessity       — signal-based scoring (no hardcoded cold = 3 layers)
 *  4. Removability scoring  — heuristic from clothingType + fabricType
 *  5. Timeline builder      — morning/afternoon/evening steps on variable days
 *  6. Recommendation text   — natural language, context-aware
 *  7. Confidence score      — 0–1 based on weather clarity and layer coverage
 *
 * Constraints:
 *  - Pure functions only — no side effects, no closet access
 *  - Operates on slots already chosen by outfitEngine; never re-selects items
 *  - Gracefully degrades when metadata (fabricType, forecasts) is absent
 */

import { ClothingArticle, CurrentWeather, Forecast, Settings, articleDisplayName } from '../types';
import type { OutfitSlot } from './outfit/types';
import { extractLayers } from './layering/extractLayers';
import { deriveDayRange } from './layering/dayRange';
import { layerThresholds } from './layering/thresholds';
import { PRECIP_WORD, precipKindOf, type PrecipKind } from './layering/precipKind';
import type { LayeringResult, LayeringContext, TimelineStep } from './layering/types';

export type { LayeringResult, LayeringContext, TimelineStep };

// ─── 3. Layer necessity scoring ───────────────────────────────────────────────
// Flexible signal-based decisions — avoids hardcoded "cold = 3 layers" rules.
// Wind chill is computed using the NWS formula so that 50°F + 25 mph wind
// correctly triggers outer layer necessity (effective temp ≈ 43°F).

/**
 * NWS Wind Chill formula (valid for temps ≤ 50°F and wind ≥ 3 mph).
 * Returns effective temperature accounting for wind exposure.
 * Above 50°F or below 3 mph wind, returns raw temp (wind chill not applicable).
 */
const windChill = (tempF: number, windMph: number): number => {
  if (tempF > 50 || windMph < 3) return tempF;
  return 35.74 + 0.6215 * tempF - 35.75 * Math.pow(windMph, 0.16) + 0.4275 * tempF * Math.pow(windMph, 0.16);
};

const layerNeedsMid = (currentTemp: number, tempDelta: number, windSpeed: number, threshold: number): boolean => {
  const effective = windChill(currentTemp, windSpeed);
  if (effective < threshold) return true;
  // Big swing only matters if the day's projected low could dip below the
  // mid-layer threshold — a 103→88°F swing is still hot, no mid needed.
  return tempDelta > 10 && (effective - tempDelta) < threshold;
};

const layerNeedsOuter = (currentTemp: number, windSpeed: number, threshold: number): boolean => {
  const effective = windChill(currentTemp, windSpeed);
  if (effective < threshold) return true;
  // Wind only justifies an outer layer if wind chill could realistically push
  // into the outer-layer zone — a breeze at 90°F is welcome, not layering weather.
  // We check the effective temp against a generous buffer above threshold.
  return windSpeed > 10 && effective < threshold + 15;
};

// ─── 4. Removability scoring ──────────────────────────────────────────────────
// 0–1 score. Higher = the item is easy to shed mid-day.
// Scores are additive from type and fabric signals, clamped to [0, 1].
// Gracefully degrades if fabricType is absent.

const removabilityOf = (article: ClothingArticle): number => {
  let score = 0.50;

  // Clothing type signals
  if (article.clothingType === 'Hoodie')  score += 0.30; // pullover, casual, lightweight
  if (article.clothingType === 'Jacket')  score += 0.25; // zip/button — easy to carry
  if (article.clothingType === 'Sweater') score += 0.10; // slightly less convenient
  if (article.clothingType === 'Coat')    score -= 0.20; // bulkier, less likely to stow

  // Fabric signals — lightweight/synthetic fabrics are easier to pack and carry
  const fabric = article.fabricType ?? '';
  if (['Synthetic', 'Polyester', 'Fleece'].includes(fabric)) score += 0.10;
  if (['Wool', 'Leather'].includes(fabric))                  score -= 0.10;

  return Math.max(0, Math.min(1, score));
};

// ─── 5. Timeline builder ──────────────────────────────────────────────────────
// Generates event-driven action steps based on:
//   a) Temperature inflection points (warming/cooling beyond thresholds)
//   b) Precipitation transitions (rain, snow or sleet starting/stopping)
// Produces up to 5 steps for a highly variable day. Returns undefined on flat,
// dry days — callers treat undefined as "no timeline".

const MEANINGFUL_DELTA_F = 10;
const TEMP_SHED_THRESHOLD = 68;   // above this, recommend removing outer
const TEMP_COLD_THRESHOLD = 58;   // below this, recommend keeping layers
const TEMP_RELAYER_THRESHOLD = 62; // below this in evening, re-layer

/** Formats hour (0–23) as human-readable time label. */
const hourLabel = (h: number): string => {
  if (h < 6)  return 'Early morning';
  if (h < 10) return 'Morning';
  if (h < 12) return 'Late morning';
  if (h < 14) return 'Early afternoon';
  if (h < 17) return 'Afternoon';
  if (h < 20) return 'Evening';
  return 'Night';
};

/**
 * Estimates sunset hour from forecast IsDaylight transitions.
 * Finds the last forecast hour marked as daylight — sunset follows.
 * Falls back to a seasonal approximation if no IsDaylight data is available.
 */
const estimateSunsetHour = (forecasts: Forecast[]): number => {
  // Find the transition from IsDaylight=true → false
  let lastDaylightHour = -1;
  for (const f of forecasts) {
    if (f.IsDaylight) {
      lastDaylightHour = new Date(f.DateTime).getHours();
    }
  }
  if (lastDaylightHour >= 0) return lastDaylightHour;

  // Seasonal fallback (Northern Hemisphere approximation):
  // Summer sunset ~20:30, Winter sunset ~17:00, Spring/Fall ~18:30
  const month = new Date().getMonth();
  if (month >= 5 && month <= 7) return 20;  // Jun–Aug
  if (month >= 11 || month <= 1) return 17; // Dec–Feb
  return 18; // Mar–May, Sep–Nov
};

interface PrecipTransition {
  hour:     number;
  starting: boolean;
  /** What starts, or what just stopped. */
  kind:     PrecipKind;
  /** Air temperature that hour, before the feels-like offset. */
  tempF:    number;
}

/** Detects precipitation starting and stopping in the forecast, and what kind it is. */
const detectPrecipTransitions = (forecasts: Forecast[]): PrecipTransition[] => {
  const transitions: PrecipTransition[] = [];

  let prev: PrecipKind | null = null;
  for (const f of forecasts) {
    const kind = precipKindOf(f.IconPhrase);
    const hour = new Date(f.DateTime).getHours();
    if (kind && !prev) {
      transitions.push({ hour, starting: true, kind, tempF: f.Temperature.Value });
    } else if (!kind && prev) {
      transitions.push({ hour, starting: false, kind: prev, tempF: f.Temperature.Value });
    }
    prev = kind;
  }
  return transitions;
};

/**
 * Gives each step the feels-like and peak gust of its own hour, so the advice
 * carries its reason ("Add the fleece back" beside "feels 48° · gusts 30 mph").
 * Matched by local hour against the first forecast for that hour; a step whose
 * hour isn't in the forecast, or a forecast without the fields, gets nothing.
 */
export const withStepWeather = (steps: TimelineStep[], forecasts: Forecast[]): TimelineStep[] =>
  steps.map((step) => {
    const f = forecasts.find((x) => new Date(x.DateTime).getHours() === step.hour);
    if (!f) return step;
    const feels = f.RealFeelTemperature?.Value;
    return {
      ...step,
      ...(typeof feels === 'number' && { feelsF: Math.round(feels) }),
      ...(typeof f.WindGust === 'number' && { gustMph: Math.round(f.WindGust) }),
    };
  });

const buildTimeline = (
  forecasts:    Forecast[],
  mid:          OutfitSlot | null,
  outer:        OutfitSlot | null,
  high:         number,
  low:          number,
  feelsOffset:  number,
  generic       = false,
): TimelineStep[] | undefined => {
  if ((!mid && !outer) || forecasts.length === 0) return undefined;

  const hasTempSwing = high - low >= MEANINGFUL_DELTA_F;
  const precipTransitions = detectPrecipTransitions(forecasts);

  // If no temperature swing AND no precipitation transitions, no timeline needed
  if (!hasTempSwing && precipTransitions.length === 0) return undefined;

  const primaryLayer = outer ?? mid;
  // Generic advice names the layer, not a garment — the "garment" is a stand-in
  // for what a typical wardrobe holds, not something the user owns.
  const primaryName  = generic
    ? (outer ? 'the outer layer' : 'the mid layer')
    : articleDisplayName(primaryLayer!.article);
  const outerName    = outer
    ? (generic ? 'the outer layer' : articleDisplayName(outer.article))
    : undefined;
  const yourPrimary  = generic ? primaryName : `your ${primaryName}`;

  const steps: { time: string; action: string; hour: number }[] = [];

  // ── Temperature-based steps (sunset-aware) ──────────────────────────────────
  // Uses actual sunset detection from IsDaylight forecast data to determine when
  // evening cool-down starts, rather than a fixed 17:00 assumption.
  if (hasTempSwing) {
    const sunsetHour = estimateSunsetHour(forecasts);

    let shedStep: { time: string; action: string; hour: number } | null = null;
    let relayerStep: { time: string; action: string; hour: number } | null = null;
    let peakReached = false;

    for (const f of forecasts) {
      const h = new Date(f.DateTime).getHours();
      const temp = f.Temperature.Value + feelsOffset;

      if (!peakReached && temp >= TEMP_SHED_THRESHOLD && outer) {
        shedStep = { time: hourLabel(h), action: `Remove ${outerName} — warming up`, hour: h };
        peakReached = true;
      } else if (peakReached && !relayerStep) {
        // Trigger re-layer when BOTH conditions are met:
        // 1. Temperature drops below threshold
        // 2. We're at or past sunset (cooling will accelerate)
        const pastSunset = h >= sunsetHour - 1; // 1 hour before sunset, cooling begins
        if (temp < TEMP_RELAYER_THRESHOLD && pastSunset) {
          relayerStep = { time: hourLabel(h), action: `Add ${primaryName} back — sun is setting, cooling down`, hour: h };
        } else if (temp < TEMP_RELAYER_THRESHOLD - 5) {
          // Hard fallback: if it drops significantly regardless of sunset
          relayerStep = { time: hourLabel(h), action: `Add ${primaryName} back — cooling down`, hour: h };
        }
      }
    }

    // Morning cold check
    const firstTemp = forecasts[0] ? forecasts[0].Temperature.Value + feelsOffset : null;
    if (firstTemp !== null && firstTemp < TEMP_COLD_THRESHOLD) {
      const firstHour = new Date(forecasts[0].DateTime).getHours();
      steps.push({ time: hourLabel(firstHour), action: `Keep ${yourPrimary} on`, hour: firstHour });
    }

    if (shedStep) steps.push(shedStep);
    if (relayerStep) steps.push(relayerStep);
  }

  // ── Precipitation-based steps ──────────────────────────────────────────────
  // Named for what actually falls ("Snow starts", not "Rain starts"). When it
  // stops, shedding layers is only advised if it's warm enough to: snow that
  // stops at 16°F leaves it just as cold.
  for (const t of precipTransitions) {
    const word = PRECIP_WORD[t.kind];
    const layerName = outerName ?? primaryName;
    if (t.starting) {
      steps.push({ time: hourLabel(t.hour), action: `${word} starts — keep ${layerName} on`, hour: t.hour });
    } else {
      const ends = t.kind === 'rain' ? 'clears' : 'stops';
      const action = t.tempF + feelsOffset < TEMP_COLD_THRESHOLD
        ? `${word} ${ends} — still cold, keep ${layerName} on`
        : `${word} ${ends} — safe to shed layers`;
      steps.push({ time: hourLabel(t.hour), action, hour: t.hour });
    }
  }

  // Cap at 5 steps, sorted chronologically by actual hour (now that one's
  // tracked) rather than by day-part bucket order, which couldn't break ties
  // between two steps in the same bucket.
  steps.sort((a, b) => a.hour - b.hour);

  return steps.length > 0 ? withStepWeather(steps.slice(0, 5), forecasts) : undefined;
};

// ─── 6. Natural language recommendation ───────────────────────────────────────
// Sentence varies based on which layers are active and whether a timeline exists.

// ── Recommendation context ───────────────────────────────────────────────────
// Gathers every signal that shapes the recommendation sentence into a single
// object so the function signature stays clean as new signals are added.

interface RecommendationInput {
  base:              OutfitSlot | null;
  activeMid:         OutfitSlot | null;  // weather-needed mid
  activeOuter:       OutfitSlot | null;  // weather-needed outer
  extraMid:          OutfitSlot | null;  // present in outfit, not weather-needed
  extraOuter:        OutfitSlot | null;  // present in outfit, not weather-needed
  currentTemp:       number;
  windSpeed:         number;
  hasTimeline:       boolean;
  missingMid:        boolean;            // weather needs mid, outfit doesn't have one
  missingOuter:      boolean;            // weather needs outer, outfit doesn't have one
  raining:           boolean;
  snowing:           boolean;
  /** Precipitation is falling right now, not only somewhere in the forecast. */
  precipNow:         boolean;
  midHardToRemove:   boolean;
  outerHardToRemove: boolean;
  /** Advice for a user with no closet: name layers, not garments, and don't claim ownership. */
  generic?:          boolean;
}

/**
 * Turns closet-voiced copy ("Your mid layer…") into advice that doesn't claim
 * the user owns anything ("A mid layer…"). Only used on generic recommendations,
 * whose layer names are role words rather than garment names.
 */
const depersonalise = (text: string): string =>
  text
    .replace(/\b(Your|your) (?=(base|mid|outer) layer)/g, (_, w: string) => (w === 'Your' ? 'A ' : 'a '))
    // "Layer a mid layer…" reads as a typo once the garment name is gone.
    .replace(/\bLayer (?=an? (base|mid|outer) layer)/g, 'Wear ')
    // Stacking sentences introduce each layer ("a mid layer over a base layer,
    // with an outer layer on top"); "the" is kept only for back-references.
    .replace(/\b(over|with|add) the (?=(base|mid|outer) layer)/g, '$1 a ')
    .replace(/\b(A|a) (?=outer layer)/g, '$1n ')
    .replace(/ for full coverage\./, ', for full coverage.')
    .replace(/\byour layers\b/g, 'layers');

const buildRecommendation = (ctx: RecommendationInput): string => {
  const text = buildRecommendationText(ctx);
  return ctx.generic ? depersonalise(text) : text;
};

const buildRecommendationText = (ctx: RecommendationInput): string => {
  const {
    base, activeMid, activeOuter, extraMid, extraOuter,
    currentTemp, windSpeed, hasTimeline,
    missingMid, missingOuter, raining, snowing, precipNow,
    generic,
  } = ctx;
  // Carry caveats and closet-gap notes are about specific owned garments, so
  // generic advice drops them (the card's CTA already covers "add your clothes").
  const midHardToRemove   = !generic && ctx.midHardToRemove;
  const outerHardToRemove = !generic && ctx.outerHardToRemove;

  // ── Name helpers ──────────────────────────────────────────────────────────
  const nameOf = (slot: OutfitSlot, role: string) =>
    generic ? `${role} layer` : articleDisplayName(slot.article);
  const baseName       = base       ? nameOf(base, 'base')        : 'base layer';
  const midName        = activeMid  ? nameOf(activeMid, 'mid')    : undefined;
  const outerName      = activeOuter ? nameOf(activeOuter, 'outer') : undefined;
  const extraMidName   = extraMid   ? nameOf(extraMid, 'mid')     : undefined;
  const extraOuterName = extraOuter ? nameOf(extraOuter, 'outer') : undefined;

  const isFullBody = base?.role === 'fullBody';
  const overWord   = isFullBody ? 'paired with' : 'over';  // "Hoodie over T-Shirt" vs "Hoodie paired with Dress"
  const hasPrecip  = raining || snowing;
  const precipWord = snowing ? 'snow' : 'rain';

  // Composable suffixes
  const midCaveat   = midHardToRemove
    ? ` Note: your ${midName} is bulky to carry — plan around it.` : '';
  const outerCaveat = outerHardToRemove
    ? ` Your ${outerName} is heavy to carry if you shed it — commit to wearing it or leave it.` : '';
  const windNote    = windSpeed >= 20
    ? " It's windy — keep your layers sealed."
    : windSpeed >= 12 && (activeMid || activeOuter)
      ? " A bit breezy — your layers will help cut the wind."
      : '';

  // ── A) No active layers needed (base only) ─────────────────────────────
  if (!activeMid && !activeOuter) {

    // A1: Both mid AND outer missing — urgent
    if (missingMid && missingOuter) {
      return hasPrecip
        ? `Your ${baseName} isn't enough for ${currentTemp}°F with ${precipWord} — you need both a mid layer and waterproof outerwear.`
        : `Your ${baseName} alone is too light for ${currentTemp}°F — a mid layer and a jacket would make a real difference.`;
    }

    // A2: Outer missing (highest-priority gap — outermost protection)
    if (missingOuter) {
      const extraNote = extraMid
        ? ` Your ${extraMidName} helps a bit, but it's not a substitute for a proper outer layer.`
        : '';
      return hasPrecip
        ? `Your ${baseName} alone won't hold up today — a waterproof outer layer is strongly recommended for the ${precipWord}.${extraNote}`
        : `Your ${baseName} may be too light for ${currentTemp}°F — a jacket would make a real difference today.${extraNote}`;
    }

    // A3: Mid missing
    if (missingMid) {
      const extraNote = extraOuter
        ? ` The ${extraOuterName} is in your outfit, but a mid layer underneath would help more at this temp.`
        : '';
      return hasPrecip
        ? `Your ${baseName} is light for these conditions — a mid layer and something water-resistant would keep you comfortable.${extraNote}`
        : `Your ${baseName} may feel a bit cool — a mid layer would help for ${currentTemp}°F.${extraNote}`;
    }

    // A4: No gaps — acknowledge extras
    if (extraMid && extraOuter) {
      return `You probably won't need the ${extraMidName} or ${extraOuterName} today, but they're easy to shed if you want the extra comfort.`;
    }
    if (extraOuter) {
      return `Your ${baseName} should be enough today — the ${extraOuterName} is there if you run cold or it gets breezy.`;
    }
    if (extraMid) {
      return `Your ${baseName} is fine on its own for ${currentTemp}°F — the ${extraMidName} is a nice-to-have if you get chilly.`;
    }

    // A5: Pure base only, no extras, no gaps
    return currentTemp > 70
      ? `Your ${baseName} is all you need today — the weather is comfortable enough to keep it simple.`
      : `Your ${baseName} works well on its own for these conditions.`;
  }

  // ── B) Full three-layer stack ───────────────────────────────────────────
  if (activeMid && activeOuter) {
    const precipSuffix = hasPrecip
      ? ` Make sure the ${outerName} can handle ${precipWord}.`
      : '';

    // B1: Extreme cold — firm tone
    if (currentTemp < 25) {
      return `Keep everything on today — it's dangerously cold at ${currentTemp}°F. Your ${midName} ${overWord} the ${baseName} with the ${outerName} on top is essential.${precipSuffix}${windNote}`;
    }

    // B2: Variable day (timeline). Same rule as E2: rain falling now decides
    // when the outer layer comes off; rain only in the forecast means shed it
    // as it warms and put it back on when the rain arrives.
    if (hasTimeline) {
      const lead = `Start with your ${midName} ${overWord} the ${baseName}`;
      const Precip = snowing ? 'Snow' : 'Rain';
      if (hasPrecip && precipNow) {
        return `${lead}, with the ${outerName} on top. ${Precip} is falling, so keep the ${outerName} on until that clears — then shed it as temperatures climb.${outerCaveat}${midCaveat}${windNote}`;
      }
      if (hasPrecip) {
        return `${lead}, with the ${outerName} on top — feel free to shed it once temperatures climb. ${Precip} is in the forecast, so have it back on when that arrives.${outerCaveat}${midCaveat}${windNote}`;
      }
      return `${lead}, then add the ${outerName} for cooler moments. You can drop the ${outerName} as the day warms up.${outerCaveat}${midCaveat}${windNote}`;
    }

    // B3: Steady day
    return isFullBody
      ? `Pair your ${midName} with the ${baseName} and add the ${outerName} on top for full coverage.${precipSuffix}${outerCaveat}${midCaveat}${windNote}`
      : `Layer your ${midName} over the ${baseName} with the ${outerName} on top for full coverage.${precipSuffix}${outerCaveat}${midCaveat}${windNote}`;
  }

  // ── C) Active mid + extra outer ────────────────────────────────────────
  // Weather needs the mid but not the outer — outfit included both.
  if (activeMid && !activeOuter && extraOuter) {
    const precipHint = hasPrecip
      ? ` ${snowing ? 'Snow' : 'Rain'} is in the forecast — the ${extraOuterName} might come in handy after all.`
      : '';

    if (hasTimeline) {
      return `Your ${midName} ${overWord} the ${baseName} is the right combo for the morning. The ${extraOuterName} is optional but easy to grab if you need it.${precipHint}${midCaveat}${windNote}`;
    }
    return `Keep your ${midName} — it suits today's temperature. The ${extraOuterName} is there if conditions shift, but you likely won't need it.${precipHint}${midCaveat}${windNote}`;
  }

  // ── D) Active outer + extra mid ────────────────────────────────────────
  // Weather needs the outer but not the mid — outfit included both.
  if (!activeMid && activeOuter && extraMid) {
    const precipNote = hasPrecip
      ? (snowing ? ` Keep the ${outerName} sealed for the snow.` : ` Keep the ${outerName} on for the rain.`)
      : '';

    if (hasTimeline) {
      return `The ${outerName} is the key layer today. Your ${extraMidName} adds warmth if you need it, but the ${outerName} is doing the heavy lifting.${precipNote}${outerCaveat}${windNote}`;
    }
    return isFullBody
      ? `Pair the ${outerName} with your ${baseName} — that's the right call. The ${extraMidName} adds a bit of warmth but isn't essential.${precipNote}${outerCaveat}${windNote}`
      : `A ${outerName} over your ${baseName} is the right call. The ${extraMidName} adds a bit of warmth but isn't essential.${precipNote}${outerCaveat}${windNote}`;
  }

  // ── E) Outer only (active, no mid) ─────────────────────────────────────
  if (activeOuter && !activeMid) {
    const precipNote = hasPrecip
      ? (snowing ? ` ${precipWord[0].toUpperCase() + precipWord.slice(1)} is expected — keep the ${outerName} on.` : ` Rain is expected — keep the ${outerName} on.`)
      : '';
    const gapNote = missingMid && !generic
      ? ` A mid layer underneath would round things out if you add one to your closet.`
      : '';

    // E1: Wind-driven outer on a warm day
    if (!hasPrecip && windSpeed >= 15 && currentTemp > 50) {
      if (hasTimeline)
        return `It's breezy today — your ${outerName} will cut the wind nicely. Shed it if the wind dies down later.${gapNote}`;
      return isFullBody
        ? `Your ${outerName} paired with the ${baseName} will cut today's wind — good call.${gapNote}`
        : `Your ${outerName} over the ${baseName} will cut today's wind — good call.${gapNote}`;
    }

    // E2: Variable day
    if (hasTimeline) {
      return outerHardToRemove
        ? `The ${outerName} is the right call today, but it's heavy to stow — you may want to commit to it all day.${precipNote}${gapNote}${windNote}`
        // "Shed it as it warms up" and "keep it on for the rain" can't both
        // stand. Falling now, the rain decides when the layer comes off; only
        // forecast, it may arrive after the warm-up, so shed first and re-layer.
        : hasPrecip && precipNow
          ? `The ${outerName} is the right call this morning. ${snowing ? 'Snow' : 'Rain'} is falling, so keep it on until that clears — then shed it as temperatures climb.${gapNote}${windNote}`
          : hasPrecip
            ? `The ${outerName} will be welcome this morning — feel free to shed it once temperatures climb. ${snowing ? 'Snow' : 'Rain'} is in the forecast, so have it back on when that arrives.${gapNote}${windNote}`
            : `The ${outerName} will be welcome this morning — feel free to shed it once temperatures climb.${gapNote}${windNote}`;
    }

    // E3: Steady day
    return isFullBody
      ? `Pair the ${outerName} with your ${baseName} — it's the right call for today.${precipNote}${outerCaveat}${gapNote}${windNote}`
      : `A ${outerName} over your ${baseName} is the right call for today.${precipNote}${outerCaveat}${gapNote}${windNote}`;
  }

  // ── F) Mid only (active, no outer) ─────────────────────────────────────
  if (activeMid && !activeOuter) {
    const precipWarning = hasPrecip
      ? ` ${snowing ? 'Snow' : 'Rain'} is in the forecast though — consider grabbing a water-resistant layer too.`
      : '';
    const gapNote = missingOuter && !generic
      ? ` Adding outerwear to your closet would help on days like this.`
      : '';

    // F1: Variable day
    if (hasTimeline) {
      return midHardToRemove
        ? `Your ${midName} suits the morning chill, but it's bulky to carry later — plan your day around it.${precipWarning}${gapNote}${windNote}`
        : `Your ${midName} is a smart pick for the morning chill — easy to remove as the day heats up.${precipWarning}${gapNote}${windNote}`;
    }

    // F2: Steady day
    return `Keep your ${midName} handy — it suits today's temperature without being too heavy.${precipWarning}${midCaveat}${gapNote}${windNote}`;
  }

  return 'Layer to your comfort based on how the day feels.';
};

// ─── 7. Confidence score ──────────────────────────────────────────────────────
// Starts at 1.0 and is discounted by factors that reduce certainty.
// High temperature extremes actually increase confidence — easier to dress for.

const computeConfidence = (
  currentTemp: number,
  tempDelta:   number,
  windSpeed:   number,
  hasMid:      boolean,
  hasOuter:    boolean,
): number => {
  let c = 1.0;

  // High day-to-day variability is harder to dress for
  if (tempDelta > 20) c -= 0.15;
  else if (tempDelta > 10) c -= 0.08;

  // Wind adds unpredictability
  if (windSpeed > 20) c -= 0.10;
  else if (windSpeed > 10) c -= 0.05;

  // Missing a recommended layer signals a closet gap — less confident output
  if (!hasMid  && currentTemp < 60) c -= 0.10;
  if (!hasOuter && currentTemp < 45) c -= 0.15;

  // Extreme temps are unambiguous — the right answer is clear
  if (currentTemp > 80 || currentTemp < 30) c += 0.05;

  return Math.max(0, Math.min(1, Math.round(c * 100) / 100));
};

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Computes all weather-dependent values that are constant across outfit candidates.
 * Call once, then pass the result to generateLayeringRecommendation for each outfit.
 *
 * Layer thresholds are derived from user settings so someone who runs warm
 * (lowTempThreshold = 70°F) gets layering advice calibrated to their preference.
 * They come from layering/thresholds, which getWeatherBucket also reads.
 */
export const buildLayeringContext = ({
  weather,
  forecasts,
  settings,
  dressingTemp,
}: {
  weather:   CurrentWeather;
  forecasts: Forecast[];
  settings:  Settings;
  /**
   * The feels-like temperature the outfit was chosen for. Before noon the
   * outfit engine blends the current reading toward the day's low; passing
   * that blend here means a layer its weather bucket calls for is never
   * described as optional.
   */
  dressingTemp?: number;
}): LayeringContext => {
  const currentTemp    = weather.RealFeelTemperature.Imperial.Value;
  const currentAirTemp = weather.Temperature.Imperial.Value;
  const windSpeed      = weather.Wind.Speed.Imperial.Value;
  const raining        = weather.HasPrecipitation;

  const rainForecast = forecasts.some(f =>
    /rain|shower|storm|drizzle|sleet/i.test(f.IconPhrase),
  );

  const currentlySnowing = /snow/i.test(weather.WeatherText ?? '')
    || weather.PrecipitationType === 'Snow';
  const snowForecast = forecasts.some(f =>
    /snow|blizzard|flurr/i.test(f.IconPhrase),
  );
  const snowing = currentlySnowing || snowForecast;

  const { high, low, offset } = deriveDayRange(forecasts, currentAirTemp, currentTemp);
  const tempDelta = high - low;

  const { midBelow, outerBelow } = layerThresholds(settings);
  const dressingBelow = (threshold: number) => dressingTemp !== undefined && dressingTemp < threshold;

  let needsMid   = layerNeedsMid(currentTemp, tempDelta, windSpeed, midBelow) || dressingBelow(midBelow);
  let needsOuter = layerNeedsOuter(currentTemp, windSpeed, outerBelow) || raining || rainForecast || dressingBelow(outerBelow);

  // ── Hot-weather safety net ──────────────────────────────────────────────
  // When the effective temperature exceeds the user's hot threshold, no amount
  // of delta or wind justifies adding layers — override to false. Rain-driven
  // outerwear is exempt (a waterproof shell still makes sense in 95°F rain).
  const effective = windChill(currentTemp, windSpeed);
  if (effective > settings.hiTempThreshold) {
    needsMid = false;
    needsOuter = raining || rainForecast || snowing;
  }

  return {
    forecasts,
    currentTemp, windSpeed, raining, rainForecast, snowing,
    high, low, offset, tempDelta,
    needsMid,
    needsOuter,
  };
};

/**
 * Generates a layering recommendation for one outfit candidate.
 * Accepts a pre-built LayeringContext so weather-dependent work is not repeated
 * for every outfit in the top-K list.
 */
export const generateLayeringRecommendation = ({
  context,
  slots,
  generic = false,
}: {
  context: LayeringContext;
  slots:   OutfitSlot[];
  /** Phrase the advice by layer role instead of garment names (no-closet users). */
  generic?: boolean;
}): LayeringResult => {
  const {
    forecasts,
    currentTemp, windSpeed, raining, rainForecast, snowing,
    high, low, offset, tempDelta,
    needsMid, needsOuter,
  } = context;

  const rainContext = raining || rainForecast;

  const { base, mid, outer } = extractLayers(slots);

  // Removability affects recommendation text only — layers are never silently
  // dropped. A heavy leather coat still gets recommended in freezing weather;
  // the text and confidence just acknowledge it's not easily shed mid-day.
  const midRemovability   = mid   ? removabilityOf(mid.article)   : 0;
  const outerRemovability = outer ? removabilityOf(outer.article) : 0;

  // Layers the weather actually calls for — used for timeline and text tone
  const activeMid:   OutfitSlot | null = mid   && needsMid   ? mid   : null;
  const activeOuter: OutfitSlot | null = outer && needsOuter ? outer : null;

  const midHardToRemove   = activeMid   && midRemovability   < 0.45;
  const outerHardToRemove = activeOuter && outerRemovability < 0.35;

  // Layers that conditions call for but the outfit doesn't have (wardrobe gap)
  const missingMid   = needsMid   && !mid;
  const missingOuter = needsOuter && !outer;

  // Layers present in the outfit but not strictly needed by weather
  const extraMid   = mid   && !needsMid;
  const extraOuter = outer && !needsOuter;

  const timeline = buildTimeline(forecasts, activeMid, activeOuter, high, low, offset, generic);

  const removabilityPenalty =
    (midHardToRemove   && tempDelta > 10 ? 0.08 : 0) +
    (outerHardToRemove && tempDelta > 10 ? 0.08 : 0);

  return {
    // Always report the actual layers present in the outfit so the UI stays
    // consistent with the outfit card above. Necessity flags shape the
    // recommendation text and timeline, not the layer visibility.
    layers:         { base, mid, outer },
    recommendation: buildRecommendation({
      base, activeMid, activeOuter,
      extraMid:   extraMid   ? mid   : null,
      extraOuter: extraOuter ? outer : null,
      currentTemp, windSpeed,
      hasTimeline: !!timeline,
      missingMid, missingOuter,
      raining: rainContext, snowing,
      precipNow: raining,
      midHardToRemove:   !!midHardToRemove,
      outerHardToRemove: !!outerHardToRemove,
      generic,
    }),
    timeline,
    confidence:     Math.max(0, computeConfidence(currentTemp, tempDelta, windSpeed, !!activeMid, !!activeOuter) - removabilityPenalty),
    missingMid,
    missingOuter,
    needsMid,
    needsOuter,
  };
};
