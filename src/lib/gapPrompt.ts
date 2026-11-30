/**
 * gapPrompt.ts
 * ────────────
 * "Have one? Snap it": asking for a piece the forecast needs and the closet
 * lacks, before suggesting anyone buy it.
 *
 * The engine already reports what the closet is missing for the weather
 * (OutfitResult.gaps, see buildGaps in outfitEngine.ts). Those gaps used to go
 * straight to a "Browse waterproof jackets" card, which assumed the person
 * doesn't own one. Most do; Ojo just hasn't seen it. So the order is now:
 *
 *   1. Ask. Home's card leads with "Snap it", and an evening notification (at
 *      most MAX_PROMPTS_PER_WEEK) asks when tomorrow's outfit has a gap.
 *   2. Only after "I don't have one" does a shopping link appear, and that gap
 *      isn't asked about again for DECLINE_DAYS.
 *
 * Pure copy and bookkeeping live here so they can be tested; the Home card is
 * in OutfitSuggestion, scheduling in lib/notifications.ts.
 */

import { storage, storageGetJSON } from './storage';
import type { GapType } from './outfit/types';
import type { ClothingArticle, DailyForecast } from '../types';
import { roleOf } from './outfit/roles';

// ─── Copy ─────────────────────────────────────────────────────────────────────

interface GapCopy {
  /** Card title, e.g. "A rain layer". */
  title: string;
  /** What Ojo hasn't seen, e.g. "a jacket or coat". Lowercase, mid-sentence. */
  unseen: string;
  /** What to photograph, for the camera's hint, e.g. "your rain jacket". */
  snap: string;
  /** Notification title for tomorrow. */
  pushTitle: string;
  /** The shopping link shown after "I don't have one", e.g. "Shop rain jackets". */
  shop: string;
}

/**
 * Each gap's wording follows the rule that raised it. A rain-layer gap only
 * fires when the closet has no outerwear at all (buildGaps), so it says Ojo
 * hasn't seen "a jacket or coat", not "a rain jacket": someone who already
 * added a wool coat was never asked about rain.
 */
export const GAP_COPY: Record<GapType, GapCopy> = {
  missing_rain_layer: {
    title: 'A rain layer',
    unseen: 'a jacket or coat',
    snap: 'your rain jacket',
    pushTitle: 'Rain tomorrow',
    shop: 'Shop rain jackets',
  },
  missing_coat: {
    title: 'A warm coat',
    unseen: 'a coat',
    snap: 'your coat',
    pushTitle: 'Cold tomorrow',
    shop: 'Shop winter coats',
  },
  missing_jacket: {
    title: 'A light jacket',
    unseen: 'a jacket',
    snap: 'your jacket',
    pushTitle: 'Cool tomorrow',
    shop: 'Shop light jackets',
  },
  missing_boots: {
    title: 'Boots',
    unseen: 'boots',
    snap: 'your boots',
    pushTitle: 'Snow tomorrow',
    shop: 'Shop boots',
  },
  missing_mid_layer: {
    title: 'A sweater or hoodie',
    unseen: 'a sweater or hoodie',
    snap: 'a sweater or hoodie',
    pushTitle: 'Chilly tomorrow',
    shop: 'Shop sweaters and hoodies',
  },
  missing_footwear: {
    title: 'Shoes',
    unseen: 'any shoes',
    snap: 'a pair of shoes',
    pushTitle: "Tomorrow's outfit needs shoes",
    shop: 'Shop shoes',
  },
};

/**
 * Which gap to ask about when there are several. Weather gear first, since the
 * forecast is what makes the ask timely; then shoes, which every outfit needs;
 * the mid layer last, as the one people most often get by without.
 */
const GAP_PRIORITY: GapType[] = [
  'missing_rain_layer',
  'missing_coat',
  'missing_boots',
  'missing_jacket',
  'missing_footwear',
  'missing_mid_layer',
];

/** The gap to ask about first, skipping any the person said they don't own. */
export const pickGap = (
  gaps: readonly GapType[] | undefined,
  skip: ReadonlySet<GapType> = new Set(),
): GapType | null => {
  if (!gaps?.length) return null;
  return GAP_PRIORITY.find(g => gaps.includes(g) && !skip.has(g)) ?? null;
};

/**
 * Whether the closet now has what a gap asked for, mirroring the closetHas
 * checks in outfitEngine's buildGaps. Used for a prompt about tomorrow, which
 * today's outfit can't confirm or rule out on its own.
 */
export const closetCovers = (type: GapType, articles: readonly ClothingArticle[]): boolean => {
  switch (type) {
    case 'missing_rain_layer':
    case 'missing_coat':
    case 'missing_jacket':
      return articles.some(a => roleOf(a) === 'outerwear');
    case 'missing_mid_layer':
      return articles.some(a => roleOf(a) === 'midLayer');
    case 'missing_boots':
      return articles.some(a => a.clothingType === 'Boots');
    case 'missing_footwear':
      return articles.some(a => roleOf(a) === 'footwear');
  }
};

/** "Ojo hasn't seen a jacket or coat in your closet. Have one?" */
export const gapCardBody = (type: GapType): string =>
  `Ojo hasn't seen ${GAP_COPY[type].unseen} in your closet. Have one?`;

export interface GapPromptItem {
  type: GapType;
  /** Local calendar date the prompt is about (tomorrow), yyyy-mm-dd. */
  forDate: string;
  title: string;
  body: string;
}

/**
 * The evening notification for tomorrow's gap. The weather words come from the
 * gap itself, not the forecast phrase, because the gap is what the engine
 * decided from that forecast; a "Rain tomorrow" title over a coat ask would
 * read as a contradiction.
 */
export const buildGapPromptItem = (
  type: GapType,
  day: Pick<DailyForecast, 'date'>,
): GapPromptItem => {
  const c = GAP_COPY[type];
  const body =
    type === 'missing_footwear'
      ? "Ojo hasn't seen any shoes in your closet. Snap a pair tonight and tomorrow's outfit is complete."
      : `Ojo hasn't seen ${c.unseen} in your closet. Have one? Snap it tonight and it's in tomorrow's outfit.`;
  return { type, forDate: day.date, title: c.pushTitle, body };
};

// ─── "I don't have one" ───────────────────────────────────────────────────────

/** How long "I don't have one" stops Ojo asking about that gap. */
export const DECLINE_DAYS = 60;
/** How long ✕ on the Home card hides it. */
export const SNOOZE_DAYS = 7;

const DECLINED_KEY = 'ojo_gap_declined_v1';
const SNOOZED_KEY = 'ojo_gap_snoozed_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

type DateMap = Partial<Record<GapType, string>>;

const activeSince = (map: DateMap, days: number, now: Date): Set<GapType> => {
  const out = new Set<GapType>();
  for (const [type, iso] of Object.entries(map) as [GapType, string][]) {
    const t = new Date(iso).getTime();
    if (!isNaN(t) && now.getTime() - t < days * DAY_MS) out.add(type);
  }
  return out;
};

/** Gaps the person said they don't own, within DECLINE_DAYS. */
export const loadDeclinedGaps = async (now = new Date()): Promise<Set<GapType>> =>
  activeSince(await storageGetJSON<DateMap>(storage, DECLINED_KEY, {}), DECLINE_DAYS, now);

/** Gaps hidden from Home by ✕, plus everything declined. Neither is asked about. */
export const loadQuietGaps = async (now = new Date()): Promise<Set<GapType>> => {
  const [declined, snoozed] = await Promise.all([
    loadDeclinedGaps(now),
    storageGetJSON<DateMap>(storage, SNOOZED_KEY, {}),
  ]);
  activeSince(snoozed, SNOOZE_DAYS, now).forEach(t => declined.add(t));
  return declined;
};

const stamp = async (key: string, type: GapType, now: Date) => {
  const map = await storageGetJSON<DateMap>(storage, key, {});
  map[type] = now.toISOString();
  await storage.setItem(key, JSON.stringify(map));
};

export const declineGap = (type: GapType, now = new Date()) => stamp(DECLINED_KEY, type, now);
export const snoozeGap = (type: GapType, now = new Date()) => stamp(SNOOZED_KEY, type, now);

// ─── Notification cap ─────────────────────────────────────────────────────────

/** Evening prompts per rolling seven days. */
export const MAX_PROMPTS_PER_WEEK = 2;
/** Local hour the evening prompt fires at. */
export const PROMPT_HOUR = 19;

const SENT_KEY = 'ojo_gap_prompt_dates_v1';
/** The prompt that's scheduled or went out, so Home can show the same ask. */
const PENDING_KEY = 'ojo_gap_prompt_pending_v1';

const localISODate = (d: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Whether tonight's prompt fits under the cap. A date already used today is a
 * reschedule of tonight's prompt (Home re-ran with new data), not a second one,
 * so it doesn't count against itself.
 */
export const promptAllowed = (sentDates: readonly string[], now: Date): boolean => {
  const today = localISODate(now);
  const weekAgo = localISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  const others = sentDates.filter(d => d !== today && d >= weekAgo && d <= today);
  return others.length < MAX_PROMPTS_PER_WEEK;
};

export const loadPromptDates = (): Promise<string[]> =>
  storageGetJSON<string[]>(storage, SENT_KEY, []);

/** Record tonight as a prompt evening, keeping only the last fortnight. */
export const recordPromptDate = async (now = new Date()): Promise<void> => {
  const today = localISODate(now);
  const cutoff = localISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14));
  const dates = (await loadPromptDates()).filter(d => d >= cutoff && d !== today);
  await storage.setItem(SENT_KEY, JSON.stringify([...dates, today]));
};

export const savePendingPrompt = (item: GapPromptItem | null): Promise<void> =>
  item
    ? storage.setItem(PENDING_KEY, JSON.stringify({ type: item.type, forDate: item.forDate }))
    : storage.removeItem(PENDING_KEY);

/**
 * The gap tonight's prompt is about, while it's still about today or tomorrow,
 * so tapping the notification lands on a Home card asking the same thing.
 */
export const loadPendingPrompt = async (
  now = new Date(),
): Promise<{ type: GapType; forDate: string } | null> => {
  const p = await storageGetJSON<{ type?: GapType; forDate?: string } | null>(
    storage,
    PENDING_KEY,
    null,
  );
  if (!p?.type || !p.forDate || !(p.type in GAP_COPY)) return null;
  // Stale once the day it was about has passed.
  return p.forDate >= localISODate(now) ? { type: p.type, forDate: p.forDate } : null;
};

/** Tomorrow's local date, matching DailyForecast.date. */
export const tomorrowISO = (now = new Date()): string =>
  localISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
