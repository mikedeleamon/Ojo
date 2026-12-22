import { generateOutfits } from '../outfitEngine';
import { precipKindOf } from '../layering/precipKind';
import type { ClothingArticle, CurrentWeather, Forecast, Settings } from '../../types';

const SETTINGS: Settings = {
  clothingStyles: ['Casual'],
  location: 'Test City',
  temperatureScale: 'Imperial',
  hiTempThreshold: 85,
  lowTempThreshold: 50,
  humidityPreference: 50,
};

const a = (_id: string, clothingType: string, fabricType: string, color: string): ClothingArticle =>
  ({ _id, clothingType, name: _id, fabricType, color });

const CLOSET: ClothingArticle[] = [
  a('Tee', 'T-Shirt', 'Cotton', 'White'),
  a('Sweater', 'Sweater', 'Wool', 'Grey'),
  a('Jeans', 'Jeans', 'Denim', 'Indigo'),
  a('Boots', 'Boots', 'Leather', 'Brown'),
  a('Parka', 'Coat', 'Synthetic', 'Black'),
];

const now = (t: number): CurrentWeather => ({
  WeatherText: 'Cloudy',
  HasPrecipitation: false,
  IsDayTime: true,
  Temperature: { Imperial: { Value: t, Unit: 'F' }, Metric: { Value: 0, Unit: 'C' } },
  RealFeelTemperature: { Imperial: { Value: t, Unit: 'F' }, Metric: { Value: 0, Unit: 'C' } },
  Wind: { Speed: { Imperial: { Value: 3 }, Metric: { Value: 5 } } },
  RelativeHumidity: 60,
  UVIndexText: 'Low',
});

const hours = (rows: [number, number, string][]): Forecast[] =>
  rows.map(([h, t, phrase]) => ({
    IconPhrase: phrase,
    Temperature: { Value: t, Unit: 'F' },
    DateTime: new Date(2026, 11, 22, h).toISOString(),
    IsDaylight: h >= 8 && h < 17,
  }) as Forecast);

const timeline = (rows: [number, number, string][]) => {
  const { results } = generateOutfits(CLOSET, now(rows[0][1]), SETTINGS, new Set(), 3, undefined, hours(rows));
  return (results[0]?.layering?.timeline ?? []).map((s) => s.action);
};

describe('precipKindOf', () => {
  it('tells rain, snow and sleet apart', () => {
    expect(precipKindOf('Rain')).toBe('rain');
    expect(precipKindOf('ScatteredThunderstorms')).toBe('rain');
    expect(precipKindOf('Drizzle')).toBe('rain');
    expect(precipKindOf('HeavySnow')).toBe('snow');
    expect(precipKindOf('Flurries')).toBe('snow');
    expect(precipKindOf('Blizzard')).toBe('snow');
    expect(precipKindOf('FreezingRain')).toBe('sleet');
    expect(precipKindOf('WintryMix')).toBe('sleet');
    expect(precipKindOf('Sleet')).toBe('sleet');
    expect(precipKindOf('Cloudy')).toBeNull();
    expect(precipKindOf(undefined)).toBeNull();
  });
});

describe('outfit notes name what falls', () => {
  const snowing: CurrentWeather = { ...now(18), WeatherText: 'Snow', HasPrecipitation: true, PrecipitationType: 'Snow' };
  it('talks about snow, not rain, on a snowy day', () => {
    const notes = generateOutfits(CLOSET, snowing, SETTINGS).results[0].notes.join(' ');
    expect(notes).toMatch(/snow/i);
    expect(notes).not.toMatch(/\brain\b/i);
  });
  it('still talks about rain on a rainy day', () => {
    const raining: CurrentWeather = { ...now(48), WeatherText: 'Rain', HasPrecipitation: true, PrecipitationType: 'Rain' };
    expect(generateOutfits(CLOSET, raining, SETTINGS).results[0].notes.join(' ')).toMatch(/rain/i);
  });
});

describe('layer plan names what falls', () => {
  it('calls snow snow, and keeps the coat on when it stops in the cold', () => {
    const actions = timeline([[7, 15, 'Cloudy'], [9, 16, 'Snow'], [11, 17, 'Snow'], [13, 18, 'Snow'], [15, 18, 'Cloudy'], [17, 16, 'Cloudy']]);
    expect(actions).toContain('Snow starts — keep Parka on');
    expect(actions).toContain('Snow stops — still cold, keep Parka on');
    expect(actions.join(' ')).not.toMatch(/Rain|safe to shed/);
  });

  it('calls a wintry mix sleet', () => {
    const actions = timeline([[7, 30, 'Cloudy'], [10, 31, 'WintryMix'], [13, 33, 'WintryMix'], [16, 32, 'Cloudy']]);
    expect(actions).toContain('Sleet starts — keep Parka on');
    expect(actions).toContain('Sleet stops — still cold, keep Parka on');
  });

  it('only says to shed layers after rain when it is warm enough to', () => {
    const warm = timeline([[7, 50, 'Clear'], [9, 52, 'Rain'], [11, 56, 'Rain'], [13, 64, 'Clear'], [15, 70, 'Clear']]);
    expect(warm).toContain('Rain clears — safe to shed layers');
    const cold = timeline([[7, 38, 'Clear'], [9, 39, 'Rain'], [11, 40, 'Rain'], [13, 41, 'Clear'], [15, 42, 'Clear']]);
    expect(cold).toContain('Rain clears — still cold, keep Parka on');
  });
});
