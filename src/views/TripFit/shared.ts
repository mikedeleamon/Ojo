import type {
    DailyForecast,
    ClothingArticle,
    SavedTripFitPlan,
    TripFitDaySnapshot,
    TripFitStatus,
} from '../../types';
import { articleCategories } from '../../types';
import type { OutfitResult } from '../../lib/outfit/types';
import { ROLE_MAP, roleOf } from '../../lib/outfit/roles';

// ─── Constants ────────────────────────────────────────────────────────────────

/** WeatherKit's free daily forecast reaches ~10 days out. */
export const FORECAST_WINDOW_DAYS = 10;

// Category icons live in PackingCategoryIcon (keyed by `key`, matching
// categoryKey()'s output) — this list no longer carries an emoji field.
export const PACKING_GROUPS: { key: string; label: string }[] = [
    { key: 'top', label: 'Tops' },
    { key: 'bottom', label: 'Bottoms' },
    { key: 'outerwear', label: 'Outerwear' },
    { key: 'footwear', label: 'Footwear' },
    { key: 'accessory', label: 'Accessories' },
];

// ─── Day-plan type ──────────────────────────────────────────────────────────────

export interface DayPlan {
    day: DailyForecast;
    candidates: OutfitResult[];
    candidateIdx: number;
}

export const activeOutfit = (p: DayPlan): OutfitResult =>
    p.candidates[p.candidateIdx] ?? p.candidates[0];

/** The garments of an outfit as one key; accessories don't make it a new outfit. */
export const outfitKey = (o: OutfitResult): string =>
    o.slots
        .filter((s) => s.role !== 'accessory')
        .map((s) => s.article._id)
        .sort()
        .join('|');

/** How far below the best outfit a different one may score and still be
 *  picked so a trip doesn't repeat an earlier day's outfit exactly. */
export const REPEAT_AVOID_MARGIN = 8;

/**
 * Which of a trip day's ranked outfits to wear: the best, unless it is exactly
 * an earlier day's outfit and a different one scores within
 * REPEAT_AVOID_MARGIN of it. Holding back used pieces alone can't prevent the
 * repeat: once most pieces are used, every outfit carries the same penalty and
 * the first day's outfit comes back on top.
 */
export function pickTripCandidate(
    candidates: OutfitResult[],
    earlierKeys: Set<string>,
): number {
    const best = candidates[0];
    if (!best || !earlierKeys.has(outfitKey(best))) return 0;
    const i = candidates.findIndex(
        (c) =>
            !earlierKeys.has(outfitKey(c)) &&
            c.score >= best.score - REPEAT_AVOID_MARGIN,
    );
    return i < 0 ? 0 : i;
}

// ─── Weather / formatting helpers ───────────────────────────────────────────────

// Moved to lib/outfit/dayOutfit so the Morning Outfit Brief scheduler can reach
// it — src/lib never imports from src/views, and this is now shared by both.
// Re-exported under the original name so trip call sites read unchanged.
export { synthesizeDayWeather as buildTripWeather } from '../../lib/outfit/dayOutfit';

export function fmtDate(iso: string): string {
    // The phone's own locale (undefined), not a fixed US format.
    return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
    });
}

export function fmtShortDate(d: Date): string {
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function fmtShortISO(iso: string): string {
    return fmtShortDate(new Date(iso + 'T12:00:00'));
}

export function phraseEmoji(phrase: string): string {
    const p = (phrase ?? '').toLowerCase();
    if (p.includes('snow')) return '❄️';
    if (p.includes('rain') || p.includes('shower')) return '🌧️';
    if (p.includes('thunder')) return '⛈️';
    if (p.includes('cloud') || p.includes('overcast')) return '☁️';
    if (p.includes('sun') || p.includes('clear') || p.includes('fair'))
        return '☀️';
    if (p.includes('wind')) return '💨';
    return '🌤️';
}

/**
 * Which packing-list group a piece goes in, decided by what the piece is (its
 * type), never by its style tags: "Casual" jeans are still bottoms, and a
 * "Business Casual" jacket is still outerwear. Style tags used to be read first,
 * which sent every tagged piece to Tops.
 */
export function categoryKey(a: ClothingArticle): string {
    if (a.isAccessory) return 'accessory';
    switch (ROLE_MAP[a.clothingType]) {
        case 'outerwear': return 'outerwear';
        case 'footwear': return 'footwear';
        case 'bottom': return 'bottom';
        case 'accessory': return 'accessory';
        case 'top':
        case 'midLayer':
        case 'fullBody': return 'top';
    }
    // A type the app doesn't list: go by the words in its type and its
    // Top/Bottom/Footwear field. Style tags ("Casual", "Formal") name none of
    // these words, so older pieces whose category held a garment word still sort.
    const text = [a.clothingType, a.topOrBottom, ...articleCategories(a)]
        .join(' ')
        .toLowerCase();
    if (/outer|jacket|coat|parka|blazer/.test(text)) return 'outerwear';
    if (/shoe|boot|foot|sandal|sneaker|loafer/.test(text)) return 'footwear';
    if (/bottom|pant|jean|skirt|short|legging/.test(text)) return 'bottom';
    return 'top';
}

// ─── Date math + trip status ────────────────────────────────────────────────────

const MS_DAY = 86_400_000;

function startOfDay(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Whole days from today (local) to an ISO yyyy-mm-dd date. Negative = past. */
export function daysUntil(iso: string): number {
    const target = startOfDay(new Date(iso + 'T12:00:00')).getTime();
    const today = startOfDay(new Date()).getTime();
    return Math.round((target - today) / MS_DAY);
}

/** Derived status — never persisted, always computed from dates + day count. */
export function tripFitStatus(plan: SavedTripFitPlan): TripFitStatus {
    if (daysUntil(plan.endDate) < 0) return 'completed';
    if (!plan.days.length) return 'pending';
    return 'planned';
}

/** True once the trip start is within the forecast window (or already begun). */
export function isInForecastWindow(startDate: string): boolean {
    return daysUntil(startDate) <= FORECAST_WINDOW_DAYS;
}

/** True when a planned trip's forecast snapshot is over a day old. */
export function isForecastStale(plan: SavedTripFitPlan): boolean {
    if (!plan.forecastFetchedAt) return false;
    return Date.now() - new Date(plan.forecastFetchedAt).getTime() > MS_DAY;
}

// ─── Snapshot ⇄ DayPlan conversion ──────────────────────────────────────────────

const EMPTY_BREAKDOWN = {
    fabric: 0,
    color: 0,
    style: 0,
    simplicity: 0,
    preference: 0,
};

/** Rebuild renderable DayPlans from a saved snapshot + the live closet. */
export function rehydratePlans(
    saved: SavedTripFitPlan,
    articles: ClothingArticle[],
): DayPlan[] {
    const byId = new Map(articles.map((a) => [a._id, a]));
    return saved.days.map((d) => {
        const slots = d.articleIds
            .map((id) => byId.get(id))
            .filter((a): a is ClothingArticle => !!a)
            // The piece's real outfit role, the same one generateOutfits gives
            // it, so downstream UIs (e.g. the outfit confirmation card) label
            // each item correctly instead of tagging everything "Top".
            .map((article) => ({ role: roleOf(article), article }));
        const result: OutfitResult = {
            status: 'ok',
            headline: '',
            slots,
            notes: [],
            score: 0,
            scoreBreakdown: { ...EMPTY_BREAKDOWN },
        };
        const day: DailyForecast = {
            date: d.date,
            minTempF: d.minTempF,
            maxTempF: d.maxTempF,
            dayPhrase: d.dayPhrase,
            hasPrecipitation: d.hasPrecipitation,
        };
        return { day, candidates: [result], candidateIdx: 0 };
    });
}

/** Extract the compact, storable snapshot from the active outfit of each day. */
export function snapshotFromPlans(plans: DayPlan[]): TripFitDaySnapshot[] {
    return plans.map((p) => {
        const outfit = activeOutfit(p);
        return {
            date: p.day.date,
            minTempF: p.day.minTempF,
            maxTempF: p.day.maxTempF,
            dayPhrase: p.day.dayPhrase,
            hasPrecipitation: p.day.hasPrecipitation,
            articleIds: outfit ? outfit.slots.map((s) => s.article._id) : [],
        };
    });
}

/** Unique article IDs across every day of a saved plan. */
export function planArticleIds(plan: SavedTripFitPlan): string[] {
    const set = new Set<string>();
    for (const d of plan.days) for (const id of d.articleIds) set.add(id);
    return [...set];
}
