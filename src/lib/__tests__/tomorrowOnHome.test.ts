import {
  isEvening,
  msUntilEveningChange,
  summarizeTonight,
  tonightLine,
  tomorrowISO,
  tomorrowWeatherLine,
  tripForTomorrow,
  weekdayFor,
} from '../tomorrowOnHome';
import type { DailyForecast, Forecast, SavedTripFitPlan } from '../../types';

/** Local time on Dec 1 2026 (a Tuesday). */
const at = (h: number, min = 0, dayOfMonth = 1) => new Date(2026, 11, dayOfMonth, h, min);

/** Hourly entries starting at a local hour on Dec 1, one per hour. */
const hourly = (
  startHour: number,
  temps: number[],
  rain?: (number | undefined)[],
): Forecast[] =>
  temps.map((t, i) => ({
    IconPhrase: 'Clear',
    Temperature: { Value: t, Unit: 'F' },
    DateTime: new Date(2026, 11, 1, startHour + i).toISOString(),
    IsDaylight: false,
    PrecipitationProbability: rain?.[i],
  }));

const plan = (over: Partial<SavedTripFitPlan> = {}): SavedTripFitPlan => ({
  id: 'trip1',
  destination: 'Lisbon',
  lat: 38.72,
  lon: -9.14,
  startDate: '2026-12-02',
  endDate: '2026-12-05',
  occasion: 'everyday',
  closetId: 'c1',
  days: [],
  checkedIds: [],
  ...over,
} as SavedTripFitPlan);

describe('evening window', () => {
  it('starts at 5 PM and runs to midnight', () => {
    expect(isEvening(at(16, 59))).toBe(false);
    expect(isEvening(at(17, 0))).toBe(true);
    expect(isEvening(at(23, 59))).toBe(true);
    expect(isEvening(at(0, 30))).toBe(false);
  });

  it('times the next change to 5 PM, then to midnight', () => {
    expect(msUntilEveningChange(at(16, 0))).toBe(60 * 60 * 1000);
    expect(msUntilEveningChange(at(23, 0))).toBe(60 * 60 * 1000);
    expect(msUntilEveningChange(at(1, 0))).toBe(16 * 60 * 60 * 1000);
  });
});

describe('summarizeTonight', () => {
  it('takes the low from now until 6 AM and ignores later hours', () => {
    // 6 PM through 7 AM: 30° at 6 AM and 7 AM must not count.
    const temps = [50, 48, 46, 45, 44, 43, 42, 41, 40, 40, 39, 38, 30, 30];
    const t = summarizeTonight(hourly(18, temps), false, at(18, 20));
    expect(t?.low).toBe(38);
  });

  it('includes the hour already under way', () => {
    const t = summarizeTonight(hourly(18, [35, 50, 50, 50]), false, at(18, 40));
    expect(t?.low).toBe(35);
  });

  it('converts to Celsius', () => {
    const t = summarizeTonight(hourly(18, [50, 41, 45]), true, at(18));
    expect(t?.low).toBe(5);
  });

  it('names the hour rain becomes likely', () => {
    const t = summarizeTonight(hourly(18, [50, 50, 50, 50], [10, 20, 60, 80]), false, at(18));
    expect(t?.rainFrom).toBe('8 PM');
    expect(t?.rainChance).toBe(80);
  });

  it('says rain is already falling when this hour is likely', () => {
    const t = summarizeTonight(hourly(18, [50, 50, 50], [70, 20, 10]), false, at(18, 10));
    expect(t?.rainFrom).toBe('now');
  });

  it('has no rain figure when the hourly data carries none', () => {
    const t = summarizeTonight(hourly(18, [50, 50, 50]), false, at(18));
    expect(t?.rainChance).toBeNull();
    expect(t?.rainFrom).toBeNull();
  });

  it('returns null when too few hours are left in the data', () => {
    expect(summarizeTonight(hourly(18, [50, 49]), false, at(18))).toBeNull();
    expect(summarizeTonight(undefined, false, at(18))).toBeNull();
  });
});

describe('tonightLine', () => {
  it('reads plainly for each case', () => {
    expect(tonightLine({ low: 41, rainChance: 80, rainFrom: '9 PM' })).toBe(
      'Down to 41°, rain likely from 9 PM',
    );
    expect(tonightLine({ low: 41, rainChance: 70, rainFrom: 'now' })).toBe('Down to 41°, rain on and off');
    expect(tonightLine({ low: 41, rainChance: 40, rainFrom: null })).toBe('Down to 41°, 40% chance of rain');
    expect(tonightLine({ low: 41, rainChance: 10, rainFrom: null })).toBe('Down to 41° and dry');
    expect(tonightLine({ low: 41, rainChance: null, rainFrom: null })).toBe('Down to 41°');
  });
});

describe('tomorrow', () => {
  it('is the next calendar day, including across a month end', () => {
    expect(tomorrowISO(at(20))).toBe('2026-12-02');
    expect(tomorrowISO(new Date(2026, 11, 31, 20))).toBe('2027-01-01');
  });

  it('names the weekday', () => {
    expect(weekdayFor('2026-12-02')).toBe('Wednesday');
  });

  it('builds the weather line, leaving out a small rain chance', () => {
    const day: DailyForecast = {
      date: '2026-12-02',
      minTempF: 41.4,
      maxTempF: 57.6,
      dayPhrase: 'Drizzle',
      hasPrecipitation: true,
      precipProbability: 60,
    };
    expect(tomorrowWeatherLine(day, false)).toMatch(/^58° \/ 41° · .+ · 60% rain$/);
    expect(tomorrowWeatherLine({ ...day, precipProbability: 10 }, false)).not.toMatch(/rain$/);
    expect(tomorrowWeatherLine(day, true)).toMatch(/^14° \/ 5°/);
  });
});

describe('tripForTomorrow', () => {
  it('points to a trip that starts tomorrow', () => {
    const t = tripForTomorrow({ activeTrip: null, upcoming: { plan: plan(), daysUntil: 1 } }, at(20));
    expect(t).toMatchObject({ day: 1, total: 4 });
    expect(t?.plan.destination).toBe('Lisbon');
  });

  it('ignores a trip that starts later', () => {
    const later = plan({ startDate: '2026-12-04', endDate: '2026-12-06' });
    expect(tripForTomorrow({ activeTrip: null, upcoming: { plan: later, daysUntil: 3 } }, at(20))).toBeNull();
  });

  it('points to the active trip while it continues tomorrow', () => {
    const active = plan({ startDate: '2026-11-30', endDate: '2026-12-03' });
    expect(tripForTomorrow({ activeTrip: active, upcoming: null }, at(20))).toMatchObject({ day: 3, total: 4 });
  });

  it('lets go of an active trip that ends today', () => {
    const endsToday = plan({ startDate: '2026-11-28', endDate: '2026-12-01' });
    expect(tripForTomorrow({ activeTrip: endsToday, upcoming: null }, at(20))).toBeNull();
  });
});
