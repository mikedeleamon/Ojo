import { normaliseNextHour } from '../nextHour';

const T0 = Date.parse('2026-11-30T17:10:00Z');
const minute = (i: number, chance: number, intensity: number) => ({
  startTime: new Date(T0 + i * 60_000).toISOString(),
  precipitationChance: chance,
  precipitationIntensity: intensity,
});

describe('normaliseNextHour', () => {
  it('returns null where Apple leaves the data set out', () => {
    expect(normaliseNextHour(undefined)).toBeNull();
    expect(normaliseNextHour({})).toBeNull();
    expect(normaliseNextHour({ minutes: [] })).toBeNull();
  });

  it('keeps per-minute chance (0–100) and intensity (2 dp) from the first minute', () => {
    const out = normaliseNextHour({
      minutes: [minute(0, 0.05, 0), minute(1, 0.42, 0.1234), minute(2, 1.4, -1)],
    });
    expect(out).toEqual({
      start: '2026-11-30T17:10:00.000Z',
      chance: [5, 42, 100],
      intensity: [0, 0.12, 0],
    });
  });

  it('stops at the first gap so later minutes are never mislabelled', () => {
    const out = normaliseNextHour({
      minutes: [minute(0, 0.1, 0), minute(1, 0.2, 0), minute(3, 0.9, 2)],
    });
    expect(out?.chance).toEqual([10, 20]);
  });

  it('returns null when the first minute has no usable time', () => {
    expect(normaliseNextHour({ minutes: [{ startTime: 'nope', precipitationChance: 1, precipitationIntensity: 1 }] })).toBeNull();
  });
});
