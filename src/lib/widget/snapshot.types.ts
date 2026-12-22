/**
 * widget/snapshot.types.ts — the data contract shared with the native WidgetKit
 * extension.
 *
 * `OjoWidgetSnapshot` is serialized to snapshot.json in the App Group container
 * and decoded 1:1 by the Swift TimelineProvider (Phase 2). Keep field names and
 * shapes in sync with the Swift `Codable` structs.
 *
 * `WidgetSnapshotInput` is the app-facing input to `updateWidgetSnapshot` — it
 * is deliberately decoupled from outfit-engine internals so call sites map their
 * own domain objects (OutfitResult, trip selection) into a small, stable shape.
 */

import type { WeatherKind } from '../weather/conditions';

export type WidgetMode = 'today' | 'trip' | 'empty';

/**
 * Why the widget has no outfit to show, so the empty state can give an
 * actionable message instead of one generic line:
 *  - 'no_closet'    — the user hasn't created a closet yet
 *  - 'empty_closet' — a closet exists but has no clothes
 *  - 'insufficient' — has clothes, but not enough to form an outfit (no top+bottom / dress)
 */
export type WidgetEmptyReason = 'no_closet' | 'empty_closet' | 'insufficient';

/**
 * Weather-driven accessory gaps not already visible from the outfit's item
 * thumbnails, most-urgent first (rain risks getting caught out; a missing
 * layer is next most common; boots/UV are more situational). The widget
 * renders these as a small glyph row — see native.ts / OjoWidgetViews.swift.
 */
/**
 * Per-layer state for the widget's layer pills:
 *  - 'on'      — in the outfit and called for by today's weather
 *  - 'spare'   — in the outfit, but the weather doesn't ask for it
 *  - 'off'     — not in the outfit, and not needed
 *  - 'missing' — the weather calls for it and the outfit does NOT have one
 *
 * 'off' and 'missing' are deliberately distinct even though neither is being
 * worn: one is reassurance ("you don't need a jacket"), the other is a task
 * ("you need one and don't have it"). Collapsing them, as an earlier version
 * did, makes the pills say the opposite of what they mean on exactly the days
 * the advice matters most. Mirrors layeringEngine's missingMid/missingOuter.
 */
export type WidgetLayerState = 'on' | 'spare' | 'off' | 'missing';

/** Base/mid/outer state for one outfit — see WidgetLayerState. */
export interface WidgetLayerStack {
  base: WidgetLayerState;
  mid: WidgetLayerState;
  outer: WidgetLayerState;
}

export type WidgetAlertKind = 'rain' | 'layer' | 'snow' | 'uv';

/**
 * One step of layeringEngine's same-day timeline, e.g. { time: "Afternoon",
 * action: "Remove your denim jacket — warming up", hour: 15 }. `time` is
 * always one of layeringEngine's 7 buckets (Early morning/Morning/Late
 * morning/Early afternoon/Afternoon/Evening/Night); `action` is free text
 * from a small, fixed set of templates (see buildTimeline in
 * layeringEngine.ts) — the widget keyword-matches its known prefixes
 * ("Remove"/"Add"/"Rain starts"/"Rain clears"/"Snow starts"/"Snow stops"/
 * "Sleet starts"/"Sleet stops"/"Keep your", plus "still cold, keep" inside a
 * stop step) to pick an icon, with a generic fallback for others. Widget
 * builds older than this list show the fallback for the snow and sleet steps. `hour` is the 0–23 wall-clock hour the
 * bucket label was derived from — kept alongside it (not instead of it) so
 * anything positioning a step on an hourly axis doesn't have to reverse
 * hourLabel()'s bucketing to guess one back.
 */
export interface WidgetTimelineStep {
  time: string;
  action: string;
  hour: number;
}

export interface OjoWidgetUpcomingTrip {
  /** SavedTripFitPlan.id */
  planId: string;
  /** SavedTripFitPlan.destination */
  destination: string;
  /** Whole days from today to the trip's start date (always > 0). */
  daysUntil: number;
  /** Unique packable article count across the trip's planned days (0 while pending — beyond the forecast window). */
  totalItems: number;
  /** SavedTripFitPlan.checkedIds.length */
  packedItems: number;
  /**
   * Arrival-day forecast pulled from the saved plan, pre-converted to the user's
   * unit. Undefined for pending trips (beyond the forecast window, no saved days).
   */
  weather?: OjoWidgetUpcomingTripWeather;
  /**
   * Short, actionable note when a fresh forecast has drifted from the one saved
   * with the plan (e.g. "Forecast colder than when you planned"). Undefined when
   * they still agree, or drift couldn't be checked.
   */
  driftNote?: string;
}

/** Arrival-day forecast for the Trip Countdown widget's weather peek. */
export interface OjoWidgetUpcomingTripWeather {
  high: number;
  low: number;
  /** "F" | "C" — matches `high`/`low`. */
  unit: string;
  /** Short one-word condition, e.g. "Clear". */
  condition?: string;
  /** conditions.ts WeatherKind, for the widget's SF Symbol picker. */
  weatherKind?: string;
  /** Whether the arrival day's forecast calls for precipitation. */
  precip: boolean;
}

export interface OjoWidgetSnapshotItem {
  /** ClothingArticle.id */
  id: string;
  /** OutfitSlot.role, e.g. "top" | "bottom" | "outer" | "footwear" */
  role: string;
  /** Container-relative thumbnail path ("thumbs/<hash>.jpg"), or null when uncached. */
  thumb: string | null;
  /** What Siri says for this piece: the article's name, else its clothing type. Optional so older snapshots still decode. */
  name?: string;
}

/** One outfit piece before its thumbnail is cached — the image is still a remote URL. */
export interface WidgetItemInput {
  id: string;
  role: string;
  /** Remote (R2) image URL; cached to a local thumbnail before writing. */
  imageUrl: string;
  /** Spoken label — see OjoWidgetSnapshotItem.name. */
  name?: string;
}

/**
 * Structured weather readout for the redesigned widget — temperature is the
 * hero element, with feels-like / H-L / rain % / sunset as supporting signals.
 * All values are pre-converted to the user's unit on the JS side so Swift only
 * renders. Distinct from `tempLine` (kept for Lock Screen + older snapshots).
 */
export interface OjoWidgetWeather {
  /** Display name of the city this weather is for, e.g. "New York". Omitted when unresolved (widget then just shows the temperature). */
  city?: string;
  /** Current temperature, rounded, in `unit`. */
  temp: number;
  /** RealFeel, rounded, in `unit`. */
  feelsLike?: number;
  /** Today's high, in `unit`. */
  high?: number;
  /** Today's low, in `unit`. */
  low?: number;
  unit: 'F' | 'C';
  /** Humanized condition title, e.g. "Partly Cloudy". */
  condition?: string;
  /** Chance of precipitation today, 0–100 (WeatherKit daily precipitationChance). */
  rainChance?: number;
  /** UV category text ("Low"…"Extreme") — always present when weather is, unlike `uvIndexText`, which only rides the uv *alert*. */
  uvText?: string;
  /** Formatted local sunset time, e.g. "8:14 PM". */
  sunset?: string;
}

/**
 * Tomorrow's forecast + pre-generated outfit for the Tomorrow Prep widget's
 * evening flip. Written alongside today's snapshot so the widget can switch to
 * tomorrow at ~6 PM without waking the app. `date` lets Swift verify the block
 * is still actually tomorrow (a snapshot written yesterday evening would
 * otherwise be shown as "tomorrow" after midnight).
 */
export interface OjoWidgetTomorrow {
  /** Local ISO date ("2026-07-12") this block describes. */
  date: string;
  /** Weekday label for the header, e.g. "Saturday". */
  dayName: string;
  /** Tomorrow's high, pre-converted to the user's unit. */
  high: number;
  /** Tomorrow's low, pre-converted to the user's unit. */
  low: number;
  unit: 'F' | 'C';
  /** Short humanized condition, e.g. "Rain". */
  condition?: string;
  /** conditions.ts WeatherKind for the gradient + icon. */
  weatherKind?: WeatherKind;
  /** Chance of precipitation tomorrow, 0–100. */
  rainChance?: number;
  /** Tomorrow's generated outfit headline. Absent when no outfit could be built. */
  headline?: string;
  /** Tomorrow's outfit items (cached thumbnails). Absent alongside `headline`. */
  items?: OjoWidgetSnapshotItem[];
  /** Layering recommendation for tomorrow's conditions. */
  layerNote?: string;
  /** Base/mid/outer state for tomorrow's layer pills — see WidgetLayerStack. Absent alongside `headline`. */
  layerStack?: WidgetLayerStack;
}

/** Input-side tomorrow block — thumbnails are still remote URLs. */
export interface OjoWidgetTomorrowInput extends Omit<OjoWidgetTomorrow, 'items'> {
  items?: WidgetItemInput[];
}

/**
 * One complete outfit the widget can render — the "Change fit" AppIntent cycles
 * through these without waking the app (the widget can't run the outfit
 * engine, so alternates must be pre-written). Index 0 is the primary
 * recommendation and always mirrors the snapshot's top-level fields, which are
 * kept for older widget binaries decoding a new snapshot.
 */
export interface WidgetOutfitVariant {
  headline: string;
  items: OjoWidgetSnapshotItem[];
  layerNote?: string;
  /** Base/mid/outer state for this outfit's layer pills. Omitted when the outfit had no layering result. */
  layerStack?: WidgetLayerStack;
  alerts: WidgetAlertKind[];
  uvIndexText?: string;
  timeline?: WidgetTimelineStep[];
}

/** Input-side variant — thumbnails are still remote URLs (see WidgetSnapshotInput.items). */
export interface WidgetOutfitVariantInput {
  headline: string;
  items: WidgetItemInput[];
  layerNote?: string;
  layerStack?: WidgetLayerStack;
  alerts: WidgetAlertKind[];
  uvIndexText?: string;
  timeline?: WidgetTimelineStep[];
}

export interface OjoWidgetTripInfo {
  /** SavedTripFitPlan.destination */
  destination: string;
  /** 1-based position of today within the trip (todayDayIndex). */
  dayIndex: number;
  /** Total trip length in days. */
  dayTotal: number;
  /** Optional actionable note when live weather drifts from the plan (computeDrift). */
  driftNote?: string;
  /** True only when live GPS confirmed the user is within radius of the trip city. */
  locationConfirmed: boolean;
}

/** Exactly what gets written to snapshot.json and read by the widget. */
export interface OjoWidgetSnapshot {
  mode: WidgetMode;
  /** ISO timestamp of when this snapshot was produced. */
  updatedAt: string;
  /** Primary line: outfit headline, or a trip destination line. */
  headline: string;
  /** Optional secondary line, e.g. "72°F · Partly cloudy". */
  tempLine?: string;
  /** Structured weather readout for the hero-temperature layout. Omitted when no weather was available (older snapshots also lack it — Swift falls back to `tempLine`). */
  weather?: OjoWidgetWeather;
  /** Local-weather classification driving the widget's gradient background (see lib/weather/conditions.ts). Omitted only when no weather was available. */
  weatherKind?: WeatherKind;
  /** Local daytime flag; the gradient's day/night variant for 'clear' and 'partlyCloudy'. */
  isDay?: boolean;
  items: OjoWidgetSnapshotItem[];
  /** True when `items` is the outfit the user logged as worn today, not a suggestion — Siri then says "You're wearing…". */
  worn?: boolean;
  /** All renderable outfits for today, primary first — the "Change fit" intent cycles them. Omitted for empty mode and pre-variant snapshots (Swift then treats the top-level fields as the only variant). */
  variants?: WidgetOutfitVariant[];
  /** Short layering call-to-action from layeringEngine's recommendation, e.g. "Bring a jacket — windy after 4pm." Omitted in 'empty' mode. */
  layerNote?: string;
  /** Base/mid/outer state for the small family's layer pills. Omitted in 'empty' mode and on pre-pills snapshots. */
  layerStack?: WidgetLayerStack;
  /** Accessory gaps the outfit thumbnails don't already cover, priority order. Empty when nothing's missing. */
  alerts: WidgetAlertKind[];
  /** UV category text ("High"/"Very High"/"Extreme") for the 'uv' alert's label — same value the app's WeatherDetails "UV Index" stat shows. Present only when the UV alert is active. */
  uvIndexText?: string;
  /** Same-day layer-change steps (layeringEngine's buildTimeline), capped for widget display. Only present on days with a real temperature swing or a precip start/stop — most days this is omitted. */
  timeline?: WidgetTimelineStep[];
  /**
   * The primary outfit's UNCAPPED layer timeline (up to layeringEngine's 5
   * steps) — powers the dedicated Layer Timeline widget, which has room for
   * the full day. `timeline` above stays capped for the main widget's strip.
   * Present exactly when `timeline` is.
   */
  fullTimeline?: WidgetTimelineStep[];
  /** Present only when mode === 'empty' — which setup step the user is missing, so the empty state can be specific. */
  emptyReason?: WidgetEmptyReason;
  /** Present only when mode === 'trip'. */
  trip?: OjoWidgetTripInfo;
  /** The soonest saved trip that hasn't started yet, independent of `mode` — powers the separate Trip Countdown widget. */
  upcomingTrip?: OjoWidgetUpcomingTrip;
  /** Tomorrow's forecast + outfit, independent of `mode` — powers the Tomorrow Prep widget's evening flip. */
  tomorrow?: OjoWidgetTomorrow;
  /** Deep link opened on tap, e.g. "ojo://outfit" or "ojo://trip/<id>". */
  deepLink: string;
}

/** App-facing input to updateWidgetSnapshot(). Thumbnails are still remote URLs here. */
export interface WidgetSnapshotInput {
  mode: WidgetMode;
  headline: string;
  tempLine?: string;
  weather?: OjoWidgetWeather;
  weatherKind?: WeatherKind;
  isDay?: boolean;
  items: WidgetItemInput[];
  /** See OjoWidgetSnapshot.worn. */
  worn?: boolean;
  /** All renderable outfits for today, primary first. Index 0 mirrors the top-level fields. */
  variants?: WidgetOutfitVariantInput[];
  layerNote?: string;
  layerStack?: WidgetLayerStack;
  alerts: WidgetAlertKind[];
  uvIndexText?: string;
  timeline?: WidgetTimelineStep[];
  /** Uncapped layer timeline for the Layer Timeline widget — see OjoWidgetSnapshot.fullTimeline. */
  fullTimeline?: WidgetTimelineStep[];
  emptyReason?: WidgetEmptyReason;
  trip?: OjoWidgetTripInfo;
  upcomingTrip?: OjoWidgetUpcomingTrip;
  /** Tomorrow's forecast + outfit for the Tomorrow Prep widget. Thumbnails still remote here. */
  tomorrow?: OjoWidgetTomorrowInput;
  deepLink: string;
}
