/**
 * wearPicker.ts
 * ─────────────
 * "What did you wear?" — the picker behind Home's "Wore something else" links.
 * It opens with Ojo's pick filled in; each piece can be swapped for another
 * from the closet, cleared, or snapped with the camera (a piece Ojo hasn't
 * seen joins the closet). Logging it replaces the day's entry rather than
 * adding a second one.
 *
 * This file holds the bookkeeping: the draft outfit, the rows the picker
 * shows, where a snapped piece goes, and which history entry a new log
 * replaces. The sheet is components/OutfitSuggestion/WearPicker.tsx.
 */

import type { ClothingArticle, OutfitHistoryEntry } from '../types';
import type { OutfitResult, OutfitRole, OutfitSlot } from './outfit/types';
import { roleOf, articleZoneLabel } from './outfit/roles';

export interface WearDraft {
  top: ClothingArticle | null;
  bottom: ClothingArticle | null;
  /** A dress: stands in for the top and the bottom. */
  fullBody: ClothingArticle | null;
  footwear: ClothingArticle | null;
  midLayer: ClothingArticle | null;
  outerwear: ClothingArticle | null;
  accessories: ClothingArticle[];
}

type SingleRole = Exclude<OutfitRole, 'accessory'>;

export const emptyDraft = (): WearDraft => ({
  top: null, bottom: null, fullBody: null, footwear: null,
  midLayer: null, outerwear: null, accessories: [],
});

/** Put one piece where it's worn: a top or bottom replaces a dress and the other way round. */
export const placeArticle = (draft: WearDraft, article: ClothingArticle): WearDraft => {
  const role = roleOf(article);
  if (role === 'accessory') {
    if (draft.accessories.some(a => a._id === article._id)) return draft;
    return { ...draft, accessories: [...draft.accessories, article] };
  }
  return setRole(draft, role, article);
};

/** Set or clear one role. */
export const setRole = (
  draft: WearDraft,
  role: SingleRole,
  article: ClothingArticle | null,
): WearDraft => {
  const next = { ...draft, [role]: article };
  if (article && role === 'fullBody') { next.top = null; next.bottom = null; }
  if (article && (role === 'top' || role === 'bottom')) next.fullBody = null;
  return next;
};

/** Swap or drop one accessory (null drops it). */
export const setAccessory = (
  draft: WearDraft,
  replacing: ClothingArticle,
  article: ClothingArticle | null,
): WearDraft => ({
  ...draft,
  accessories: article
    ? draft.accessories.map(a => (a._id === replacing._id ? article : a))
    : draft.accessories.filter(a => a._id !== replacing._id),
});

export const draftFromSlots = (slots: readonly OutfitSlot[]): WearDraft =>
  slots.reduce((d, s) => placeArticle(d, s.article), emptyDraft());

/** The outfit card's slot order. */
export const slotsFromDraft = (draft: WearDraft): OutfitSlot[] => {
  const order: SingleRole[] = ['top', 'fullBody', 'bottom', 'midLayer', 'outerwear', 'footwear'];
  const slots: OutfitSlot[] = [];
  for (const role of order) {
    const a = draft[role];
    if (a) slots.push({ role, article: a });
  }
  for (const a of draft.accessories) slots.push({ role: 'accessory', article: a });
  return slots;
};

/** A top and a bottom, or a dress: the least that counts as an outfit. */
export const isLoggable = (draft: WearDraft): boolean =>
  !!draft.fullBody || (!!draft.top && !!draft.bottom);

export interface PickerRow {
  /** Stable key for the list. */
  key: string;
  role: OutfitRole;
  label: string;
  article: ClothingArticle | null;
  /** Line over the viewfinder when this row's Snap is used. */
  snapHint: string;
  /** The empty "add an accessory" row: picking adds one rather than replacing. */
  adding?: boolean;
}

const ROW: Record<SingleRole, { label: string; hint: string }> = {
  top: { label: 'Top', hint: 'Snap the top you’re wearing' },
  bottom: { label: 'Bottom', hint: 'Snap the bottoms you’re wearing' },
  fullBody: { label: 'Dress', hint: 'Snap the dress you’re wearing' },
  footwear: { label: 'Shoes', hint: 'Snap the shoes you’re wearing' },
  midLayer: { label: 'Layer', hint: 'Snap the layer you’re wearing' },
  outerwear: { label: 'Jacket', hint: 'Snap the jacket you’re wearing' },
};

const row = (draft: WearDraft, role: SingleRole, label = ROW[role].label): PickerRow => ({
  key: role, role, label, article: draft[role], snapHint: ROW[role].hint,
});

/**
 * Rows in the picker: top, bottom and shoes (dress and shoes when a dress is
 * picked), then a layer and a jacket, which can stay empty, then each
 * accessory and an empty row to add another. When the closet has a dress,
 * the top row says so, because that's where a dress is picked.
 */
export const pickerRows = (draft: WearDraft, opts: { hasDresses?: boolean } = {}): PickerRow[] => [
  ...(draft.fullBody
    ? [row(draft, 'fullBody')]
    : [row(draft, 'top', opts.hasDresses ? 'Top or dress' : 'Top'), row(draft, 'bottom')]),
  row(draft, 'footwear'),
  row(draft, 'midLayer'),
  row(draft, 'outerwear'),
  ...draft.accessories.map(a => ({
    key: `acc-${a._id}`,
    role: 'accessory' as const,
    label: articleZoneLabel(a),
    article: a,
    snapHint: 'Snap the accessory you’re wearing',
  })),
  {
    key: 'acc-add',
    role: 'accessory' as const,
    label: draft.accessories.length > 0 ? 'Another accessory' : 'Accessory',
    article: null,
    snapHint: 'Snap the accessory you’re wearing',
    adding: true,
  },
];

/**
 * Closet pieces that can fill a row. The top row also offers dresses, so
 * someone in a dress can pick it there.
 */
export const choicesFor = (
  role: OutfitRole,
  articles: readonly ClothingArticle[],
  /** Accessories already worn, left out of the accessory rows' choices. */
  wearing: readonly ClothingArticle[] = [],
): ClothingArticle[] =>
  articles.filter(a => {
    const r = roleOf(a);
    if (role === 'accessory') return r === 'accessory' && !wearing.some(w => w._id === a._id);
    return r === role || (role === 'top' && r === 'fullBody') || (role === 'fullBody' && r === 'top');
  });

/** Whether the closet has a dress, so the top row can say it takes one. */
export const hasDresses = (articles: readonly ClothingArticle[]): boolean =>
  articles.some(a => roleOf(a) === 'fullBody');

/** Pieces in the closet now that weren't before the camera opened, oldest first. */
export const newArticles = (
  before: ReadonlySet<string>,
  articles: readonly ClothingArticle[],
): ClothingArticle[] => articles.filter(a => !before.has(a._id));

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every(id => b.includes(id));

/** Whether the draft is exactly Ojo's pick, so logging it is "Wore this today". */
export const isUnchanged = (draft: WearDraft, pick: readonly OutfitSlot[]): boolean =>
  sameIds(slotsFromDraft(draft).map(s => s.article._id), pick.map(s => s.article._id));

const localDay = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/**
 * The history entries a new log replaces: every entry worn today, so a day
 * keeps one outfit however it got there (picker, "Wore this today", Trip
 * Mode, a relaunch in between, or two from an older build).
 */
export const entriesToReplace = (
  history: readonly OutfitHistoryEntry[],
  now: Date = new Date(),
): string[] => {
  const today = localDay(now);
  return history.filter(e => localDay(new Date(e.wornAt)) === today).map(e => e.id);
};

/**
 * What a picked outfit saves for the day (widget, relaunch): the picked pieces
 * with the day's advice from Ojo's pick when there is one. No score: Ojo
 * didn't suggest it.
 */
export const pickedOutfitResult = (draft: WearDraft, pick: OutfitResult | null): OutfitResult => ({
  status: 'ok',
  headline: pick?.headline ?? '',
  notes: [],
  layering: pick?.layering,
  accessoryAlerts: pick?.accessoryAlerts,
  slots: slotsFromDraft(draft),
  score: 0,
  scoreBreakdown: { fabric: 0, color: 0, style: 0, simplicity: 0, preference: 0 },
});
