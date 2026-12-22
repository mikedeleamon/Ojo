import { categoryKey, outfitKey, pickTripCandidate, rehydratePlans, REPEAT_AVOID_MARGIN } from '../shared';
import { generateOutfits } from '../../../lib/outfitEngine';
import { synthesizeDayWeather } from '../../../lib/outfit/dayOutfit';
import type { ClothingArticle, SavedTripFitPlan, Settings } from '../../../types';
import type { OutfitResult } from '../../../lib/outfit/types';

const piece = (_id: string, clothingType: string, extra: Partial<ClothingArticle> = {}): ClothingArticle =>
  ({ _id, clothingType, name: _id, color: 'Black', fabricType: 'Cotton', ...extra });

describe('categoryKey (packing-list groups)', () => {
  it('sorts by what the piece is, not its style tags', () => {
    expect(categoryKey(piece('jeans', 'Jeans', { topOrBottom: 'Bottom', clothingCategories: ['Casual'] }))).toBe('bottom');
    expect(categoryKey(piece('shorts', 'Shorts', { clothingCategories: ['Casual', 'Lounge'] }))).toBe('bottom');
    expect(categoryKey(piece('leather', 'Jacket', { topOrBottom: 'Top', clothingCategories: ['Business Casual'] }))).toBe('outerwear');
    expect(categoryKey(piece('raincoat', 'Coat', { topOrBottom: 'Top', clothingCategories: ['Athletic'] }))).toBe('outerwear');
    expect(categoryKey(piece('boots', 'Boots', { clothingCategories: ['Streetwear'] }))).toBe('footwear');
    expect(categoryKey(piece('tee', 'T-Shirt', { clothingCategories: ['Casual'] }))).toBe('top');
    expect(categoryKey(piece('sweater', 'Sweater', { topOrBottom: 'N/A' }))).toBe('top');
  });

  it('puts accessories with accessories', () => {
    expect(categoryKey(piece('cap', 'Cap', { topOrBottom: 'N/A' }))).toBe('accessory');
    expect(categoryKey(piece('thing', 'Brooch', { isAccessory: true }))).toBe('accessory');
  });

  it('falls back to the words in an unlisted type, then the Top/Bottom field', () => {
    expect(categoryKey(piece('p', 'Parka'))).toBe('outerwear');
    expect(categoryKey(piece('l', 'Leggings'))).toBe('bottom');
    expect(categoryKey(piece('x', 'Unitard', { topOrBottom: 'Bottom' }))).toBe('bottom');
    expect(categoryKey(piece('y', 'Mules', { topOrBottom: 'Footwear' }))).toBe('footwear');
    expect(categoryKey(piece('z', 'Tunic', { clothingCategories: ['Formal'] }))).toBe('top');
  });
});

describe('rehydratePlans', () => {
  it('gives saved pieces their real outfit roles', () => {
    const pieces = [
      piece('jeans', 'Jeans', { clothingCategories: ['Casual'] }),
      piece('sweater', 'Sweater'),
      piece('coat', 'Coat', { clothingCategories: ['Business Casual'] }),
    ];
    const saved = {
      days: [{ date: '2026-12-29', minTempF: 33, maxTempF: 42, dayPhrase: 'Cloudy', hasPrecipitation: false, articleIds: ['jeans', 'sweater', 'coat'] }],
    } as unknown as SavedTripFitPlan;
    const roles = rehydratePlans(saved, pieces)[0].candidates[0].slots.map((s) => s.role);
    expect(roles).toEqual(['bottom', 'midLayer', 'outerwear']);
  });
});

describe('pickTripCandidate', () => {
  const outfit = (ids: string[], score: number): OutfitResult =>
    ({ slots: ids.map((id) => ({ role: 'top', article: piece(id, 'T-Shirt') })), score } as unknown as OutfitResult);

  it('keeps the best outfit when it is new', () => {
    expect(pickTripCandidate([outfit(['a', 'b'], 80), outfit(['c', 'd'], 79)], new Set())).toBe(0);
  });

  it('skips an exact repeat of an earlier day for a close alternative', () => {
    const earlier = new Set([outfitKey(outfit(['b', 'a'], 0))]);
    expect(pickTripCandidate([outfit(['a', 'b'], 80), outfit(['a', 'c'], 78)], earlier)).toBe(1);
  });

  it('keeps the repeat when every alternative is much worse', () => {
    const earlier = new Set([outfitKey(outfit(['a', 'b'], 0))]);
    const worse = 80 - REPEAT_AVOID_MARGIN - 1;
    expect(pickTripCandidate([outfit(['a', 'b'], 80), outfit(['c', 'd'], worse)], earlier)).toBe(0);
  });
});

describe('a cold trip day', () => {
  const settings: Settings = {
    clothingStyles: ['Casual'], location: 'New York', temperatureScale: 'Imperial',
    hiTempThreshold: 85, lowTempThreshold: 50, humidityPreference: 50,
  };
  const closet = [
    piece('tee', 'T-Shirt'), piece('tee2', 'T-Shirt', { color: 'Grey' }),
    piece('sweater', 'Sweater', { fabricType: 'Wool' }), piece('sweater2', 'Sweater', { fabricType: 'Wool', color: 'Navy' }),
    piece('jeans', 'Jeans', { fabricType: 'Denim', color: 'Blue' }),
    piece('pants', 'Pants'),
    piece('shorts', 'Shorts', { fabricType: 'Denim', color: 'Blue' }),
    piece('sandals', 'Sandals', { fabricType: 'Leather', color: 'Brown' }),
    piece('coat', 'Coat', { fabricType: 'Wool' }),
    piece('boots', 'Boots', { fabricType: 'Leather', color: 'Brown' }),
  ];

  it('never picks shorts or sandals at 33–42°F, even once the long trousers were worn', () => {
    const day = { date: '2026-12-29', minTempF: 33, maxTempF: 42, dayPhrase: 'PartlyCloudy', hasPrecipitation: false };
    const used = new Set(['jeans', 'pants', 'tee', 'sweater', 'coat', 'boots']);
    const { results } = generateOutfits(closet, synthesizeDayWeather(day), settings, used, 8);
    const ids = results.flatMap((r) => r.slots.map((s) => s.article._id));
    expect(results.length).toBeGreaterThan(0);
    expect(ids).not.toContain('shorts');
    expect(ids).not.toContain('sandals');
  });
});
