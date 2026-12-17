import {
  forTomorrow,
  genericForTomorrow,
  precipOf,
  tomorrowGlassTempF,
  tomorrowHours,
  tomorrowNotes,
  tomorrowSkies,
  tomorrowSummary,
} from '../scrollIntoTomorrow';
import type { DailyForecast, Forecast, Settings } from '../../types';

// 9:12 PM, well clear of any DST change.
const NOW = new Date(2026, 5, 10, 21, 12);

const hour = (day: 0 | 1, h: number, condition: string, temp: number, chance?: number): Forecast => ({
  IconPhrase: condition,
  Temperature: { Value: temp, Unit: 'F' },
  DateTime: new Date(2026, 5, 10 + day, h).toISOString(),
  IsDaylight: h >= 6 && h < 20,
  ...(chance === undefined ? {} : { PrecipitationProbability: chance }),
});

/** Every hour from 9 PM to tomorrow 9 PM. */
const hours = (
  at: (day: 0 | 1, h: number) => [string, number, number?],
): Forecast[] => {
  const out: Forecast[] = [];
  for (let h = 21; h <= 23; h++) out.push(hour(0, h, ...at(0, h)));
  for (let h = 0; h <= 21; h++) out.push(hour(1, h, ...at(1, h)));
  return out;
};

const day = (over: Partial<DailyForecast> = {}): DailyForecast => ({
  date: '2026-06-11',
  minTempF: 50,
  maxTempF: 65,
  dayPhrase: 'MostlyClear',
  hasPrecipitation: false,
  ...over,
});

describe('precipOf', () => {
  it('names what is falling, and ignores a condition with little chance behind it', () => {
    expect(precipOf(hour(1, 7, 'HeavySnow', 25, 90))).toBe('snow');
    expect(precipOf(hour(1, 7, 'ScatteredThunderstorms', 70, 60))).toBe('storm');
    expect(precipOf(hour(1, 7, 'WintryMix', 31))).toBe('sleet');
    expect(precipOf(hour(1, 7, 'Rain', 50, 10))).toBeNull();
    expect(precipOf(hour(1, 7, 'Cloudy', 50, 20))).toBeNull();
  });

  it('counts a high chance under a dry name, as snow when freezing', () => {
    expect(precipOf(hour(1, 7, 'Cloudy', 50, 70))).toBe('rain');
    expect(precipOf(hour(1, 7, 'Cloudy', 30, 70))).toBe('snow');
  });
});

describe('the hour tiles', () => {
  const all = hours(() => ['Clear', 40, 0]);
  const shown = (list: Forecast[]) => list.map((f) => new Date(f.DateTime).getHours());

  it("shows tomorrow's morning and afternoon, skipping hours the data lacks", () => {
    expect(shown(tomorrowHours(all, NOW))).toEqual([7, 10, 13, 16]);
    expect(shown(tomorrowHours(all.slice(0, 14), NOW))).toEqual([7, 10]);
  });
});

describe('tomorrowSummary', () => {
  const today = day({ date: '2026-06-10', maxTempF: 64 });
  const summary = (d: DailyForecast, at: Parameters<typeof hours>[0]) =>
    tomorrowSummary(d, hours(at), today, NOW);
  const rainBetween = (from: number, to: number) => (d: 0 | 1, h: number): [string, number, number] =>
    d === 1 && h >= from && h < to ? ['Rain', 50, 80] : ['Cloudy', 52, 5];

  it('says when the rain comes', () => {
    const rainy = day({ dayPhrase: 'Rain', precipProbability: 80 });
    expect(summary(rainy, rainBetween(6, 15))).toBe('Rain until 3 PM');
    expect(summary(rainy, rainBetween(14, 24))).toBe('Rain from 2 PM');
    expect(summary(rainy, rainBetween(11, 16))).toBe('Rain from 11 AM to 4 PM');
    expect(summary(rainy, rainBetween(0, 24))).toBe('Rain most of the day');
    expect(summary(rainy, rainBetween(13, 14))).toBe('A little rain around 1 PM');
    expect(summary(rainy, (d, h) => (d === 1 && (h === 8 || h === 17) ? ['Rain', 50, 80] : ['Cloudy', 52, 5])))
      .toBe('Rain on and off');
  });

  it('mentions what fell overnight and stopped by morning', () => {
    const clear = day({ dayPhrase: 'Clear' });
    /** `condition` from 11 PM to 4 AM, and clear otherwise. */
    const overnight = (condition: string) => (d: 0 | 1, h: number): [string, number, number] =>
      (d === 0 && h >= 23) || (d === 1 && h < 4) ? [condition, 45, 80] : ['Clear', 50, 0];
    expect(summary(clear, overnight('Snow'))).toBe('Clear all day · snow overnight');
    expect(summary(clear, overnight('Rain'))).toBe('Clear all day · rain overnight');
    expect(summary(clear, overnight('Drizzle'))).toBe('Clear all day');
  });

  it('counts evening snow, which lies, but not evening rain', () => {
    const clear = day({ dayPhrase: 'Clear' });
    const at9pm = (condition: string) => (d: 0 | 1, h: number): [string, number, number] =>
      d === 0 && h === 21 ? [condition, 45, 80] : ['Clear', 50, 0];
    expect(summary(clear, at9pm('Snow'))).toBe('Clear all day · snow overnight');
    expect(summary(clear, at9pm('Rain'))).toBe('Clear all day');
  });

  it("leaves overnight out when the day's own line already covers it", () => {
    const rainy = day({ dayPhrase: 'Rain', precipProbability: 80 });
    expect(summary(rainy, (d, h) => (d === 0 || h < 9 ? ['Rain', 50, 80] : ['Cloudy', 52, 5])))
      .toBe('Rain until 9 AM');
    const nightAndAfternoon = (overnightKind: string) => (d: 0 | 1, h: number): [string, number, number] =>
      d === 1 && h < 4 ? [overnightKind, 45, 80]
      : d === 1 && h >= 14 ? ['Rain', 50, 80]
      : ['Cloudy', 52, 5];
    expect(summary(rainy, nightAndAfternoon('Rain'))).toBe('Rain from 2 PM');
    expect(summary(rainy, nightAndAfternoon('Snow'))).toBe('Rain from 2 PM · snow overnight');
  });

  it('says when the fog lifts', () => {
    expect(summary(day({ dayPhrase: 'Foggy' }), (d, h) => (d === 0 || h < 10 ? ['Foggy', 50, 0] : ['Clear', 60, 0])))
      .toBe('Fog until about 10 AM');
  });

  it('adds one thing about the temperature', () => {
    expect(summary(day({ dayPhrase: 'Clear' }), () => ['Clear', 55, 0])).toBe('Clear all day');
    expect(summary(day({ dayPhrase: 'Cloudy', maxTempF: 48 }), () => ['Cloudy', 45, 0]))
      .toBe('Cloudy · colder than today');
    expect(summary(day({ dayPhrase: 'Clear', maxTempF: 28, minTempF: 14 }), () => ['Clear', 20, 0]))
      .toBe('Clear all day · below freezing');
    expect(summary(day({ dayPhrase: 'Clear', maxTempF: 72, minTempF: 30 }), () => ['Clear', 50, 0]))
      .toBe('Clear all day');
  });

  it('falls back to the day forecast when the hours are missing', () => {
    expect(tomorrowSummary(day({ dayPhrase: 'Snow', precipProbability: 70, maxTempF: 34, minTempF: 25 }), [], undefined, NOW))
      .toBe('Snow · 70% chance of snow · a freezing start');
  });
});

describe('tomorrow skies and card', () => {
  it('takes the dawn and mid-morning conditions from those hours', () => {
    const skies = tomorrowSkies(day({ dayPhrase: 'Rain' }), hours((d, h) => (h < 9 ? ['Foggy', 50] : ['Rain', 52, 80])), NOW);
    expect(skies).toEqual({ dawn: 'Foggy', morning: 'Rain' });
  });

  it('gives a hot day its hot sky by mid-morning', () => {
    expect(tomorrowSkies(day({ dayPhrase: 'Hot', maxTempF: 96 }), hours(() => ['Clear', 80, 0]), NOW))
      .toEqual({ dawn: 'Clear', morning: 'Hot' });
  });

  it('frosts the card on a freezing morning and warms it on a hot day', () => {
    expect(tomorrowGlassTempF(day({ minTempF: 20, maxTempF: 40 }), [], NOW)).toBe(20);
    expect(tomorrowGlassTempF(day({ minTempF: 76, maxTempF: 96 }), [], NOW)).toBe(96);
    expect(tomorrowGlassTempF(day({ minTempF: 50, maxTempF: 60 }), [], NOW)).toBe(55);
  });

  it('writes about tomorrow and drops rain notes on a snowy day', () => {
    expect(forTomorrow('Bundle up today.')).toBe('Bundle up tomorrow.');
    const notes = ['Light rain possible — consider a layer you can wipe down.', 'Windy today — wrap up.'];
    expect(tomorrowNotes(notes, day({ dayPhrase: 'Snow' }))).toEqual(['Windy tomorrow — wrap up.']);
    expect(tomorrowNotes(notes, day({ dayPhrase: 'Rain' }))).toHaveLength(2);
  });
});

describe('genericForTomorrow', () => {
  const settings: Settings = {
    clothingStyles: ['Casual'],
    location: 'Test City',
    temperatureScale: 'Imperial',
    hiTempThreshold: 85,
    lowTempThreshold: 50,
    humidityPreference: 50,
  };
  const textOf = (d: DailyForecast) => {
    const g = genericForTomorrow(d, settings)!;
    return [g.headline, g.recommendation, ...g.notes].join(' ');
  };

  it('has advice for any weather, written about tomorrow', () => {
    for (const d of [
      day(),
      day({ minTempF: 16, maxTempF: 28, dayPhrase: 'Snow', hasPrecipitation: true }),
      day({ minTempF: 76, maxTempF: 96, dayPhrase: 'Hot' }),
      day({ dayPhrase: 'Rain', hasPrecipitation: true }),
    ]) {
      const g = genericForTomorrow(d, settings);
      expect(g?.headline).toBeTruthy();
      expect(textOf(d)).not.toMatch(/\btoday\b|this morning/i);
    }
  });

  it('does not call snow rain', () => {
    const snowy = day({ minTempF: 16, maxTempF: 28, dayPhrase: 'Snow', hasPrecipitation: true });
    expect(textOf(snowy)).not.toMatch(/\brain\b/i);
  });
});
