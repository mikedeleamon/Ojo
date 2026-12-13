import { generateOutfits, swapAlternatives } from '../outfitEngine';
import { buildGenericOutfit } from '../archetypes/genericOutfit';
import { pickAccessories } from '../outfit/accessories';
import type { OutfitResult } from '../outfitEngine';
import type { ClothingArticle, CurrentWeather, Settings } from '../../types';

const settings = (over: Partial<Settings> = {}): Settings => ({
  clothingStyles: ['Casual'],
  location: 'Test City',
  temperatureScale: 'Imperial',
  hiTempThreshold: 80,
  lowTempThreshold: 60,
  humidityPreference: 70,
  ...over,
});

const weather = (f: number, { uv = 'Low', precip1hr }: { uv?: string; precip1hr?: number } = {}): CurrentWeather => ({
  WeatherText: precip1hr ? 'Rain' : 'Clear',
  HasPrecipitation: !!precip1hr,
  PrecipitationType: precip1hr ? 'Rain' : null,
  ...(precip1hr ? { Precip1hr: { Imperial: { Value: precip1hr } } } : {}),
  IsDayTime: true,
  Temperature:         { Imperial: { Value: f, Unit: 'F' }, Metric: { Value: 0, Unit: 'C' } },
  RealFeelTemperature: { Imperial: { Value: f, Unit: 'F' }, Metric: { Value: 0, Unit: 'C' } },
  Wind: { Speed: { Imperial: { Value: 5 }, Metric: { Value: 0 } } },
  RelativeHumidity: 40,
  UVIndexText: uv,
});

const a = (clothingType: string, color: string, fabricType?: string, _id = clothingType): ClothingArticle =>
  ({ _id, clothingType, name: _id, color, fabricType });

const clothes: ClothingArticle[] = [
  a('T-Shirt', 'White', 'Cotton', 'WhiteTee'), a('T-Shirt', 'Navy', 'Cotton', 'NavyTee'),
  a('Pants', 'Beige', 'Cotton'), a('Jeans', 'Blue', 'Denim'),
  a('Sneakers', 'White', 'Synthetic'), a('Boots', 'Brown', 'Leather'),
  a('Sweater', 'Grey', 'Wool'), a('Coat', 'Black', 'Wool'),
];
const HAT    = a('Hat', 'Beige', 'Cotton');
const CAP    = a('Cap', 'Black', 'Cotton');
const BEANIE = a('Hat', 'Grey', 'Wool', 'Beanie');
const SCARF  = a('Scarf', 'Grey', 'Wool');
const GLOVES = a('Gloves', 'Black', 'Wool');
const WATCH  = a('Watch', 'Silver');
const BELT   = a('Belt', 'Brown', 'Leather');

const run = (
  accessories: ClothingArticle[], w: CurrentWeather, s = settings(), worn: Map<string, number> = new Map(),
) => generateOutfits([...clothes, ...accessories], w, s, worn).results;
const ids = (r: OutfitResult) => r.slots.filter(s => s.role === 'accessory').map(s => s.article._id);

describe('accessories the weather needs', () => {
  it('puts on a hat you own when UV is high, and stops asking for one', () => {
    for (const hat of [HAT, CAP]) {
      for (const r of run([hat, WATCH, BELT], weather(92, { uv: 'Very High' }))) {
        expect(ids(r)).toContain(hat._id);
        expect(r.accessoryAlerts!.missingHat).toBe(false);
        expect(r.notes.join(' ')).not.toMatch(/a hat would help/);
      }
    }
  });

  it('a wool beanie is no sun hat in the heat, so the note stays', () => {
    const [top] = run([BEANIE], weather(92, { uv: 'Very High' }));
    expect(ids(top)).toEqual([]);
    expect(top.accessoryAlerts!.missingHat).toBe(true);
  });

  it('wears the gloves and scarf you own below freezing, plus a hat if the sun is strong', () => {
    const all = [WATCH, BELT, SCARF, GLOVES, CAP];
    for (const r of run(all, weather(20))) expect(ids(r).sort()).toEqual(['Gloves', 'Scarf']);
    for (const r of run(all, weather(20, { uv: 'High' }))) expect(ids(r).sort()).toEqual(['Cap', 'Gloves', 'Scarf']);
  });

  it('leaves silk and linen accessories at home in rain or snow', () => {
    const silk  = a('Scarf', 'Grey', 'Silk', 'SilkScarf');
    const linen = a('Hat', 'Beige', 'Linen', 'LinenHat');
    const snow  = { ...weather(18, { precip1hr: 0.05 }), WeatherText: 'Snow', PrecipitationType: 'Snow' };
    for (const w of [snow, weather(72, { precip1hr: 0.05 }), weather(92, { uv: 'Very High', precip1hr: 0.05 })]) {
      for (const r of run([silk, linen, GLOVES], w)) {
        expect(ids(r)).not.toContain('SilkScarf');
        expect(ids(r)).not.toContain('LinenHat');
        expect(r.notes.join(' ')).not.toMatch(/damaged by water|water marks/);
      }
    }
    // The cold still gets a wool scarf, and a dry day can still use the silk one.
    for (const r of run([silk, SCARF], snow)) expect(ids(r)).toEqual(['Scarf']);
    for (const r of run([silk], weather(18))) expect(ids(r)).toEqual(['SilkScarf']);
  });

  it('leaves winter pieces at home on a warm day', () => {
    for (const r of run([SCARF, GLOVES, BEANIE], weather(70))) expect(ids(r)).toEqual([]);
  });

  it("doesn't choose a silk scarf it would then warn about in the rain", () => {
    const silk = a('Scarf', 'Grey', 'Silk');
    expect(ids(run([silk], weather(50))[0])).toEqual(['Scarf']);
    expect(ids(run([silk], weather(50, { precip1hr: 0.2 }))[0])).toEqual([]);
  });
});

describe('accessories as add-ons', () => {
  it('never change which clothes are chosen or lower the score', () => {
    for (const f of [20, 45, 65, 92]) {
      const bare = run([], weather(f));
      const full = run([HAT, SCARF, GLOVES, WATCH, BELT], weather(f));
      const coreOf = (r: OutfitResult) => r.slots.filter(s => s.role !== 'accessory').map(s => s.article._id).join('|');
      expect(full.map(coreOf).sort()).toEqual(bare.map(coreOf).sort());
      for (const r of full) {
        const same = bare.find(b => coreOf(b) === coreOf(r))!;
        expect(r.score).toBeGreaterThanOrEqual(same.score);
        expect(r.scoreBreakdown).toEqual(same.scoreBreakdown);
      }
    }
  });

  it('keeps a watch and belt worn every day', () => {
    const wornToday = new Map([['Watch', 0], ['Belt', 0]]);
    expect(ids(run([WATCH, BELT], weather(65), settings(), wornToday)[0]).sort()).toEqual(['Belt', 'Watch']);
  });

  it('skips a cap with formal styles, and a belt at the gym', () => {
    expect(ids(run([CAP], weather(65), settings({ clothingStyles: ['Formal'] }))[0])).toEqual([]);
    expect(ids(run([CAP], weather(65))[0])).toEqual(['Cap']);
    expect(ids(run([BELT], weather(65), settings({ occasion: 'athletic' }))[0])).toEqual([]);
  });

  it('matches accessories to each style when several are picked', () => {
    const results = run([CAP, BELT], weather(65), settings({ clothingStyles: ['Formal', 'Streetwear'] }));
    expect(ids(results.find(r => r.moodLabel === 'Formal pick')!)).not.toContain('Cap');
    expect(ids(results.find(r => r.moodLabel === 'Streetwear pick')!)).toContain('Cap');
  });

  it('scores an outfit the same when chosen and when swapped back to', () => {
    const closet = [...clothes, HAT, CAP, WATCH];
    const w = weather(92, { uv: 'High' });
    const [top] = generateOutfits(closet, w, settings()).results;
    // Both cover the sun; Casual favors the cap.
    expect(ids(top)).toContain('Cap');
    const toHat = swapAlternatives(top.slots, 'Cap', closet, w, settings());
    expect(toHat.map(o => o.article._id)).toEqual(['Hat']);
    const [back] = swapAlternatives(toHat[0].outfit.slots, 'Hat', closet, w, settings());
    expect(back.outfit.score).toBe(top.score);
  });

  it('never puts two on the same body zone, and stops at two extras', () => {
    const picked = pickAccessories([HAT, CAP, WATCH, BELT, SCARF], [], p => p.length);
    expect(picked).toHaveLength(2);
    expect(pickAccessories([HAT, CAP], [], p => p.length)).toHaveLength(1);
  });
});

describe('empty-closet advice', () => {
  it('still suggests a hat when UV is high', () => {
    for (const coords of [null, { lat: 5, lon: 100 }, { lat: 42, lon: -88 }]) {
      const advice = buildGenericOutfit({ weather: weather(88, { uv: 'Very High' }), settings: settings(), coords });
      expect(advice!.notes.join(' ')).toMatch(/a hat would help/);
    }
  });
});
