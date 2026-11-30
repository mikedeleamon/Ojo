import { hourDetails, compassWord } from '../hourDetails';
import type { Forecast } from '../../../types';

const six: Forecast = {
  IconPhrase: 'Rain',
  Temperature: { Value: 50, Unit: 'F' },
  DateTime: new Date(2026, 10, 30, 18).toISOString(),
  IsDaylight: false,
  PrecipitationProbability: 60,
  RealFeelTemperature: { Value: 42, Unit: 'F' },
  WindSpeed: 21,
  WindGust: 34,
  WindDirection: 225,
};

describe('hourDetails', () => {
  it('reads like the canvas for a gusty, raw hour', () => {
    const d = hourDetails(six, false);
    expect(d.title).toMatch(/^6 PM · /);
    expect(d.gapText).toBe('Feels 8° colder than the air');
    expect(d.stats).toEqual([
      { label: 'Feels like', value: '42°' },
      { label: 'Rain', value: '60%' },
      { label: 'Wind', value: '21 mph' },
      { label: 'Gusts', value: '34 mph' },
    ]);
    expect(d.windNote).toBe('Wind from the southwest. Gusty enough to cut through a light layer.');
  });

  it('speaks metric', () => {
    const d = hourDetails(six, true);
    expect(d.stats.map((s) => s.value)).toEqual(['6°', '60%', '34 km/h', '55 km/h']);
    expect(d.gapText).toBe('Feels 4° colder than the air');
  });

  it('says warmer, and "like the air" for a small gap', () => {
    expect(hourDetails({ ...six, RealFeelTemperature: { Value: 56, Unit: 'F' } }, false).gapText).toBe('Feels 6° warmer than the air');
    expect(hourDetails({ ...six, RealFeelTemperature: { Value: 49, Unit: 'F' } }, false).gapText).toBe('Feels like the air');
  });

  it('shows dashes, not zeros, when the hour lacks the numbers', () => {
    const d = hourDetails({ IconPhrase: 'Cloudy', Temperature: { Value: 50, Unit: 'F' }, DateTime: six.DateTime, IsDaylight: false }, false);
    expect(d.stats.map((s) => s.value)).toEqual(['—', '—', '—', '—']);
    expect(d.gapText).toBeNull();
    expect(d.windNote).toBeNull();
  });
});

describe('compassWord', () => {
  it('rounds to eight points', () => {
    expect(compassWord(0)).toBe('north');
    expect(compassWord(359)).toBe('north');
    expect(compassWord(190)).toBe('south');
    expect(compassWord(-90)).toBe('west');
  });
});
