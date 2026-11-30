import {
  choicesFor,
  draftFromSlots,
  emptyDraft,
  hasDresses,
  entriesToReplace,
  isLoggable,
  isUnchanged,
  newArticles,
  pickedOutfitResult,
  pickerRows,
  placeArticle,
  setAccessory,
  setRole,
  slotsFromDraft,
} from '../wearPicker';
import type { ClothingArticle, OutfitHistoryEntry } from '../../types';
import type { OutfitSlot } from '../outfit/types';

const art = (id: string, clothingType: string) => ({ _id: id, clothingType }) as ClothingArticle;
const tee = art('tee', 'T-Shirt');
const jeans = art('jeans', 'Jeans');
const sneakers = art('sneakers', 'Sneakers');
const hoodie = art('hoodie', 'Hoodie');
const coat = art('coat', 'Coat');
const dress = art('dress', 'Dress');
const cap = art('cap', 'Cap');
const scarf = art('scarf', 'Scarf');

const pick: OutfitSlot[] = [
  { role: 'top', article: tee },
  { role: 'bottom', article: jeans },
  { role: 'footwear', article: sneakers },
  { role: 'accessory', article: cap },
];

const entry = (id: string, wornAt: string, articleIds: string[]) =>
  ({ id, wornAt, articleIds, closetId: 'c', closetName: 'My Closet', articleSummary: '' }) as OutfitHistoryEntry;

describe('wearPicker', () => {
  it('opens with Ojo’s pick and gives it back unchanged', () => {
    const d = draftFromSlots(pick);
    expect(slotsFromDraft(d).map(s => s.article._id)).toEqual(['tee', 'jeans', 'sneakers', 'cap']);
    expect(isUnchanged(d, pick)).toBe(true);
    expect(isUnchanged(setRole(d, 'top', hoodie), pick)).toBe(false);
  });

  it('shows top, bottom, shoes, then optional layers, then accessories', () => {
    const rows = pickerRows(draftFromSlots(pick));
    expect(rows.map(r => r.label)).toEqual(['Top', 'Bottom', 'Shoes', 'Layer', 'Jacket', 'Head', 'Another accessory']);
    expect(rows.find(r => r.role === 'midLayer')?.article).toBeNull();
    expect(rows[rows.length - 1].adding).toBe(true);
    expect(pickerRows(emptyDraft()).slice(-1)[0].label).toBe('Accessory');
  });

  it('tells you the top row takes a dress when the closet has one', () => {
    const d = draftFromSlots(pick);
    expect(pickerRows(d, { hasDresses: true })[0].label).toBe('Top or dress');
    expect(pickerRows(d, { hasDresses: false })[0].label).toBe('Top');
    expect(hasDresses([tee, dress])).toBe(true);
    expect(hasDresses([tee, jeans])).toBe(false);
  });

  it('puts a snapped piece where it is worn', () => {
    let d = draftFromSlots(pick);
    d = placeArticle(d, coat);
    d = placeArticle(d, hoodie);
    expect(d.outerwear?._id).toBe('coat');
    expect(d.midLayer?._id).toBe('hoodie');
    d = placeArticle(d, scarf);
    expect(d.accessories.map(a => a._id)).toEqual(['cap', 'scarf']);
  });

  it('swaps a top and bottom for a dress and back', () => {
    let d = placeArticle(draftFromSlots(pick), dress);
    expect(d.top).toBeNull();
    expect(d.bottom).toBeNull();
    expect(pickerRows(d).slice(0, 2).map(r => r.label)).toEqual(['Dress', 'Shoes']);
    d = placeArticle(d, tee);
    expect(d.fullBody).toBeNull();
    expect(isLoggable(d)).toBe(false);
    d = placeArticle(d, jeans);
    expect(isLoggable(d)).toBe(true);
  });

  it('needs a top and a bottom, or a dress, to log', () => {
    expect(isLoggable(emptyDraft())).toBe(false);
    expect(isLoggable(placeArticle(emptyDraft(), tee))).toBe(false);
    expect(isLoggable(placeArticle(emptyDraft(), dress))).toBe(true);
    expect(isLoggable(setRole(draftFromSlots(pick), 'footwear', null))).toBe(true);
  });

  it('drops or swaps an accessory', () => {
    const d = draftFromSlots(pick);
    expect(setAccessory(d, cap, null).accessories).toEqual([]);
    expect(setAccessory(d, cap, scarf).accessories.map(a => a._id)).toEqual(['scarf']);
  });

  it('offers dresses in the top row', () => {
    const closet = [tee, jeans, dress, hoodie];
    expect(choicesFor('top', closet).map(a => a._id)).toEqual(['tee', 'dress']);
    expect(choicesFor('midLayer', closet).map(a => a._id)).toEqual(['hoodie']);
    expect(choicesFor('fullBody', closet).map(a => a._id)).toEqual(['tee', 'dress']);
  });

  it('offers accessories not already worn', () => {
    const closet = [tee, cap, scarf];
    expect(choicesFor('accessory', closet, [cap]).map(a => a._id)).toEqual(['scarf']);
    expect(placeArticle(draftFromSlots(pick), scarf).accessories.map(a => a._id)).toEqual(['cap', 'scarf']);
  });

  it('finds the pieces the camera added', () => {
    expect(newArticles(new Set(['tee', 'jeans']), [tee, jeans, coat]).map(a => a._id)).toEqual(['coat']);
  });

  it('replaces every entry from today, and nothing older', () => {
    const now = new Date(2026, 10, 30, 18, 0);
    const today = new Date(2026, 10, 30, 8, 0).toISOString();
    const yesterday = new Date(2026, 10, 29, 8, 0).toISOString();
    const history = [
      entry('a', today, ['tee', 'jeans', 'sneakers']),
      entry('b', today, ['jeans', 'sneakers', 'tee']),
      entry('c', yesterday, ['tee', 'jeans', 'sneakers']),
      entry('d', today, ['dress', 'sneakers']),
    ];
    expect(entriesToReplace(history, now)).toEqual(['a', 'b', 'd']);
    expect(entriesToReplace(history.filter(e => e.id === 'c'), now)).toEqual([]);
  });

  it('saves a picked outfit with no score but the day’s advice', () => {
    const r = pickedOutfitResult(setRole(draftFromSlots(pick), 'top', hoodie), {
      status: 'ok', headline: 'Layer up', slots: pick, notes: ['x'], score: 81,
      scoreBreakdown: { fabric: 1, color: 1, style: 1, simplicity: 1, preference: 1 },
    });
    expect(r.score).toBe(0);
    expect(r.headline).toBe('Layer up');
    expect(r.slots.map(s => s.article._id)).toEqual(['hoodie', 'jeans', 'sneakers', 'cap']);
  });
});
