import {
  isEvening,
  msUntilEveningChange,
  tomorrowISO,
  tomorrowWeatherLine,
  tripForTomorrow,
  weekdayFor,
} from '../tomorrowOnHome';
import type { DailyForecast, SavedTripFitPlan } from '../../types';

/** Local time on Dec 1 2026 (a Tuesday). */
const at = (h: number, min = 0, dayOfMonth = 1) => new Date(2026, 11, dayOfMonth, h, min);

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
